'use strict';
/**
 * Coada și trimiterea stărilor + logurilor spre portal (Node 8, fără module externe).
 *
 * - Fiecare stare intră într-o coadă păstrată în dataDir/queue.json (max. 500, cele mai vechi ies primele).
 * - Trimiterea: POST http://<host>:<port>/api/car/state, corp = lista stărilor din coadă (max. 50 odată),
 *   header Authorization: Bearer <token>. Prin proxy-ul SOCKS5 al Tailscale-ului de pe head unit
 *   (127.0.0.2:1055) când proxyPort > 0, direct altfel (simulare pe Mac).
 * - 200 -> scoate din coadă ce s-a trimis; citește răspunsul JSON pentru comenzi ușoare (wantLogs).
 *   401 -> reîncearcă la 5 minute (poate fi trecător: portal mutat sau repornit). Altceva -> reîncearcă: 0.5, 1, 2, 5, 10 min.
 * - postLogs(payload, cb): POST gzip spre /api/car/logs (același token + proxy, timeout scurt 10s).
 * - Configurarea (host, port, token, proxy) stă în dataDir/x5live.json, scrisă la instalare; nu e în pachet.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const MAX_QUEUE = 500, BATCH = 50;
const BACKOFF_MS = [10000, 20000, 30000, 60000, 120000];
const UNAUTH_RETRY_MS = 5 * 60000; // a refusal can be temporary (portal being moved or restarted)

function readJson(file, dflt) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return dflt; }
}
function writeJson(file, obj) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj));
    fs.renameSync(tmp, file);
}

/** Conexiune TCP printr-un proxy SOCKS5 (fără autentificare), la host:port. */
function socksConnect(proxyHost, proxyPort, host, port, timeoutMs, cb) {
    const s = net.connect(proxyPort, proxyHost);
    let step = 0, done = false, buf = Buffer.alloc(0);
    const fail = (e) => { if (done) return; done = true; s.destroy(); cb(e instanceof Error ? e : new Error(String(e))); };
    s.setTimeout(timeoutMs, () => fail('socks timeout'));
    s.on('error', fail);
    s.on('close', () => fail('socks closed'));
    s.on('connect', () => s.write(Buffer.from([5, 1, 0])));
    s.on('data', function onData(d) {
        buf = Buffer.concat([buf, d]);
        if (step === 0) {
            if (buf.length < 2) return;
            if (buf[0] !== 5 || buf[1] !== 0) return fail('socks auth refused');
            buf = buf.slice(2); step = 1;
            const ip = net.isIPv4(host) ? Buffer.from(host.split('.').map(Number)) : null;
            const addr = ip ? Buffer.concat([Buffer.from([1]), ip]) : Buffer.concat([Buffer.from([3, Buffer.byteLength(host)]), Buffer.from(host)]);
            const p = Buffer.from([port >> 8, port & 255]);
            s.write(Buffer.concat([Buffer.from([5, 1, 0]), addr, p]));
            return;
        }
        if (step === 1) {
            if (buf.length < 4) return;
            if (buf[1] !== 0) return fail('socks connect refused (' + buf[1] + ')');
            const need = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : 7 + buf[4];
            if (buf.length < need) return;
            step = 2; done = true;
            s.removeListener('data', onData);
            s.setTimeout(0);
            cb(null, s);
        }
    });
}

class Sender {
    constructor(dataDir, log) {
        this.log = log;
        this.qFile = path.join(dataDir, 'queue.json');
        this.cFile = path.join(dataDir, 'x5live.json');
        this.queue = readJson(this.qFile, []);
        this.cfg = null;
        this.busy = false;
        this.busySince = 0;
        this.logBusy = false;
        this.fails = 0;
        this.httpErrors = 0;
        this.nextTry = 0;
        this.lastOk = null;          // Date.now() of the last accepted send
        this.lastError = null;       // short text for the screen
        this.lastLogOk = null;
        this.lastLogError = null;
        this.unauthorized = false;
        this.txBytes = 0;
        this.rxBytes = 0;
        this.onWantLogs = null;      // hook(lines) called when portal responds with wantLogs: true
        this.onFlushed = null;       // hook(batch, prevFails, prevHttpErrors) called after each accepted state batch
        this.reloadConfig();
    }

    reloadConfig() {
        const c = readJson(this.cFile, null);
        const statePath = (c && c.path) || '/api/car/state';
        const logsPath = (c && c.logsPath) || statePath.replace(/\/state$/, '/logs');
        this.cfg = c && c.host && c.token ? {
            host: String(c.host), port: Number(c.port) || 3000, token: String(c.token),
            path: statePath,
            logsPath: logsPath === statePath ? '/api/car/logs' : logsPath,
            proxyHost: c.proxyHost || '127.0.0.2', proxyPort: c.proxyPort === 0 ? 0 : (Number(c.proxyPort) || 1055),
        } : null;
        if (this.cfg) this.unauthorized = false;
        return this.cfg;
    }

    push(state) {
        this.queue.push(state);
        while (this.queue.length > MAX_QUEUE) this.queue.shift();
        try { writeJson(this.qFile, this.queue); } catch (e) { this.log.warn('queue write: ' + e.message); }
    }

    status() {
        return {
            waiting: this.queue.length, lastOk: this.lastOk, lastError: this.lastError,
            lastLogOk: this.lastLogOk, lastLogError: this.lastLogError, logBusy: this.logBusy,
            configured: !!this.cfg, unauthorized: this.unauthorized,
            txBytes: this.txBytes, rxBytes: this.rxBytes,
            via: this.cfg ? (this.cfg.proxyPort ? 'Tailscale' : 'direct') : null,
        };
    }

    /** Trimite ce e în coadă, dacă e momentul. force = ignoră pauza de reîncercare. */
    flush(force) {
        if (this.busy && Date.now() - this.busySince > 25000) {
            this.busy = false;
            this.busySince = 0;
            this.lastError = 'send watchdog reset';
        }
        if (this.busy || !this.queue.length) return;
        if (!this.cfg && !this.reloadConfig()) { this.lastError = 'not configured'; return; }
        if (!force && Date.now() < this.nextTry) return;
        this.busy = true;
        this.busySince = Date.now();
        const batch = this.queue.slice(0, BATCH);
        const prevFails = this.fails;
        const prevHttpErrors = this.httpErrors;
        this.post(batch, (err, code, resp) => {
            this.busy = false;
            this.busySince = 0;
            if (!err && code === 200) {
                this.queue.splice(0, batch.length);
                try { writeJson(this.qFile, this.queue); } catch (e) { this.log.warn('queue write: ' + e.message); }
                this.fails = 0; this.httpErrors = 0; this.nextTry = 0; this.unauthorized = false; this.lastOk = Date.now(); this.lastError = null;
                if (resp && resp.wantLogs && typeof this.onWantLogs === 'function') {
                    try { this.onWantLogs(Number(resp.logLines) || 500); } catch (e) { /* */ }
                } else if (typeof this.onFlushed === 'function') {
                    try { this.onFlushed(batch, prevFails, prevHttpErrors); } catch (e) { /* */ }
                }
                if (this.queue.length) setImmediate(() => this.flush(false));
                return;
            }
            if (code === 401) { this.unauthorized = true; this.nextTry = Date.now() + UNAUTH_RETRY_MS; this.lastError = 'token refused'; this.log.warn('portal refused the token'); return; }
            this.lastError = err ? err.message : 'HTTP ' + code;
            this.nextTry = Date.now() + BACKOFF_MS[Math.min(this.fails, BACKOFF_MS.length - 1)];
            this.fails++;
            if (!err && code >= 400) {
                this.httpErrors++;
                this.log.warn('state post failed: HTTP ' + code);
            } else if (this.fails === 10) {
                this.log.warn('state post failing repeatedly (' + this.fails + 'x: ' + this.lastError + ')');
            }
        });
    }

    post(batch, cb) {
        const c = this.cfg, body = Buffer.from(JSON.stringify(batch));
        this._httpPost(c.path, body, { 'Content-Type': 'application/json' }, 15000, cb);
    }

    /** Trimite un pachet de loguri comprimat gzip către /api/car/logs (timeout scurt 10s). */
    postLogs(payload, cb) {
        if (this.logBusy) return cb && cb(new Error('logs busy'));
        if (!this.cfg && !this.reloadConfig()) return cb && cb(new Error('not configured'));
        if (this.unauthorized) return cb && cb(new Error('token refused'));
        this.logBusy = true;
        let body;
        const headers = { 'Content-Type': 'application/json' };
        try {
            const raw = Buffer.from(JSON.stringify(payload), 'utf8');
            body = zlib.gzipSync(raw);
            headers['Content-Encoding'] = 'gzip';
        } catch (e) {
            this.logBusy = false;
            return cb && cb(e);
        }
        this._httpPost(this.cfg.logsPath, body, headers, 10000, (err, code, resp) => {
            this.logBusy = false;
            if (!err && code === 200) {
                this.lastLogOk = Date.now();
                this.lastLogError = null;
            } else {
                this.lastLogError = err ? err.message : 'HTTP ' + code;
            }
            if (cb) cb(err, code, resp);
        });
    }

    _httpPost(reqPath, body, extraHeaders, timeoutMs, cb) {
        const c = this.cfg;
        let finished = false;
        let req = null;
        let guard = null;
        const end = (err, code, resp) => {
            if (finished) return;
            finished = true;
            if (guard) { clearTimeout(guard); guard = null; }
            cb(err, code, resp);
        };
        guard = setTimeout(() => {
            if (req) { try { req.destroy(); } catch (e) { /* */ } }
            end(new Error('HTTP timeout'));
        }, timeoutMs + 2000);
        if (guard.unref) guard.unref();
        const headers = Object.assign({}, extraHeaders, {
            'Content-Length': body.length,
            Authorization: 'Bearer ' + c.token,
        });
        const opts = { host: c.host, port: c.port, path: reqPath, method: 'POST', timeout: timeoutMs, headers };
        const go = (sock) => {
            if (finished) { if (sock) try { sock.destroy(); } catch (e) { /* */ } return; }
            if (sock) opts.createConnection = () => sock;
            req = http.request(opts, (res) => {
                const chunks = [];
                let total = 0;
                res.on('data', (d) => {
                    this.rxBytes += d.length;
                    if (total < 4096) { chunks.push(d); total += d.length; }
                });
                res.on('end', () => {
                    let parsed = null;
                    if (chunks.length) {
                        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { /* */ }
                    }
                    end(null, res.statusCode, parsed);
                });
            });
            req.on('timeout', () => { try { req.abort(); } catch (e) { /* */ } end(new Error('HTTP timeout')); });
            req.on('error', (e) => end(e));
            req.on('close', () => end(new Error('connection closed')));
            this.txBytes += body.length;
            req.end(body);
        };
        if (!c.proxyPort) return go(null);
        socksConnect(c.proxyHost, c.proxyPort, c.host, c.port, Math.min(timeoutMs, 10000), (e, sock) => (e ? end(e) : go(sock)));
    }
}

module.exports = { Sender, socksConnect };
