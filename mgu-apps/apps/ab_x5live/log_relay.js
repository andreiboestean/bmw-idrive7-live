'use strict';
/**
 * log_relay.js - takes KombiCluster's logs on 127.0.0.1 and sends them with BMW Live's own Sender.
 * Every app runs as its own user, so KombiCluster cannot read x5live.json; the portal token stays here.
 * Loopback only, one route, size and rate limits, only known fields are passed on. Follows Live's log upload settings.
 */
const http = require('http');

const PORT = 18471, ROUTE = '/kombicluster/logs';
const MAX_BODY = 1024 * 1024, MAX_LINES = 1500, MAX_LINE = 600, MAX_PER_MIN = 6;

/** Rebuilds the payload from known fields; null when it is not a KombiCluster log. */
function cleanPayload(p, token) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.lines) || !/^KombiCluster \d+\.\d+\.\d+$/.test(p.app)) return null;
    const mask = (s) => (token ? String(s).split(token).join('***') : String(s));
    const lines = p.lines.filter((l) => typeof l === 'string').slice(-MAX_LINES).map((l) => mask(l).slice(0, MAX_LINE));
    if (!lines.length) return null;
    const s = p.stats || {}, num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const out = {
        v: 1, at: String(p.at || '').slice(0, 30), app: p.app,
        trigger: ['manual', 'periodic', 'auto_error'].indexOf(p.trigger) >= 0 ? p.trigger : 'periodic',
        reason: mask(p.reason || '').slice(0, 140), stats: { upMin: num(s.upMin), rssMb: num(s.rssMb) }, lines: lines,
    };
    if (/^[a-zA-Z0-9_-]{6,64}$/.test(p.id)) out.id = p.id;
    return out;
}

/** opts: { sender, allowed(trigger), log, port } -> { close(), server } */
function startLogRelay(opts) {
    let stamps = [], lastNote = '';
    const note = (m, warn) => { if (m !== lastNote) { lastNote = m; opts.log[warn ? 'warn' : 'info']('x5live: ' + m); } };
    const server = http.createServer((req, res) => {
        const answer = (code, error) => {
            if (res.headersSent) return;
            res.writeHead(code, { 'Content-Type': 'application/json', Connection: 'close' });
            res.end(JSON.stringify(error ? { ok: false, error: error } : { ok: true }));
        };
        // A web page cannot send this content type to another origin without a preflight, which gets 404 here
        if (req.method !== 'POST' || req.url !== ROUTE || req.headers['content-type'] !== 'application/json') { req.resume(); return answer(404, 'not found'); }
        const now = Date.now();
        stamps = stamps.filter((t) => now - t < 60000);
        if (stamps.length >= MAX_PER_MIN) { req.resume(); return answer(429, 'rate limit'); }
        stamps.push(now);
        const chunks = [];
        let size = 0;
        req.on('data', (d) => {
            size += d.length;
            if (size > MAX_BODY) { chunks.length = 0; answer(413, 'too large'); } else chunks.push(d);
        });
        req.on('error', () => { /* the sender went away */ });
        req.on('end', () => {
            if (size > MAX_BODY) return;
            let p = null;
            try { p = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { /* */ }
            const cfg = opts.sender.cfg;
            p = cleanPayload(p, cfg && cfg.token);
            if (!p) return answer(400, 'bad payload');
            if (!opts.allowed(p.trigger)) return answer(403, 'log upload is off in BMW Live');
            opts.sender.postLogs(p, (err, code) => {
                if (!err && code === 200) { note('KombiCluster logs relayed'); return answer(200); }
                const m = err ? err.message : 'HTTP ' + code;
                note('KombiCluster log relay failed: ' + m);
                answer(502, m);
            });
        });
    });
    server.setTimeout(30000);
    server.on('error', (e) => note('log relay not available: ' + e.message, true));
    server.listen(opts.port == null ? PORT : opts.port, '127.0.0.1');
    if (server.unref) server.unref();
    return { server: server, close: () => { try { server.close(); } catch (e) { /* */ } } };
}

module.exports = { startLogRelay, cleanPayload, PORT, ROUTE };
