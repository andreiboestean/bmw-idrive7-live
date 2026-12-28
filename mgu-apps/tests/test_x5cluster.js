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

// 5. Verify individual toggles (showSpeed, showConsumption, showAlerts, showMask) & activeAlert
const reqKeys = ['mode', 'theme', 'showSpeed', 'showConsumption', 'rightWidget', 'showAlerts', 'mapHost', 'showMask', 'bottomStrip'];
reqKeys.forEach((k) => assert.ok(spec.settings.some((x) => x.key === k), 'Missing setting: ' + k));
assert.deepStrictEqual(spec.screens[0].buttons.map((b) => b[0]), ['BTN_SETTINGS'], 'the page has its own buttons, none twice');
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
    const conf = JSON.stringify({
        host: '127.0.0.1', port: port, token: 'test-token-123', proxyPort: 0,
    });
    // Another app's folder is not readable on the car: only the app's own copy counts
    fs.writeFileSync(path.join(liveDir, 'x5live.json'), conf);
    assert.strictEqual(LOG_SENDER.findConfig(cluDir), null);
    LOG_SENDER.postLogs(cluDir, { lines: [] }, (e) => assert.strictEqual(e && e.code, 'NO_LIVE'), 1);
    fs.writeFileSync(path.join(cluDir, 'x5live.json'), conf);
    fs.writeFileSync(path.join(cluDir, 'ab_x5cluster.log.1'), '2026-12-27T15:00:00.000Z WARN old run\n');
    fs.writeFileSync(path.join(cluDir, 'ab_x5cluster.log'), '2026-12-27T15:28:00.000Z INFO hi test-token-123\n2026-12-27T15:28:01.000Z SDK_ERROR x\n');
    const disk = LOG_SENDER.readDiskLog(cluDir, 'ab_x5cluster', 100);
    assert.deepStrictEqual(disk, ['[2026-12-27T15:00:00.000Z] [WARN] old run', '[2026-12-27T15:28:00.000Z] [INFO] hi test-token-123', '[2026-12-27T15:28:01.000Z] [ERROR] sdk: x']);
    const cfg = LOG_SENDER.findConfig(cluDir);
    assert.ok(cfg && cfg.port === port && cfg.logsPath === '/api/car/logs', 'Must read its own x5live.json');
    const lb = LOG_SENDER.createLogBuffer(10);
    lb.info('kombicluster test line');
    LOG_SENDER.postLogs(cluDir, { app: 'KombiCluster 0.2.0', trigger: 'manual', lines: lb.lines().concat(disk) }, (err, r) => {
        srv.close();
        fs.rmSync(tmpBase, { recursive: true, force: true });
        assert.ifError(err);
        assert.strictEqual(gotAuth, 'Bearer test-token-123');
        assert.strictEqual(gotBody.app, 'KombiCluster 0.2.0');
        assert.strictEqual(gotBody.lines.length, 4);
        assert.ok(JSON.stringify(gotBody).indexOf('test-token-123') < 0, 'token must never be in the log');
        console.log('PASS: KombiCluster log_sender.js gzip POST + Bearer auth + own config, disk log, token masked');
    });
});

assert.strictEqual(R.safeText('Don\u2019t \u201cstop\u201d \u2116 1 \u0218i'), 'Don\'t "stop" No. 1 Si');

// 7. The page: few buttons, big enough, inside the screen, none over another, every one does something
{
    const SC = require(path.join(APP_DIR, 'screen'));
    const { themeOf, THEMES } = R;
    const base = { mode: 'parked', dialStyle: 'oem_poly', theme: 'g05_hybrid', speedMode: 'on', showSpeed: false, showConsumption: true, rightWidget: 'bc', showAlerts: true, mapHost: true, showMask: true, bottomOem: true, autoLogs: true };
    const strs = Object.keys(SC.UI_STR.ro).sort().join();
    ['ru', 'en'].forEach((l) => assert.strictEqual(Object.keys(SC.UI_STR[l]).sort().join(), strs, l + ' texts complete'));
    const draw = (page, flags, lang, target) => {
        const cv = new Canvas(SC.W, SC.H), zones = [], calls = [];
        const a = {};
        ['go', 'set', 'widget', 'pick', 'step', 'nudge', 'resetEl', 'resetAll', 'sendLogs'].forEach((k) => { a[k] = function () { calls.push([k].concat([].slice.call(arguments))); }; });
        SC.drawPage(cv, { page: page, lang: lang, flags: flags, version: '0', themes: Object.keys(THEMES).map((id) => [id, themeOf(id).label]), accent: '#0A84FF', active: false, why: 'gear', speed: 0,
            cal: require(path.join(APP_DIR, 'cal_store')).defaultCal(), target: target, coarse: true, logSending: false, notice: { text: 'x', err: true } }, a, (x, y, w, h, key, act) => zones.push({ x, y, w, h, key, act }));
        zones.forEach((z, i) => {
            assert.ok(z.x >= 0 && z.y >= 0 && z.x + z.w <= SC.W && z.y + z.h <= SC.H, z.key + ' inside');
            assert.ok(z.w >= 100 && z.h >= 56, z.key + ' big enough');
            zones.forEach((q, j) => assert.ok(j <= i || z.x + z.w <= q.x || q.x + q.w <= z.x || z.y + z.h <= q.y || q.y + q.h <= z.y, z.key + ' over ' + q.key));
            const n = calls.length; z.act(); assert.strictEqual(calls.length, n + 1, z.key + ' acts');
        });
        if (process.env.KC_UI_OUT) writePng(path.join(process.env.KC_UI_OUT, [page, lang, flags.dialStyle, target].join('_') + '.png'), cv.w, cv.h, cv.d);
        return { zones, calls };
    };
    const custom = Object.assign({}, base, { dialStyle: 'custom_m', showSpeed: false });
    ['ro', 'ru', 'en'].forEach((l) => [base, custom].forEach((f) => {
        assert.strictEqual(draw('home', f, l, 'map').zones.length, 11);
        draw('settings', f, l, 'map');
        SC.adjustTargets(f).forEach((t) => draw('adjust', f, l, t[0]));
    }));
    assert.ok(!SC.adjustTargets(base).some((t) => t[0] === 'speed'), 'a hidden element is not offered');
    assert.ok(draw('home', base, 'ro', 'map').calls.some((c) => c[0] === 'widget' && c[1] === ''));
    const LIM = require(path.join(APP_DIR, 'cal_store')).LIMITS;
    Object.keys(LIM).forEach((t) => assert.deepStrictEqual(SC.ROWS[t].map((r) => r[0]).sort(), Object.keys(LIM[t]).sort(), t + ': every direction has a row'));
    console.log('PASS: KombiCluster page: home / settings / adjust, no overlaps, 3 languages');
}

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
    assert.strictEqual(cuts.length, 7);
    cuts.forEach((a, i) => cuts.forEach((b, j) => assert(i >= j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'windows must not overlap')));
    cuts.forEach((c) => assert(c.x >= 0 && c.y >= 0 && c.w > 0 && c.h > 0 && c.x + c.w <= 1920 && c.y + c.h <= 720));
    // Default places, checked against the car photo of 27 Dec 2026
    const def = CAL.createCalStore(null).get(), g = R.contourGeom(true, 'oem_poly', def.map, def);
    const shown = (x, y) => g.wins.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    [[238, 445], [262, 531], [316, 531], [1652, 300], [1674, 366], [400, 575], [1456, 580]].forEach((p) => assert(shown(p[0], p[1]), 'genuine label hidden at ' + p));
    g.wins.forEach((r) => { for (let x = r.x; x < r.x + r.w; x += 7) for (let y = r.y; y < r.y + r.h; y += 7) assert(R.contourVis(g, x, y) < 0.01, 'map under a window at ' + x + ',' + y); });
    const card = R.hostCardFor(def);
    assert(card.card_top >= 127 && R.contourVis(g, 960, card.card_top) > 0.99, 'turn card behind the camera or the mask');
    assert(R.RECT_ALERT.y >= card.card_top + 74 && R.RECT_ALERT.x + R.RECT_ALERT.w <= R.RECT_RIGHT_OV.x + 10, 'alert over another card');
    assert(R.contourVis(g, 955, 448) > 0.99, 'car arrow hidden');
    // Offsets saved by 0.4.0 (v1) do not move the new windows
    fs.writeFileSync(path.join(tmpDir, 'cal.json'), JSON.stringify({ v: 1, map: { insetX: 40 }, turn: { dy: 90 }, speed: { dx: 9 } }));
    const mig = CAL.createCalStore(tmpDir).get();
    assert.deepStrictEqual([mig.map.insetX, mig.turn.dy, mig.speed.dx], [0, 0, 9]);
    const DM = require(path.join(APP_DIR, 'drive_mode')).driveModeOf;
    assert.deepStrictEqual([{ actualValueModeDrivingExperience: 21 }, 'PHEV_ELECTRIC_INDIVIDUAL', 'PHEV_HYBRID_STANDARD', 4, 99, {}, null].map(DM),
        ['ELECTRIC INDIVIDUAL', 'ELECTRIC INDIVIDUAL', 'HYBRID', 'COMFORT', null, null, null]);
    const sh = R.contourShader(true, 'oem_poly', cs2.get().map, cs2.get());
    assert(sh.indexOf('gl_FragColor') >= 0, 'calibrated GLSL shader compiles string');
    console.log('PASS: KombiCluster auto & manual calibration store (all 7 elements + persistence + GLSL)');
})();

// 7. Permanent logs without own config: KombiCluster -> BMW Live relay (loopback) -> portal
(function testRelay() {
    const LIVE = path.join(__dirname, '..', 'apps', 'ab_x5live');
    const { startLogRelay, cleanPayload, PORT } = require(path.join(LIVE, 'log_relay'));
    assert.ok(fs.readFileSync(path.join(APP_DIR, 'log_sender.js'), 'utf8').indexOf('RELAY_PORT = ' + PORT + ';') > 0, 'same port in both apps');
    assert.deepStrictEqual(LOG_SENDER.linesAfter(['a', 'b', 'c'], 'b'), ['c']);
    assert.deepStrictEqual(LOG_SENDER.linesAfter(['a', 'b'], 'rotated away'), ['a', 'b']);
    assert.strictEqual(cleanPayload({ app: 'Other 1.0.0', lines: ['x'] }), null);
    const c = cleanPayload({ app: 'KombiCluster 0.4.2', trigger: 'evil', lines: ['has tok-secret', 5], extra: 1, id: '../x' }, 'tok-secret');
    assert.deepStrictEqual([c.trigger, c.lines, c.extra, c.id], ['periodic', ['has ***'], undefined, undefined]);
    const got = [];
    let allow = true, fail = false;
    const quiet = { info: () => {}, warn: () => {} };
    const relay = startLogRelay({ port: 0, log: quiet, allowed: () => allow, sender: { cfg: { token: 'tok-secret' }, postLogs: (p, cb) => { got.push(p); if (fail) cb(new Error('socks timeout')); else cb(null, 200, {}); } } });
    relay.server.on('listening', () => {
        const port = relay.server.address().port;
        assert.strictEqual(relay.server.address().address, '127.0.0.1');
        const pay = { app: 'KombiCluster 0.4.2', trigger: 'periodic', lines: ['one', 'two'] };
        const send = (p, cb) => LOG_SENDER.postLogs(null, p, cb, port);
        send(pay, (e1) => {
            assert.ifError(e1); assert.deepStrictEqual(got[0].lines, ['one', 'two']);
            fail = true;
            send(pay, (e2) => {
                assert.strictEqual(e2 && e2.message, 'socks timeout');
                allow = false;
                send(pay, (e3) => {
                    assert.ok(/off in BMW Live/.test(e3.message)); assert.strictEqual(got.length, 2);
                    http.get({ host: '127.0.0.1', port: port, path: '/' }, (res) => {
                        assert.strictEqual(res.statusCode, 404); res.resume(); relay.close();
                        console.log('PASS: KombiCluster permanent logs through the BMW Live relay');
                    });
                });
            });
        });
    });
})();

// 9. The BMW replica: windows, needles, data freshness, the layers it sends
(function testReplica() {
    const O = require(path.join(APP_DIR, 'oem_dials')), LY = require(path.join(APP_DIR, 'oem_layers')), KIT = require(path.join(APP_DIR, 'cluster_renderer'));
    const cuts = O.CUTOUTS;
    ['sport', 'hybrid'].forEach((look) => ['map', 'bmw'].forEach((view) => [false, true].forEach((al) => { const cuts = O.cutoutsFor(look, view, al);
    assert.strictEqual(cuts.length, 8);
    cuts.forEach((c, i) => {
        ['x', 'y', 'w', 'h'].forEach((k) => assert.strictEqual(c[k], Math.round(c[k])));
        assert.ok(c.x >= 0 && c.y >= 0 && c.w > 0 && c.h > 0 && c.x + c.w <= 1920 && c.y + c.h <= 720, 'window inside the panel');
        cuts.forEach((d, j) => assert.ok(j <= i || c.x + c.w <= d.x || d.x + d.w <= c.x || c.y + c.h <= d.y || d.y + d.h <= c.y, 'windows overlap'));
    }); })));
    assert.deepStrictEqual(O.cutoutsFor('hybrid', 'map', false), cuts);
    assert.ok(O.cutoutsFor('electric', 'bmw', true)[6].y >= KIT.RECT_ALERT.y + 24 + KIT.RECT_ALERT.h, 'our warning stands above the BMW view');
    const rd = (o) => O.readyOf(Object.assign({ rpm: 0, rpmAt: 1, speed: 0, gear: 'P' }, o));
    assert.deepStrictEqual([rd({}), rd({ ready: true }), rd({ gear: 'D' }), rd({ gear: 'D', speed: 4 }), rd({ ready: true, rpm: 900 }), rd({ ready: true, rpmAt: 0 })], [false, true, true, false, false, false], 'READY');
    const inside = (b, r) => b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
    for (let v = 0; v <= 260; v += 0.05) assert.ok(inside(O.needleBox(O.speedRay(v), O.NEEDLE.speed), LY.REGION.speed), 'speed needle ' + v);
    for (let v = -100; v <= 40; v += 0.05) assert.ok(inside(O.needleBox(O.powerRay(v), O.NEEDLE.power), LY.REGION.power), 'power needle ' + v);
    assert.strictEqual(LY.speedFresh({ speed: 80, speedAt: 1000 }, 3000), true);
    assert.strictEqual(LY.speedFresh({ speed: 80, speedAt: 1000 }, 4001), false, 'an old speed must not stay on the panel');
    assert.strictEqual(LY.speedFresh({ speed: 0, speedAt: 1000 }, 90000), true);
    assert.strictEqual(LY.speedFresh({ speed: 0, speedAt: 0 }, 1000), false, 'never received');
    assert.strictEqual(LY.powerNow({ powerPct: 40, powerAt: 1000 }, 3000), null);
    assert.strictEqual(O.plate(false).length, 1920 * 720 * 4); assert.strictEqual(O.plate(true).length, 1920 * 720 * 4);
    const P = KIT.RECT_RIGHT_OWN, px = O.plate(false), al = (x, y) => px[(y * 1920 + x) * 4 + 3];
    assert.ok(P.x >= 1180 && P.x + 318 * P.w / 350 <= 1600, 'the panel stands between the turn card and the figures');
    [[250, 330], [300, 480], [450, 250], [960, 130], [960, 560], [1480, 250], [1600, 420]].forEach((q) => assert.ok(al(q[0], q[1]) < 150, 'the map shows at ' + q));
    [[20, 300], [120, 400], [960, 640], [960, 40]].forEach((q) => assert.ok(al(q[0], q[1]) > 240, 'no map at ' + q));

    // a fake renderer: every picture has the size of its layer, a needle frame stays inside it, unchanged data sends nothing
    let n = 0; const refs = [], sent = [];
    const cr = {
        image: (o) => { const r = { id: ++n, o: o }; refs.push(r); return r; },
        pixels: (r, px) => { assert.strictEqual(px.length, r.o.iw * r.o.ih * 4); sent.push(r); },
        replaceRect: (r, a, b, px) => { if (b) { assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= r.o.iw && b.y + b.h <= r.o.ih); assert.strictEqual(px.length, b.w * b.h * 4); } sent.push(r); },
        set: (r, o) => { assert.ok(refs.indexOf(r) >= 0); Object.assign(r.o, o); },
        drop: (r) => { refs.splice(refs.indexOf(r), 1); },
    };
    const now = Date.now(), st = { speed: 50, speedAt: now, powerPct: 20, powerAt: now + 1000, soc: 60, fuel: 30, rpm: 0, rpmAt: 1, gear: 'D' };
    const L = LY.createOemLayers(cr, Canvas);
    assert.strictEqual(L.start(st), true);
    assert.strictEqual(refs.length, 9);
    assert.ok(L.owns(refs[0]) && !L.owns({}));
    sent.length = 0; L.update(st, now); assert.strictEqual(sent.length, 0, 'nothing changed, nothing sent');
    st.speed = 60; L.update(st, now); assert.ok(sent.length >= 2 && sent.every((r) => r.o.w < 1920), 'the plate is not sent again');
    // Sport: its own picture, revs on the right, the battery beside; old revs = no needle; an unknown mode never looks like Sport
    for (let v = 0; v <= 100; v += 0.05) assert.ok(inside(O.needleBox(O.rpmRay(v), O.NEEDLE.power), LY.REGION.power), 'rev needle ' + v);
    [[null, 0, 'electric'], [null, 900, 'engine'], ['HYBRID', 0, 'hybrid'], ['COMFORT', 1500, 'engine'], ['BATTERY CONTROL', 900, 'engine'], ['ELECTRIC', 0, 'electric'], ['SPORT', 0, 'sport'], ['SPORT PLUS', 3000, 'sport']]
        .forEach((q) => assert.strictEqual(O.lookOf({ driveMode: q[0], rpm: q[1], rpmAt: 1 }), q[2]));
    assert.strictEqual(O.rightPos({ rpm: 3750, rpmAt: now }, 'sport', now).v, 50);
    assert.strictEqual(O.rightPos({ rpm: 3750, rpmAt: now - 4000 }, 'sport', now).v, null, 'old revs must not stay');
    assert.strictEqual(O.rightPos({ rpm: 0, rpmAt: 0 }, 'sport', now).v, null, 'never received');
    assert.strictEqual(O.lookOf({ driveMode: null, driveRaw: 'SOMETHING_NEW', rpm: 0, rpmAt: 1 }), 'hybrid', 'unknown mode: the whole scales');
    // photos of the car: Sport standing has no needles; with the engine on and the car standing the power needle is at 0
    assert.strictEqual(O.rightPos({ rpm: 0, rpmAt: now, speed: 0 }, 'sport', now).v, null);
    assert.strictEqual(O.speedPos({ speed: 0, speedAt: now }, 'sport'), null); assert.ok(O.speedPos({ speed: 0, speedAt: now }, 'hybrid') !== null);
    assert.strictEqual(O.powerPos({ rpm: 900, rpmAt: now, speed: 0, powerPct: null }, now), 0);
    [[{ gear: 'D', speed: 0 }, 'sport', 'ready'], [{ gear: 'D', speed: 30 }, 'sport', 'zero'], [{ gear: 'D', speed: 30 }, 'hybrid', 'edrive'], [{ gear: 'D', speed: 0 }, 'electric', 'ready'], [{ gear: 'D', speed: 30, rpm: 1500 }, 'engine', '']]
        .forEach((q) => assert.strictEqual(O.readyKey(Object.assign({ rpm: 0, rpmAt: now }, q[0]), q[1]), q[2]));
    assert.strictEqual(O.plate('sport').length, 1920 * 720 * 4);
    sent.length = 0; Object.assign(st, { driveMode: 'SPORT', rpm: 3000, rpmAt: now, coolantC: 90 }); L.update(st, now);
    assert.ok(sent.some((r) => r.o.w === 1920), 'the Sport picture is sent'); assert.ok(refs.some((r) => r.o.y === O.speedBox('sport').y && r.o.w === O.speedBox('sport').w), 'the speed moves'); assert.ok(refs.some((r) => r.o.x === O.readyBox('sport').x && r.o.y === O.readyBox('sport').y), 'READY moves into the rev counter');
    // the BC button: four pages, round; each one draws, also with no data at all
    assert.deepStrictEqual(KIT.BC_PAGES.map(KIT.nextBc), ['bctrip', 'bc1', 'bc2', 'bc']); assert.strictEqual(KIT.nextBc('media'), 'bc');
    const ids = spec.settings.find((x) => x.key === 'rightWidget').options.map((x) => x[0]);
    KIT.BC_PAGES.forEach((p) => { assert.ok(ids.indexOf(p) >= 0, p); [true, false].forEach((own) => [{}, { bc: { cons1: 7.4, min: 72, km: 63 }, odo: 1, range: 2, tripKm: 0 }].forEach((s) => ['ro', 'ru', 'en'].forEach((l) => KIT.drawRightOverlay(new Canvas(350, 370), s, 'g05_hybrid', p, l, own)))); });
    // BMW's middle view: the map is black at the edge of the window and untouched far away; the shared plate is not changed
    const mid = O.midOf(O.cutoutsFor('hybrid', 'bmw', false)), alphaAt = (p, x, y) => p[(y * 1920 + x) * 4 + 3], pl = O.plate('hybrid'), before = alphaAt(pl, 700, 420), pf = O.plateFor('hybrid', mid);
    assert.strictEqual(O.midOf(O.CUTOUTS), null); assert.ok(alphaAt(pf, 701, 420) > 250 && alphaAt(pf, 1217, 420) > 250 && alphaAt(pf, 960, mid.y - 1) > 245);
    for (let x = 740; x < 1180; x += 20) for (let y = 180; y < 254; y += 6) assert.strictEqual(alphaAt(pf, x, y), alphaAt(pl, x, y), 'the turn card stays clear'); assert.strictEqual(alphaAt(pl, 700, 420), before); assert.strictEqual(alphaAt(pf, 300, 420), alphaAt(pl, 300, 420));
    sent.length = 0; L.setWindow(mid); L.update(st, now); assert.ok(sent.some((r) => r.o.w === 1920)); sent.length = 0; L.setWindow(mid); L.update(st, now); assert.ok(!sent.some((r) => r.o.w === 1920));
    L.stop(); assert.strictEqual(refs.length, 0);
    const refuse = Object.assign({}, cr, { image: (o) => (refs.length >= 4 ? null : cr.image(o)) });
    assert.strictEqual(LY.createOemLayers(refuse, Canvas).start(st), false); assert.strictEqual(refs.length, 0, 'a refused layer takes the rest down');
    console.log('PASS: BMW replica: windows, needles, stale data, layers');
})();
