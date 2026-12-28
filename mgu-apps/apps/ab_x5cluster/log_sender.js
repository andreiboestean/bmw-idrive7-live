'use strict';
/**
 * log_sender.js - Read-only config loader + gzip POST /api/car/logs over Tailscale SOCKS5 (Node.js v8).
 * Without its own x5live.json (the normal case) it hands the log to BMW Live on loopback, which sends it.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const RELAY_PORT = 18471; // = PORT in ab_x5live/log_relay.js

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

/** Only the app's own data folder: every app runs as its own user and cannot read another app's folder. */
function findConfig(dataDir) {
    const candidates = dataDir ? [path.join(dataDir, 'x5live.json')] : [];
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

/** Last bytes of a file as text, from the first whole line; '' when it is missing. */
function readTail(file, maxBytes) {
    let fd = -1;
    try {
        fd = fs.openSync(file, 'r');
        const size = fs.fstatSync(fd).size, n = Math.min(size, maxBytes);
        const b = Buffer.alloc(n);
        fs.readSync(fd, b, 0, n, size - n);
        const t = b.toString('utf8');
        return n < size ? t.slice(t.indexOf('\n') + 1) : t;
    } catch (e) {
        return '';
    } finally {
        if (fd >= 0) { try { fs.closeSync(fd); } catch (e) { /* */ } }
    }
}

/** The kit's log on disk (<app>.log and .log.1), so runs before a restart are sent too; [] when there is none. */
function readDiskLog(dataDir, appId, maxLines) {
    if (!dataDir) return [];
    const base = path.join(dataDir, appId + '.log');
    const cap = maxLines || 1500;
    let text = readTail(base, 192 * 1024);
    if (text.split('\n').length < cap) text = readTail(base + '.1', 96 * 1024) + text;
    return text.split('\n').filter((l) => l).map((l) => {
        const m = /^(\d{4}-\S+Z) ([A-Z_]+) (.*)$/.exec(l);
        if (!m) return l.slice(0, 560);
        const sdk = m[2].indexOf('SDK_') === 0;
        return '[' + m[1] + '] [' + (sdk ? m[2].slice(4) : m[2]) + '] ' + (sdk ? 'sdk: ' : '') + m[3].slice(0, 560);
    }).slice(-cap);
}

/** Lines after the last one already sent; all of them when that one is gone (rotated). Works without a correct clock. */
function linesAfter(lines, lastSent) {
    const i = lastSent ? lines.lastIndexOf(lastSent) : -1;
    return i < 0 ? lines : lines.slice(i + 1);
}

/** Through BMW Live, which has the portal configuration (ab_x5live/log_relay.js, loopback only). */
function postViaLive(payload, cb, port) {
    let done = false;
    const finish = (err, res) => { if (done) return; done = true; cb(err, res); };
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const req = http.request({
        host: '127.0.0.1', port: port || RELAY_PORT, path: '/kombicluster/logs', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': body.length },
    }, (res) => {
        let t = '';
        res.on('data', (d) => { if (t.length < 2048) t += d.toString('utf8'); });
        res.on('end', () => {
            if (res.statusCode === 200) return finish(null, { ok: true });
            let m = '';
            try { m = JSON.parse(t).error; } catch (e) { /* */ }
            finish(new Error(String(m || 'HTTP ' + res.statusCode).slice(0, 80)));
        });
    });
    req.setTimeout(25000, () => { req.destroy(); finish(new Error('BMW Live timeout')); });
    req.on('error', (e) => {
        const err = new Error(e.code === 'ECONNREFUSED' ? 'BMW Live 0.4.41+ is not running' : e.message);
        if (e.code === 'ECONNREFUSED') err.code = 'NO_LIVE';
        finish(err);
    });
    req.end(body);
}

function postLogs(dataDir, payload, cb, relayPort) {
    const cfg = findConfig(dataDir);
    if (!cfg) return postViaLive(payload, cb, relayPort);
    let body;
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.token,
    };
    try {
        body = zlib.gzipSync(Buffer.from(JSON.stringify(payload).split(cfg.token).join('***'), 'utf8'));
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

module.exports = { findConfig, createLogBuffer, readDiskLog, linesAfter, postLogs };
