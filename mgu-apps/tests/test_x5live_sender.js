'use strict';
/**
 * Test pentru sender.js: coada fără internet, trimiterea printr-un proxy SOCKS5 (ca Tailscale-ul de pe
 * head unit), detectarea wantLogs:true și upload gzip către /api/car/logs.   node tests/test_x5live_sender.js
 */
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), http = require('http'), zlib = require('zlib');
const assert = require('assert');
const { Sender } = require('../apps/ab_x5live/sender');

const log = { info() {}, warn() {}, error() {} };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'x5live-'));
const got = [];
const gotLogs = [];
let portal = null;
let wantLogsFlag = false;

function startPortal(port, cb) {
    portal = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (d) => chunks.push(d));
        req.on('end', () => {
            if (req.headers.authorization !== 'Bearer t0k') { res.writeHead(401); return res.end(); }
            let buf = Buffer.concat(chunks);
            if (req.headers['content-encoding'] === 'gzip') buf = zlib.gunzipSync(buf);
            const parsed = JSON.parse(buf.toString('utf8'));
            if (req.url === '/api/car/logs') {
                gotLogs.push(parsed);
                wantLogsFlag = false;
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end('{"ok":true}');
            }
            parsed.forEach((s) => got.push(s.id));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, wantLogs: wantLogsFlag, logLines: 400 }));
        });
    }).listen(port, '127.0.0.1', cb);
}

/** Proxy SOCKS5 minimal (fără autentificare, doar CONNECT IPv4 / domeniu). */
function startSocks(port, cb) {
    let used = 0;
    const srv = net.createServer((c) => {
        c.once('data', () => {
            c.write(Buffer.from([5, 0]));
            c.once('data', (d) => {
                const host = d[3] === 1 ? Array.from(d.slice(4, 8)).join('.') : d.slice(5, 5 + d[4]).toString();
                const p = d.readUInt16BE(d.length - 2);
                const up = net.connect(p, host, () => {
                    used++;
                    c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0]));
                    c.pipe(up); up.pipe(c);
                });
                up.on('error', () => c.destroy());
            });
        });
    }).listen(port, '127.0.0.1', () => cb(srv, () => used));
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms) { const end = Date.now() + ms; while (!fn() && Date.now() < end) await wait(50); return fn(); }

(async () => {
    const PORTAL = 18099, SOCKS = 18055;
    fs.writeFileSync(path.join(dir, 'x5live.json'), JSON.stringify({ host: '127.0.0.1', port: PORTAL, token: 't0k', proxyHost: '127.0.0.1', proxyPort: SOCKS }));
    const socks = await new Promise((r) => startSocks(SOCKS, (srv, used) => r({ srv, used })));

    // 1. fără portal (fără internet): stările rămân în coadă și pe disc
    const s = new Sender(dir, log);
    ['a', 'b', 'c'].forEach((id) => s.push({ id, event: 'drive' }));
    s.flush(true);
    await until(() => !s.busy, 3000);
    assert.strictEqual(s.status().waiting, 3, 'queue kept while offline');
    assert.ok(s.status().lastError, 'error shown');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'queue.json'))).length, 3, 'queue on disk');

    // 2. după repornire (head unit adormit și trezit): coada se citește de pe disc
    const s2 = new Sender(dir, log);
    assert.strictEqual(s2.status().waiting, 3, 'queue survives a restart');

    // 3. portalul pornește: totul pleacă, prin proxy-ul SOCKS5, în ordine
    await new Promise((r) => startPortal(PORTAL, r));
    s2.flush(true);
    await until(() => s2.status().waiting === 0, 5000);
    assert.deepStrictEqual(got, ['a', 'b', 'c'], 'sent in order');
    assert.ok(socks.used() >= 1, 'went through the SOCKS5 proxy');
    assert.ok(s2.status().lastOk && !s2.status().lastError, 'status ok');

    // 4. wantLogs:true -> declanșează onWantLogs și postLogs trimite gzip spre /api/car/logs prin SOCKS5
    let requestedLines = 0;
    wantLogsFlag = true;
    s2.onWantLogs = (n) => {
        requestedLines = n;
        s2.postLogs({ v: 1, id: 'log-1', app: '0.2.2', trigger: 'remote_request', lines: ['line1', 'line2'] });
    };
    s2.push({ id: 'w1', event: 'park' });
    s2.flush(true);
    await until(() => gotLogs.length === 1 && !s2.logBusy, 5000);
    assert.strictEqual(requestedLines, 400, 'received logLines from portal');
    assert.strictEqual(gotLogs[0].trigger, 'remote_request', 'gzipped log received');
    assert.deepStrictEqual(gotLogs[0].lines, ['line1', 'line2'], 'log lines match');
    assert.ok(s2.status().lastLogOk && !s2.status().lastLogError, 'log status ok');

    // 5. token refuzat: pauză de 5 minute, apoi reîncearcă singur și își revine (portal mutat / repornit)
    fs.writeFileSync(path.join(dir, 'x5live.json'), JSON.stringify({ host: '127.0.0.1', port: PORTAL, token: 'wrong', proxyPort: 0 }));
    s2.reloadConfig(); s2.push({ id: 'd' }); s2.flush(true);
    await until(() => !s2.busy, 3000);
    assert.ok(s2.status().unauthorized, 'stops on 401');
    assert.strictEqual(s2.status().waiting, 1, 'state kept after 401');
    s2.flush(false); assert.ok(!s2.busy, 'no retry during the pause');
    s2.cfg.token = 't0k'; s2.nextTry = Date.now() - 1; s2.flush(false);
    await until(() => !s2.busy && !s2.status().waiting, 3000);
    assert.ok(!s2.status().unauthorized && !s2.status().lastError && !s2.status().waiting, 'automatic sending resumes after a refusal');

    console.log('test_sender: all 5 checks pass (incl. wantLogs + gzip /api/car/logs)');
    portal.close(); socks.srv.close();
    if (fs.rmSync) fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
