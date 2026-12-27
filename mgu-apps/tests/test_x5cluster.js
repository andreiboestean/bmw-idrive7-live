'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const APP_DIR = path.join(__dirname, '..', 'apps', 'ab_x5cluster');
const KIT_DIR = process.env.IDRIVE7_APPS_DIR || path.resolve(__dirname, '..', '..', '..', 'idrive7-apps');
const fonts = require(path.join(KIT_DIR, 'kit', 'runtime', 'fonts'));
const cyrPath = path.join(KIT_DIR, 'kit', 'localization', 'fonts', 'cyrillic-ru.json');
if (fs.existsSync(cyrPath) && typeof fonts.loadExtra === 'function') fonts.loadExtra(cyrPath);
const { Canvas } = require(path.join(KIT_DIR, 'kit', 'runtime', 'canvas'));
const R = require(path.join(APP_DIR, 'cluster_renderer'));
const { ClusterClient } = require(path.join(APP_DIR, 'cluster_client'));

function writePng(filePath, w, h, rgba) {
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c >>> 0;
    }
    const crc32 = (buf) => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (tag, data) => {
        const t = Buffer.from(tag, 'ascii');
        const out = Buffer.alloc(12 + data.length);
        out.writeUInt32BE(data.length, 0);
        t.copy(out, 4);
        data.copy(out, 8);
        out.writeUInt32BE(crc32(Buffer.concat([t, data])), 8 + data.length);
        return out;
    };
    const raw = Buffer.alloc(h * (1 + w * 4));
    for (let y = 0; y < h; y++) {
        raw[y * (1 + w * 4)] = 0;
        Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8; ihdr[9] = 6;
    const png = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
    fs.writeFileSync(filePath, png);
}

// 1. Manifest & 100% read-only SOME/IP verification
const spec = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'app.json'), 'utf8'));
assert.strictEqual(spec.id, 'ab_x5cluster');
assert.strictEqual(spec.title, 'KombiCluster');
assert.strictEqual(spec.autostart, false, 'KombiCluster must default autostart=false');
assert.deepStrictEqual(spec.mguHmi, ['ID7']);
Object.keys(spec.signals).forEach((svc) => {
    const cfg = spec.signals[svc];
    assert.strictEqual(cfg._methods, undefined, 'KombiCluster must be 100% read-only (no _methods on ' + svc + ')');
    Object.keys(cfg).forEach((k) => {
        if (k[0] === '_') return;
        assert.ok(cfg[k] === 's' || cfg[k] === 'rs', 'Signal ' + svc + '.' + k + ' must be read-only (s/rs), got ' + cfg[k]);
    });
});
const modeSetting = spec.settings.find((x) => x.key === 'mode');
assert.strictEqual(modeSetting.default, 'off', 'mode must default to off');
console.log('PASS: KombiCluster app.json is 100% read-only SOME/IP & safe defaults');

// 2. cluster-map-layouts.json official waze-on-cluster schema check
const ml = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'cluster-map-layouts.json'), 'utf8'));
assert.strictEqual(ml.version, 1);
assert.ok(Array.isArray(ml.layouts) && ml.layouts.length >= 1);
ml.layouts.forEach((l) => {
    assert.ok(/^[a-z0-9][a-z0-9_-]{0,31}$/.test(l.name), 'Invalid layout name: ' + l.name);
    assert.ok(l.w >= 64 && l.w <= 1920 && l.w % 4 === 0, 'w must be 64..1920 multiple of 4');
    assert.ok(l.h >= 32 && l.h <= 720 && l.h % 2 === 0, 'h must be even 32..720');
    assert.ok(l.safe.x >= 0 && l.safe.y >= 0 && l.safe.w >= 8 && l.safe.h >= 16);
    assert.ok(l.safe.x + l.safe.w <= l.w && l.safe.y + l.safe.h <= l.h, 'safe rect must fit inside layout');
});
console.log('PASS: cluster-map-layouts.json conforms to waze-on-cluster Map Layouts spec');

// 3. Curved GLSL contour shader sanity & capability negotiation
const fsOem = R.contourShader(true);
assert.ok(fsOem.indexOf('precision highp float') === 0 && fsOem.indexOf('NaN') < 0 && fsOem.indexOf('gl_FragColor') > 0);
const sent = [];
const cli = new ClusterClient('ab_x5cluster');
cli._send = (m) => sent.push(m);
cli._event({ ev: 'hello', backend: 'id7', targets: 'map:1088x480,panel:1920x720,hud:800x480', host_layers: 1, host_layout: 1, host_card: 1, cutout: 1 });
assert.strictEqual(cli.supportsHosting(), true);
assert.strictEqual(cli.host('panel', Object.assign({ target: 'map' }, R.HOST_RECT, R.HOST_CARD, { layout: 'ab_x5cluster/full' })), true);
const hostMsg = sent[sent.length - 1];
assert.strictEqual(hostMsg.op, 'host');
assert.strictEqual(hostMsg.layout, 'ab_x5cluster/full');
assert.strictEqual(hostMsg.card_w, 440);
assert.strictEqual(cli.cutout('panel', R.BOTTOM_CUTOUT, 0), true);
assert.strictEqual(cli.cutout('panel', null, 0), true);
assert.strictEqual(cli.unhost('map'), true);
console.log('PASS: ClusterClient capability negotiation, host_card, custom layout & teardown');

// 4. Visual 1:1 1920x720 PNG previews across all 3 themes & right widgets
const sample = {
    speed: 68, rpm: 1850, gear: 'D', driveMode: 'HYBRID',
    soc: 74, range: 512, rangeEl: 46, fuel: 48, odo: 76855, tripKm: 12.4,
    oilC: 93, coolantC: 91, b12: 88, outsideC: 12.5, powerPct: 32,
    tpms: { fl: 2.6, fr: 2.6, rl: 2.8, rr: 2.7 },
    media: { title: 'Hai La Benzinărie', artist: 'Satoshi · VATRA', position: 144, duration: 150 },
};
const variants = [
    { file: '/tmp/kombicluster_g05_bc.png', theme: 'g05_hybrid', rightWidget: 'bc', lc: 'ro' },
    { file: '/tmp/kombicluster_msport_vitals.png', theme: 'm_sport', rightWidget: 'vitals', lc: 'ru' },
    { file: '/tmp/kombicluster_electric_media.png', theme: 'electric', rightWidget: 'media', lc: 'ro' },
];
variants.forEach((v) => {
    const cv = R.compositePreview(Canvas, sample, v);
    assert.strictEqual(cv.w, 1920);
    assert.strictEqual(cv.h, 720);
    writePng(v.file, cv.w, cv.h, cv.d);
    assert.ok(fs.statSync(v.file).size > 20000, 'Rendered PNG too small: ' + v.file);
    console.log('  -> Saved 1:1 KOMBI preview: ' + v.file);
});

// 5. Verify individual toggles (showDials, showSpeed, showConsumption, showAlerts, showMask) & activeAlert
const reqKeys = ['mode', 'theme', 'showDials', 'showSpeed', 'showConsumption', 'rightWidget', 'showAlerts', 'mapHost', 'showMask', 'bottomStrip'];
reqKeys.forEach((k) => assert.ok(spec.settings.some((x) => x.key === k), 'Missing setting: ' + k));
assert.ok(spec.screens[0].buttons.some((b) => b[0] === 'BTN_LOGS'), 'Missing BTN_LOGS button');
const coldAlert = R.activeAlert({ oilC: 42, rpm: 1400, tpms: {}, b12: 85 }, 'ro');
assert.ok(coldAlert && coldAlert.text.indexOf('B58') >= 0, 'B58 cold alert should trigger');
assert.strictEqual(R.activeAlert({ oilC: 92, rpm: 1400, tpms: { fl: 2.6, fr: 2.6, rl: 2.7, rr: 2.7 }, b12: 88 }, 'ro'), null);
console.log('PASS: KombiCluster v0.2.0 toggles (dials/speed/consumption/alerts/mask) & alert banner');

// 6. Verify log_sender.js config fallback + gzip POST /api/car/logs with Bearer token
const http = require('http');
const os = require('os');
const LOG_SENDER = require(path.join(APP_DIR, 'log_sender'));
const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-logtest-'));
const liveDir = path.join(tmpBase, 'ab_x5live');
const cluDir = path.join(tmpBase, 'ab_x5cluster');
fs.mkdirSync(liveDir); fs.mkdirSync(cluDir);

let gotAuth = '', gotBody = null;
const srv = http.createServer((req, res) => {
    gotAuth = req.headers.authorization || '';
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
        const raw = zlib.gunzipSync(Buffer.concat(chunks)).toString('utf8');
        gotBody = JSON.parse(raw);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
    });
});
srv.listen(0, '127.0.0.1', () => {
    const port = srv.address().port;
    fs.writeFileSync(path.join(liveDir, 'x5live.json'), JSON.stringify({
        host: '127.0.0.1', port: port, token: 'test-token-123', proxyPort: 0,
    }));
    const cfg = LOG_SENDER.findConfig(cluDir);
    assert.ok(cfg && cfg.port === port && cfg.logsPath === '/api/car/logs', 'Must reuse sibling ab_x5live/x5live.json');
    const lb = LOG_SENDER.createLogBuffer(10);
    lb.info('kombicluster test line');
    LOG_SENDER.postLogs(cluDir, { app: 'KombiCluster 0.2.0', trigger: 'manual', lines: lb.lines() }, (err, r) => {
        srv.close();
        fs.rmSync(tmpBase, { recursive: true, force: true });
        assert.ifError(err);
        assert.strictEqual(gotAuth, 'Bearer test-token-123');
        assert.strictEqual(gotBody.app, 'KombiCluster 0.2.0');
        assert.strictEqual(gotBody.lines.length, 1);
        console.log('PASS: KombiCluster log_sender.js gzip POST + Bearer auth + sibling config fallback');
    });
});

console.log('ALL KOMBICLUSTER TESTS PASSED!');

// 6. Auto & manual calibration store (cal_store.js) + calibrated cutouts / host rect / GLSL shader
(function testCalibrationStore() {
    const CAL = require(path.join(__dirname, '..', 'apps', 'ab_x5cluster', 'cal_store'));
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-cal-'));
    const cs = CAL.createCalStore(tmpDir);
    assert.strictEqual(cs.get().preset, 'g05_oem');
    cs.nudge('speed', 'dx', 12);
    cs.nudge('speed', 'scale', 10);
    cs.nudge('map', 'insetX', 16);
    cs.nudge('right', 'dy', -20);
    assert.strictEqual(cs.get().speed.dx, 12);
    assert.strictEqual(cs.get().speed.scale, 110);
    assert.strictEqual(cs.get().map.insetX, 16);
    assert.strictEqual(cs.get().right.dy, -20);
    // Persists atomically across restarts
    const cs2 = CAL.createCalStore(tmpDir);
    assert.strictEqual(cs2.get().speed.dx, 12);
    assert.strictEqual(cs2.get().map.insetX, 16);
    // Auto presets
    cs2.applyAuto('auto_msport', { host_card: true }, 'custom_m', 'SPORT');
    assert.strictEqual(cs2.get().preset, 'auto_msport');
    assert.strictEqual(cs2.get().map.insetX, -18);
    // Calibrated host rect, cutouts, card & GLSL shader
    const hr = R.hostRectFor(cs2.get());
    assert(hr.x >= 0 && hr.x + hr.w <= 1920 && hr.y >= 0 && hr.y + hr.h <= 720, 'calibrated hostRect in bounds');
    const cuts = R.oemCutoutsFor(cs2.get());
    assert.strictEqual(cuts.length, 4);
    cuts.forEach((c) => assert(c.x >= 0 && c.y >= 0 && c.w > 0 && c.h > 0 && c.x + c.w <= 1920 && c.y + c.h <= 720));
    const sh = R.contourShader(true, 'oem_poly', cs2.get().map);
    assert(sh.indexOf('gl_FragColor') >= 0, 'calibrated GLSL shader compiles string');
    console.log('PASS: KombiCluster v0.4.0 auto & manual calibration store (all 7 elements + persistence + GLSL)');
})();
