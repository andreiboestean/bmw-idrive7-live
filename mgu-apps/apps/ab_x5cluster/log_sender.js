'use strict';
/**
 * log_sender.js - Read-only config loader + gzip POST /api/car/logs over Tailscale SOCKS5 (Node.js v8).
 * Never stores secrets in code; reads x5live.json from own dataDir or sibling ab_x5live dataDir.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

function findConfig(dataDir) {
    const candidates = [];
    if (dataDir) {
        candidates.push(path.join(dataDir, 'x5live.json'));
        candidates.push(path.join(dataDir, '..', 'ab_x5live', 'x5live.json'));
    }
    candidates.push('/var/opt/mgu-custom-apps/data/ab_x5live/x5live.json');
    for (let i = 0; i < candidates.length; i++) {
        const c = readJson(candidates[i]);
        if (c && c.host && c.token) {
            const statePath = c.path || '/api/car/state';
            const logsPath = c.logsPath || statePath.replace(/\/state$/, '/logs');
            return {
                host: String(c.host),
                port: Number(c.port) || 3000,
                token: String(c.token),
                logsPath: logsPath === statePath ? '/api/car/logs' : logsPath,
                proxyHost: c.proxyHost || '127.0.0.2',
                proxyPort: c.proxyPort === 0 ? 0 : (Number(c.proxyPort) || 1055),
                source: candidates[i],
            };
        }
    }
    return null;
}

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

function createLogBuffer(maxLines) {
    const cap = maxLines || 300;
    const buf = [];
    const push = (lvl, msg) => {
        const clean = String(msg || '').replace(/[\r\n]+/g, ' ').slice(0, 560);
        const line = '[' + new Date().toISOString() + '] [' + lvl + '] ' + clean;
        buf.push(line);
        while (buf.length > cap) buf.shift();
        return line;
    };
    return {
        info: (m) => push('INFO', m),
        warn: (m) => push('WARN', m),
        error: (m) => push('ERROR', m),
        lines: () => buf.slice(),
        size: () => buf.length,
    };
}

function postLogs(dataDir, payload, cb) {
    const cfg = findConfig(dataDir);
    if (!cfg) return cb(new Error('no portal config (x5live.json)'));
    let body;
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.token,
    };
    try {
        body = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
        headers['Content-Encoding'] = 'gzip';
    } catch (e) {
        return cb(e);
    }
    headers['Content-Length'] = body.length;

    let done = false;
    const finish = (err, res) => { if (done) return; done = true; cb(err, res); };

    const sendReq = (sock) => {
        const opts = {
            host: cfg.host,
            port: cfg.port,
            path: cfg.logsPath,
            method: 'POST',
            headers: headers,
            timeout: 10000,
        };
        if (sock) opts.createConnection = () => sock;
        const req = http.request(opts, (res) => {
            let chunks = '';
            res.on('data', (d) => { if (chunks.length < 4096) chunks += d.toString('utf8'); });
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    let parsed = null;
                    try { parsed = JSON.parse(chunks); } catch (e) { /* */ }
                    finish(null, parsed || { ok: true, status: res.statusCode });
                } else {
                    finish(new Error('HTTP ' + res.statusCode));
                }
            });
        });
        req.setTimeout(10000, () => { req.destroy(); finish(new Error('upload timeout')); });
        req.on('error', (e) => finish(e));
        req.end(body);
    };

    if (cfg.proxyPort > 0) {
        socksConnect(cfg.proxyHost, cfg.proxyPort, cfg.host, cfg.port, 8000, (err, sock) => {
            if (err) return finish(err);
            sendReq(sock);
        });
    } else {
        sendReq(null);
    }
}

module.exports = { findConfig, createLogBuffer, postLogs };
