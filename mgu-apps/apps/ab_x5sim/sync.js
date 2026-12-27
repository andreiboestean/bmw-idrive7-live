'use strict';
/**
 * sync.js — Tailscale SOCKS5 sync client for ab_x5radar (Node 8 compatible).
 *
 *   - Atomic writes (tmp -> rename) + strict schema/coordinate integrity validation:
 *     failed or corrupt downloads NEVER overwrite the working offline database.
 *   - Persistent local muted camera IDs (cameras-muted.json) that survive DB updates,
 *     plus bidirectional sync (POST /api/car/radar { action: 'mute', id }).
 */

const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const zlib = require('zlib');

const MAX_DB_BYTES = 1024 * 1024;
const MAX_CAMERAS = 4000;
const MAX_MUTED = 1000;

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function writeAtomic(file, str) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, str);
    fs.renameSync(tmp, file);
}

function validateCameraList(arr) {
    if (!Array.isArray(arr) || arr.length < 1) return null;
    const out = [];
    const lim = Math.min(arr.length, MAX_CAMERAS);
    for (let i = 0; i < lim; i++) {
        const c = arr[i];
        if (!c || typeof c !== 'object') continue;
        const lat = Number(c.lat), lon = Number(c.lon);
        if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
        out.push(c);
    }
    return out.length >= 1 ? out : null;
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
    const req = Buffer.alloc((isIp4 ? 10 : 7 + hb.length));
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

class RadarSync {
    constructor(dataDir, bundledSeed, log) {
        this.dataDir = dataDir;
        this.bundledSeed = bundledSeed;
        this.log = log || { info() {}, warn() {} };
        this.cfgFile = path.join(dataDir, 'x5radar.json');
        this.liveFile = path.join(dataDir, 'cameras-live.json');
        this.etagFile = path.join(dataDir, 'cameras-etag.txt');
        this.mutedFile = path.join(dataDir, 'cameras-muted.json');
        this.cfg = null;
        this.busy = false;
        this.lastSyncOk = null;
        this.lastError = null;
        this.source = 'seed';
        this.updatedAt = null;
        this.etag = null;
        this.mutedIds = [];
        try { this.etag = fs.readFileSync(this.etagFile, 'utf8').trim() || null; } catch (e) { /* */ }
        this.loadMuted();
        this.reloadConfig();
    }

    reloadConfig() {
        const c = readJson(this.cfgFile, null);
        this.cfg = c && c.host && c.token ? {
            host: String(c.host),
            port: Number(c.port) || 8091,
            token: String(c.token),
            path: (c.radarPath && String(c.radarPath)) || '/api/car/radar',
            proxyHost: c.proxyHost || '127.0.0.2',
            proxyPort: c.proxyPort === 0 ? 0 : (Number(c.proxyPort) || 1055),
        } : null;
        return this.cfg;
    }

    loadMuted() {
        const raw = readJson(this.mutedFile, null);
        if (Array.isArray(raw)) {
            const seen = Object.create(null);
            const clean = [];
            for (let i = 0; i < raw.length && clean.length < MAX_MUTED; i++) {
                const id = String(raw[i] || '').trim().slice(0, 64);
                if (id && !seen[id]) { seen[id] = true; clean.push(id); }
            }
            this.mutedIds = clean;
        } else {
            this.mutedIds = [];
        }
        return this.mutedIds;
    }

    muteLocal(id) {
        const clean = String(id || '').trim().slice(0, 64);
        if (!clean) return false;
        if (this.mutedIds.indexOf(clean) < 0) {
            this.mutedIds.unshift(clean);
            if (this.mutedIds.length > MAX_MUTED) this.mutedIds.length = MAX_MUTED;
            try { writeAtomic(this.mutedFile, JSON.stringify(this.mutedIds)); } catch (e) { /* */ }
        }
        return true;
    }

    loadLocal() {
        const live = readJson(this.liveFile, null);
        const validLive = live ? validateCameraList(live.cameras) : null;
        if (validLive) {
            this.source = 'synced';
            this.updatedAt = live.updatedAt || null;
            return validLive;
        }
        const seed = typeof this.bundledSeed === 'string'
            ? readJson(this.bundledSeed, null)
            : this.bundledSeed;
        const validSeed = seed ? validateCameraList(seed.cameras) : null;
        if (validSeed) {
            this.source = 'seed';
            this.updatedAt = seed.updatedAt || null;
            return validSeed;
        }
        return [];
    }

    _request(method, reqPath, bodyBuf, extraHeaders, timeoutMs, cb) {
        const c = this.cfg;
        let finished = false;
        const end = (err, code, headers, buf) => {
            if (!finished) { finished = true; cb(err, code, headers, buf); }
        };
        const headers = Object.assign({ Authorization: 'Bearer ' + c.token }, extraHeaders || {});
        if (bodyBuf) headers['Content-Length'] = bodyBuf.length;
        const opts = { host: c.host, port: c.port, path: reqPath, method: method, timeout: timeoutMs, headers: headers };
        const go = (sock) => {
            if (sock) opts.createConnection = () => sock;
            const req = http.request(opts, (res) => {
                const chunks = [];
                let total = 0;
                res.on('data', (d) => {
                    total += d.length;
                    if (total <= MAX_DB_BYTES) chunks.push(d);
                });
                res.on('end', () => {
                    if (total > MAX_DB_BYTES) return end(new Error('response too large'));
                    end(null, res.statusCode, res.headers, Buffer.concat(chunks));
                });
            });
            req.on('timeout', () => req.abort());
            req.on('error', (e) => end(e));
            if (bodyBuf) req.write(bodyBuf);
            req.end();
        };
        if (!c.proxyPort) return go(null);
        socksConnect(c.proxyHost, c.proxyPort, c.host, c.port, Math.min(timeoutMs, 10000), (e, sock) => (e ? end(e) : go(sock)));
    }

    sync(cb) {
        if (this.busy) return cb && cb(new Error('busy'));
        if (!this.cfg && !this.reloadConfig()) {
            this.lastError = 'not configured';
            return cb && cb(new Error('not configured'));
        }
        this.busy = true;
        const headers = { 'Accept-Encoding': 'gzip' };
        if (this.etag) headers['If-None-Match'] = this.etag;
        this._request('GET', this.cfg.path, null, headers, 15000, (err, code, resHeaders, buf) => {
            this.busy = false;
            if (err) {
                this.lastError = err.message;
                return cb && cb(err);
            }
            if (code === 304) {
                this.lastSyncOk = Date.now();
                this.lastError = null;
                return cb && cb(null, { unchanged: true });
            }
            if (code !== 200) {
                this.lastError = 'HTTP ' + code;
                return cb && cb(new Error('HTTP ' + code));
            }
            try {
                let raw = buf;
                const enc = String((resHeaders && resHeaders['content-encoding']) || '').toLowerCase();
                if (enc.indexOf('gzip') >= 0 || (raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b)) {
                    raw = zlib.gunzipSync(raw);
                }
                const parsed = JSON.parse(raw.toString('utf8'));
                const valid = parsed ? validateCameraList(parsed.cameras) : null;
                if (!valid) {
                    throw new Error('invalid camera payload');
                }
                const safeDoc = { v: 1, updatedAt: parsed.updatedAt || null, count: valid.length, cameras: valid };
                writeAtomic(this.liveFile, JSON.stringify(safeDoc));
                const nextEtag = resHeaders && resHeaders.etag ? String(resHeaders.etag) : null;
                if (nextEtag) {
                    this.etag = nextEtag;
                    try { writeAtomic(this.etagFile, nextEtag); } catch (e) { /* */ }
                }
                this.source = 'synced';
                this.updatedAt = safeDoc.updatedAt;
                this.lastSyncOk = Date.now();
                this.lastError = null;
                this.log.info('x5radar: synced ' + valid.length + ' cameras from portal');
                return cb && cb(null, { unchanged: false, cameras: valid, updatedAt: this.updatedAt });
            } catch (e) {
                this.lastError = e.message;
                return cb && cb(e);
            }
        });
    }

    addCamera(cam, cb) {
        if (!this.cfg && !this.reloadConfig()) return cb && cb(new Error('not configured'));
        const body = Buffer.from(JSON.stringify(cam), 'utf8');
        this._request('POST', this.cfg.path, body, { 'Content-Type': 'application/json' }, 10000, (err, code, _h, buf) => {
            if (err) return cb && cb(err);
            if (code !== 200) return cb && cb(new Error('HTTP ' + code));
            try { return cb && cb(null, JSON.parse(buf.toString('utf8'))); }
            catch (e) { return cb && cb(null, { ok: true }); }
        });
    }

    muteCamera(id, cb) {
        const okLocal = this.muteLocal(id);
        if (!okLocal) return cb && cb(new Error('invalid id'));
        if (!this.cfg && !this.reloadConfig()) return cb && cb(null, { localOnly: true });
        const body = Buffer.from(JSON.stringify({ action: 'mute', id: String(id) }), 'utf8');
        this._request('POST', this.cfg.path, body, { 'Content-Type': 'application/json' }, 10000, (err, code) => {
            if (err || code !== 200) return cb && cb(null, { localOnly: true });
            return cb && cb(null, { ok: true, synced: true });
        });
    }
}

module.exports = { RadarSync, validateCameraList };
