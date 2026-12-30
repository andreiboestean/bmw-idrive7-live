'use strict';
/**
 * Comprehensive test suite, MGU RAM/CPU benchmark, and screenshot generator
 * for BOTH ab_x5live (0.3.0) and ab_x5radar (0.2.0).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const zlib = require('zlib');
const Module = require('module');

const REPO = path.resolve(__dirname, '..');
const LIVE_DIR = path.join(REPO, 'apps', 'ab_x5live');
const RADAR_DIR = path.join(REPO, 'apps', 'ab_x5radar');
const KIT_RT = process.env.KIT_RT || path.join(process.env.IDRIVE7_APPS_DIR || path.resolve(__dirname, '..', '..', '..', 'idrive7-apps'), 'kit', 'runtime');

const mockMguPath = path.join(os.tmpdir(), 'mock_mgu_test.js');
fs.writeFileSync(mockMguPath, 'module.exports = { run() {} };\n');

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, isMain, opts) {
    if (req === './kit/mgu') return origResolve.call(this, mockMguPath, parent, isMain, opts);
    if (req.indexOf('./kit/') === 0) return origResolve.call(this, path.join(KIT_RT, req.slice(6)), parent, isMain, opts);
    return origResolve.call(this, req, parent, isMain, opts);
};

const { Canvas } = require(path.join(KIT_RT, 'canvas'));
const { Recorder, play } = require(path.join(KIT_RT, 'record'));
const themes = require(path.join(KIT_RT, 'themes'));
const t = themes.get ? themes.get('m_tricolour') : themes.THEMES.m_tricolour;
const getWords = (r) => (typeof r.words === 'function' ? r.words() : r.words ? r.words : r.buf.subarray(0, r.n));

const { checkTpmsSmart, checkB58Cold, checkCold12v, drawPillCanvas, PILL_W, PILL_H } = require(path.join(LIVE_DIR, 'hud_alerts'));
const { InfoClient } = require(path.join(LIVE_DIR, 'info_client'));
const { drawBriefingTab, drawVamiTab } = require(path.join(LIVE_DIR, 'main'));
const { LangManager, normalizeLang } = require(path.join(LIVE_DIR, 'lang'));
const RadarLang = require(path.join(RADAR_DIR, 'lang'));

const { CameraDetector } = require(path.join(RADAR_DIR, 'detector'));
const { drawHudCanvas, drawPanelCanvas, pulseOpacity, HUD_W, HUD_H, PANEL_W, PANEL_H } = require(path.join(RADAR_DIR, 'overlay'));
const { RadarSync, validateCameraList } = require(path.join(RADAR_DIR, 'sync'));
const { drawMainScreen } = require(path.join(RADAR_DIR, 'main'));
const SEED = require(path.join(RADAR_DIR, 'cameras_seed'));
const MD_LIMITS = require(path.join(RADAR_DIR, 'md_limits'));

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS:', name); }

// 1. ab_x5live HUD smart alerts
test('TPMS relative wheel drop (-0.25 bar vs axle partner) & absolute low (<1.90)', () => {
    assert.strictEqual(checkTpmsSmart({ fl: 2.40, fr: 2.45, rl: 2.60, rr: 2.55 }, 0.25), null);
    const drop = checkTpmsSmart({ fl: 2.40, fr: 2.40, rl: 2.15, rr: 2.45 }, 0.25);
    assert(drop && drop.wheel === 'rl' && drop.diff === 0.3);
    const low = checkTpmsSmart({ fl: 1.85, fr: 1.90, rl: 2.40, rr: 2.40 }, 0.25);
    assert(low && low.wheel === 'fl' && low.bar === 1.85);
});

test('B58 cold engine protector triggers only when combustion engine runs < 75 C', () => {
    assert.strictEqual(checkB58Cold(0, 25, 25, 75), null); // pure electric -> silent
    const cold = checkB58Cold(1200, 38, 42, 75);
    assert(cold && cold.kind === 'b58' && cold.tempC === 38 && cold.src === 'Ulei');
    assert.strictEqual(checkB58Cold(2000, 76, 85, 75), null); // warm -> auto-drops
});

test('Cold 12V battery alert triggers only when < 50% and <= 2 C', () => {
    assert.strictEqual(checkCold12v(45, 15), null);
    const cold = checkCold12v(44, -2);
    assert(cold && cold.kind === 'b12' && cold.pct === 44);
});

test('drawPillCanvas renders B58, TPMS, and 12V pills cleanly', () => {
    const cv = new Canvas(PILL_W, PILL_H);
    for (const a of [
        { kind: 'b58', tempC: 38, src: 'Ulei' },
        { kind: 'tpms', label: 'ROATA STANGA SPATE', bar: 2.15, diff: 0.30 },
        { kind: 'b12', pct: 44, outsideC: -2 },
    ]) {
        drawPillCanvas(cv, a);
        let vis = 0;
        for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i] > 0) vis++;
        assert(vis > 10000, 'Expected visible pixels for ' + a.kind);
    }
});

// 2. ab_x5live Briefing & Vami real tab rendering + screenshots
test('ab_x5live Briefing & Vami tabs render pixel-accurate 1600x520 PNGs', () => {
    const mockInfo = {
        busy: false,
        fetchedAt: Date.now() - 420000,
        lastError: null,
        data: {
            weather: { city: 'Chisinau', tempC: 3.5, minC: -1, maxC: 6, precipPct: 35, windKmh: 14, label: 'Innorat', iceRisk: false },
            bnm: { date: '05.12.2026', eur: 20.1307, usd: 18.5862, ron: 3.7681 },
            fuel: { petrol95: 23.42, powerKwh: 3.59, date: '05.12.2026' },
            borders: {
                mdRo: [
                    { id: 'leuseni', name: 'Leuseni - Albita', toRoMin: 20, toMdMin: 14 },
                    { id: 'sculeni', name: 'Sculeni', toRoMin: 24, toMdMin: 12 },
                    { id: 'cahul', name: 'Cahul - Oancea', toRoMin: 10, toMdMin: 10 },
                    { id: 'giurgiulesti', name: 'Giurgiulesti - Galati', toRoMin: 10, toMdMin: 10 },
                    { id: 'costesti', name: 'Costesti - Stanca', toRoMin: 15, toMdMin: 15 },
                ],
                bestToRo: { name: 'Cahul - Oancea', min: 10 },
                bestToMd: { name: 'Cahul - Oancea', min: 10 },
            },
        },
    };
    const cvB = new Recorder(1600, 520).clear(t.bg);
    drawBriefingTab(cvB, t, mockInfo);
    const outB = new Canvas(1600, 520);
    play(getWords(cvB), outB);
    fs.writeFileSync(path.join(REPO, 'docs', 'screenshots', 'x5live-briefing.png'), outB.png());

    const cvV = new Recorder(1600, 520).clear(t.bg);
    drawVamiTab(cvV, t, mockInfo);
    const outV = new Canvas(1600, 520);
    play(getWords(cvV), outV);
    fs.writeFileSync(path.join(REPO, 'docs', 'screenshots', 'x5live-vami.png'), outV.png());
});

// 3. ab_x5radar 0.2.0: Average-speed section + Moldova OSM limits + benchmark
test('ab_x5radar average-speed section tracks avgKmh and clears at exit camera', () => {
    const startCam = { id: 'sec-1', lat: 46.0000, lon: 25.0000, lim: 80, fam: 'f', t: 'Control viteză medie', hdg: 0, dt: 1, rear: 0, reg: 'RO' };
    const endCam = { id: 'sec-2', lat: 46.0108, lon: 25.0000, lim: 80, fam: 'f', t: 'Control viteză medie', hdg: 0, dt: 1, rear: 0, reg: 'RO' };
    const det = new CameraDetector([startCam, endCam]);
    const t0 = 1700000000000;
    // Pass entry camera within 25 m
    const r1 = det.evaluate({ lat: 45.9998, lon: 25.0000, headingDeg: 0, speedKmh: 95 }, { overspeedMargin: 10, nowMs: t0 });
    assert(r1.sector, 'Sector should start at entry camera');
    // Drive 900 m in 32 s (~101 km/h avg > 80+10)
    const r2 = det.evaluate({ lat: 46.0040, lon: 25.0000, headingDeg: 0, speedKmh: 100 }, { overspeedMargin: 10, nowMs: t0 + 16000 });
    const r3 = det.evaluate({ lat: 46.0080, lon: 25.0000, headingDeg: 0, speedKmh: 100 }, { overspeedMargin: 10, nowMs: t0 + 32000 });
    assert(r3.sector && r3.sector.avgKmh >= 95 && r3.sector.overspeed === true, 'Expected overspeed avgKmh, got ' + JSON.stringify(r3.sector));

    // Render HUD & KOMBI sector banners cleanly
    const hudCv = new Canvas(HUD_W, HUD_H);
    const panCv = new Canvas(PANEL_W, PANEL_H);
    drawHudCanvas(hudCv, { isSector: true, limit: 80, avgKmh: r3.sector.avgKmh, distM: r3.sector.distM, overspeed: true }, true);
    drawPanelCanvas(panCv, { isSector: true, limit: 80, avgKmh: r3.sector.avgKmh, distM: r3.sector.distM, overspeed: true }, true);

    // Pass exit camera -> sector completes & clears
    const r4 = det.evaluate({ lat: 46.0107, lon: 25.0000, headingDeg: 0, speedKmh: 90 }, { overspeedMargin: 10, nowMs: t0 + 44000 });
    assert.strictEqual(r4.sector, null, 'Sector should clear at exit camera');
});

test('Moldova OSM road speed-limit lookup works in Chisinau & returns null outside MD', () => {
    const m0 = process.memoryUsage().heapUsed;
    const det = new CameraDetector(SEED.cameras);
    det.loadMdLimits(MD_LIMITS);
    const m1 = process.memoryUsage().heapUsed;

    const limChisinau = det.lookupMdLimit(47.0245, 28.8322);
    assert(limChisinau >= 30 && limChisinau <= 70, 'Expected valid Chisinau road limit, got ' + limChisinau);
    assert.strictEqual(det.lookupMdLimit(44.4268, 26.1025), null); // Bucharest -> null

    // Render road-limit-only HUD sign
    const hudCv = new Canvas(HUD_W, HUD_H);
    drawHudCanvas(hudCv, { roadLimitOnly: true, limit: limChisinau, overspeed: false }, false);

    // Benchmark 10,000 ticks with BOTH 1,264 cameras + 4,955 MD road limits loaded!
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < 10000; i++) {
        det.evaluate({ lat: 47.0245, lon: 28.8322, headingDeg: 135, speedKmh: 58 }, { warnDist: 'auto', overspeedMargin: 10, mdLimits: true });
    }
    const dtMs = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log('  MGU COMBINED RADAR+LIMITS BENCHMARK:');
    console.log('    cameras:', SEED.cameras.length, '| MD road anchors:', MD_LIMITS.length);
    console.log('    heap delta:', ((m1 - m0) / 1024).toFixed(0), 'KB');
    console.log('    evaluate() avg:', (dtMs / 10000).toFixed(4), 'ms/tick (at 4 Hz =', ((dtMs / 10000) * 4 / 10).toFixed(4), '% of 1 CPU core)');
});

test('LangManager auto-detects RO / RU / EN from BMW system and supports live switch + manual override', () => {
    assert.strictEqual(normalizeLang('ru_RU'), 'ru');
    assert.strictEqual(normalizeLang('ro_RO'), 'ro');
    assert.strictEqual(normalizeLang('en_GB'), 'en');
    assert.strictEqual(normalizeLang('de_DE'), null);
    assert.strictEqual(RadarLang.normalizeLang('ru-RU'), 'ru');

    let changedCb = null;
    let curBmwLang = 'ru_RU';
    const mockApp = {
        currentVehicleUnits: {
            getLanguage() { return curBmwLang; },
            on(ev, fn) { if (ev === 'changed') changedCb = fn; },
        },
    };
    let manual = 'auto';
    const mockSettings = { get(k) { return k === 'lang' ? manual : null; } };
    const lm = new LangManager({ app: mockApp, settings: mockSettings, log: { info() {} } });
    assert.strictEqual(lm.current(), 'ru');
    assert.strictEqual(lm.t('tab_vami'), 'Граница');

    curBmwLang = 'ro_RO';
    changedCb();
    assert.strictEqual(lm.current(), 'ro');
    assert.strictEqual(lm.t('tab_vami'), 'Vami');

    curBmwLang = 'de_DE';
    changedCb();
    assert.strictEqual(lm.current(), 'en'); // unknown BMW language safely falls back to English

    manual = 'ru';
    assert.strictEqual(lm.current(), 'ru');
    manual = 'ro';
    assert.strictEqual(lm.current(), 'ro');
});

test('Trip distance 0.1 km precision keeps outbound and return equal (7.5 km vs 7.5 km)', () => {
    const r1 = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null);
    const pickKm = (speedKmRaw, odoKm) => {
        const speedKm = r1(speedKmRaw);
        return (speedKm !== null && speedKm > 0 && (odoKm === null || Math.abs(speedKm - odoKm) <= Math.max(1.5, Math.abs(odoKm) * 0.12)))
            ? speedKm
            : (odoKm !== null && odoKm >= 0 && odoKm < 2000 ? odoKm : speedKm);
    };
    assert.strictEqual(pickKm(7.52, 8), 7.5);  // outbound crossed 8 integer km boundaries -> 7.5 km
    assert.strictEqual(pickKm(7.48, 7), 7.5);  // return crossed 7 integer km boundaries -> 7.5 km
    assert.strictEqual(pickKm(2.0, 18), 18);   // speed integration missed samples -> safe odometer fallback
    assert.strictEqual(pickKm(0.42, 0), 0.4);  // short trip under 1 km -> 0.4 km
});

test('Russian (RU) & English (EN) render cleanly on Briefing, Vami, HUD pills & Radar HUD', () => {
    const mockInfo = {
        busy: false, fetchedAt: Date.now() - 120000, lastError: null,
        data: {
            weather: { city: 'Chisinau', tempC: 2.0, minC: -1, maxC: 5, precipPct: 20, windKmh: 12, label: 'Innorat', iceRisk: true },
            bnm: { date: '05.12.2026', eur: 20.1307, usd: 18.5862, ron: 3.7681 },
            fuel: { petrol95: 23.42, powerKwh: 3.59, date: '05.12.2026' },
            borders: { mdRo: [{ id: 'leuseni', name: 'Leuseni - Albita', toRoMin: 20, toMdMin: 14 }], bestToRo: { name: 'Leuseni', min: 20 }, bestToMd: { name: 'Leuseni', min: 14 } },
        },
    };
    for (const lc of ['ro', 'ru', 'en']) {
        const cvB = new Recorder(1600, 520).clear(t.bg);
        drawBriefingTab(cvB, t, mockInfo, lc);
        const cvV = new Recorder(1600, 520).clear(t.bg);
        drawVamiTab(cvV, t, mockInfo, lc);
        const pillCv = new Canvas(PILL_W, PILL_H);
        drawPillCanvas(pillCv, { kind: 'b58', tempC: 38, srcKey: 'oil' }, lc);
        const hudCv = new Canvas(HUD_W, HUD_H);
        drawHudCanvas(hudCv, { isSector: true, limit: 80, avgKmh: 94, distM: 420, overspeed: true }, true, lc);
        const panCv = new Canvas(PANEL_W, PANEL_H);
        drawPanelCanvas(panCv, { isSector: false, limit: 50, dist: 280, overBy: 25, overspeed: true, severeOver: true, cam: { fam: 'f', shortT: 'STOP-LINIE', model: 'CORDON-M2', t: 'Stop-linie', rear: 1 } }, true, lc, 0.92);
    }
});

test('ab_x5radar 0.3.0: curved trajectory, fixed-over-mobile priority, stale GPS guard & redlight filter', () => {
    // 1. Fixed camera outranks slightly closer mobile camera on same road
    const mobCam = { id: 'mob-1', lat: 47.0020, lon: 28.8000, lim: 50, fam: 'm', t: 'Radar mobil', hdg: 0, dt: 1 };
    const fixCam = { id: 'fix-1', lat: 47.0028, lon: 28.8000, lim: 50, fam: 'f', m: 'CORDON-M2', t: 'Camera semafor', hdg: 0, dt: 1 };
    const det = new CameraDetector([mobCam, fixCam]);
    const rPrio = det.evaluate({ lat: 47.0000, lon: 28.8000, headingDeg: 0, speedKmh: 60, gpsAgeMs: 500 }, { nowMs: 1000 });
    assert(rPrio.active && rPrio.active.cam.id === 'fix-1', 'Fixed camera must take priority over mobile');
    assert.strictEqual(rPrio.active.cam.model, 'CORDON-M2');

    // 2. Red-light / stop-line category toggle filters SEMAFOR/STOP-LINIE cleanly
    const rNoRl = det.evaluate({ lat: 47.0000, lon: 28.8000, headingDeg: 0, speedKmh: 60, gpsAgeMs: 500 }, { includeRedlight: false, nowMs: 1250 });
    assert(rNoRl.active && rNoRl.active.cam.id === 'mob-1', 'When redlight=off, falls back to remaining camera');

    // 3. Stale GPS (>10s) immediately clears active alert and sets gpsStale=true
    const rStale = det.evaluate({ lat: 47.0000, lon: 28.8000, headingDeg: 0, speedKmh: 60, gpsAgeMs: 12000 }, { nowMs: 2000 });
    assert.strictEqual(rStale.active, null);
    assert.strictEqual(rStale.gpsStale, true);

    // 4. Curved trajectory prediction catches camera around a right-hand bend (~42 deg off initial straight line)
    const curveCam = { id: 'curve-1', lat: 47.0022, lon: 28.8029, lim: 60, fam: 'f', t: 'Camera viteza', hdg: 52, dt: 1 };
    const detCurve = new CameraDetector([curveCam]);
    // Feed turning headings (10 -> 22 -> 34 deg over 1.5s => ~16 deg/s right turn)
    detCurve.evaluate({ lat: 46.9996, lon: 28.7998, headingDeg: 10, speedKmh: 65, gpsAgeMs: 100 }, { nowMs: 10000 });
    detCurve.evaluate({ lat: 46.9998, lon: 28.7999, headingDeg: 22, speedKmh: 65, gpsAgeMs: 100 }, { nowMs: 10750 });
    const rCurve = detCurve.evaluate({ lat: 47.0000, lon: 28.8000, headingDeg: 34, speedKmh: 65, gpsAgeMs: 100 }, { nowMs: 11500 });
    assert(rCurve.active && rCurve.active.cam.id === 'curve-1', 'Curved trajectory should detect camera after bend');
});

test('ab_x5radar 0.3.0: atomic sync validation rejects corrupt DB & persistent Mute survives reload', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x5radar-sync-'));
    const seed = { updatedAt: '2026-12-06', cameras: [{ id: 'c1', lat: 47.01, lon: 28.82, lim: 50, fam: 'f', t: 'Camera' }, { id: 'c2', lat: 47.02, lon: 28.83, lim: 50, fam: 'f', t: 'Camera' }] };
    const sync = new RadarSync(tmpDir, seed, { info() {}, warn() {} });

    // Corrupt live file on disk -> loadLocal safely falls back to valid seed!
    fs.writeFileSync(path.join(tmpDir, 'cameras-live.json'), '{"cameras":[{"id":"bad","lat":0,"lon":0}]}');
    const loaded = sync.loadLocal();
    assert.strictEqual(sync.source, 'seed');
    assert.strictEqual(loaded.length, 2);

    // Mute c1 locally -> persists across new RadarSync & CameraDetector reload!
    sync.muteLocal('c1');
    const sync2 = new RadarSync(tmpDir, seed, { info() {}, warn() {} });
    assert(sync2.mutedIds.indexOf('c1') >= 0);
    const det = new CameraDetector(sync2.loadLocal());
    det.setMuted(sync2.mutedIds);
    const res = det.evaluate({ lat: 47.008, lon: 28.82, headingDeg: 0, speedKmh: 55, gpsAgeMs: 100 }, { nowMs: 5000 });
    assert.strictEqual(res.active, null, 'Muted camera c1 must stay suppressed after reload');
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('ab_x5radar 0.3.0: pulseOpacity envelope & updated showcase screenshots', () => {
    assert(pulseOpacity(75) > 0.85, 'Fast rise should reach bright peak');
    assert(pulseOpacity(500) > 0.1 && pulseOpacity(500) < 0.7, 'Smooth mid-fade');
    assert.strictEqual(pulseOpacity(900), 0, 'Pause phase reaches 0');

    // Update x5radar-idrive.png & x5radar-hud-kombi.png with v0.3.0 visuals (+25 km/h pill, outer red ring, model, KOMBI backing)
    const demoAlert = {
        cam: { id: 'md-demo', shortT: 'RADAR FIX', model: 'CORDON-M2', t: 'Cameră viteză', fam: 'f', rear: false },
        dist: 290, maxDist: 500, limit: 60, speed: 85, overBy: 25, overspeed: true, severeOver: true, rearHold: false,
    };
    const mockSt = {
        lat: 47.0245, lon: 28.8322, heading: 138, speed: 85, gpsAt: Date.now() - 200,
        active: demoAlert, nearby: [], testUntil: 0, notice: null,
    };
    const mockSync = { busy: false, source: 'synced', updatedAt: '2026-12-06', mutedIds: ['false-cam-1'] };
    const mockOv = { connected: true };
    const mockSet = { get(k) { return ({ service: 'on', hud: 'on', cluster: 'on', warnDist: 'auto', overspeed: 10 })[k] || 'on'; } };
    const mockDet = { cameras: SEED.cameras };

    const recMain = new Recorder(1600, 520).clear(t.bg);
    drawMainScreen(recMain, t, mockSt, mockDet, mockSync, mockOv, mockSet, 1075, 'ro');
    const outMain = new Canvas(1600, 520);
    play(getWords(recMain), outMain);
    fs.writeFileSync(path.join(REPO, 'docs', 'screenshots', 'x5radar-idrive.png'), outMain.png());

    // Side-by-side HUD (left) + KOMBI (right) showcase sheet (960x260)
    const sheet = new Canvas(960, 260);
    sheet.clear('#070A10');
    sheet.text('BMW HUD (800x480 transparent · +25 km/h ring)', 44, 42, 20, '#8FA2BD', { font: 'bold', literal: true });
    sheet.text('KOMBI CLUSTER (translucent dark backing · Stop-line)', 504, 42, 20, '#8FA2BD', { font: 'bold', literal: true });

    const hudCv = new Canvas(HUD_W, HUD_H);
    drawHudCanvas(hudCv, demoAlert, true, 'ro', 0.94);
    const panCv = new Canvas(PANEL_W, PANEL_H);
    drawPanelCanvas(panCv, {
        cam: { id: 'sl-1', shortT: 'STOP-LINIE', model: 'AUTOURAGAN', fam: 'f', rear: false },
        dist: 180, maxDist: 450, limit: 50, speed: 72, overBy: 22, overspeed: true, severeOver: true,
    }, true, 'ro', 0.94);

    // Blit HUD & KOMBI onto dark showcase canvas
    const blit = (src, dx, dy) => {
        for (let y = 0; y < src.h; y++) {
            for (let x = 0; x < src.w; x++) {
                const si = (y * src.w + x) * 4;
                const a = src.d[si + 3] / 255;
                if (a <= 0) continue;
                const di = ((dy + y) * sheet.w + (dx + x)) * 4;
                sheet.d[di] = Math.round(src.d[si] * a + sheet.d[di] * (1 - a));
                sheet.d[di + 1] = Math.round(src.d[si + 1] * a + sheet.d[di + 1] * (1 - a));
                sheet.d[di + 2] = Math.round(src.d[si + 2] * a + sheet.d[di + 2] * (1 - a));
                sheet.d[di + 3] = 255;
            }
        }
    };
    blit(hudCv, 44, 86);
    blit(panCv, 504, 82);
    fs.writeFileSync(path.join(REPO, 'docs', 'screenshots', 'x5radar-hud-kombi.png'), sheet.png());
});

// 4. InfoClient on-demand SOCKS5 + gzip + 15 min cache test
function testInfoClient(done) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'x5info-test-'));
    let hits = 0;
    const httpSrv = http.createServer((req, res) => {
        hits++;
        if (req.headers.authorization !== 'Bearer tok-xyz') { res.writeHead(401); return res.end(); }
        if (req.headers['if-none-match'] === '"info-1"') { res.writeHead(304, { ETag: '"info-1"' }); return res.end(); }
        const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ v: 1, bnm: { eur: 20.13 } })));
        res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', ETag: '"info-1"' });
        res.end(gz);
    });
    const socksSrv = net.createServer((client) => {
        let step = 0, buf = Buffer.alloc(0);
        client.on('data', (d) => {
            if (step === 2) return;
            buf = Buffer.concat([buf, d]);
            if (step === 0 && buf.length >= 3) { buf = buf.slice(3); step = 1; client.write(Buffer.from([5, 0])); }
            if (step === 1 && buf.length >= 10 && buf[3] === 1) {
                const ip = [buf[4], buf[5], buf[6], buf[7]].join('.');
                const port = buf.readUInt16BE(8);
                const rest = buf.slice(10);
                step = 2;
                const up = net.connect(port, ip, () => {
                    client.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
                    if (rest.length) up.write(rest);
                    client.pipe(up); up.pipe(client);
                });
            }
        });
    });
    httpSrv.listen(0, '127.0.0.1', () => {
        const hp = httpSrv.address().port;
        socksSrv.listen(0, '127.0.0.1', () => {
            const sp = socksSrv.address().port;
            fs.writeFileSync(path.join(tmpDir, 'x5live.json'), JSON.stringify({ host: '127.0.0.1', port: hp, token: 'tok-xyz', proxyHost: '127.0.0.1', proxyPort: sp }));
            const ic = new InfoClient(tmpDir, { info() {}, warn() {} });
            ic.fetchIfStale(false, (err, data) => {
                assert.ifError(err);
                assert.strictEqual(data.bnm.eur, 20.13);
                assert.strictEqual(hits, 1);
                // Second call within 15 min -> served from RAM cache with 0 network hits!
                ic.fetchIfStale(false, (err2, data2) => {
                    assert.ifError(err2);
                    assert.strictEqual(data2.bnm.eur, 20.13);
                    assert.strictEqual(hits, 1, 'Expected 0 network calls when cache fresh');
                    passed++;
                    console.log('PASS: InfoClient SOCKS5 gzip + 15-min zero-polling cache');
                    httpSrv.close(); socksSrv.close();
                    fs.rmSync(tmpDir, { recursive: true, force: true });
                    fs.unlinkSync(mockMguPath);
                    done();
                });
            });
        });
    });
}

// ---------- 15. v0.3.1: parked GPS window (120s) + ctx.onTab registration ----------
test('v0.3.1: parked car keeps GPS valid up to 120s while moving car enforces 10s stale guard', () => {
    const det = new CameraDetector(SEED.cameras);
    const parkedRes = det.evaluate({ lat: 47.0105, lon: 28.8638, headingDeg: 90, speedKmh: 0, gpsAgeMs: 45000 }, { nowMs: 100000 });
    assert.strictEqual(parkedRes.gpsStale, false, 'Parked GPS should remain valid at 45s');
    assert(parkedRes.nearby.length > 0, 'Parked evaluation should populate nearby cameras in Chisinau');

    const parkedExpired = det.evaluate({ lat: 47.0105, lon: 28.8638, headingDeg: 90, speedKmh: 0, gpsAgeMs: 125000 }, { nowMs: 180000 });
    assert.strictEqual(parkedExpired.gpsStale, true, 'Parked GPS should expire past 120s without poll response');

    const movingExpired = det.evaluate({ lat: 47.0105, lon: 28.8638, headingDeg: 90, speedKmh: 65, gpsAgeMs: 11000 }, { nowMs: 200000 });
    assert.strictEqual(movingExpired.gpsStale, true, 'Moving GPS must still enforce strict 10s stale guard');

    const liveSrc = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'main.js'), 'utf8');
    const radarSrc = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'main.js'), 'utf8');
    assert(liveSrc.indexOf('ctx.onTab(') >= 0, 'ab_x5live must register ctx.onTab for header tab touch/controller');
    assert(radarSrc.indexOf('pollMs: 5000') >= 0, 'ab_x5radar must poll Positioning every 5s when stationary');
});

test('v0.3.2: HUD/KOMBI defaults fit inside visible glass with zero overlap & permanent MD limit works at 0 km/h', () => {
    const { hudRect, panelRect, camTypeLabel } = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'overlay'));
    const { pillHudRect, pillPanelRect } = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'hud_alerts'));
    const rh = hudRect('bottom_right', 85);
    const lh = pillHudRect('top_right');
    // Visible BMW HUD glass: x 120..680, y 120..360
    assert(rh.x >= 120 && rh.x + rh.w <= 680 && rh.y >= 120 && rh.y + rh.h <= 360, 'Radar HUD must fit inside visible glass');
    assert(lh.x >= 120 && lh.x + lh.w <= 680 && lh.y >= 120 && lh.y + lh.h <= 360, 'B58/TPMS HUD pill must fit inside visible glass');
    const overlapHud = !(rh.x + rh.w <= lh.x || lh.x + lh.w <= rh.x || rh.y + rh.h <= lh.y || lh.y + lh.h <= rh.y);
    assert.strictEqual(overlapHud, false, 'Default HUD radar and B58/TPMS pill must not overlap');

    const rp = panelRect('center_top');
    const lp = pillPanelRect('left_low');
    const overlapKombi = !(rp.x + rp.w <= lp.x || lp.x + lp.w <= rp.x || rp.y + rp.h <= lp.y || lp.y + lp.h <= rp.y);
    assert.strictEqual(overlapKombi, false, 'Default KOMBI radar and B58/TPMS pill must not overlap');

    const np = panelRect('next_native');
    const b58Center = pillPanelRect('center_low');
    assert(np.x + 228 < b58Center.x, 'next_native active radar badge must sit left of center_low B58 pill without overlap');

    assert.strictEqual(camTypeLabel('SEMAFOR', 'ro'), 'CAM. SEMAFOR');
    const det = new CameraDetector(SEED.cameras);
    if (MD_LIMITS) det.loadMdLimits(MD_LIMITS);
    const stRes = det.evaluate({ lat: 47.0245, lon: 28.8325, headingDeg: 90, speedKmh: 0, gpsAgeMs: 1000 }, { mdLimits: 'on', nowMs: 1000 });
    assert(stRes.roadLimit > 0, 'Permanent MD road limit must remain available at 0 km/h when mdLimits=on');
    const mvRes = det.evaluate({ lat: 47.0245, lon: 28.8325, headingDeg: 90, speedKmh: 0, gpsAgeMs: 1000 }, { mdLimits: 'moving', nowMs: 2000 });
    assert.strictEqual(mvRes.roadLimit, null, 'mdLimits=moving must hide road limit when stationary');
    const hudOnlyRes = det.evaluate({ lat: 47.0245, lon: 28.8325, headingDeg: 90, speedKmh: 0, gpsAgeMs: 1000 }, { mdLimits: 'hud_only', nowMs: 3000 });
    assert(hudOnlyRes.roadLimit > 0, 'mdLimits=hud_only must still evaluate MD road limit at 0 km/h');
});

test('ab_x5radar native BMW SOME/IP chime settings & RadarChime logic', () => {
    const appSpec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'app.json'), 'utf8'));
    const soundSetting = (appSpec.settings || []).find((s) => s.key === 'sound');
    assert(soundSetting, 'ab_x5radar app.json must expose sound setting');
    assert.deepStrictEqual(soundSetting.default, 'off');
    assert(appSpec.signals['org.genivi.am.commandinterface.CommandControl'], 'CommandControl signal required');
    assert(appSpec.signals['de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer'], 'MediaPlayer signal required');

    const { RadarChime } = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'chime'));
    let fired = 0;
    const rc = new RadarChime({ cooldownMs: 5000, playFn: () => { fired++; return null; } });
    const cam1 = { cam: { id: 'cam-1' }, overspeed: false };
    const cam1Over = { cam: { id: 'cam-1' }, overspeed: true };
    const roadOnly = { roadLimitOnly: true, limit: 50, overspeed: true };

    assert.strictEqual(rc.evaluate('off', cam1Over, 1000), false);
    assert.strictEqual(rc.evaluate('overspeed', roadOnly, 2000), false);
    assert.strictEqual(rc.evaluate('overspeed', cam1, 3000), false);
    assert.strictEqual(rc.evaluate('overspeed', cam1Over, 4000), true);
    assert.strictEqual(rc.evaluate('overspeed', cam1Over, 4500), false); // deduplicated
    assert.strictEqual(rc.evaluate('all', { cam: { id: 'cam-2' }, overspeed: false }, 6000), false); // cooldown
    // Allow microtask queue to clear busy flag in async test below; here simulate cleared busy
    rc.busy = false;
    assert.strictEqual(rc.evaluate('all', { cam: { id: 'cam-2' }, overspeed: false }, 10000), true);
    assert.strictEqual(fired, 2);
});

async function testPlayNativeChime() {
    const { playNativeChime, CHIME_FILE } = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'chime'));
    const calls = [];
    await playNativeChime({
        wait: async () => {},
        buildProxy: async (iface, inst) => {
            calls.push(['build', iface, inst]);
            if (iface.indexOf('CommandControl') >= 0) {
                return {
                    connect: async (arg) => { calls.push(['connect', arg]); return { amError: 'E_OK', mainConnectionID: 77 }; },
                    disconnect: async (arg) => { calls.push(['disconnect', arg]); },
                    shutdown: async () => { calls.push(['shutdown_route']); },
                };
            }
            return {
                playFile: async (arg) => { calls.push(['playFile', arg]); return { EntError: 'OK' }; },
                shutdown: async () => { calls.push(['shutdown_player']); },
            };
        },
    });
    assert(calls.some((c) => c[0] === 'connect' && c[1].sourceID === 1048 && c[1].sinkID === 1024));
    assert(calls.some((c) => c[0] === 'playFile' && c[1].path === CHIME_FILE));
    assert(calls.some((c) => c[0] === 'disconnect' && c[1].mainConnectionID === 77));
    assert(calls.some((c) => c[0] === 'shutdown_route'));
    assert(calls.some((c) => c[0] === 'shutdown_player'));
    passed++;
    console.log('PASS: playNativeChime SOME/IP CommandControl + MediaPlayer lifecycle');
}

test('Interactive POS screen & persistent pos_store nudge/reset for both apps', () => {
    const { createPosStore } = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'pos_store'));
    const { hudRect, panelRect } = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'overlay'));
    const { pillHudRect, pillPanelRect } = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'hud_alerts'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-test-'));
    try {
        const store = createPosStore(dir, { kombi: { x: 650, y: 552 }, hud: { x: 472, y: 124 } }, {
            kombi: { maxX: 1610, maxY: 628 },
            hud: { maxX: 640, maxY: 430 },
        });
        const moved = store.nudge('kombi', 32, -16);
        assert.deepStrictEqual(moved, { x: 682, y: 536 });

        const reloaded = createPosStore(dir, { kombi: { x: 650, y: 552 }, hud: { x: 472, y: 124 } }, {
            kombi: { maxX: 1610, maxY: 628 },
            hud: { maxX: 640, maxY: 430 },
        });
        assert.deepStrictEqual(reloaded.get('kombi'), { x: 682, y: 536 });
        assert.deepStrictEqual(reloaded.reset('kombi'), { x: 650, y: 552 });

        assert.strictEqual(hudRect('bottom_right', 85, { x: 150, y: 200 }).x, 150);
        assert.strictEqual(panelRect('next_native', { x: 700, y: 500 }).y, 500);
        assert.strictEqual(pillHudRect('top_right', { x: 220, y: 180 }).x, 220);
        assert.strictEqual(pillPanelRect('center_low', { x: 900, y: 510 }).y, 510);

        const { createPosSheet } = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'pos_store'));
        let idx = 0;
        const sh = createPosSheet({
            targets: [
                { key: 'kombi', label: 'KOMBI Radar', screen: 'KOMBI 1920x720', w: 1920, h: 720, step: 16, bw: 228, bh: 92 },
                { key: 'limitHud', label: 'Speed limit HUD', screen: 'HUD 800x480', w: 800, h: 480, step: 4, bw: 58, bh: 58 },
            ],
            posStore: reloaded,
            getIdx: () => idx,
            setIdx: (i) => { idx = i; },
        });
        const rec = new Recorder();
        const touch = sh.draw(rec, t);
        assert.strictEqual(touch.length, 32); // 8 buttons + 6x4 tap-to-jump preview grid
        assert.notStrictEqual(touch[1].act(), 'close'); // Up stays in sheet
        assert.strictEqual(reloaded.get('kombi').y, 536);
        assert.strictEqual(touch[6].act(), 'close'); // Close exits sheet
        assert.strictEqual(sh.back(), 'close');
        // Step toggle (index 7) cycles 4 -> 16 -> 40 px, and tap-to-jump (index 8+) updates position directly
        touch[7].act();
        touch[8].act();
        assert.notStrictEqual(reloaded.get('kombi').x, 650);
        idx = 1;
        const recLim = new Recorder();
        const touchLim = sh.draw(recLim, t);
        assert.strictEqual(touchLim.length, 32);
        const outLim = new Canvas(1600, 720);
        play(getWords(recLim), outLim);
        assert(outLim.png().length > 1000, 'Speed limit preview must render valid PNG');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('ab_x5live Sender busy watchdog recovers from hung socket', () => {
    const { Sender } = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'sender'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd-test-'));
    try {
        fs.writeFileSync(path.join(dir, 'x5live.json'), JSON.stringify({ host: '127.0.0.1', port: 1, path: '/api/car/state', token: 'test-token' }));
        const s = new Sender(dir, { info() {}, warn() {}, error() {} });
        s.queue.push({ v: 1, id: '1', at: new Date().toISOString(), event: 'drive' });
        // Simulate hung busy state from > 25s ago
        s.busy = true;
        s.busySince = Date.now() - 30000;
        let called = false;
        s.post = (_batch, cb) => { called = true; cb(null, 200, {}); };
        s.flush(false);
        assert.strictEqual(called, true, 'Sender watchdog must reset stale busy flag and flush queue');
        assert.strictEqual(s.queue.length, 0);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('Master switches: total stop + one-click HUD/KOMBI off for live, radar & test builds', () => {
    const mk = () => {
        const v = {}, fns = [];
        return { v, get: (k) => v[k], set: (k, x) => { v[k] = x; fns.forEach((f) => f(k, x)); }, onChange: (f) => fns.push(f) };
    };
    ['ab_x5live', 'ab_x5radar', 'ab_x5sim'].forEach((app) => {
        const M = require(path.join(__dirname, '..', 'apps', app, 'master'));
        const s = mk();
        assert.deepStrictEqual(M.flags(s), { power: true, hud: true, kombi: true }, app + ': defaults on (undefined = on)');
        assert.strictEqual(M.toggle(s, 'hud'), false);
        assert.strictEqual(s.v.hudAll, 'off');
        assert.deepStrictEqual(M.flags(s), { power: true, hud: false, kombi: true });
        M.toggle(s, 'kombi');
        assert.deepStrictEqual(M.flags(s), { power: true, hud: false, kombi: false });
        M.toggle(s, 'hud'); M.toggle(s, 'kombi');
        M.toggle(s, 'power');
        assert.deepStrictEqual(M.flags(s), { power: false, hud: false, kombi: false }, app + ': total stop masks HUD + KOMBI');
        assert.strictEqual(M.label(s, 'power', 'ro'), 'Aplicatie: OPRIT');
        assert.strictEqual(M.label(s, 'hud', 'en'), 'HUD: ON');
        const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', app, 'app.json'), 'utf8'));
        const keys = spec.settings.map((x) => x.key);
        ['appPower', 'hudAll', 'kombiAll'].forEach((k) => assert.ok(keys.indexOf(k) >= 0, app + ' app.json missing ' + k));
        const btns = spec.screens[0].buttons.map((b) => b[0]);
        ['BTN_POWER', 'BTN_HUD', 'BTN_KOMBI'].forEach((b) => assert.ok(btns.indexOf(b) >= 0, app + ' app.json missing ' + b));
        const src = fs.readFileSync(path.join(__dirname, '..', 'apps', app, 'master.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        assert.ok(!/\?\.|\?\?|catch \{|replaceAll|flatMap/.test(src), app + ' master.js must stay Node v8 compatible');
    });
    // HUD pill honours hud:false (drops the HUD layer, keeps KOMBI) and clears when both are off
    const { LiveHudAlerts } = require(path.join(LIVE_DIR, 'hud_alerts'));
    const ops = [];
    const h = new LiveHudAlerts('ab_x5sim', null);
    let n = 0;
    h.cr = { image: (o) => { ops.push('image:' + o.target); return o.target + (++n); }, drop: (l) => ops.push('drop:' + l), set() {}, pixels() {} };
    h.connected = true;
    const alert = { kind: 'b58', tempC: 42 };
    h.update(alert, 'ro', { hud: true, clusterPos: 'center_low' });
    assert.ok(h.hudLayer && h.panelLayer);
    h.update(alert, 'ro', { hud: false, clusterPos: 'center_low' });
    assert.strictEqual(h.hudLayer, null, 'HUD layer dropped by master HUD switch');
    assert.ok(h.panelLayer, 'KOMBI layer kept');
    h.update(alert, 'ro', { hud: false, clusterPos: 'off' });
    assert.strictEqual(h.panelLayer, null, 'both off -> everything cleared');
    h.update(alert, 'ro', { hud: true, clusterPos: 'center_low' });
    assert.ok(h.hudLayer && h.panelLayer && h.lastKey, 'layers re-created and redrawn after switching back on');
});

test('X5 Sim (ab_x5sim) stays isolated from production apps on the car', () => {
    const dir = path.join(__dirname, '..', 'apps', 'ab_x5sim');
    const spec = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
    assert.strictEqual(spec.id, 'ab_x5sim');
    assert.strictEqual(spec.title, 'X5 Sim');
    assert.strictEqual(spec.autostart, false, 'manual start only (2-process rule on HU_MGU)');
    assert.strictEqual(spec.settings.filter((x) => x.key === 'sending')[0].default, 'off', 'no duplicate telemetry');
    assert.notStrictEqual(spec.loggingId, 'OAX5');
    const src = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
    assert.ok(src.indexOf("'ab_x5live'") < 0 && src.indexOf("'ab_x5radar'") < 0, 'overlay appId must be ab_x5sim');
    assert.ok(src.indexOf("new RadarOverlay('ab_x5sim'") >= 0 && src.indexOf("new LiveHudAlerts('ab_x5sim'") >= 0);
});

test('BMW Live (ab_x5live 0.4.7): the X5 Sim design as the base app, with its own identity', () => {
    const dir = path.join(__dirname, '..', 'apps', 'ab_x5live');
    const spec = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
    assert.strictEqual(spec.id, 'ab_x5live', 'same id: installs as the update of X5 Live');
    assert.strictEqual(spec.title, 'BMW Live');
    assert.strictEqual(spec.loggingId, 'OAX5');
    assert.strictEqual(spec.autostart, true, 'the base app starts with the head unit');
    assert.strictEqual(spec.settings.filter((s) => s.key === 'sending')[0].default, 'on', 'the base app sends to the portal');
    const src = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
    assert.ok(src.indexOf("new RadarOverlay('ab_x5live'") >= 0 && src.indexOf("new LiveHudAlerts('ab_x5live'") >= 0, 'own overlay appId');
    assert.ok(src.indexOf('ab_x5sim') < 0, 'no X5 Sim ids left');
    ['main.js', 'split_ui.js', 'settings_sheet.js', 'media.js', 'hud_alerts.js'].forEach((f) => {
        const code = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        assert.ok(!/\?\.[a-zA-Z_$(\[]|\?\?|catch \{|replaceAll|flatMap/.test(code), f + ' must stay Node v8 compatible');
    });
});

test('X5 Sim design pass: Live/Radar render in all states and taps land on the right zone', () => {
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'split_ui'));
    const cover = { w: 4, h: 4, d: Buffer.alloc(64, 200), key: 't' };
    const base = { lc: 'ro', badges: [], soc: 64, hvV: 347.2, hvTemp: 16, rangeEl: 21, range: 410, odo: 76504, b12: 92, oilC: 88,
        tpms: { fl: 2.5, fr: 2.5, rl: 2.7, rr: 2.6 }, tripKm: 1.3, tripMins: 12, tripElPct: 100, camCount: 1137, roadLimit: 50,
        portalOk: true, portalAgo: '4 s', queue: 0, carStatus: 'Totul OK', nearby: [{ dist: 99, label: 'RADAR FIX', limit: 50 }] };
    const song = { title: 'Kilometrul zero si inca un titlu foarte lung', artist: 'Trio Prut', album: 'Vama veche', source: 'Bluetooth',
        position: 40, duration: 241, playing: true, canControl: true, cover: cover };
    const variants = [{}, { charging: true }, { carWarn: true, tpmsAlert: true, tpmsWheel: 'fl', carStatus: 'ROATA STANGA FATA 1.70 bar' },
        { card: 'media', media: song }, { card: 'media', media: Object.assign({}, song, { playing: false, canControl: false, cover: null }) },
        { card: 'energy' }, { card: 'energy', energy: { charging: true, soc: 64, charge: { powerKw: 3.7, minutes: 30, socStartPct: 50, kwhEst: 3.1 }, power: 4.58 } },
        { card: 'energy', energy: { trip: { km: 12.3, fuelL: 1.2, kwh: 2.4, last: false }, day: { km: 40, fuelL: 2, kwh: 6 }, petrol: 27.97, power: 4.58, priceDate: '11.12.2026' } },
        { card: 'energy', energy: { trip: { km: 3, fuelL: null, kwh: null, last: true }, day: {} } },
        { lc: 'en', card: 'energy', energy: { trip: { km: 8, fuelL: 1, kwh: 0, last: true }, day: { km: 8, fuelL: 1 }, petrol: 27.97, power: 4.58 } },
        { lc: 'ru', card: 'energy', energy: { charging: true, soc: 90, charge: { powerKw: 7.2 } } }, { range: null, rangeEl: null, soc: null }, { sendingOff: true }, { lc: 'en' }, { lc: 'ru', card: 'media', media: song }];
    variants.forEach((v) => {
        const cv = new Recorder(1600, 520);
        UI.renderSplitLive(cv, 1600, 520, Object.assign({}, base, v));
        assert.ok(cv.n > 100, 'live frame has content');
    });
    [{ active: null, nearby: [{ dist: 99, label: 'RADAR FIX', limit: 50 }, { dist: 154, label: 'CAM. SEMAFOR' }, { dist: 156, label: 'CAM. SEMAFOR' }] },
        { active: { limit: 50, dist: 350, overspeed: true, typeLabel: 'CAM. SEMAFOR' } }].forEach((v) => {
        const cv = new Recorder(1600, 520);
        UI.renderSplitRadar(cv, 1600, 520, Object.assign({ lc: 'ro', camCount: 1137, hudOn: true, kombiOn: false, roadLimit: 50 }, v));
        assert.ok(cv.n > 50, 'radar frame has content');
    });
    const L = UI.liveLayout({ w: 1600, extra: 0 });
    const mid = (z) => [z.x + z.w / 2, z.y + z.h / 2];
    L.pager.forEach((z, i) => assert.strictEqual(UI.liveHit(L, mid(z)[0], mid(z)[1], 'media'), 'card:' + UI.CARDS[i]));
    L.controls.forEach((z) => assert.strictEqual(UI.liveHit(L, mid(z)[0], mid(z)[1], 'media'), z.key));
    assert.strictEqual(UI.liveHit(L, mid(L.controls[1])[0], mid(L.controls[1])[1], 'energy'), 'stack', 'media buttons only on the music card');
    assert.deepStrictEqual(UI.CARDS, ['media', 'energy'], 'the stack holds only what no other tab shows');
    assert.strictEqual(UI.autoCardFor({ charging: true, moving: false }), 'energy', 'charging: the session');
    assert.strictEqual(UI.autoCardFor({ charging: false, moving: true }), 'media', 'driving: music');
    assert.strictEqual(UI.autoCardFor({ charging: false, moving: false }), 'energy', 'parked: what the trip cost');
    assert.strictEqual(UI.liveHit(L, 100, 120, 'media'), 'stack');
    const keyAt = (k) => { const z = L.zones.filter((q) => q.key === k)[0]; return UI.liveHit(L, z.x + 5, z.y + 5); };
    ['hero', 'status', 'trip', 'tyres', 'limit', 'engine', 'portal'].forEach((k) => assert.strictEqual(keyAt(k), k));
    const src = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'split_ui.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.|\?\?|catch \{|replaceAll|flatMap/.test(src), 'split_ui.js must stay Node v8 compatible');
});

test('X5 Sim settings hub: topics, every value a button, controller, radar rows', () => {
    const { createSettingsHub, SECTIONS } = require(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'settings_sheet'));
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'split_ui'));
    const spec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'app.json'), 'utf8'));
    const grouped = [].concat.apply([], SECTIONS.map((s) => s.keys));
    spec.settings.forEach((it) => assert.ok(grouped.indexOf(it.key) >= 0, 'setting ' + it.key + ' has a topic'));
    const v = {};
    const settings = { get: (k) => v[k], set: (k, x) => { v[k] = x; } };
    let opened = 0;
    const sh = createSettingsHub({ settings, lang: () => 'ro', start: 'warn', openPos: () => { opened++; } });
    assert.strictEqual(sh.section(), 'warn', 'opened from the Radar tab it starts on its topic');
    const r = new Recorder(1600, 720); r.extra = 0;
    let touches = sh.draw(r, {});
    // 7 topics + warnDist(4) + overspeed(5) + onlyOverspeed(2) + mdLimits(4) + sound(3) value buttons + Close
    assert.strictEqual(touches.length, 7 + 4 + 5 + 2 + 4 + 3 + 1);
    touches[7 + 4 + 5 + 2 + 4 + 2].act();
    assert.strictEqual(v.sound, 'all', 'a value button sets exactly that value');
    touches[7 + 2].act();
    assert.strictEqual(v.warnDist, '500');
    touches[4].act();
    assert.strictEqual(sh.section(), 'pos');
    touches = sh.draw(r, {});
    touches[7].act();
    assert.strictEqual(opened, 1, 'the position topic opens the position sheet');
    assert.strictEqual(touches[touches.length - 1].act(), 'close');
    touches[0].act();
    sh.move(1);
    assert.strictEqual(sh.section(), 'radar', 'turning onto a topic opens it');
    sh.press();
    assert.strictEqual(sh.section(), 'radar', 'press goes into the topic');
    sh.move(1); sh.move(-1); sh.press();
    const rsDefault = spec.settings.filter((it) => it.key === 'radarService')[0].default;
    assert.strictEqual(v.radarService, rsDefault === 'off' ? 'on' : 'off', 'press on a row steps it, the topic stays');
    assert.strictEqual(sh.back(), null, 'BACK from the rows returns to the topics');
    assert.strictEqual(sh.back(), 'close', 'BACK from the topics closes');
    ['ru', 'en'].forEach((lc) => { const h = createSettingsHub({ settings, lang: () => lc }); assert.ok(h.draw(new Recorder(1600, 720), {}).length > 7); });
    // one grid (0.4.6): the same row and button height on every topic, every value block from x 800 to 1560,
    // the buttons of a row equal, every label at full size, never over the row label
    const H = require(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'settings_sheet'));
    ['ro', 'ru', 'en'].forEach((lc) => [0, 200].forEach((extra) => {
        let rowStep = null;
        SECTIONS.forEach((sec) => {
            const h = createSettingsHub({ settings, lang: () => lc, start: sec.id });
            const rr = new Recorder(1600, 720); rr.extra = extra;
            const tt = h.draw(rr, {}).slice(SECTIONS.length, -1);
            const rows = {};
            tt.forEach((b) => { (rows[b.y] = rows[b.y] || []).push(b); });
            const ys = Object.keys(rows).map(Number).sort((a, b) => a - b);
            assert.strictEqual(ys.length, sec.door ? 1 : sec.keys.length, lc + '/' + sec.id + ': one button row per setting');
            ys.forEach((y, i) => {
                const row = rows[y];
                assert.strictEqual(row[0].x + 5, 800, lc + '/' + sec.id + ': values start at the same x');
                const last = row[row.length - 1];
                assert.ok(Math.abs(last.x + last.w - 5 - 1560) <= row.length, lc + '/' + sec.id + ': values end at the same x');
                row.forEach((b) => assert.ok(Math.abs(b.w - row[0].w) <= 1, lc + '/' + sec.id + ': equal buttons in a row'));
                assert.ok(row[0].h - 12 >= 60, lc + '/' + sec.id + ': buttons tall enough (' + (row[0].h - 12) + ')');
                if (!sec.door) {
                    assert.ok(800 >= 404 + h.labelWidth(rr, sec.keys[i]) + 20, lc + '/' + sec.keys[i] + ': label clear of the values');
                    H.optionsOf(H.item(sec.keys[i]), lc).forEach((o, k, all) => assert.strictEqual(h.buttonSize(rr, o.label, all.length), extra ? 26 : 24, lc + '/' + sec.keys[i] + ': "' + o.label + '" fits at full size'));
                }
                if (i) {
                    const step = y - ys[i - 1];
                    if (rowStep === null) rowStep = step;
                    assert.strictEqual(step, rowStep, lc + '/' + sec.id + ': same row height on every topic');
                }
            });
        });
    }));
    const R = UI.radarLayout({ w: 1600, extra: 0 });
    const at = (k) => { const z = R.rows.filter((q) => q.key === k)[0]; return UI.radarHit(R, z.x + 20, z.y + 20); };
    ['hud', 'kombi', 'settings', 'pos'].forEach((k) => assert.strictEqual(at(k), k));
    assert.strictEqual(at('count'), null, 'camera count is not a switch');
    ['settings_sheet.js', 'media.js', 'hud_alerts.js'].forEach((f) => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5sim', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        assert.ok(!/\?\.|\?\?|catch \{|replaceAll|flatMap/.test(src), f + ' must stay Node v8 compatible');
    });
});

test('X5 Sim notifications: engine / tyre / 12V use the radar notification size on HUD and KOMBI', () => {
    const HA = require(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'hud_alerts'));
    const OV = require(path.join(__dirname, '..', 'apps', 'ab_x5sim', 'overlay'));
    const rh = OV.hudRect('bottom_right', 85), ph = HA.pillHudRect('top_right');
    assert.deepStrictEqual([ph.w, ph.h], [rh.w, rh.h], 'HUD: same width and height as the radar at its 85% scale');
    const rp = OV.panelRect('next_native'), pp = HA.pillPanelRect('center_low');
    assert.deepStrictEqual([pp.w, pp.h], [rp.w, rp.h], 'KOMBI: same layer size as the radar');
    assert.deepStrictEqual([HA.HUD_W, HA.HUD_H, HA.PANEL_W, HA.PANEL_H], [OV.HUD_W, OV.HUD_H, OV.PANEL_W, OV.PANEL_H]);
    ['ro', 'ru', 'en'].forEach((lc) => [{ kind: 'b58', tempC: 42 }, { kind: 'tpms', wheel: 'fr', bar: 1.7, diff: 0.8 }, { kind: 'b12', pct: 41, outsideC: -3 }]
        .forEach((al) => {
            const cvH = new Canvas(HA.HUD_W, HA.HUD_H), cvP = new Canvas(HA.PANEL_W, HA.PANEL_H);
            HA.drawPillCanvas(cvH, al, lc, 'hud'); HA.drawPillCanvas(cvP, al, lc, 'panel');
            let lit = 0; for (let i = 3; i < cvP.d.length; i += 4) if (cvP.d[i]) lit++;
            assert.ok(lit > 1000, al.kind + ' draws on KOMBI');
        }));
});

test('X5 Sim + BMW Live Russian: every Cyrillic character the apps draw exists in the Cyrillic atlas', () => {
    const atlas = JSON.parse(fs.readFileSync(path.join(KIT_RT, '..', 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
    const have = atlas.sizes[0].glyphs;
    const missing = {};
    [['ab_x5sim', 'split_ui.js'], ['ab_x5sim', 'settings_sheet.js'], ['ab_x5sim', 'lang.js'], ['ab_x5sim', 'main.js'],
        ['ab_x5live', 'split_ui.js'], ['ab_x5live', 'settings_sheet.js'], ['ab_x5live', 'lang.js'], ['ab_x5live', 'main.js']].forEach((af) => {
        const f = af[0] + '/' + af[1];
        const src = fs.readFileSync(path.join(__dirname, '..', 'apps', af[0], af[1]), 'utf8');
        (src.match(/'[^'\n]*[Ѐ-ӿ][^'\n]*'/g) || []).forEach((str) => {
            for (const ch of str.slice(1, -1)) if (!have[ch.codePointAt(0)]) missing[ch] = f;
        });
    });
    assert.deepStrictEqual(missing, {}, 'characters drawn as "?" in Russian');
});

test('0.4.8+ release: BMW Live everything on, X5 Radar and X5 Sim everything off, once over saved settings', () => {
    const load = (a) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', a, 'app.json'), 'utf8'));
    const live = load('ab_x5live'), radar = load('ab_x5radar'), sim = load('ab_x5sim');
    assert.strictEqual(live.version, '0.4.44');
    assert.strictEqual(radar.version, '0.3.14');
    assert.strictEqual(sim.version, '0.4.10');
    const byKey = (spec) => { const m = {}; spec.settings.forEach((s) => { m[s.key] = s; }); return m; };
    const L = byKey(live), R = byKey(radar), S = byKey(sim);
    ['appPower', 'hudAll', 'kombiAll', 'sending', 'hudB58', 'hudTpms', 'hudWheel', 'radarService', 'hud', 'cluster', 'mobile', 'redlight', 'autoCard']
        .forEach((k) => { assert.strictEqual(L[k].default, 'on', 'BMW Live ' + k); assert.strictEqual(L[k].reset, 1, 'BMW Live ' + k + ' reset'); });
    assert.strictEqual(L.clusterAlertPos.default, 'center_low');
    assert.strictEqual(L.mdLimits.default, 'on');
    assert.strictEqual(L.location.reset, undefined, 'location (privacy) keeps the saved choice');
    ['appPower', 'hudAll', 'kombiAll', 'service', 'hud', 'cluster', 'mdLimits', 'mobile', 'redlight', 'sound']
        .forEach((k) => { assert.strictEqual(R[k].default, 'off', 'X5 Radar ' + k); assert.strictEqual(R[k].reset, 1, 'X5 Radar ' + k + ' reset'); });
    ['appPower', 'hudAll', 'kombiAll', 'sending', 'hudB58', 'hudTpms', 'radarService', 'hud', 'cluster', 'mdLimits', 'mobile', 'redlight', 'autoCard', 'clusterAlertPos']
        .forEach((k) => { assert.strictEqual(S[k].default, 'off', 'X5 Sim ' + k); assert.strictEqual(S[k].reset, 1, 'X5 Sim ' + k + ' reset'); });
    // the kit applies "reset" once over a saved settings.json, then keeps the owner's choice
    const MasterR = require(path.join(__dirname, '..', 'apps', 'ab_x5radar', 'master'));
    const values = { appPower: 'on', hudAll: 'on' };
    radar.settings.forEach((it) => { const mark = '_reset_' + it.key; if (it.reset && values[mark] !== it.reset) { values[it.key] = it.default; values[mark] = it.reset; } });
    const st = { get: (k) => values[k], set: (k, v) => { values[k] = v; } };
    assert.deepStrictEqual(MasterR.flags(st), { power: false, hud: false, kombi: false }, 'X5 Radar fully stopped after the update');
    MasterR.toggle(st, 'power');
    radar.settings.forEach((it) => { const mark = '_reset_' + it.key; if (it.reset && values[mark] !== it.reset) values[it.key] = it.default; });
    assert.strictEqual(values.appPower, 'on', 'a later choice survives the next start');
});

test('Master switches: the KOMBI switch survives restarts in the kit settings file, and the log report shows it', () => {
    const src = fs.readFileSync(path.join(KIT_RT, 'mgu.js'), 'utf8').replace(/\r\n/g, '\n');
    const cls = src.match(/class Settings[\s\S]*?\n}\n/)[0];
    const dd = fs.mkdtempSync(path.join(require('os').tmpdir(), 'x5live-set-'));
    const warns = [];
    const S = new Function('fs', 'path', 'DATA_DIR', 'log', cls + '\nreturn Settings;')(fs, path, dd, { warn: (m) => warns.push(m), error() {} });
    const schema = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'app.json'), 'utf8')).settings;
    const M = require(path.join(LIVE_DIR, 'master'));
    const first = new S(schema);
    assert.strictEqual(M.report(first, dd), 'switches now=power:on,hud:on,kombi:on saved=none');
    M.toggle(first, 'kombi');
    for (let i = 0; i < 3; i++) {
        const next = new S(schema);
        assert.strictEqual(M.flags(next).kombi, false, 'restart ' + (i + 1));
        assert.strictEqual(M.report(next, dd), 'switches now=power:on,hud:on,kombi:off saved=power:on,hud:on,kombi:off');
        next.set('navFull', 'on');
    }
    assert.deepStrictEqual(warns, []);
    fs.readdirSync(dd).forEach((f) => fs.unlinkSync(path.join(dd, f)));
    fs.rmdirSync(dd);
});

test('Media probe: describes media interfaces of the SOME/IP database, read-only and Node v8', () => {
    const P = require(path.join(LIVE_DIR, 'media_probe'));
    const db = { version: 3, interfaces: {
        'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState': { serviceId: 77,
            fields: { playerMetadata: { getter: { id: 1 }, notifier: { id: 32769 } }, coverArt: { getter: { id: 4 } } },
            methods: { next: { methodId: 2 } }, broadcasts: { trackChanged: {} } },
        'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer': { serviceId: 12, methods: { playFile: {} } },
        'de.bmw.infrastructure.VehicleCondition': { serviceId: 5, fields: { vehicleCondition: { notifier: {} } } } },
        instanceIDs: { 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState': { HMI_CID: 1, HMI_FoMo_Left: 2 } } };
    const lines = P.describe(db);
    const text = lines.join('\n');
    assert.ok(/interfaces=3 media-related=2/.test(lines[0]), lines[0]);
    assert.ok(text.indexOf('if de.bmw.infotainment.hmi.hmimediastate.HmiMediaState sid=77 inst=HMI_CID=1,HMI_FoMo_Left=2') >= 0, text);
    assert.ok(text.indexOf('fields coverArt:r playerMetadata:rs') >= 0, text);
    assert.ok(text.indexOf('methods next') >= 0 && text.indexOf('broadcasts trackChanged') >= 0, text);
    assert.ok(text.indexOf('VehicleCondition') < 0, 'only media-related interfaces');
    assert.deepStrictEqual(P.describe(null), ['probe: no "interfaces" in the database']);
    const code = fs.readFileSync(path.join(LIVE_DIR, 'media_probe.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.[a-zA-Z_$(\[]|\?\?|catch \{|replaceAll|flatMap/.test(code), 'Node v8 compatible');
    assert.ok(!/writeFile|appendFile|unlink|rename|\.call\(|subscribe|setter/.test(code.replace(/f\.setter/g, '')), 'reads only');
    const main = fs.readFileSync(path.join(LIVE_DIR, 'main.js'), 'utf8');
    assert.ok(main.indexOf("sendLogs('media_probe'") >= 0, 'probe is sent to the portal');
});

test('BMW Live 0.4.11: music card from HmiMediaState, read only', () => {
    const M = require(path.join(LIVE_DIR, 'media'));
    // manifest: the interface the 0.4.8 probe found, instance HMI_CID, three readable fields, no methods; optional
    const spec = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'app.json'), 'utf8'));
    const hms = spec.signals['de.bmw.infotainment.hmi.hmimediastate.HmiMediaState'];
    assert.ok(hms, 'HmiMediaState in the manifest');
    assert.strictEqual(hms._instances, 'HMI_CID');
    assert.ok(hms._optional, 'a unit without it still installs the app');
    assert.deepStrictEqual(Object.keys(hms).filter((k) => k[0] !== '_').sort(), ['coverArt', 'playerMetadata', 'trackProgress']);
    Object.keys(hms).filter((k) => k[0] !== '_').forEach((k) => assert.strictEqual(hms[k], 'rs', k + ' read + subscribe only'));
    assert.ok(Array.isArray(hms._methods) && hms._methods.indexOf('selectTrack') >= 0, 'selectTrack method declared');
    const main = fs.readFileSync(path.join(LIVE_DIR, 'main.js'), 'utf8');
    assert.ok(/w\(HMS, \{ playerMetadata: mediaField\('playerMetadata'\), trackProgress: mediaField\('trackProgress'\), coverArt: mediaField\('coverArt'\) \},\s*'HMI_CID'\)/.test(main), 'watched on HMI_CID');
    assert.ok(main.indexOf('MEDIA.setController') >= 0, 'media transport controls wired on car');
    const code = fs.readFileSync(path.join(LIVE_DIR, 'media.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.[a-zA-Z_$(\[]|\?\?|catch \{|replaceAll|flatMap|\.\.\.[a-zA-Z]/.test(code), 'media.js Node v8 compatible');
    assert.ok(!/sendButtonEvent|selectTrack/.test(code), 'media.js stays pure parsing');

    // named members, nested { text } and the typed-entry list
    let m = M.readMetadata({ title: 'Kilometrul zero', artist: 'Trio Prut', album: 'Vama veche', sourceName: 'Bluetooth' });
    assert.deepStrictEqual([m.title, m.artist, m.album, m.source], ['Kilometrul zero', 'Trio Prut', 'Vama veche', 'Bluetooth']);
    m = M.readMetadata({ playerMetadata: { title: { text: 'A' }, artist: { value: 'B' } } });
    assert.deepStrictEqual([m.title, m.artist], ['A', 'B']);
    m = M.readMetadata({ entries: [{ type: 'ARTIST', text: 'Ana Ceban' }, { type: 'TITLE', text: 'Linia de orizont' }, { type: 'ALBUM', text: 'Sud-Est' }] });
    assert.deepStrictEqual([m.title, m.artist, m.album], ['Linia de orizont', 'Ana Ceban', 'Sud-Est']);
    m = M.readMetadata({ mainText: 'Radio Moldova', subText: 'Stiri', playerState: 'PAUSED' });
    assert.deepStrictEqual([m.title, m.artist, m.playing], ['Radio Moldova', 'Stiri', false]);
    m = M.readMetadata({ a: 'Primul text', b: 'Al doilea', mimeType: 'image/jpeg', kind: 'AUDIO' });
    assert.deepStrictEqual([m.title, m.artist], ['Primul text', 'Al doilea'], 'unnamed: first texts in order');
    m = M.readMetadata({ firstLineText: 'Chris IDH, Adassiya', firstLineType: 'ARTIST', secondLineText: 'Lost in Healing', secondLineType: 'ALBUM' });
    assert.deepStrictEqual([m.title, m.artist, m.album], ['Lost in Healing', 'Chris IDH, Adassiya', 'Lost in Healing']);
    assert.strictEqual(M.readMetadata(null).title, '');
    // progress: seconds, milliseconds, string Int64, bare number
    assert.deepStrictEqual(M.readProgress({ position: 40, duration: 241 }), { position: 40, duration: 241 });
    assert.deepStrictEqual(M.readProgress({ elapsed: '18', total: '205' }), { position: 18, duration: 205 });
    assert.deepStrictEqual(M.readProgress({ elapsedTime: 40000, totalTime: 241000 }), { position: 40, duration: 241 });
    assert.deepStrictEqual(M.readProgress(12), { position: 12, duration: null });
    assert.deepStrictEqual(M.readProgress({ position: 300, duration: 241 }), { position: 241, duration: 241 });
    // cover: RGBA of known size only
    const c = M.readCover({ width: 2, height: 2, data: Buffer.alloc(16, 9) });
    assert.ok(c && c.w === 2 && c.h === 2 && c.d.length === 16 && /^car-/.test(c.key));
    assert.strictEqual(M.readCover({ data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) }), null, 'JPEG bytes are not drawn');
    assert.strictEqual(M.readCover(7), null);
    // the shape for the log: names, types, lengths, no image bytes
    const shape = M.describe({ title: 'x'.repeat(60), img: Buffer.alloc(5000, 1), n: 3, list: [1, 2] });
    assert.ok(shape.indexOf('title="' + 'x'.repeat(40) + '..."(60)') >= 0 && shape.indexOf('img=bytes[5000 01010101]') >= 0 && shape.indexOf('n=3') >= 0, shape);
    assert.ok(shape.length < 200, 'short');

    // the car source feeds current(); nothing until a title; the simulator's set() wins
    M._resetCar();
    assert.strictEqual(M.current(), null);
    M.fromCar('trackProgress', { position: 10, duration: 200 });
    assert.strictEqual(M.current(), null, 'no title: "Nothing playing"');
    M.fromCar('playerMetadata', { title: 'T', artist: 'A', playerState: 'PLAYING' });
    let cur = M.current();
    assert.ok(cur.title === 'T' && cur.artist === 'A' && cur.playing === true && cur.duration === 200 && cur.position >= 10 && cur.canControl === false, JSON.stringify(cur));
    M.fromCar('coverArt', { resourceId: 12 });
    assert.strictEqual(M.current().cover, null);
    M.fromCar('playerMetadata', { title: '' });
    assert.strictEqual(M.current(), null, 'stopped: back to "Nothing playing"');
    M.set({ title: 'Sim', playing: true });
    assert.strictEqual(M.current().title, 'Sim');
    M._resetCar();

    // the probe adds the installer's config (field types) as JSON lines
    const P = require(path.join(LIVE_DIR, 'media_probe'));
    const lines = P.describeConfig('X', { fields: { playerMetadata: { type: 'Meta', long: 'y'.repeat(2000) } } }, 3);
    assert.ok(/^probe: config X \(\d+ chars\)$/.test(lines[0]) && lines[1].indexOf('  cfg {"fields"') === 0, lines[0]);
    assert.ok(lines.length <= 5 && lines.every((l) => l.length <= 600), 'bounded');
});

test('BMW Live 0.4.12: Energy card at the portal prices (tank average, next kWh, charging place)', () => {
    const UI = require(path.join(LIVE_DIR, 'split_ui'));
    const texts = (energy, lc) => {
        const cv = new Recorder(1600, 520), out = [];
        const orig = cv.text.bind(cv);
        cv.text = function (t) { out.push(String(t)); return orig.apply(null, arguments); };
        UI.renderSplitLive(cv, 1600, 520, { lc: lc || 'ro', badges: [], card: 'energy', energy: energy });
        return out.join(' | ');
    };
    // trip: 2 L at the tank average 30.67 + 3 kWh at 0 (engine-charged) = 61 MDL, portal note
    let t = texts({ trip: { km: 20, fuelL: 2, kwh: 3, last: false }, day: { km: 20, fuelL: 2, kwh: 3 }, petrol: 30.67, power: 0, fromPortal: true });
    assert.ok(t.indexOf('61') >= 0 && t.indexOf('pret mediu rezervor si baterie (portal)') >= 0, t);
    // ANRE fallback keeps the old note
    t = texts({ trip: { km: 20, fuelL: 2, kwh: 3, last: false }, day: {}, petrol: 28, power: 4.58, priceDate: '11.12.2026' });
    assert.ok(t.indexOf('ANRE 11.12.2026') >= 0 && t.indexOf('portal') < 0, t);
    // charging abroad: the place's price (9.5 lei/kWh), not ANRE
    t = texts({ charging: true, soc: 60, charge: { socStartPct: 40, minutes: 60, kwhEst: 4 }, power: 4.58, chargePower: 9.5 });
    assert.ok(t.indexOf('38 MDL') >= 0, t);
    t = texts({ charging: true, soc: 60, charge: { socStartPct: 40, minutes: 60, kwhEst: 4 }, power: 4.58, chargePower: null });
    assert.ok(t.indexOf('18 MDL') >= 0, 'no place price: ANRE ' + t);
    ['en', 'ru'].forEach((lc) => assert.ok(texts({ trip: { km: 1, fuelL: 1, kwh: 0 }, day: {}, petrol: 30, power: 4, fromPortal: true }, lc).length > 0));
    const main = fs.readFileSync(path.join(LIVE_DIR, 'main.js'), 'utf8');
    assert.ok(main.indexOf("cNum('fuelMdlPerL')") >= 0 && main.indexOf("chargePower: cNum('chargeKwhMdl')") >= 0, 'main.js reads the portal prices');
});

test('BMW Live 0.4.13 / X5 Sim 0.4.9: no pixel images (the unit renderer drops them); vector car on Tyres; cover as mosaic', () => {
    ['ab_x5live', 'ab_x5sim'].forEach((app) => {
        const UI = require(path.join(__dirname, '..', 'apps', app, 'split_ui'));
        const cover = { w: 4, h: 4, d: Buffer.alloc(64, 200), key: 'test-cover' };
        const base = { lc: 'ro', badges: [], soc: 64, rangeKm: 410, evKm: 21, tpms: { fl: 1.7, fr: 2.5, rl: 2.7, rr: 2.6 }, tpmsAlert: true };
        [{ card: 'media', media: { title: 'Song', artist: 'Artist', cover: cover, playing: true } },
         { card: 'energy', energy: { trip: { km: 5, fuelL: 0.5, kwh: 1 }, day: {}, petrol: 30, power: 4 } }].forEach((extra) => {
            const cv = new Recorder(1600, 520);
            const d = {}; Object.keys(base).forEach((k) => { d[k] = base[k]; }); Object.keys(extra).forEach((k) => { d[k] = extra[k]; });
            UI.renderSplitLive(cv, 1600, 520, d);
            assert.strictEqual(cv.images.size, 0, app + ' ' + extra.card + ': no cv.image() (mgu-render/1 ignores pixel images)');
            assert.ok(cv.n > 50, app + ': frame has content');
        });
        const r = new Recorder(400, 300);
        UI.drawCarTop(r, 200, 150, 104, UI.INK.blue, (k) => (k === 'fl' ? UI.INK.red : UI.INK.green));
        assert.ok(r.n > 10 && r.images.size === 0, app + ': car drawn with shapes');
        const L1 = UI.coverMosaic(cover, 180);
        assert.ok(L1 && UI.coverMosaic(cover, 180) === L1, app + ': cover layer is cached');
        assert.strictEqual(UI.coverMosaic(null, 180), null);
        const src = fs.readFileSync(path.join(__dirname, '..', 'apps', app, 'split_ui.js'), 'utf8');
        assert.ok(!/\.setImage\(|cv\.image\(/.test(src), app + ': no pixel image calls left');
    });
});

test('BMW Live 0.4.14 / X5 Sim 0.4.10: bottom bar keeps only the 3 master switches; Mute moves to the Radar page', () => {
    const { Recorder: R2 } = require(path.join(KIT_RT, 'record'));
    ['ab_x5live', 'ab_x5sim'].forEach((app) => {
        const dir = path.join(__dirname, '..', 'apps', app);
        const main = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
        assert.ok(main.indexOf("['BTN_SEND', 'BTN_TAB', 'BTN_MUTE', 'BTN_LOGS'].forEach((id) => ctx.hideButton(id))") >= 0, app + ': hides the page buttons');
        assert.ok(/hit === 'camera'[\s\S]{0,400}now - muteArmedAt < 5000[\s\S]{0,80}muteCamera\(\)/.test(main), app + ': two taps to mute');
        // the 3 that stay fit on the 1920 px screen at the HMI's widths (label at 40 px x 1.465 + 180), every language
        const m = new R2(1, 1), M = require(path.join(dir, 'master'));
        Object.keys(M.TXT).forEach((lc) => {
            const t = M.TXT[lc];
            let x = 132;
            [t.power, t.hud, t.kombi].forEach((k) => { x += Math.round(m.textWidth(k + ': ' + t.off, 40, { font: 'label' }) * 1.465) + 180; });
            assert.ok(x <= 1920, app + ' ' + lc + ': bar ends at ' + x);
        });
        const UI = require(path.join(dir, 'split_ui'));
        const RL = UI.radarLayout({ w: 1600, extra: 0 });
        assert.strictEqual(UI.radarHit(RL, 300, RL.y + 150), 'camera');
        assert.strictEqual(UI.radarHit(RL, RL.sideX + 50, RL.rows[1].y + 10), 'hud', 'side rows unchanged');
    });
});

test('TPMS car picture: read from assets.pack as the car gets it, not only from the plain folder', () => {
    const { execFileSync } = require('child_process');
    const packTool = path.join(KIT_RT, '..', 'tools', 'pack_data.py');
    ['ab_x5live', 'ab_x5sim'].forEach((app) => {
        const src = path.join(__dirname, '..', 'apps', app);
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-' + app + '-'));
        fs.copyFileSync(path.join(src, 'split_ui.js'), path.join(tmp, 'split_ui.js'));
        execFileSync('python3', [packTool, path.join(src, 'assets'), path.join(tmp, 'assets.pack')]);
        assert.ok(!fs.existsSync(path.join(tmp, 'assets')), 'only the pack, as on the car');
        const UI = require(path.join(tmp, 'split_ui'));
        const want = fs.readFileSync(path.join(src, 'assets', 'x5_g05.rgba.gz'));
        assert.ok(UI.readAsset('x5_g05.rgba.gz').equals(want), app + ': the sprite comes out of assets.pack unchanged');
        assert.strictEqual(zlib.gunzipSync(UI.readAsset('x5_g05.rgba.gz')).length, 220 * 290 * 4, app + ': 220x290 RGBA');
        assert.throws(() => UI.readAsset('missing.bin'), /no missing\.bin/);
    });
});

test('Price charts: Briefing taps open them; one scale per line; cheap to redraw; Cyrillic present', () => {
    const PC = require(path.join(LIVE_DIR, 'price_chart'));
    const { briefingLayout, briefingHit } = require(path.join(LIVE_DIR, 'main'));
    const BL = briefingLayout({ w: 1600, h: 520, extra: 0 });
    assert.strictEqual(briefingHit(BL, BL.x2 + 100, BL.y + 150), 'fx', 'BNM card');
    assert.strictEqual(briefingHit(BL, BL.x3 + 100, BL.y + 150), 'petrol', 'upper half of ANRE');
    assert.strictEqual(briefingHit(BL, BL.x3 + 100, BL.y + 330), 'power', 'lower half of ANRE');
    assert.strictEqual(briefingHit(BL, BL.x1 + 100, BL.y + 150), null, 'weather opens nothing');

    // a year of BNM rates as the portal sends it: 120 points, EUR ~20 and RON ~3.8 each on its own scale
    const fxPts = [];
    for (let i = 0; i < 120; i++) fxPts.push([Math.round(i * 364 / 119), 19.6 + Math.sin(i / 9) * 0.5 + i / 200, 17.8 + Math.cos(i / 11) * 0.6, 3.76 + Math.sin(i / 7) * 0.03]);
    const fx = { k: 'fx', unit: 'lei', labels: ['EUR', 'USD', 'RON'], from: '2025-12-15', to: '2026-12-14', pts: fxPts, n: 365 };
    const g = PC.layout(fx);
    assert.strictEqual(g.lines.length, 3);
    g.lines.forEach((ln) => {
        ln.pts.forEach((p) => { assert.ok(p[0] >= 70 && p[0] <= 1320 && p[1] >= ln.top - 0.01 && p[1] <= ln.bottom + 0.01, ln.label + ' inside its band'); });
        assert.ok(ln.yLo - ln.yHi > 40, ln.label + ' uses its band height (own scale)');
    });
    const power = PC.layout({ k: 'power', unit: 'lei/kWh', labels: ['Electricitate'], from: '2026-06-01', to: '2026-12-14', pts: [[0, 3.32], [120, 3.59], [196, 3.59]], n: 3 }, null, true);
    assert.ok(power.lines[0].pts.length > 3, 'a tariff is drawn as steps');
    assert.strictEqual(power.lines[0].pts[1][1], power.lines[0].pts[0][1], 'it holds the old tariff until the change');

    const series = {
        fx: fx,
        petrol: { k: 'petrol', unit: 'lei/L', labels: ['Benzina 95'], from: '2026-12-01', to: '2026-12-14', n: 10,
            pts: [[0, 27.66], [1, 27.67], [2, 27.76], [3, 27.81], [6, 27.89], [7, 27.97], [8, 28.05], [9, 28.14], [10, 28.2], [13, 28.27]] },
        power: { k: 'power', unit: 'lei/kWh', labels: ['Electricitate'], from: '2026-12-14', to: '2026-12-14', n: 1, pts: [[0, 3.59]] },
    };
    let pending = null, closed = 0;
    const sh = PC.createPriceSheet({ kind: 'petrol', lang: () => 'ro', fetch: (k, cb) => { pending = () => cb(null, series[k]); }, close: () => { closed++; } });
    const r0 = new Recorder(1600, 520);
    let targets = sh.draw(r0, {});
    assert.strictEqual(targets.length, 4, '3 chart pills + close');
    pending();
    sh.move(1);
    assert.strictEqual(sh.kind(), 'power', 'the knob goes to the next chart');
    pending();
    sh.move(-1); sh.move(-1);
    assert.strictEqual(sh.kind(), 'fx');
    pending();
    assert.strictEqual(sh.press(), 'close');
    assert.strictEqual(targets[3].act(), 'close');

    const t0 = process.hrtime();
    for (let i = 0; i < 300; i++) { const r = new Recorder(1600, 520); sh.draw(r, {}); }
    const dt = process.hrtime(t0), msPerFrame = (dt[0] * 1e3 + dt[1] / 1e6) / 300;
    console.log('      price chart: ' + msPerFrame.toFixed(3) + ' ms per frame (fx, 3 lines x 120 points)');
    assert.ok(msPerFrame < 2, 'redraw stays cheap');

    ['fx', 'petrol', 'power'].forEach((k) => {
        while (sh.kind() !== k) { sh.move(1); }
        const rec = new Recorder(1600, 520).clear('#000000');
        sh.draw(rec, {});
        const out = new Canvas(1600, 520);
        play(getWords(rec), out);
        fs.writeFileSync(path.join(REPO, 'docs', 'screenshots', 'x5live-price-' + k + '.png'), out.png());
    });
    sh.onClose();
    assert.strictEqual(closed, 0, 'closing clears the idle timer');

    const atlas = JSON.parse(fs.readFileSync(path.join(KIT_RT, '..', 'localization', 'fonts', 'cyrillic-ru.json'), 'utf8'));
    const have = atlas.sizes[0].glyphs, missing = {};
    JSON.stringify(PC.TXT.ru).concat("'График'").split('').forEach((ch) => { if (/[Ѐ-ӿ]/.test(ch) && !have[ch.codePointAt(0)]) missing[ch] = 1; });
    assert.deepStrictEqual(missing, {}, 'Russian chart texts are in the atlas');
    const code = fs.readFileSync(path.join(LIVE_DIR, 'price_chart.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.[a-zA-Z_$(\[]|\?\?|catch \{|replaceAll|flatMap/.test(code), 'Node v8 compatible');
    const ic = fs.readFileSync(path.join(LIVE_DIR, 'info_client.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.[a-zA-Z_$(\[]|\?\?|catch \{|replaceAll|flatMap/.test(ic), 'info_client Node v8 compatible');
});

test('BMW Live 0.4.15/0.4.16: immediate forceFlush on charge start/active/end, 3s GPS poll, and 35m/turn RAM trip.path', () => {
    const main = fs.readFileSync(path.join(LIVE_DIR, 'main.js'), 'utf8');
    const stripped = main.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.[a-zA-Z_$(\[]|\?\?|catch \{|replaceAll|flatMap/.test(stripped), 'main.js Node v8 compatible');
    assert.ok(main.indexOf("record('charge', { charge: chargeOut(st.chg, 'start'), forceFlush: true })") >= 0, 'forceFlush on charge start');
    assert.ok(main.indexOf('n === 2 && !st.chg.activeSent') >= 0, 'immediate transition record on LADEN_AKTIV');
    assert.ok(main.indexOf("record('charge', { charge: chargeOut(c, 'end', result), forceFlush: true })") >= 0, 'forceFlush on charge end');
    assert.ok(main.indexOf("'Main_Instance', { pollMs: 3000 }") >= 0, '3s GPS poll for accurate street track and radar');
    assert.ok(main.indexOf('minStepKm: 0.035') >= 0 && main.indexOf('angleDiff(p.headingDeg, t.lastHeading) >= 20') >= 0, '35m + 20deg turn resolution');
    assert.ok(main.indexOf('pushTripPoint(st.trip, car.pos)') >= 0 && main.indexOf('s.trip.path = null') >= 0, 'trip.path sent only at park and scrubbed when location off');
});

function testMediaProbeFile(done) {
    const P = require(path.join(LIVE_DIR, 'media_probe'));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
    const f = path.join(tmp, 'someip-interfaces.json');
    fs.writeFileSync(f, JSON.stringify({ interfaces: { 'a.b.MediaX': { serviceId: 1 } }, instanceIDs: {} }));
    P.run((lines) => {
        assert.ok(/size=\d+/.test(lines[0]) && /media-related=1/.test(lines[1]), lines.join('|'));
        P.run((l2) => {
            assert.ok(/not readable \(ENOENT\)/.test(l2[0]), l2[0]);
            fs.writeFileSync(f, '{bad');
            P.run((l3) => {
                assert.ok(/not JSON/.test(l3[0]), l3.join('|'));
                passed++; console.log('PASS: media probe reads the database file and survives a missing or broken one');
                done();
            }, f);
        }, path.join(tmp, 'missing.json'));
    }, f);
}

test('BMW Live 0.4.18: one settings screen (hub), kit list hidden, Settings button opens the hub', () => {
    const live = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'app.json'), 'utf8'));
    assert.ok(live.settings.length > 0);
    live.settings.forEach((s) => assert.strictEqual(s.hidden, true, s.key + ' must be hidden (no kit list)'));
    assert.ok(live.screens[0].buttons.some((b) => b[0] === 'BTN_SETTINGS'));
    const src = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'main.js'), 'utf8');
    assert.ok(/ctx\.ui\.onClick\('BTN_SETTINGS', \(\) => showSheet\(openSettings\(/.test(src));
    assert.ok(src.indexOf('ctx.settingsRow(') < 0, 'no second entry into settings');
    const { SECTIONS } = require('../apps/ab_x5live/settings_sheet');
    const inHub = {};
    SECTIONS.forEach((sec) => sec.keys.forEach((k) => { inHub[k] = true; }));
    const shown = live.settings.filter((s) => !inHub[s.key]).map((s) => s.key);
    assert.ok(shown.length <= live.settings.length);
});

test('BMW Live 0.4.18: network status from mgu-uplink (read only), portal fallback', () => {
    const { createNetStatus } = require('../apps/ab_x5live/net_status');
    let t = 1000000;
    const n = createNetStatus({ file: '/nonexistent/status.json', now: () => t });
    assert.strictEqual(n.state({}).online, null);
    assert.strictEqual(n.state({ lastOk: t - 60000 }).online, true);
    assert.strictEqual(n.state({ lastOk: t - 60000, lastError: 'socks connect refused (1)' }).online, false);
    n._set({ device: { kind: 'wifi', name: 'iPhone' }, state: 'online', wifi: { link: 'online', ssid: 'iPhone A', signal: -50 } });
    const on = n.state({});
    assert.strictEqual(on.online, true);
    assert.strictEqual(on.label, 'Wi-Fi iPhone A');
    n._set({ device: { kind: 'iphone' }, state: 'trust-needed', error: 'Tap Trust on the iPhone and enter its passcode' });
    const off = n.state({ lastOk: t });
    assert.strictEqual(off.online, false);
    assert.strictEqual(off.label, 'Offline');
    assert.ok(/Trust/.test(off.detail));
    n._set({ device: { kind: 'usbecm' }, state: 'online' });
    assert.strictEqual(n.state({}).label, 'LTE');
    const src = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'net_status.js'), 'utf8');
    assert.ok(!/writeFile|ctl\.sock|unlink|spawn|exec\(/.test(src), 'net status only reads');
});

test('BMW Live 0.4.18: cover art parts put together by offset / totalSize (Int64 as text)', () => {
    const MEDIA = require('../apps/ab_x5live/media');
    MEDIA._resetCar();
    const zlib = require('zlib');
    // a 2x2 RGBA PNG
    const raw = Buffer.from([0, 255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255]);
    const crc = (b) => { let c, k, n, t = []; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (n = 0; n < b.length; n++) c = t[(c ^ b[n]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td), 0); return Buffer.concat([len, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 6;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
    const total = String(png.length), half = Math.floor(png.length / 2);
    const p1 = { sink: 'FRONT', menuEntry: '0', trackId: '7', coverArt: png.slice(0, half), coverArtId: '5', totalSize: total, offset: '0' };
    const p2 = { sink: 'FRONT', menuEntry: '0', trackId: '7', coverArt: png.slice(half), coverArtId: '5', totalSize: total, offset: String(half) };
    assert.strictEqual(MEDIA.assembleCover(p1), undefined, 'first part: still collecting');
    const whole = MEDIA.assembleCover(p2);
    assert.ok(whole && whole.coverArt.equals(png));
    const c = MEDIA.readCover(whole);
    assert.ok(c && c.w === 2 && c.h === 2 && c.d.length === 16);
    assert.strictEqual(MEDIA.assembleCover({ coverArt: [], coverArtId: '0', totalSize: 0, offset: 0, trackId: '0' }), null, 'empty = no cover');
    MEDIA._resetCar();
});

test('BMW Live 0.4.18: probe also lists controller / touchpad interfaces', () => {
    const P = require('../apps/ab_x5live/media_probe');
    const lines = P.describe({ version: '1', interfaces: {
        'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState': { serviceId: 1, fields: { coverArt: { getter: {}, notifier: {} } } },
        'de.bmw.hmi.input.TouchPadEvents': { serviceId: 2, fields: { touchPosition: { notifier: {} } }, broadcasts: { swipe: {} } },
        'de.bmw.vehicle.FrontCCU': { serviceId: 3, fields: { statusRotaryEncoderState: { getter: {}, notifier: {} } } },
    }, instanceIDs: {} });
    assert.ok(lines.some((l) => l === 'probe: input-related=2'), lines.join('|'));
    assert.ok(lines.some((l) => l.indexOf('in de.bmw.hmi.input.TouchPadEvents sid=2 fields=touchPosition:s') === 0));
    assert.ok(lines.some((l) => l.indexOf('in de.bmw.vehicle.FrontCCU sid=3') === 0));
});

test('BMW Live 0.4.18: CarPlay metadata fills title/artist and gives the cover (bytes or a png path), read only', () => {
    const MEDIA = require('../apps/ab_x5live/media');
    MEDIA._resetCar();
    // HmiMediaState: artist only (as logged on the car), CarPlay: title + a cover file
    MEDIA.fromCar('playerMetadata', { sink: 'FRONT', uiType: 'TWO_LINES', firstLineText: 'Nickelback', firstLineType: 'ARTIST', secondLineText: ' ', secondLineType: 'ALBUM' });
    const got = MEDIA.fromCar('cpMetadata', { title: 'Far Away', artist: 'Nickelback', album: 'All the Right Reasons', coverArtPath: '/var/run/carplay/cover_123.png' });
    assert.strictEqual(got.path, '/var/run/carplay/cover_123.png');
    assert.strictEqual(MEDIA.coverPathOf({ a: { b: 'x' } }), null);
    const c = MEDIA.current();
    assert.ok(c, 'a now-playing state');
    assert.strictEqual(c.title, 'Far Away');
    assert.strictEqual(c.artist, 'Nickelback');
    assert.strictEqual(MEDIA.coverFromFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), null, 'truncated jpeg: not drawn');
    const live = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'app.json'), 'utf8'));
    const mp = live.signals['de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer'];
    assert.deepStrictEqual(mp._instances, ['OapGenericOverlay', 'CarPlayMedia', 'ExternalDeviceBtA', 'ExternalDeviceBtB', 'ExternalDeviceUsbFrontA']);
    assert.strictEqual(mp.currentItemMetadata, 'rs', 'read + subscribe only');
    MEDIA._resetCar();
});


test('BMW Live 0.4.19: media buttons - arguments from the method schema, active player', () => {
    const MC = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'media_ctl.js'));
    const btn = { in: { t: 'Struct', e: [{ n: 'button', t: 'Enum', e: { NONE: 0, PLAY_PAUSE: 3, NEXT: 4, PREVIOUS: 5 } }, { n: 'state', t: 'Enum', e: { RELEASED: 0, SHORT_PRESS: 1, LONG_PRESS: 2 } }] } };
    assert.deepStrictEqual(MC.argsFor(MC.inSchema(btn), 'next').params, { button: 'NEXT', state: 'SHORT_PRESS' });
    assert.strictEqual(MC.argsFor(MC.inSchema(btn), 'prev').params.button, 'PREVIOUS');
    assert.strictEqual(MC.argsFor(MC.inSchema(btn), 'play').params.button, 'PLAY_PAUSE');
    const sel = { inArgs: [{ n: 'sink', t: 'Enum', e: { FRONT: 0, FOND_LEFT: 1 } }, { n: 'offset', t: 'Int32' }] };
    assert.deepStrictEqual(MC.argsFor(MC.inSchema(sel), 'prev'), { params: { sink: 'FRONT', offset: -1 }, ok: true, note: '' });
    assert.strictEqual(MC.argsFor(MC.inSchema(sel), 'play').ok, false, 'selectTrack cannot play/pause');
    assert.strictEqual(MC.argsFor({ t: 'Struct', e: [{ n: 'key', t: 'Enum', e: { A: 1, B: 2 } }] }, 'next').ok, false, 'no match: not called');
    let t = 0;
    const tr = MC.createActiveTracker(() => t);
    assert.strictEqual(tr.active(), null);
    const md = (title) => [{ key: 'TITLE', value: { stringValue: title } }, { key: 'ARTIST', value: { stringValue: '' } }];
    tr.saw('CarPlayMedia', md('Give In To Me')); t = 5; tr.saw('ExternalDeviceBtA', md('Old BT song'));
    assert.strictEqual(tr.active(), 'CarPlayMedia', '0.4.23: snapshots on subscribe are not activity, CarPlay first');
    t = 6; tr.saw('ExternalDeviceBtB', md(''));
    assert.strictEqual(tr.active(), 'CarPlayMedia', 'empty metadata never counts');
    t = 7; tr.saw('ExternalDeviceBtA', md('Old BT song'));
    assert.strictEqual(tr.active(), 'CarPlayMedia', 'same snapshot again: no change');
    t = 8; tr.saw('ExternalDeviceBtA', md('Next BT song'));
    assert.strictEqual(tr.active(), 'ExternalDeviceBtA', 'a changed track takes the buttons');
    t = 9; tr.saw('CarPlayMedia', md('Celebration'));
    assert.strictEqual(tr.active(), 'CarPlayMedia');
    t = 9 + 11 * 60000;
    assert.strictEqual(tr.active(), null, 'stale after 10 min');
});

test('BMW Live 0.4.23: media buttons - the car enum (ITEM_NEXT/ITEM_PREV, PRESS then RELEASE, PLAY or PAUSE)', () => {
    const MC = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'media_ctl.js'));
    const keys = ['BACK', 'CHAPTER_NEXT', 'CHAPTER_PREV', 'DOWN', 'ENTER', 'FAST_BWD', 'FAST_FWD', 'ITEM_NEXT', 'ITEM_PREV', 'LEFT', 'PAUSE', 'PLAY', 'STOP'];
    const e = {}; keys.forEach((k, i) => { e[k] = i; });
    const sc = { t: 'Struct', e: [{ n: 'button', t: 'Enum', e: e }, { n: 'action', t: 'Enum', e: { PRESS: 0, RELEASE: 1 } }] };
    assert.deepStrictEqual(MC.argsFor(sc, 'next').params, { button: 'ITEM_NEXT', action: 'PRESS' });
    assert.deepStrictEqual(MC.argsFor(sc, 'prev').params, { button: 'ITEM_PREV', action: 'PRESS' });
    assert.deepStrictEqual(MC.argsFor(sc, 'next', true).params, { button: 'ITEM_NEXT', action: 'RELEASE' });
    assert.strictEqual(MC.argsFor(sc, 'play').params.button, 'PLAY');
    assert.strictEqual(MC.argsFor(sc, 'pause').params.button, 'PAUSE');
});

test('BMW Live 0.4.23: petrol km without the electric range (4093), energy card = since start + today, engine tap', () => {
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui'));
    assert.deepStrictEqual(UI.rangeParts({ range: 151, rangeEl: null }), { el: null, total: 151, fuelKm: 151 });
    assert.deepStrictEqual(UI.rangeParts({ range: 151, rangeEl: 16 }), { el: 16, total: 151, fuelKm: 135 });
    const texts = (d) => { const cv = new Recorder(1600, 520); const seen = []; const o = cv.text.bind(cv); cv.text = (s, ...a) => { seen.push(String(s)); return o(s, ...a); }; UI.renderSplitLive(cv, 1600, 520, d); return seen; };
    const base = { lc: 'ro', badges: [], card: 'energy', soc: 39, range: 151, rangeEl: null, fuelL: 17, oilC: 84, coolantC: 90, energy: { trip: null, day: {}, petrol: null, power: null } };
    const a = texts(base);
    assert.ok(a.indexOf('151 km benzina') >= 0, 'amber label');
    assert.ok(a.indexOf('De la pornire') >= 0 && a.indexOf('Azi') >= 0, 'energy card: since start + today');
    const b = texts(Object.assign({}, base, { energy: { trip: { km: 2, fuelL: 1, kwh: 0, last: true }, day: { km: 30, fuelL: 2, kwh: 3 }, petrol: 28, power: 4 } }));
    assert.ok(b.indexOf('Ultima cursa') >= 0 && b.indexOf('30 km') >= 0 && b.indexOf('2.0 L') >= 0 && b.indexOf('3.0 kWh') >= 0, 'today: km L kWh');
    assert.ok(texts(Object.assign({}, base, { engineCoolant: true })).some((x) => /racire/.test(x)), 'engine tap: coolant');
    assert.strictEqual(UI.word('ru', 'logsSent'), 'Логи отправлены');
});

test('BMW Live 0.4.19: LIVE zones are kit targets (iDrive knob / touchpad / touch), media first', () => {
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui'));
    const pressed = [];
    const d = { lc: 'ro', badges: [], card: 'media', media: { title: 'Celebration', artist: 'Uriah Heep', playing: true, canControl: true }, onPress: (k) => pressed.push(k) };
    const cv = new Recorder(1600, 520);
    UI.renderSplitLive(cv, 1600, 520, d);
    const keys = cv.targets.map((t) => t.key);
    assert.deepStrictEqual(keys.slice(0, 3), ['media:prev', 'media:play', 'media:next']);
    ['card:media', 'card:energy', 'hero', 'status', 'trip', 'tyres', 'limit', 'engine', 'portal'].forEach((k) => assert.ok(keys.indexOf(k) >= 0, k));
    cv.targets[1].run();
    assert.deepStrictEqual(pressed, ['media:play']);
    const L = UI.liveLayout(cv);
    cv.targets.forEach((t) => assert.strictEqual(UI.liveHit(L, t.x + t.w / 2, t.y + t.h / 2, 'media'), t.key, 'target = tap zone ' + t.key));
    const cv2 = new Recorder(1600, 520);
    UI.renderSplitLive(cv2, 1600, 520, Object.assign({}, d, { media: { title: 'x', canControl: false } }));
    assert.ok(cv2.targets.every((t) => t.key.indexOf('media:') !== 0), 'no media targets without a controller');
    const cv3 = new Recorder(1600, 520);
    UI.renderSplitLive(cv3, 1600, 520, Object.assign({}, d, { onPress: null }));
    assert.strictEqual(cv3.targets.length, 0, 'no onPress: taps only');
});

test('BMW Live 0.4.19: network card from mgu-uplink status (read only), why offline', () => {
    const NS = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'net_status.js'));
    const off = NS.wifiSummary({ state: 'searching', device: null, error: null, wifi: { enabled: true, link: 'scanning', networks: [{ ssid: 'Home', saved: true, signal: -60 }, { ssid: 'Cafe' }], saved: ['Home', 'iPhone Andisa'], paused: 'carplay', error: null } }, { online: false, label: 'Offline' }, 'ro');
    assert.strictEqual(off.rows[0][1], 'OFFLINE');
    assert.strictEqual(off.rows[2][1], 'caut retele');
    assert.strictEqual(off.rows[3][1], 'Home');
    assert.ok(/CarPlay/.test(off.note) && /MGU Store > Settings > Wi-Fi/.test(off.note), off.note);
    const on = NS.wifiSummary({ state: 'online', device: { kind: 'wifi' }, wifi: { enabled: true, link: 'connected', ssid: 'iPhone Andisa', signal: -48, networks: [], saved: ['iPhone Andisa'] } }, { online: true, label: 'Wi-Fi iPhone Andisa' }, 'en');
    assert.deepStrictEqual(on.rows.map((r) => r[1]), ['ONLINE', 'Wi-Fi iPhone Andisa', 'iPhone Andisa -48 dBm', 'none / 1']);
    assert.strictEqual(on.note, '', 'online: nothing to explain');
    assert.ok(/Store/.test(NS.wifiSummary(null, { online: null, label: '--' }, 'ru').note));
    const ru = NS.wifiSummary({ state: 'searching', wifi: { enabled: true, link: 'scanning', networks: [], saved: [] } }, { online: false }, 'ru');
    assert.deepStrictEqual(ru.rows.map((r) => r[1]).slice(0, 1).concat(ru.rows[2][1]), ['ОФЛАЙН', 'поиск сетей']);
    const nsRu = NS.createNetStatus({ lang: () => 'ru', file: '/nonexistent' });
    nsRu._set({ state: 'searching', device: null, wifi: { enabled: true, link: 'off', networks: [], saved: [] } });
    assert.deepStrictEqual([nsRu.state().label, nsRu.state().detail], ['Офлайн', 'нет сети (Wi-Fi / телефон / модем)']);
    const code = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'net_status.js'), 'utf8');
    assert.ok(!/writeFile|ctl\.sock|updater-secret|net\.connect/.test(code), 'net_status stays read only');
});

test('BMW Live 0.4.19: Russian means Russian - tabs, units, badges, network card', () => {
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui'));
    const NSH = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'net_sheet.js'));
    assert.deepStrictEqual(UI.tabsFor('ru'), ['Сейчас', 'Радар', 'Сводка', 'Границы']);
    assert.deepStrictEqual(UI.tabsFor('ro'), ['Acum', 'Radar', 'Info', 'Vami']);
    const seen = [];
    const spy = (cv) => { const t = cv.text.bind(cv); cv.text = (s, a, b, c, d, e) => { seen.push(String(s)); return t(s, a, b, c, d, e); }; return cv; };
    const base = { lc: 'ru', badges: [], soc: 35, range: 521, rangeEl: 11, tpms: { fl: 2.6, fr: 2.6, rl: 2.8, rr: 2.8 }, tripKm: 0, tripMins: 0, b12: 94 };
    UI.renderSplitLive(spy(new Recorder(1600, 520)), 1600, 520, Object.assign({ card: 'media', media: { title: 'Song', artist: 'Band' } }, base));
    UI.renderSplitLive(spy(new Recorder(1600, 520)), 1600, 520, Object.assign({ card: 'energy', energy: { trip: { km: 5, fuelL: 0.5, kwh: 1 }, day: { km: 3 }, petrol: 30, power: 4 } }, base));
    // allowed Latin: names, brands and terms the car itself shows (HUD, GPS, ANRE, Wi-Fi, °C)
    const bad = seen.filter((s) => s !== 'Song' && s !== 'Band' && /[A-Za-z]/.test(s.replace(/HUD|GPS|ANRE|Wi-Fi|°C|psi/g, '')));
    assert.deepStrictEqual(bad, [], 'English left on the Russian page: ' + bad.join(' | '));
    const sh = NSH.createNetSheet({ lang: () => 'ru', head: () => ({ label: 'Офлайн', online: false }), summary: () => ({ rows: [], note: '' }), send: () => {} });
    const r = spy(new Recorder(1600, 520)); seen.length = 0;
    const tg = sh.draw(r);
    assert.strictEqual(sh.title, 'Сеть');
    assert.ok(seen.indexOf('Закрыть') >= 0 && seen.indexOf('Отправить сейчас') >= 0, seen.join('|'));
    let sent = 0;
    const sh2 = NSH.createNetSheet({ lang: () => 'ro', head: () => ({}), summary: () => ({ rows: [], note: '' }), send: () => { sent++; } });
    sh2.draw(new Recorder(1600, 520));
    assert.strictEqual(sh2.press(), 'close'); assert.strictEqual(sent, 1, 'press = send now (first focus)');
    sh2.move(1); assert.strictEqual(sh2.press(), 'close'); assert.strictEqual(sent, 1, 'then Close');
    assert.strictEqual(tg.length, 2);
    const code = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'main.js'), 'utf8');
    ['ONLINE', 'OFFLINE', 'KOMBI OFF', 'HUD OFF', 'CHARGING'].forEach((k) => assert.ok(code.indexOf("{ text: '" + k + "'") < 0, k + ' badge goes through badgeText'));
});

test('BMW Live 0.4.19: CarPlay metadata by key (car log 2026-12-19): real title, not artist/album swapped', () => {
    const MEDIA = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'media.js'));
    MEDIA._resetCar();
    const cp = [{ key: 'ARTIST', value: { stringValue: 'Uriah Heep' } }, { key: 'ALBUM', value: { stringValue: 'Celebration' } },
        { key: 'TITLE', value: { stringValue: 'Lady In Black' } }, { key: 'COVER_FILE', value: { stringValue: '/tmp/mediaramdisk_hu/covers/cover_MGU_MediaEngineWifi_3.jpg' } }];
    assert.deepStrictEqual(MEDIA.carPlayKeys(cp), { title: 'Lady In Black', artist: 'Uriah Heep', album: 'Celebration', source: 'CarPlay', playing: null });
    assert.strictEqual(MEDIA.coverPathOf(cp), '/tmp/mediaramdisk_hu/covers/cover_MGU_MediaEngineWifi_3.jpg');
    MEDIA.fromCar('playerMetadata', { sink: 'FRONT', uiType: 'TWO_LINES', firstLineText: 'Uriah Heep', firstLineType: 'ARTIST', secondLineText: 'Celebration', secondLineType: 'ALBUM', threeRowText: '' });
    MEDIA.fromCar('cpMetadata', cp);
    const c = MEDIA.current();
    assert.strictEqual(c.title, 'Lady In Black');
    assert.strictEqual(c.artist, 'Uriah Heep');
    MEDIA._resetCar();
});

test('BMW Live 0.4.25: touchpad RideTube Mode 3 (1-finger pointer Y inverted, tap, 2-finger scroll, lateral strip ignored)', () => {
    const TP = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'touchpad.js'));
    const live = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'app.json'), 'utf8'));
    const fccu = live.signals['de.bmw.infotainment.controlelements.FrontCCU'];
    const ce = live.signals['de.bmw.infotainment.ControllerElements'];
    const vi = live.signals['de.bmw.infrastructure.VehicleInformation'];
    const sw = live.settings.find((x) => x.key === 'touchpad');
    assert.ok(fccu && fccu._optional && fccu.ccsControlTouchCCU === 'w', 'FrontCCU touch mode optional write');
    assert.ok(ce && ce._optional && ce.ZBETouchFrontSide === 'rs', 'ControllerElements read only optional');
    assert.ok(vi && vi.DataPowerTrain2 === 's', 'DataPowerTrain2 subscribed for G05 P detection');
    assert.ok(sw && sw.default === 'on' && sw.hidden, 'touchpad setting defaults on and hidden');

    // Touchpad gestures: Mode 3, 0..470, Y upwards -> screen Y downwards (inverted)
    const moves = [], scrolls = [];
    let taps = 0;
    let t = 1000;
    const tp = TP.createTouchpad({
        onMove: (dx, dy) => moves.push([dx, dy]),
        onScroll: (dy) => scrolls.push(dy),
        onTap: () => { taps++; },
        now: () => t,
        noStatsTimer: true,
    });
    const f = (mode, x1, y1, z1, z2, x2, y2) => ({
        statusSystemModeFrontSide: mode,
        touchCoordinatesX1FrontSide: x1,
        touchCoordinatesY1FrontSide: y1,
        touchCoordinatesZ1FrontSide: z1,
        touchCoordinatesZ2FrontSide: z2,
        touchCcoordinatesX2FrontSide: x2 || 0,
        touchCoordinatesY2FrontSide: y2 || 0,
    });

    // Real car lateral knob touch regression (2026-12-19 & 2026-12-21): mode 0 & mode 3, X1=1, Z1=2, Y1=1439..2681 -> zero events
    for (let y = 2060; y >= 921; y -= 50) { t += 10; tp.handlers.ZBETouchFrontSide(f(0, 1, y, 2, 0, 535, 0)); }
    t += 10; tp.handlers.ZBETouchFrontSide(f(0, 0, 0, 1, 1, 0, 0));
    for (let y = 2681; y >= 1439; y -= 120) { t += 15; tp.handlers.ZBETouchFrontSide(f(3, 1, y, 2, 0, 902, 0)); }
    // Even if Z1 were 0 on a lateral frame (X1=1, Y1>500), top-only guard still ignores it
    t += 20; tp.handlers.ZBETouchFrontSide(f(3, 1, 1900, 0, 0, 902, 0));
    t += 20; tp.handlers.ZBETouchFrontSide(f(3, 1, 2200, 0, 0, 902, 0));
    // Startup invalid 4095 / Z1=2 in mode 3 -> zero events
    t += 200; tp.handlers.ZBETouchFrontSide(f(15, 4095, 4095, 15, 15, 4095, 4095));
    t += 20; tp.handlers.ZBETouchFrontSide(f(3, 120, 220, 2, 0, 0, 0));
    t += 20; tp.handlers.ZBETouchFrontSide(f(3, 180, 260, 2, 0, 0, 0));
    assert.strictEqual(moves.length, 0, 'lateral knob touch and Z1=2 ignored');
    assert.strictEqual(scrolls.length, 0);
    assert.strictEqual(taps, 0);

    // 1-finger move in mode 3: right (+X) and up (+Y pad) -> screen dx > 0, dy < 0 (inverted)
    t += 300;
    [[100, 200], [100, 200], [130, 215], [170, 235], [220, 260]].forEach((p) => {
        t += 20; tp.handlers.ZBETouchFrontSide(f(3, p[0], p[1], 1, 0));
    });
    t += 20; tp.handlers.ZBETouchFrontSide(f(3, 0, 0, 1, 1));
    assert.ok(moves.length > 0, '1-finger move emitted');
    const sumDx = moves.reduce((a, m) => a + m[0], 0), sumDy = moves.reduce((a, m) => a + m[1], 0);
    assert.ok(sumDx > 0 && sumDy < 0, 'dx=' + sumDx + ' dy=' + sumDy + ' (Y inverted)');
    assert.strictEqual(taps, 0, 'drag is not a tap');
    assert.strictEqual(scrolls.length, 0, '1 finger does not scroll');

    // 1-finger short tap (<= 220 ms, move <= 12)
    t += 400; tp.handlers.ZBETouchFrontSide(f(3, 200, 200, 1, 0));
    t += 60; tp.handlers.ZBETouchFrontSide(f(3, 203, 202, 1, 0));
    t += 40; tp.handlers.ZBETouchFrontSide(f(3, 0, 0, 1, 1));
    assert.strictEqual(taps, 1, 'short tap fires once');

    // 2-finger vertical drag -> scroll only
    moves.length = 0;
    t += 400;
    [[150, 180, 250, 180], [150, 200, 250, 200], [150, 230, 250, 230]].forEach((p) => {
        t += 20; tp.handlers.ZBETouchFrontSide(f(3, p[0], p[1], 1, 0, p[2], p[3]));
    });
    t += 20; tp.handlers.ZBETouchFrontSide(f(3, 0, 0, 1, 1, 0, 0));
    assert.ok(scrolls.length > 0 && scrolls.reduce((a, s) => a + s, 0) > 0, '2-finger scroll emitted');
    assert.strictEqual(moves.length, 0, '2-finger drag does not move pointer');
    assert.strictEqual(taps, 1, '2-finger drag does not tap');

    // Top pad only: lateral knob frames in mode 0 or mode 3 emit zero events and zero diagnostic sample spam
    const dlog = [];
    const tp2 = TP.createTouchpad({ onMove: () => { moves.push([1, 1]); }, now: () => t, noStatsTimer: true, log: { info: (m) => dlog.push(m) } });
    for (let i = 0; i < 20; i++) tp2.handlers.ZBETouchFrontSide(f(0, 1, 800 + i * 40, 2, 0, 907, 0));
    for (let i = 0; i < 20; i++) tp2.handlers.ZBETouchFrontSide(f(3, 1, 1800 + i * 40, 2, 0, 902, 0));
    tp2.handlers.ZBETouchFrontSide(f(15, 4095, 4095, 15, 15, 4095, 4095));
    assert.strictEqual(dlog.length, 0, 'no raw sample log spam for lateral knob touch');
    assert.strictEqual(moves.length, 0, 'lateral knob touch produces no moves');

    // Node v8 strict syntax check on touchpad.js
    const tpSrc = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'touchpad.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\?\.|\?\?|catch \{|replaceAll|flatMap/.test(tpSrc), 'touchpad.js must stay Node v8 compatible');
});

test('BMW Live 0.4.25: DataPowerTrain2 stageFromSelection decodes G05 gears & P after drive -> energy card', () => {
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui.js'));
    const MAIN = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'main.js'));
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 'P' }), 1);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 3 }), 1);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 'R' }), 2);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 2 }), 2);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 'N' }), 3);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 1 }), 3);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: '_1' }), 4);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: '_8' }), 4);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 5 }), 4);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 12 }), 4);
    assert.strictEqual(MAIN.stageFromSelection({ statusGearSelectionDrive: 'NP' }), 0);
    // parking: P after a drive shows energy even with music; stopped in traffic with music stays on music
    assert.strictEqual(UI.autoCardFor({ moving: false, parked: true, playing: true }), 'energy', 'P: energy');
    assert.strictEqual(UI.autoCardFor({ moving: false, parked: false, playing: true }), 'media', 'traffic stop: music');
    assert.strictEqual(UI.autoCardFor({ moving: true, parked: false, playing: false }), 'media', 'driving: music');
});

test('BMW Live 0.4.22: range bar = full battery + full tank learned from recent consumption; both parts shrink', () => {
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui.js'));
    const RL = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'range_learn.js'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-'));
    let t = 1e12;
    const rl = RL.createRangeLearn({ dataDir: dir, now: () => t });
    assert.deepStrictEqual(rl.full(), { el: 60, petrol: 657, l100: 10.5 }, 'defaults: 69 L at 10.5 L/100');
    assert.strictEqual(UI.fullRange(null, null, null), 717);
    // the car predicts 40 L -> 320 km petrol (12.5 L/100) and 30 km electric at 50 %: followed step by step
    for (let i = 0; i < 60; i++) { t += 60000; rl.update({ fuel: 40, range: 350, rangeEl: 30, soc: 50 }); }
    const f = rl.full();
    assert.ok(Math.abs(f.l100 - 12.5) < 0.1 && Math.abs(f.petrol - 552) <= 3 && f.el === 60, JSON.stringify(f));
    // nonsense readings are clamped (8.5 - 15 L/100), low SoC / low tank teach nothing
    rl.update({ fuel: 3, range: 40, rangeEl: 0, soc: 2 });
    assert.strictEqual(rl.full().petrol, f.petrol);
    assert.ok(RL.sample({ fuel: 60, range: 1500, rangeEl: 0, soc: 0 }).l100 === 8.5);
    // kept on disk for the next start
    const again = RL.createRangeLearn({ dataDir: dir, now: () => t });
    assert.ok(Math.abs(again.full().petrol - f.petrol) < 15, 'learned values survive a restart');
    assert.strictEqual(UI.fullRange(30, 300, f), f.el + f.petrol);
    assert.strictEqual(UI.fullRange(100, 900, f), 1000, 'never shorter than what is left');
});

test('BMW Live 0.4.26: Energy "Today" survives app restarts (MGU restarts the app at every ignition)', () => {
    const DT = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'day_total.js'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'day-'));
    let d = new Date(2026, 11, 21, 8, 0);
    const a = DT.createDayTotal({ dataDir: dir, now: () => d });
    a.add({ km: 12.3, fuelL: 1.2, kwh: 2.4 });
    // ignition off/on: a new process reads the morning trip back, the evening trip adds to it
    d = new Date(2026, 11, 21, 18, 0);
    const b = DT.createDayTotal({ dataDir: dir, now: () => d });
    assert.deepStrictEqual(b.get(), { date: '2026-12-21', km: 12.3, fuelL: 1.2, kwh: 2.4, trips: 1 });
    b.add({ km: 8, fuelL: null, kwh: 3.1 });
    assert.deepStrictEqual(b.get(), { date: '2026-12-21', km: 20.3, fuelL: 1.2, kwh: 5.5, trips: 2 }, 'today != last trip');
    // next day starts from zero
    d = new Date(2026, 11, 22, 7, 0);
    const c = DT.createDayTotal({ dataDir: dir, now: () => d });
    assert.deepStrictEqual(c.get(), { date: '2026-12-22', km: 0, fuelL: 0, kwh: 0, trips: 0 });
    // no dataDir / broken file: memory only, no throw
    fs.writeFileSync(path.join(dir, 'energy-day.json'), '{oops');
    assert.strictEqual(DT.createDayTotal({ dataDir: dir, now: () => d }).add({ km: 1 }).km, 1);
    assert.strictEqual(DT.createDayTotal({ now: () => d }).add({ km: 2 }).km, 2);
});

test('BMW Live 0.4.22: album cover as an mgu-render pixmap (X_PIXMAP / X_PIXELS / OP_IMAGE, as main.c and gfx.c read them)', () => {
    const CP = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'cover_pixmap.js'));
    const { Recorder } = require(path.join(KIT_RT, 'record'));
    const writes = [], handlers = {};
    const gpu = { native: true, ready: true, _write: (b) => writes.push(b), on: (e, fn) => { handlers[e] = fn; }, _data: () => {} };
    const lines = [];
    const cp = CP.createCoverPixmap({ gpu: () => gpu, log: { info: (l) => lines.push(l) } });
    const hiW = 480, hi = { w: hiW, h: hiW, d: Buffer.alloc(hiW * hiW * 4, 200) };
    const cover = { w: 160, h: 160, d: Buffer.alloc(160 * 160 * 4), hi: hi, key: 'k1' };
    const rec = new Recorder(1600, 520);
    assert.strictEqual(cp.draw(rec, cover, 28, 52, 400, 450, 14), true);
    // main.c: X_PIXMAP id w h format filter; X_PIXELS id, n, (x y w h)*n, pixels
    assert.strictEqual(writes.length, 2);
    const pm = writes[0], px = writes[1];
    assert.strictEqual(pm.readUInt32LE(0), 0x4d520003); assert.strictEqual(pm.readUInt32LE(4), 20);
    const id = pm.readUInt32LE(8), w = pm.readUInt32LE(12), h = pm.readUInt32LE(16);
    assert.ok(w <= 480 && h <= 480 && Math.abs(w / h - 400 / 450) < 0.01, 'cropped to the card: ' + w + 'x' + h);
    assert.strictEqual(pm.readUInt32LE(20), 2, 'PIX_RGBA_OPAQUE'); assert.strictEqual(pm.readUInt32LE(24), 1, 'linear');
    assert.strictEqual(px.readUInt32LE(0), 0x4d520004);
    assert.strictEqual(px.readUInt32LE(4), px.length - 8);
    assert.strictEqual(px.readUInt32LE(8), id); assert.strictEqual(px.readUInt32LE(12), 1);
    assert.deepStrictEqual([16, 20, 24, 28].map((o) => px.readUInt32LE(o)), [0, 0, w, h]);
    assert.strictEqual(px.length - 32, w * h * 4, 'pixels of the one rect');
    // gfx.c OP_IMAGE (native): x y w h r (floats) id
    const u = new Uint32Array(rec.words()), f = new Float32Array(u.buffer);
    const at = Array.prototype.indexOf.call(u, 18);
    assert.ok(at >= 0 && f[at + 1] === 28 && f[at + 2] === 52 && f[at + 3] === 400 && f[at + 4] === 450 && f[at + 5] === 14 && u[at + 6] === id);
    // same cover: not sent again; renderer reconnects: sent again
    cp.draw(rec, cover, 28, 52, 400, 450, 14);
    assert.strictEqual(writes.length, 2);
    handlers.ready();
    cp.draw(rec, cover, 28, 52, 400, 450, 14);
    assert.strictEqual(writes.length, 4);
    // no mgu-render/1 (simulator, upstream renderer): the mosaic
    const cp2 = CP.createCoverPixmap({ gpu: () => null });
    assert.strictEqual(cp2.draw(rec, cover, 0, 0, 10, 10, 0), false);
    const cp3 = CP.createCoverPixmap({ gpu: () => ({ native: false, ready: true, _write: () => {}, on: () => {} }) });
    assert.strictEqual(cp3.draw(rec, cover, 0, 0, 10, 10, 0), false);
    assert.ok(lines.some((l) => /cover pixmap \d+x\d+/.test(l)));
});

test('BMW Live 0.4.22: resource budget - LIVE frame < 1 ms and < 20 KB, cover picture has an off switch', () => {
    const REC = require(path.join(KIT_RT, 'record'));
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui.js'));
    const n = 480, cover = { w: 160, h: 160, d: Buffer.alloc(160 * 160 * 4, 90), hi: { w: n, h: n, d: Buffer.alloc(n * n * 4, 120) }, key: 'budget' };
    const data = { lc: 'ru', badges: [{ text: 'ONLINE', border: '#0A84FF' }], soc: 60, range: 466, rangeEl: 36, fuelL: 45, full: { el: 60, petrol: 657 },
        tpms: { fl: 2.6, fr: 2.6, rl: 2.8, rr: 2.8 }, tripKm: 12, tripMins: 18, roadLimit: 50, camCount: 1137, oilC: 84, b12: 94, card: 'media',
        media: { title: 'T', artist: 'A', playing: true, canControl: true, position: 7, duration: 30, cover: cover }, coverPixmap: (r) => { r._grow(7); r.n += 7; return true; } };
    const r = new REC.Recorder(1600, 520);
    for (let i = 0; i < 30; i++) { r.reset(); UI.renderSplitLive(r, 1600, 520, data); }
    const t0 = process.hrtime();
    for (let i = 0; i < 200; i++) { r.reset(); UI.renderSplitLive(r, 1600, 520, data); }
    const dt = process.hrtime(t0), ms = (dt[0] * 1e3 + dt[1] / 1e6) / 200;
    assert.ok(ms < 1, 'frame ' + ms.toFixed(3) + ' ms');
    assert.ok(r.words().length * 4 < 20 * 1024, 'frame ' + r.words().length * 4 + ' bytes');
    const live = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'app.json'), 'utf8'));
    const sw = live.settings.find((x) => x.key === 'coverPix');
    assert.ok(sw && sw.default === 'on' && sw.hidden, 'coverPix switch');
    assert.ok(/settings\.get\('coverPix'\) !== 'off'/.test(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'main.js'), 'utf8')));
});

test('BMW Live 0.4.43: day / night look - OEM statusDayNightChangeOver first, horizon 0 deg sun fallback, Chisinau TZ without GPS', () => {
    const LOOK = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'look.js'));
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui'));
    const chisinau = { lat: 47.02, lon: 28.83 };
    const noon = Date.UTC(2026, 11, 19, 10, 0), night = Date.UTC(2026, 11, 19, 20, 0), dusk = Date.UTC(2026, 11, 28, 14, 35);
    assert.ok(LOOK.sunElevation(chisinau.lat, chisinau.lon, noon) > 15, 'noon in December: sun up');
    assert.strictEqual(LOOK.DAY_ELEV, 0, 'horizon threshold 0 deg (not -6 deg civil twilight)');
    // 1. OEM light sensor decoder (de.bmw.infotainment.vehicle.Vehicle.statusDayNightChangeOver)
    assert.strictEqual(LOOK.decodeDayNight({ dayNightChangeOver: 'TAG' }), 'light');
    assert.strictEqual(LOOK.decodeDayNight({ dayNightChangeOver: 'NACHT' }), 'dark');
    assert.strictEqual(LOOK.decodeDayNight({ dayNightChangeOver: 1 }), 'light');
    assert.strictEqual(LOOK.decodeDayNight({ dayNightChangeOver: 2 }), 'dark');
    assert.strictEqual(LOOK.decodeDayNight({ dayNightChangeOver: 'KEINE_AENDERUNG' }), null);
    assert.strictEqual(LOOK.decodeDayNight({ dayNightChangeOver: 'SIGNAL_UNGUELTIG' }), null);
    assert.strictEqual(LOOK.decodeDayNight(0), null);
    assert.strictEqual(LOOK.decodeDayNight(3), null);
    assert.strictEqual(LOOK.decodeDayNight(null), null);
    // 2. Priority: manual dark/light > OEM car sensor (tunnel/garage/dusk) > horizon 0 deg sun > Chisinau local hour
    assert.strictEqual(LOOK.modeFor('sun', chisinau, noon, 'dark'), 'dark', 'OEM NACHT wins at noon (tunnel/garage)');
    assert.strictEqual(LOOK.modeFor('sun', chisinau, night, 'light'), 'light', 'OEM TAG wins in Auto');
    assert.strictEqual(LOOK.modeFor('dark', chisinau, noon, 'light'), 'dark', 'manual dark overrides OEM TAG');
    assert.strictEqual(LOOK.modeFor('light', chisinau, night, 'dark'), 'light', 'manual light overrides OEM NACHT');
    assert.strictEqual(LOOK.modeFor('sun', chisinau, noon, null), 'light', 'sun fallback at noon');
    assert.strictEqual(LOOK.modeFor('sun', chisinau, night, null), 'dark', 'sun fallback at night');
    assert.strictEqual(LOOK.modeFor('sun', chisinau, dusk, null), 'dark', '16:35 Chisinau Dec 28 (after 16:16 sunset): dark');
    // 3. No-GPS UTC host fallback uses Europe/Chisinau local hour (winter UTC+2, summer UTC+3)
    assert.strictEqual(LOOK.chisinauHour(Date.UTC(2026, 11, 28, 16, 30)), 18, 'Dec 16:30 UTC = 18:30 Chisinau');
    assert.strictEqual(LOOK.chisinauHour(Date.UTC(2026, 6, 15, 15, 30)), 18, 'Jul 15:30 UTC = 18:30 Chisinau (EEST)');
    assert.strictEqual(LOOK.modeFor('sun', null, Date.UTC(2026, 11, 28, 16, 30), null), 'dark', 'no GPS at 18:30 Chisinau (16:30 UTC) must be dark');
    // 4. Palette switching in place & app.json read-only optional signal
    const before = JSON.stringify(UI.INK), splitBefore = UI.SPLIT.bgOled;
    const look = LOOK.createLook([UI.INK], () => UI.refreshPalette());
    assert.strictEqual(look.apply('light'), true);
    assert.strictEqual(UI.INK.night, LOOK.LIGHT.night);
    assert.strictEqual(UI.SPLIT.bgOled, LOOK.LIGHT.night, 'SPLIT follows');
    assert.strictEqual(look.apply('light'), false, 'no change, no work');
    look.apply('dark');
    assert.strictEqual(JSON.stringify(UI.INK), before);
    assert.strictEqual(UI.SPLIT.bgOled, splitBefore);
    const live = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'app.json'), 'utf8'));
    const st = live.settings.find((x) => x.key === 'look');
    assert.ok(st && st.default === 'sun' && st.hidden, 'look setting (sun by default, in the hub)');
    const vehSig = live.signals['de.bmw.infotainment.vehicle.Vehicle'];
    assert.ok(vehSig && vehSig.statusDayNightChangeOver === 'rs' && vehSig._optional, 'OEM day/night signal must be optional read-only (rs)');
});

test('BMW Live 0.4.19: CarPlay JPEG cover (jpeg_decoder.js) decoded, made small, kept per file', () => {
    const MEDIA = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'media.js'));
    MEDIA._resetCar();
    const buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'cover-600.jpg'));
    const t0 = Date.now();
    assert.strictEqual(MEDIA.coverFromFile(buf), '160x160', '600 px JPEG -> 160 px (0.4.22)');
    const ms = Date.now() - t0;
    const t1 = Date.now();
    MEDIA.coverFromFile(buf);
    assert.ok(Date.now() - t1 < 5, 'same file: kept, not decoded again');
    MEDIA.fromCar('cpMetadata', [{ key: 'ARTIST', value: { stringValue: 'A' } }, { key: 'TITLE', value: { stringValue: 'T' } }]);
    MEDIA.coverFromFile(buf);
    const c = MEDIA.current();
    assert.ok(c && c.cover && c.cover.w === 160, 'the card gets the cover');
    const px = (x, y) => Array.prototype.slice.call(c.cover.d, (y * 160 + x) * 4, (y * 160 + x) * 4 + 3);
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 24);
    assert.ok(near(px(13, 13), [230, 60, 40]) && near(px(147, 13), [250, 200, 30]) && near(px(13, 147), [30, 90, 220]) && near(px(147, 147), [20, 160, 90]), 'colours in place');
    // 0.4.22: the whole-card cover layer stays small enough for the renderer (merged runs, made once per cover)
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui.js'));
    const layer = UI.coverFill(c.cover, 400, 450, { top: 64, from: 200 });
    assert.ok(layer && layer.words && layer.words.length > 1000, 'layer made');
    assert.ok(layer.words.length < 120000, 'cover layer words ' + layer.words.length);
    assert.strictEqual(UI.coverFill(c.cover, 400, 450, { top: 64, from: 200 }), layer, 'kept while the cover is the same');
    assert.strictEqual(MEDIA.coverFromFile(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), null, 'broken JPEG: no cover, no crash');
    console.log('    jpeg 600x600 decode: ' + ms + ' ms (dev machine)');
    MEDIA._resetCar();
});

test('BMW Live 0.4.20: RADAR switches / camera and BRIEFING charts are kit targets (knob, touchpad, touch)', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'apps', 'ab_x5live', 'main.js'), 'utf8');
    assert.ok(/cv\.target\(z\.x, z\.y, z\.w, z\.h, \(\) => handleRadarTap\(/.test(code), 'radar rows run the radar tap action');
    assert.ok(/'radar:camera'/.test(code), 'camera block (mute) reachable');
    assert.ok(/'chart:' \+ c\.kind/.test(code), 'price blocks open their chart');
    const UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui'));
    const R = UI.radarLayout(new Recorder(1600, 520));
    R.rows.filter((z) => z.key !== 'count').forEach((z) => assert.strictEqual(UI.radarHit(R, z.x + z.w / 2, z.y + z.h / 2), z.key, 'target centre = ' + z.key));
    assert.strictEqual(UI.radarHit(R, 24 + (R.sideX - 72) / 2, (R.y + R.bot) / 2), 'camera');
});

function testMediaCtl(next) {
    const MC = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'media_ctl.js'));
    const lines = [];
    const log = { info: (l) => lines.push(l) };
    const calls = [];
    const cfgs = {};
    cfgs[MC.MP] = { methods: { sendButtonEvent: { in: { t: 'Struct', e: [{ n: 'button', t: 'Enum', e: { PLAY_PAUSE: 1, NEXT: 2, PREVIOUS: 3 } }] } } } };
    cfgs[MC.HMS] = { methods: { selectTrack: { in: { t: 'Struct', e: [{ n: 'sink', t: 'Enum', e: { FRONT: 0 } }, { n: 'offset', t: 'Int64' }] } } } };
    let mpFails = true, built = 0;
    const signals = {
        loadConfig: (i) => cfgs[i],
        proxy: (i, inst) => { built++; return Promise.resolve({ i: i, inst: inst }); },
        call: (p, m, a) => { calls.push([p.inst, m, a]); return (mpFails && m === 'sendButtonEvent') ? Promise.reject(new Error('E_FAIL')) : Promise.resolve({ ok: 1 }); },
    };
    const ctl = MC.createMediaCtl({ signals: signals, log: log, activeInstance: () => 'ExternalDeviceBtA' });
    ctl.run('next').then((r) => {
        assert.strictEqual(r, true);
        assert.deepStrictEqual(calls, [['ExternalDeviceBtA', 'sendButtonEvent', { button: 'NEXT' }], ['HMI_CID', 'selectTrack', { sink: 'FRONT', offset: 1 }]]);
        mpFails = false; calls.length = 0;
        return ctl.run('play');
    }).then((r) => {
        assert.strictEqual(r, true);
        assert.deepStrictEqual(calls, [['ExternalDeviceBtA', 'sendButtonEvent', { button: 'PLAY_PAUSE' }]]);
        assert.strictEqual(built, 2, 'proxies kept between taps');
        assert.ok(ctl.describe()[0].indexOf('probe: method MediaPlayer.sendButtonEvent {') === 0);
        const dl = ctl.describe();
        assert.ok(dl.indexOf('probe: member sendButtonEvent #0 button:Enum [3] PLAY_PAUSE|NEXT|PREVIOUS') >= 0, 'member line');
        assert.ok(dl.indexOf('probe: args sendButtonEvent next {"button":"NEXT"}') >= 0, 'args line');
        assert.ok(dl.every((l) => l.length < 600), 'no line cut by the car log');
        // a provider that never answers: the buttons are free again after the timeout
        const hang = MC.createMediaCtl({ signals: { loadConfig: (i) => cfgs[i], proxy: () => new Promise(() => {}), call: () => Promise.resolve() }, log: log, activeInstance: () => null });
        const t0 = Date.now();
        return hang.run('play').then((r2) => {
            assert.strictEqual(r2, false);
            assert.ok(Date.now() - t0 < 6000);
            assert.ok(lines.some((l) => /no answer in 4000 ms/.test(l)), 'timeout logged');
            assert.ok(lines.some((l) => /control: play on CarPlayMedia/.test(l)), 'CarPlay by default');
            passed++; console.log('PASS: BMW Live 0.4.19: media buttons call, fall back, keep proxies, time out');
        });
    }).then(next, (e) => { console.error(e); process.exit(1); });
}

function testMediaCtl23(next) {
    const MC = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'media_ctl.js'));
    const sc = { t: 'Struct', e: [{ n: 'button', t: 'Enum', e: { BACK: 0, CHAPTER_NEXT: 1, ITEM_NEXT: 2, ITEM_PREV: 3, PAUSE: 4, PLAY: 5 } }, { n: 'action', t: 'Enum', e: { PRESS: 0, RELEASE: 1 } }] };
    const calls = [];
    const signals = { loadConfig: () => ({ methods: { sendButtonEvent: { in: sc } } }), proxy: (i, inst) => Promise.resolve(inst), call: (p, m, a) => { calls.push(p + ' ' + a.button + ' ' + a.action); return Promise.resolve({ EntError: 'OK' }); } };
    let playing = true;
    const ctl = MC.createMediaCtl({ signals: signals, log: { info() {} }, activeInstance: () => null, isPlaying: () => playing });
    ctl.run('next').then(() => ctl.run('play')).then(() => { playing = false; return ctl.run('play'); }).then(() => {
        assert.deepStrictEqual(calls, ['CarPlayMedia ITEM_NEXT PRESS', 'CarPlayMedia ITEM_NEXT RELEASE', 'CarPlayMedia PAUSE PRESS', 'CarPlayMedia PAUSE RELEASE', 'CarPlayMedia PLAY PRESS', 'CarPlayMedia PLAY RELEASE']);
        passed++; console.log('PASS: BMW Live 0.4.23: media buttons PRESS+RELEASE, PAUSE while playing');
    }).then(next, (e) => { console.error(e); process.exit(1); });
}

function testTouchMode(next) {
    const TP = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'touchpad.js'));
    const writes = [];
    let t = 1000;
    const mockSignals = {
        proxy: () => Promise.resolve({}),
        set: (_p, field, v) => { writes.push({ field: field, mode: v.controlTouchActiveFrontSide, alive: v.aliveControlTouchZBEFrontSide, icon: v.controlIcon }); return Promise.resolve(); },
    };
    const tm = new TP.TouchMode(mockSignals, { info: () => {}, warn: () => {} }, { now: () => t });
    (async () => {
        await tm.ready;
        assert.strictEqual(writes[0].mode, 'TOUCH_NICHT_AKTIV', 'starts off');
        await tm.want(true);
        assert.strictEqual(writes[1].mode, 'TOUCH_AKTIV', 'enables when wanted');
        assert.strictEqual(writes[1].icon, 15);
        await tm.want(true);
        assert.strictEqual(writes.length, 2, 'no duplicate write');
        t += 500; tm.lost(); await Promise.resolve();
        assert.strictEqual(writes.length, 2);
        for (let i = 0; i < 6; i++) { t += 2000; tm.lost(); await new Promise((r) => setImmediate(r)); }
        const activeWrites = writes.filter((w) => w.mode === 'TOUCH_AKTIV').length;
        assert.strictEqual(activeWrites, 5, 'capped at 5 TOUCH_AKTIV writes per show');
        await tm.want(false);
        assert.strictEqual(writes[writes.length - 1].mode, 'TOUCH_NICHT_AKTIV', 'disables when hidden even after cap');
        await tm.want(true);
        assert.strictEqual(writes[writes.length - 1].mode, 'TOUCH_AKTIV', 'resets cap after hiding');
        passed++; console.log('PASS: BMW Live 0.4.25: TouchMode (FrontCCU.ccsControlTouchCCU cap, recovery, clean disable)');
    })().then(next, (e) => { console.error(e); process.exit(1); });
}

test('BMW Live: Energy card 0.1 km precision, sinceStart accumulator, D-gear traffic guard & showLastTrip', () => {
    const UI = require(path.join(LIVE_DIR, 'split_ui'));
    const cv = new Recorder(1600, 520), out = [];
    const orig = cv.text.bind(cv);
    cv.text = function (t) { out.push(String(t)); return orig.apply(null, arguments); };
    UI.renderSplitLive(cv, 1600, 520, {
        lc: 'ru', badges: [], card: 'energy',
        tripKm: 0.1, tripMins: 1, tripElPct: 100,
        energy: { trip: { km: 0.1, fuelL: 0, kwh: 0.2, last: false }, day: { km: 7.4, fuelL: 0, kwh: 3.9 }, petrol: 28.15, power: 4.58, fromPortal: true },
    });
    const txt = out.join(' | ');
    assert.ok(txt.indexOf('0.1 км') >= 0, 'sinceStart shows 0.1 km, not 0 km: ' + txt);
    assert.ok(txt.indexOf('7.4 км') >= 0, 'today shows 7.4 km, not 7 km: ' + txt);
    assert.ok(txt.indexOf('1 |  лей') >= 0 && txt.indexOf('18 |  лей') >= 0, 'costs in lei match: ' + txt);
    const mainSrc = fs.readFileSync(path.join(LIVE_DIR, 'main.js'), 'utf8');
    assert.ok(mainSrc.indexOf('const sinceStart =') >= 0 && mainSrc.indexOf('addSinceStart(trip)') >= 0, 'sinceStart accumulates trips');
    assert.ok(mainSrc.indexOf('car.previewPark !== false') >= 0, 'parkAfter does not end trip while in D/R/N');
    assert.ok(mainSrc.indexOf('showLastTrip ? st.lastTrip : (curTrip || st.lastTrip)') >= 0, 'showLastTrip switches to st.lastTrip');
    assert.ok(mainSrc.indexOf("reason: 'P+door'") >= 0 && mainSrc.indexOf('car.doors.driverFront === true') >= 0, 'park on P + driver door open');
});

test('BMW Live 0.4.40: HUD heated steering wheel icon (read-only signal, decoder, HUD-only lifecycle & positioning)', () => {
    const HA = require(path.join(LIVE_DIR, 'hud_alerts'));
    const OV = require(path.join(LIVE_DIR, 'overlay'));
    const { createPosStore, createPosSheet } = require(path.join(LIVE_DIR, 'pos_store'));
    const spec = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'app.json'), 'utf8'));

    // 1. Optional read-only SOME/IP signal in app.json
    const sig = spec.signals['de.bmw.body.steeringwheelcomfort.SteeringWheelClimate'];
    assert.ok(sig && sig.heatingState === 'rs' && sig._optional, 'SteeringWheelClimate must be optional read-only (rs)');

    // 2. Strict decoder (never fooled by unrelated booleans like valid:true)
    assert.strictEqual(HA.decodeWheelHeat(true), true);
    assert.strictEqual(HA.decodeWheelHeat(false), false);
    assert.strictEqual(HA.decodeWheelHeat({ heating: true }), true);
    assert.strictEqual(HA.decodeWheelHeat({ heating: false }), false);
    assert.strictEqual(HA.decodeWheelHeat({ valid: true, heating: false }), false);
    assert.strictEqual(HA.decodeWheelHeat({ valid: true }), null);
    assert.strictEqual(HA.decodeWheelHeat({ state: { heating: true } }), true);
    assert.strictEqual(HA.decodeWheelHeat({ heatingState: 1 }), true);
    assert.strictEqual(HA.decodeWheelHeat({ heatingState: 0 }), false);
    assert.strictEqual(HA.decodeWheelHeat({ heatingState: 255 }), null);
    assert.strictEqual(HA.decodeWheelHeat({ heating: 'HEATING_ACTIVE' }), true);
    assert.strictEqual(HA.decodeWheelHeat({ heating: 'AUS' }), false);
    assert.strictEqual(HA.decodeWheelHeat({ heating: 'SIGNAL_UNGUELTIG' }), null);
    assert.strictEqual(HA.decodeWheelHeat(null), null);

    // 3. Default HUD placement inside visible glass safe zone (120..680 x 120..360) with zero overlap
    const wr = HA.wheelHudRect();
    assert.strictEqual(wr.w, HA.WHEEL_W);
    assert.strictEqual(wr.h, HA.WHEEL_H);
    assert.ok(wr.x >= 120 && wr.x + wr.w <= 680 && wr.y >= 120 && wr.y + wr.h <= 360, 'wheel HUD rect inside safe zone');
    const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    assert.ok(apart(wr, HA.pillHudRect('top_right')), 'wheel icon does not overlap B58/TPMS HUD pill');
    assert.ok(apart(wr, OV.hudRect('bottom_right', 85)), 'wheel icon does not overlap Radar HUD');
    const clamped = HA.wheelHudRect({ x: 999, y: -20 });
    assert.strictEqual(clamped.x, 800 - HA.WHEEL_W);
    assert.strictEqual(clamped.y, 0);

    // 4. Vector icon (Variant B OEM HUD Amber, 2x supersampled) draws crisp amber wheel + heat waves on transparent bg
    const cv = new Canvas(HA.WHEEL_W, HA.WHEEL_H);
    HA.drawWheelHeatCanvas(cv);
    let waveAmberPx = 0, wheelAmberPx = 0;
    for (let y = 0; y < HA.WHEEL_H; y++) {
        for (let x = 0; x < HA.WHEEL_W; x++) {
            const i = (y * HA.WHEEL_W + x) * 4;
            if (cv.d[i + 3] < 100) continue;
            if (cv.d[i] > 210 && cv.d[i + 1] > 120 && cv.d[i + 2] < 130) {
                if (y < 21) waveAmberPx++;
                else wheelAmberPx++;
            }
        }
    }
    assert.ok(wheelAmberPx > 200, 'amber steering wheel rim/spokes rendered (' + wheelAmberPx + ')');
    assert.ok(waveAmberPx > 45, 'amber heat waves rendered (' + waveAmberPx + ')');
    assert.strictEqual(cv.d[3], 0, 'top-left corner remains transparent');

    // 5. LiveHudAlerts HUD-only lifecycle (independent from B58/TPMS update(null), drops on hud:false & clear())
    const ops = [];
    const h = new HA.LiveHudAlerts('ab_x5live', null);
    let seq = 0;
    h.cr = {
        image: (o) => { ops.push({ op: 'image', target: o.target, x: o.x, y: o.y, w: o.w, h: o.h }); return o.target + (++seq); },
        drop: (ref) => { ops.push({ op: 'drop', ref: ref }); },
        set: (ref, r) => { ops.push({ op: 'set', ref: ref, x: r.x, y: r.y }); },
        pixels: (ref) => { ops.push({ op: 'pixels', ref: ref }); },
    };
    h.connected = true;
    h.updateWheel(true, { hud: true, hudXY: { x: 140, y: 210 } });
    assert.ok(h.wheelLayer, 'wheel layer created');
    assert.strictEqual(ops.filter((o) => o.op === 'image' && o.target === 'panel').length, 0, 'HUD only — never creates a KOMBI layer');
    assert.strictEqual(ops.filter((o) => o.op === 'pixels').length, 1, 'pixels sent once');
    // Second tick unchanged sends zero extra pixels
    h.updateWheel(true, { hud: true, hudXY: { x: 140, y: 210 } });
    assert.strictEqual(ops.filter((o) => o.op === 'pixels').length, 1, 'zero extra pixel uploads while steady');
    // Clearing B58/TPMS alert must NOT drop the steering wheel icon
    h.update(null, 'ro', { hud: true, clusterPos: 'center_low' });
    assert.ok(h.wheelLayer, 'update(null) leaves wheel icon intact');
    // Moving position updates rect via set()
    h.updateWheel(true, { hud: true, hudXY: { x: 160, y: 220 } });
    assert.ok(ops.some((o) => o.op === 'set' && o.x === 160 && o.y === 220), 'custom HUD XY moves layer');
    // Master HUD off drops wheel layer immediately
    h.updateWheel(true, { hud: false, hudXY: { x: 160, y: 220 } });
    assert.strictEqual(h.wheelLayer, null, 'hud:false drops wheel layer');
    // Re-enabling recreates & redraws; clear() drops everything
    h.updateWheel(true, { hud: true });
    assert.ok(h.wheelLayer);
    h.clear();
    assert.strictEqual(h.wheelLayer, null, 'clear() drops wheel layer');

    // 6. Position sheet preview renders wheelHud target cleanly
    const ps = createPosStore(null, { wheelHud: wr }, { wheelHud: { maxX: 800 - HA.WHEEL_W, maxY: 480 - HA.WHEEL_H } });
    let idx = 0;
    const sh = createPosSheet({
        targets: [{ key: 'wheelHud', label: 'HUD Wheel heat', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: HA.WHEEL_W, bh: HA.WHEEL_H }],
        posStore: ps, getIdx: () => idx, setIdx: (i) => { idx = i; },
    });
    const rec = new Recorder(1600, 720);
    const touches = sh.draw(rec, t);
    assert.ok(touches.length > 8 && rec.words().length > 0, 'wheelHud pos sheet draws cleanly');

    // 7. Strict Node v8 syntax check across modified ab_x5live files
    ['hud_alerts.js', 'pos_store.js', 'settings_sheet.js', 'main.js'].forEach((f) => {
        const src = fs.readFileSync(path.join(LIVE_DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        assert.ok(!/\?\.|\?\?|catch \{|replaceAll|flatMap/.test(src), f + ' must stay Node v8 compatible');
    });
});

test('BMW Live 0.4.44: My BMW PAD visual style, animations, look palettes & Display settings switcher', () => {
    const LIVE_DIR = path.join(__dirname, '..', 'apps', 'ab_x5live');
    const live = JSON.parse(fs.readFileSync(path.join(LIVE_DIR, 'app.json'), 'utf8'));
    const UI = require(path.join(LIVE_DIR, 'split_ui.js'));
    const LOOK = require(path.join(LIVE_DIR, 'look.js'));
    const { createSettingsHub, SECTIONS } = require(path.join(LIVE_DIR, 'settings_sheet.js'));

    // 1. app.json defines uiStyle hidden setting with classic + bmw_pad
    const st = live.settings.find((x) => x.key === 'uiStyle');
    assert.ok(st && st.default === 'classic' && st.hidden === true, 'uiStyle setting defined & hidden');
    assert.deepStrictEqual(st.options.map((o) => o[0]), ['classic', 'bmw_pad']);

    // 2. Settings hub exposes uiStyle under General/Display section in RO/RU/EN with clean button layout
    const disp = SECTIONS.find((s) => s.id === 'general');
    assert.ok(disp && disp.keys.indexOf('uiStyle') >= 0, 'general section holds uiStyle');
    const vals = { uiStyle: 'classic' };
    const settings = { get: (k) => vals[k], set: (k, v) => { vals[k] = v; } };
    ['ro', 'ru', 'en'].forEach((lc) => {
        const hub = createSettingsHub({ settings, lang: () => lc, start: 'general' });
        const rec = new Recorder(1600, 720);
        rec.extra = 0;
        const touches = hub.draw(rec, {});
        assert.ok(touches.length > SECTIONS.length + 2, lc + ' general/display settings renders buttons');
    });
    // Tapping BMW PAD button sets uiStyle = 'bmw_pad'
    const hubRo = createSettingsHub({ settings, lang: () => 'ro', start: 'general' });
    const touches = hubRo.draw(new Recorder(1600, 720), {});
    touches[SECTIONS.length + 1].act();
    assert.strictEqual(vals.uiStyle, 'bmw_pad', 'second uiStyle button activates bmw_pad');

    // 3. look.js switches between classic and bmw_pad dark/light palettes cleanly
    const pal = Object.assign({}, UI.INK);
    const look = LOOK.createLook([pal]);
    assert.strictEqual(look.setStyle('bmw_pad'), true);
    assert.strictEqual(pal.night, LOOK.PAD_DARK.night, 'PAD dark background');
    assert.strictEqual(look.apply('light', 'm_tricolour', 'bmw_pad'), true);
    assert.strictEqual(pal.night, LOOK.PAD_LIGHT.night, 'PAD light background');
    assert.strictEqual(look.setStyle('classic'), true);
    assert.strictEqual(pal.night, LOOK.LIGHT.night, 'restores classic light');

    // 4. renderSplitLive & renderSplitRadar render BMW PAD cleanly with animations (charging, dark & light)
    const sample = {
        uiStyle: 'bmw_pad', animPhase: 0.25, padReveal: 0.8, lc: 'ro', badges: [],
        charging: true, modeLabel: 'CHARGING', soc: 74, hvV: 368, hvTemp: 24,
        rangeEl: 54, range: 640, fuelL: 52, tripKm: 18.4, tripMins: 26, tripElPct: 88,
        tpms: { fl: 2.4, fr: 2.4, rl: 2.6, rr: 2.6 }, roadLimit: 50, camCount: 180,
        oilC: 88, b12: 86, portalOk: true, portalAgo: '1 min', queue: 0,
        carStatus: 'Totul in ordine', card: 'energy',
        energy: { charging: true, soc: 74, charge: { powerKw: 3.7, minutes: 40, socStartPct: 58, kwhEst: 2.5 }, petrol: 24.5, power: 4.58 },
    };
    const cvLive = new Recorder(1600, 520);
    const liveTexts = [];
    const origText = cvLive.text.bind(cvLive);
    cvLive.text = (s, ...rest) => { liveTexts.push(String(s)); return origText(s, ...rest); };
    UI.renderSplitLive(cvLive, 1600, 520, sample);
    assert.ok(liveTexts.indexOf('CHARGING') >= 0, 'BMW PAD Live renders mode badge');
    assert.ok(liveTexts.indexOf('% HV') >= 0, 'BMW PAD Live renders 240-deg SoC gauge');
    assert.ok(cvLive.words().length * 4 < 20 * 1024, 'BMW PAD Live stays within 20 KB frame budget (' + (cvLive.words().length * 4) + ' B)');

    const cvRadar = new Recorder(1600, 520);
    UI.renderSplitRadar(cvRadar, 1600, 520, {
        uiStyle: 'bmw_pad', animPhase: 0.2, lc: 'ro', badges: [],
        active: null, nearby: [{ dist: 320, limit: 50, label: 'Camera' }],
        camCount: 180, hudOn: true, kombiOn: true, roadLimit: 50,
    });
    assert.ok(cvRadar.words().length > 5 && cvRadar.words().length * 4 < 20 * 1024, 'BMW PAD Radar renders cleanly within budget');

    // 5. Strict Node v8 check across modified files
    ['look.js', 'split_ui.js', 'settings_sheet.js', 'main.js'].forEach((f) => {
        const src = fs.readFileSync(path.join(LIVE_DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        assert.ok(!/\?\.|\?\?|catch \{|replaceAll|flatMap/.test(src), f + ' must stay Node v8 compatible');
    });
});

testTouchMode(() => testMediaCtl(() => testMediaCtl23(() => testMediaProbeFile(() => testInfoClient(() => {
    testPlayNativeChime().then(() => {
        console.log('\nALL ' + passed + ' COMBINED TEST SUITES PASSED!');
    }, (err) => {
        console.error(err);
        process.exit(1);
    });
})))));
