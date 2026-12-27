'use strict';
/**
 * info_client.js — On-demand Tailscale SOCKS5 client for GET /api/car/info (Node 8 compatible).
 *
 * Fetches Briefing (Weather + BNM + ANRE) & MD-RO Borders ONLY when the user opens the Briefing
 * or Vami tab (with 15-minute cache). ZERO background polling, ZERO CPU impact while driving!
 */

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const zlib = require('zlib');

const CACHE_TTL_MS = 15 * 60 * 1000;
const HISTORY_TTL_MS = 6 * 60 * 60 * 1000;
const HISTORY_KINDS = ['petrol', 'power', 'fx'];
const MAX_INFO_BYTES = 64 * 1024;

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function writeAtomic(file, str) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, str);
    fs.renameSync(tmp, file);
}

function socksConnect(proxyHost, proxyPort, host, port, timeoutMs, cb) {
    let done = false;
    const finish = (e, s) => {
        if (done) return;
        done = true;
        if (e && s) s.destroy();
        cb(e, s);
    };
    const sock = net.connect(proxyPort, proxyHost);
    sock.setTimeout(timeoutMs, () => finish(new Error('proxy timeout'), sock));
    sock.on('error', (e) => finish(e, sock));
    const isIp4 = /^\d+\.\d+\.\d+\.\d+$/.test(host);
    const hb = isIp4 ? Buffer.from(host.split('.').map(Number)) : Buffer.from(host);
    const req = Buffer.alloc(isIp4 ? 10 : 7 + hb.length);
    req[0] = 5; req[1] = 1; req[2] = 0; req[3] = isIp4 ? 1 : 3;
    if (isIp4) hb.copy(req, 4); else { req[4] = hb.length; hb.copy(req, 5); }
    req.writeUInt16BE(port, req.length - 2);

    let step = 0, buf = Buffer.alloc(0);
    sock.on('connect', () => sock.write(Buffer.from([5, 1, 0])));
    sock.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        if (step === 0 && buf.length >= 2) {
            if (buf[0] !== 5 || buf[1] !== 0) return finish(new Error('proxy auth'), sock);
            buf = buf.slice(2); step = 1; sock.write(req);
        }
        if (step === 1 && buf.length >= 4) {
            const need = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : buf.length >= 5 ? 7 + buf[4] : 99;
            if (buf.length < need) return;
            if (buf[0] !== 5 || buf[1] !== 0) return finish(new Error('proxy rc ' + buf[1]), sock);
            sock.removeAllListeners('data'); sock.removeAllListeners('error'); sock.setTimeout(0);
            finish(null, sock);
        }
    });
}

class InfoClient {
    constructor(dataDir, log) {
        this.dataDir = dataDir;
        this.log = log || { info() {}, warn() {} };
        this.cfgFile = path.join(dataDir, 'x5live.json');
        this.cacheFile = path.join(dataDir, 'car-info-cache.json');
        this.data = readJson(this.cacheFile, null);
        this.fetchedAt = this.data && this.data._fetchedAt ? Number(this.data._fetchedAt) : 0;
        this.etag = this.data && this.data._etag ? String(this.data._etag) : null;
        this.busy = false;
        this.lastError = null;
        this.history = {};           // kind -> { at, etag, data } (price charts, memory only)
        this.historyBusy = {};
    }

    _loadCfg() {
        const c = readJson(this.cfgFile, null);
        if (!c || !c.host || !c.token) return null;
        return {
            host: String(c.host),
            port: Number(c.port) || 8091,
            token: String(c.token),
            path: '/api/car/info',
            proxyHost: c.proxyHost || '127.0.0.2',
            proxyPort: c.proxyPort === 0 ? 0 : (Number(c.proxyPort) || 1055),
        };
    }

    fetchIfStale(force, cb) {
        const now = Date.now();
        if (this.busy) return;
        if (!force && this.data && now - this.fetchedAt < CACHE_TTL_MS) {
            if (cb) cb(null, this.data);
            return;
        }
        const cfg = this._loadCfg();
        if (!cfg) {
            this.lastError = 'x5live.json missing';
            if (cb) cb(new Error('not configured'));
            return;
        }
        this.busy = true;
        let finished = false;
        const done = (err, data) => {
            if (finished) return;
            finished = true;
            this.busy = false;
            if (cb) cb(err, data);
        };
        const headers = {};
        if (this.etag && !force) headers['If-None-Match'] = this.etag;
        this._get(cfg, cfg.path, headers, (err, code, raw, resHeaders) => {
            if (err) { this.lastError = err.message; return done(err); }
            if (code === 304 && this.data) {
                this.fetchedAt = Date.now();
                this.lastError = null;
                return done(null, this.data);
            }
            if (code !== 200) {
                this.lastError = 'HTTP ' + code;
                return done(new Error('HTTP ' + code));
            }
            try {
                const parsed = JSON.parse(raw.toString('utf8'));
                parsed._fetchedAt = Date.now();
                if (resHeaders.etag) parsed._etag = String(resHeaders.etag);
                this.data = parsed;
                this.fetchedAt = parsed._fetchedAt;
                this.etag = parsed._etag || null;
                this.lastError = null;
                try { writeAtomic(this.cacheFile, JSON.stringify(parsed)); } catch (e) { /* */ }
                done(null, parsed);
            } catch (e) {
                this.lastError = e.message;
                done(e);
            }
        });
    }

    /**
     * One price chart from the portal (kind: petrol | power | fx), asked for only when the driver taps the price:
     * ~1 KB gzipped, kept in memory for HISTORY_TTL_MS (prices change once a day). cb(err, series).
     */
    fetchHistory(kind, cb) {
        if (HISTORY_KINDS.indexOf(kind) < 0) return cb && cb(new Error('unknown history'));
        const now = Date.now(), hit = this.history[kind];
        if (hit && now - hit.at < HISTORY_TTL_MS) return cb && cb(null, hit.data);
        if (this.historyBusy[kind]) return cb && cb(new Error('busy'));
        const cfg = this._loadCfg();
        if (!cfg) return cb && cb(new Error('not configured'));
        this.historyBusy[kind] = true;
        const headers = {};
        if (hit && hit.etag) headers['If-None-Match'] = hit.etag;
        this._get(cfg, cfg.path + '?h=' + kind, headers, (err, code, raw, resHeaders) => {
            this.historyBusy[kind] = false;
            if (err) return cb && cb(err);
            if (code === 304 && hit) { hit.at = Date.now(); return cb && cb(null, hit.data); }
            if (code !== 200) return cb && cb(new Error('HTTP ' + code));
            let data;
            try { data = JSON.parse(raw.toString('utf8')); } catch (e) { return cb && cb(e); }
            this.history[kind] = { at: Date.now(), etag: resHeaders.etag ? String(resHeaders.etag) : null, data: data };
            if (cb) cb(null, data);
        });
    }

    /** GET path on the portal through the SOCKS5 proxy (when set): cb(err, status, body (gunzipped), headers). */
    _get(cfg, reqPath, extraHeaders, cb) {
        let finished = false;
        const done = (err, code, raw, headers) => {
            if (finished) return;
            finished = true;
            cb(err, code, raw, headers || {});
        };
        const headers = { Authorization: 'Bearer ' + cfg.token, 'Accept-Encoding': 'gzip' };
        for (const k in extraHeaders) headers[k] = extraHeaders[k];
        const opts = { host: cfg.host, port: cfg.port, path: reqPath, method: 'GET', timeout: 12000, headers: headers };
        const go = (sock) => {
            if (sock) opts.createConnection = () => sock;
            const req = http.request(opts, (res) => {
                const chunks = [];
                let total = 0;
                res.on('data', (d) => { total += d.length; if (total <= MAX_INFO_BYTES) chunks.push(d); });
                res.on('end', () => {
                    if (total > MAX_INFO_BYTES) return done(new Error('too large'));
                    let raw = Buffer.concat(chunks);
                    try {
                        const enc = String(res.headers['content-encoding'] || '').toLowerCase();
                        if (enc.indexOf('gzip') >= 0 || (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b)) raw = zlib.gunzipSync(raw);
                    } catch (e) { return done(e); }
                    done(null, res.statusCode, raw, res.headers);
                });
            });
            req.on('timeout', () => req.abort());
            req.on('error', (e) => done(e));
            req.end();
        };
        if (!cfg.proxyPort) return go(null);
        socksConnect(cfg.proxyHost, cfg.proxyPort, cfg.host, cfg.port, 8000, (e, sock) => {
            if (e) return done(e);
            go(sock);
        });
    }
}

module.exports = { InfoClient, CACHE_TTL_MS, HISTORY_KINDS };
