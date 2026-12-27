'use strict';
/**
 * Unit & integration test suite + visual preview generator for ab_x5radar.
 * Run with: IDRIVE7_APPS_DIR=/path/to/idrive7-apps node mgu-apps/tests/test_x5radar.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const zlib = require('zlib');
const Module = require('module');

const APP_DIR = path.join(__dirname, '..', 'apps', 'ab_x5radar');
const KIT_RT = process.env.KIT_RT || path.join(process.env.IDRIVE7_APPS_DIR || path.resolve(__dirname, '..', '..', '..', 'idrive7-apps'), 'kit', 'runtime');
const ARTIFACT_DIR = os.tmpdir();

// Resolve ./kit/* to upstream kit/runtime/* (exactly as build.py packages it)
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, isMain, opts) {
    if (req.indexOf('./kit/') === 0) {
        return origResolve.call(this, path.join(KIT_RT, req.slice(6)), parent, isMain, opts);
    }
    return origResolve.call(this, req, parent, isMain, opts);
};

const { Canvas } = require(path.join(KIT_RT, 'canvas'));
const { CameraDetector, haversineM } = require(path.join(APP_DIR, 'detector'));
const { RadarSync } = require(path.join(APP_DIR, 'sync'));
const { drawHudCanvas, drawPanelCanvas, HUD_W, HUD_H, PANEL_W, PANEL_H } = require(path.join(APP_DIR, 'overlay'));
const SEED = require(path.join(APP_DIR, 'cameras_seed'));

function offsetLatLon(lat, lon, distM, bearingDeg) {
    const R = 6371000;
    const brg = bearingDeg * Math.PI / 180;
    const dLat = (distM * Math.cos(brg)) / R;
    const dLon = (distM * Math.sin(brg)) / (R * Math.cos(lat * Math.PI / 180));
    return {
        lat: lat + dLat * 180 / Math.PI,
        lon: lon + dLon * 180 / Math.PI,
    };
}

let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log('PASS:', name);
}

// ---------- 1. DETECTOR TESTS ----------
test('Seed database loads 1137 polygon-verified MD/RO/BG/GR cameras', () => {
    assert.strictEqual(SEED.cameras.length, 1137);
    assert.strictEqual(SEED.cameras.filter((c) => c.reg === 'MD').length, 540);
    assert.strictEqual(SEED.cameras.filter((c) => c.reg === 'RO').length, 245);
    assert.strictEqual(SEED.cameras.filter((c) => c.reg === 'BG').length, 77);
    assert.strictEqual(SEED.cameras.filter((c) => c.reg === 'GR').length, 275);
});

const chisinauOneWay = SEED.cameras.find(
    (c) => c.reg === 'MD' && c.fam === 'f' && c.dt === 1 && c.hdg !== null && c.lim >= 50 && c.lat > 46.98 && c.lat < 47.06
);
assert(chisinauOneWay, 'Expected a fixed one-way camera in Chisinau');

test('Approaching real Chisinau dt=1 camera triggers alert', () => {
    const det = new CameraDetector(SEED.cameras);
    const backBrg = (chisinauOneWay.hdg + 180) % 360;
    const car = offsetLatLon(chisinauOneWay.lat, chisinauOneWay.lon, 250, backBrg);
    const res = det.evaluate(
        { lat: car.lat, lon: car.lon, headingDeg: chisinauOneWay.hdg, speedKmh: chisinauOneWay.lim },
        { warnDist: 'auto', overspeedMargin: 10, includeMobile: true, onlyOverspeed: false }
    );
    assert(res.active, 'Expected active alert');
    assert.strictEqual(res.active.cam.id, chisinauOneWay.id);
    assert(Math.abs(res.active.dist - 250) < 20, 'Distance should be ~250 m, got ' + res.active.dist);
    assert.strictEqual(res.active.overspeed, false);
});

test('Opposite direction on dt=1 camera is rejected', () => {
    const det = new CameraDetector([chisinauOneWay]);
    const oppHdg = (chisinauOneWay.hdg + 180) % 360;
    // Place car 250 m ahead of camera driving opposite direction towards it
    const car = offsetLatLon(chisinauOneWay.lat, chisinauOneWay.lon, 250, chisinauOneWay.hdg);
    const res = det.evaluate(
        { lat: car.lat, lon: car.lon, headingDeg: oppHdg, speedKmh: 60 },
        { warnDist: 'auto', overspeedMargin: 10 }
    );
    assert.strictEqual(res.active, null);
});

test('Parallel side street (75 m lateral offset) is rejected', () => {
    const det = new CameraDetector([chisinauOneWay]);
    const backBrg = (chisinauOneWay.hdg + 180) % 360;
    const perpBrg = (chisinauOneWay.hdg + 90) % 360;
    const onRoad = offsetLatLon(chisinauOneWay.lat, chisinauOneWay.lon, 220, backBrg);
    const sideStreet = offsetLatLon(onRoad.lat, onRoad.lon, 75, perpBrg);
    const res = det.evaluate(
        { lat: sideStreet.lat, lon: sideStreet.lon, headingDeg: chisinauOneWay.hdg, speedKmh: 55 },
        { warnDist: 'auto', overspeedMargin: 10 }
    );
    assert.strictEqual(res.active, null);
});

test('Overspeed detection and onlyOverspeed filter work accurately', () => {
    const det = new CameraDetector([chisinauOneWay]);
    const backBrg = (chisinauOneWay.hdg + 180) % 360;
    const car = offsetLatLon(chisinauOneWay.lat, chisinauOneWay.lon, 200, backBrg);

    const calm = det.evaluate(
        { lat: car.lat, lon: car.lon, headingDeg: chisinauOneWay.hdg, speedKmh: chisinauOneWay.lim + 5 },
        { warnDist: 'auto', overspeedMargin: 10, onlyOverspeed: true }
    );
    assert.strictEqual(calm.active, null);

    const fast = det.evaluate(
        { lat: car.lat, lon: car.lon, headingDeg: chisinauOneWay.hdg, speedKmh: chisinauOneWay.lim + 14 },
        { warnDist: 'auto', overspeedMargin: 10, onlyOverspeed: true }
    );
    assert(fast.active, 'Expected overspeed alert');
    assert.strictEqual(fast.active.overspeed, true);
    assert.strictEqual(fast.active.overBy, 14);
});

test('Auto warning distance scales with speed & mobile toggle works', () => {
    const det = new CameraDetector([
        { id: 'mob-1', lat: 47.02, lon: 28.83, lim: 50, fam: 'm', t: 'Post mobil viteză', hdg: 0, dt: 1, rear: 0, reg: 'MD' },
    ]);
    assert.strictEqual(det.warnDistance(40, 'auto'), 350);
    assert.strictEqual(det.warnDistance(75, 'auto'), 600);
    assert.strictEqual(det.warnDistance(110, 'auto'), 800);
    assert.strictEqual(det.warnDistance(110, '300'), 300);

    const car = offsetLatLon(47.02, 28.83, 250, 180);
    const hidden = det.evaluate({ lat: car.lat, lon: car.lon, headingDeg: 0, speedKmh: 60 }, { includeMobile: false });
    assert.strictEqual(hidden.active, null);
    const shown = det.evaluate({ lat: car.lat, lon: car.lon, headingDeg: 0, speedKmh: 60 }, { includeMobile: true });
    assert(shown.active && shown.active.cam.shortT === 'RADAR MOBIL');
});

test('Rear-facing camera holds for 100 m after passing then clears', () => {
    const cam = { id: 'rear-1', lat: 47.02, lon: 28.83, lim: 60, fam: 'f', t: 'Cameră viteză', hdg: 0, dt: 1, rear: 1, reg: 'MD' };
    const det = new CameraDetector([cam]);
    const before = offsetLatLon(cam.lat, cam.lon, 150, 180);
    const r1 = det.evaluate({ lat: before.lat, lon: before.lon, headingDeg: 0, speedKmh: 65 });
    assert(r1.active && !r1.active.rearHold);

    const after60 = offsetLatLon(cam.lat, cam.lon, 60, 0);
    const r2 = det.evaluate({ lat: after60.lat, lon: after60.lon, headingDeg: 0, speedKmh: 65 });
    assert(r2.active && r2.active.rearHold === true);

    const after140 = offsetLatLon(cam.lat, cam.lon, 140, 0);
    const r3 = det.evaluate({ lat: after140.lat, lon: after140.lon, headingDeg: 0, speedKmh: 65 });
    assert.strictEqual(r3.active, null);
});

// ---------- 2. VISUAL HUD & KOMBI RENDERING TESTS ----------
test('HUD and KOMBI canvases render crisp non-empty RGBA frames + preview sheet', () => {
    const hudNorm = new Canvas(HUD_W, HUD_H);
    const hudOver = new Canvas(HUD_W, HUD_H);
    const panNorm = new Canvas(PANEL_W, PANEL_H);
    const panOver = new Canvas(PANEL_W, PANEL_H);

    const normalAlert = {
        cam: { id: 'c1', shortT: 'RADAR FIX', fam: 'f', rear: false },
        dist: 340, maxDist: 500, limit: 50, speed: 52, overBy: 2, overspeed: false, rearHold: false,
    };
    const overAlert = {
        cam: { id: 'c2', shortT: 'RADAR MOBIL', fam: 'm', rear: false },
        dist: 140, maxDist: 500, limit: 60, speed: 78, overBy: 18, overspeed: true, rearHold: false,
    };

    drawHudCanvas(hudNorm, normalAlert, false);
    drawHudCanvas(hudOver, overAlert, true);
    drawPanelCanvas(panNorm, normalAlert, false);
    drawPanelCanvas(panOver, overAlert, true);

    // Verify pixels are actually drawn and HUD background stays transparent (corner pixel alpha=0)
    assert.strictEqual(hudNorm.d[3], 0, 'HUD corner should stay transparent');
    const nonZero = (cv) => { let n = 0; for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i] > 0) n++; return n; };
    assert(nonZero(hudNorm) > 3000, 'HUD normal has too few visible pixels');
    assert(nonZero(hudOver) > 15000, 'HUD overspeed has too few visible pixels');
    assert(nonZero(panNorm) > 25000, 'KOMBI normal has too few visible pixels');
    assert(nonZero(panOver) > 25000, 'KOMBI overspeed has too few visible pixels');

    // Compose a 2x2 visual preview sheet + tile icon on dark asphalt/cockpit backdrop
    const sheet = new Canvas(840, 420);
    sheet.clear('#090D14');
    sheet.text('X5 RADAR — HUD & KOMBI PREVIEW', 28, 36, 22, '#FFFFFF', { font: 'bold', literal: true });
    sheet.text('HUD (Transparent Windshield) — Normal', 28, 72, 16, '#8FA0B8', { literal: true });
    sheet.blit(hudNorm, 28, 84);
    sheet.text('HUD — Overspeed (+18 km/h Pulse)', 420, 72, 16, '#FF6961', { literal: true });
    sheet.blit(hudOver, 420, 84);
    sheet.text('KOMBI Cluster — Normal', 28, 228, 16, '#8FA0B8', { literal: true });
    sheet.blit(panNorm, 28, 240);
    sheet.text('KOMBI Cluster — Overspeed', 420, 228, 16, '#FF6961', { literal: true });
    sheet.blit(panOver, 420, 240);

    const outPath = path.join(ARTIFACT_DIR, 'x5_radar_hud_kombi_preview.png');
    fs.writeFileSync(outPath, sheet.png());
    console.log('  -> Saved visual preview:', outPath);
});

// ---------- 3. TAILSCALE SOCKS5 + GZIP + 304 + POST SYNC TEST ----------
function runSyncTests(done) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x5radar-test-'));
    const TOKEN = 'test-secret-token-123';
    const ETAG = '"radar-v1-abc"';
    let postedCam = null;

    // Minimal HTTP server mimicking /api/car/radar
    const httpSrv = http.createServer((req, res) => {
        if (req.headers.authorization !== 'Bearer ' + TOKEN) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Unauthorized' }));
        }
        if (req.method === 'GET' && req.url === '/api/car/radar') {
            if (req.headers['if-none-match'] === ETAG) {
                res.writeHead(304, { ETag: ETAG });
                return res.end();
            }
            const payload = JSON.stringify({
                updatedAt: '2026-12-05T12:00:00Z',
                count: 2,
                cameras: [
                    { id: 'sync-1', lat: 47.01, lon: 28.85, lim: 50, fam: 'f', t: 'Cameră viteză', hdg: 90, dt: 1, rear: 0, reg: 'MD' },
                    { id: 'sync-2', lat: 47.02, lon: 28.86, lim: 60, fam: 'm', t: 'Post mobil', hdg: null, dt: 0, rear: 0, reg: 'MD' },
                ],
            });
            const gz = zlib.gzipSync(Buffer.from(payload, 'utf8'));
            res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', ETag: ETAG });
            return res.end(gz);
        }
        if (req.method === 'POST' && req.url === '/api/car/radar') {
            const chunks = [];
            req.on('data', (d) => chunks.push(d));
            req.on('end', () => {
                postedCam = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true, id: 'custom-999' }));
            });
            return;
        }
        res.writeHead(404);
        res.end();
    });

    // Minimal SOCKS5 proxy server mimicking Tailscale 127.0.0.2:1055
    const socksSrv = net.createServer((client) => {
        let step = 0, buf = Buffer.alloc(0);
        client.on('data', (d) => {
            if (step === 2) return;
            buf = Buffer.concat([buf, d]);
            if (step === 0 && buf.length >= 3) {
                buf = buf.slice(3);
                step = 1;
                client.write(Buffer.from([5, 0]));
            }
            if (step === 1 && buf.length >= 10 && buf[3] === 1) {
                const ip = [buf[4], buf[5], buf[6], buf[7]].join('.');
                const port = buf.readUInt16BE(8);
                const rest = buf.slice(10);
                step = 2;
                const up = net.connect(port, ip, () => {
                    client.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
                    if (rest.length) up.write(rest);
                    client.pipe(up);
                    up.pipe(client);
                });
                up.on('error', () => client.destroy());
            }
        });
    });

    httpSrv.listen(0, '127.0.0.1', () => {
        const httpPort = httpSrv.address().port;
        socksSrv.listen(0, '127.0.0.1', () => {
            const socksPort = socksSrv.address().port;
            fs.writeFileSync(path.join(tmpDir, 'x5radar.json'), JSON.stringify({
                host: '127.0.0.1',
                port: httpPort,
                token: TOKEN,
                proxyHost: '127.0.0.1',
                proxyPort: socksPort,
            }));

            const sync = new RadarSync(tmpDir, SEED, { info() {}, warn() {} });
            const localSeed = sync.loadLocal();
            assert.strictEqual(localSeed.length, 1137);
            assert.strictEqual(sync.source, 'seed');

            // 1st sync: gzipped 200
            sync.sync((err, res) => {
                assert.ifError(err);
                assert.strictEqual(res.unchanged, false);
                assert.strictEqual(res.cameras.length, 2);
                assert.strictEqual(sync.source, 'synced');
                assert.strictEqual(sync.etag, ETAG);

                // Reload from disk -> uses synced cameras-live.json
                const sync2 = new RadarSync(tmpDir, SEED, { info() {}, warn() {} });
                const reloaded = sync2.loadLocal();
                assert.strictEqual(reloaded.length, 2);
                assert.strictEqual(sync2.source, 'synced');

                // 2nd sync: 304 Not Modified
                sync2.sync((err2, res2) => {
                    assert.ifError(err2);
                    assert.strictEqual(res2.unchanged, true);

                    // POST custom camera
                    sync2.addCamera({ lat: 47.024, lon: 28.832, limit: 50, heading: 120 }, (err3, res3) => {
                        assert.ifError(err3);
                        assert.strictEqual(res3.ok, true);
                        assert.strictEqual(postedCam.limit, 50);

                        // Bad token -> 401
                        sync2.cfg.token = 'wrong';
                        sync2.etag = null;
                        sync2.sync((err4) => {
                            assert(err4 && /401/.test(err4.message));
                            passed++;
                            console.log('PASS: Tailscale SOCKS5 sync (gzip 200, ETag 304, atomic save, POST camera, 401)');
                            httpSrv.close();
                            socksSrv.close();
                            fs.rmSync(tmpDir, { recursive: true, force: true });
                            done();
                        });
                    });
                });
            });
        });
    });
}

runSyncTests(() => {
    console.log('\nALL ' + passed + ' TEST SUITES PASSED!');
});
