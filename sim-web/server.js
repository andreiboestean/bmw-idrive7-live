'use strict';
/**
 * Full 3-Screen BMW X5 G05 45e Web Simulator (CID + HUD + KOMBI)
 * Runs both ab_x5live and ab_x5radar simultaneously on 127.0.0.1:8077.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const Module = require('module');

const REPO = process.env.MGU_REPO
    || (fs.existsSync(path.join(__dirname, '..', 'mgu-apps'))
        ? path.join(__dirname, '..', 'mgu-apps')
        : path.resolve(__dirname, '..', '..'));
const KIT_RT = process.env.KIT_RT
    || (process.env.IDRIVE7_APPS_DIR ? path.join(process.env.IDRIVE7_APPS_DIR, 'kit', 'runtime') : path.join(REPO, 'kit', 'runtime'));
const PORTAL_URL = (process.env.PORTAL_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const PORT = Number(process.env.SIM_PORT) || 8077;
// Which app folder drives the CID/HUD/KOMBI: ab_x5live (default) or ab_x5sim (X5 Sim design/test fork).
// Internally it still runs under the 'ab_x5live' runtime slot, so the UI and API stay the same.
const SIM_APP = process.env.SIM_APP === 'ab_x5sim' ? 'ab_x5sim' : 'ab_x5live';

/* Cyrillic glyphs: the release build puts kit/localization/fonts/cyrillic-ru.json into the app package as
 * kit/fonts/cyrillic.json (scripts/build-release.py); the kit runtime alone does not have it, so Russian text
 * drew as '?'. Serve the same atlas here. */
const KIT_CYR = process.env.KIT_CYR || path.join(KIT_RT, '..', 'localization', 'fonts', 'cyrillic-ru.json');
(function serveCyrillic() {
    const want = path.join(KIT_RT, 'fonts', 'cyrillic.json');
    if (fs.existsSync(want) || !fs.existsSync(KIT_CYR)) return;
    const orig = fs.readFileSync;
    fs.readFileSync = function (p) {
        if (typeof p === 'string' && path.resolve(p) === want) return orig.apply(fs, [KIT_CYR].concat([].slice.call(arguments, 1)));
        return orig.apply(fs, arguments);
    };
})();
const { Canvas } = require(path.join(KIT_RT, 'canvas'));
const { Recorder, play } = require(path.join(KIT_RT, 'record'));
const themes = require(path.join(KIT_RT, 'themes'));
const THEME = themes.get ? themes.get('m_tricolour') : themes.THEMES.m_tricolour;
const { createSignalStore } = require(path.join(REPO, 'core', 'signal_store'));
const store = createSignalStore();

const SIM_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'x5-full-sim-'));
const LIVE_DATA = path.join(SIM_DIR, 'ab_x5live');
const RADAR_DATA = path.join(SIM_DIR, 'ab_x5radar');
const CLUSTER_DATA = path.join(SIM_DIR, 'ab_x5cluster');
fs.mkdirSync(LIVE_DATA, { recursive: true });
fs.mkdirSync(RADAR_DATA, { recursive: true });
fs.mkdirSync(CLUSTER_DATA, { recursive: true });

// Simulated X5 45e vehicle state (backed by core/signal_store.js)
const sim = store.getState();
// Radar-approach camera kept outside `sim` (presets reset the store copy, which has approachCam: null)
let approachCam = null;
// Body and service state of the simulated car (not part of the shared signal store)
const simBody = {
    locked: true, trunk: false, hood: false, sunroof: false,
    doors: { driverFront: false, passengerFront: false, driverRear: false, passengerRear: false },
    windows: { driverFront: false, passengerFront: false, driverRear: false, passengerRear: false },
    service: [
        { cBSIdentifier: 1, cBSColor: 'YELLOW', cBSServiceWay: '1800', cBSServiceDate: '03.2027' },
        { cBSIdentifier: 2, cBSColor: 'GREEN', cBSServiceWay: '24000', cBSServiceDate: '' },
        { cBSIdentifier: 6, cBSColor: 'GREEN', cBSServiceWay: '31000', cBSServiceDate: '' },
        { cBSIdentifier: 3, cBSColor: 'GREEN', cBSServiceWay: '', cBSServiceDate: '09.2027' },
        { cBSIdentifier: 0x11, cBSColor: 'GREEN', cBSServiceWay: '12000', cBSServiceDate: '05.2027' },
    ],
};

// Overlay layer registry per app (target: 'hud' | 'panel')
const layers = new Map();
let nextLayerId = 1;
let cidVer = 1, hudVer = 1, kombiVer = 1;
let hudPngCache = null, hudPngVer = 0;
let kombiPngCache = null, kombiPngVer = 0;

function bumpTargetVer(target) {
    if (target === 'panel') kombiVer++;
    else hudVer++;
}

// Real HUD / KOMBI layers: the apps talk to the cluster-render UNIX socket, which the
// car has and this simulator must fake. Without it only the CID would render.
const panelState = { hosted: null, cutouts: new Map(), effects: new Map() };
const { installMockRenderer } = require('./render_mock');
installMockRenderer({ dir: SIM_DIR, layers, panelState, bump: bumpTargetVer });

function createMockCr(appId) {
    return {
        image(opts) {
            const id = nextLayerId++;
            const target = opts.target || 'hud';
            layers.set(id, {
                id,
                appId,
                target,
                x: opts.x || 0,
                y: opts.y || 0,
                w: opts.w || 100,
                h: opts.h || 50,
                z: opts.z || 1,
                visible: opts.visible !== false,
                rgba: null,
            });
            bumpTargetVer(target);
            return id;
        },
        set(id, opts) {
            const l = layers.get(id);
            if (!l || !opts) return;
            if (typeof opts.x === 'number') l.x = opts.x;
            if (typeof opts.y === 'number') l.y = opts.y;
            if (typeof opts.w === 'number') l.w = opts.w;
            if (typeof opts.h === 'number') l.h = opts.h;
            if (typeof opts.visible === 'boolean') l.visible = opts.visible;
            bumpTargetVer(l.target);
        },
        pixels(id, _rect, buf) {
            const l = layers.get(id);
            if (!l || !buf) return;
            l.rgba = Buffer.from(buf);
            bumpTargetVer(l.target);
        },
        drop(id) {
            const l = layers.get(id);
            if (l) bumpTargetVer(l.target);
            layers.delete(id);
        },
    };
}

// Per-app runtime context & SOME/IP subscribers
const appRuntimes = {};
const someipSubs = [];

// Provide local /api/car/info endpoint for simulator Briefing/Vami tabs
let cachedCarInfo = null;
let cachedCarInfoAt = 0;
function getCarToken() {
    return (process.env.CAR_API_TOKEN || process.env.CAR_STATE_TOKEN || '').trim() || null;
}
const CAR_TOKEN = getCarToken();

function emitSomeIp(iface, member, payload) {
    for (const s of someipSubs) {
        if (s.iface === iface && s.handlers[member]) {
            try { s.handlers[member](payload); } catch (e) { /* */ }
        }
    }
}

let simLang = 'ru';
const mapTileCache = new Map();
const MAP_TILE_MAX = 160;
const TILE_PROVIDERS = {
    waze: (z, x, y) => ({ hostname: 'worldtiles1.waze.com', path: '/tiles/' + z + '/' + x + '/' + y + '.png' }),
    google: (z, x, y) => ({ hostname: 'mt0.google.com', path: '/vt/lyrs=m&x=' + x + '&y=' + y + '&z=' + z + '&hl=ro' }),
    google_sat: (z, x, y) => ({ hostname: 'mt0.google.com', path: '/vt/lyrs=y&x=' + x + '&y=' + y + '&z=' + z + '&hl=ro' }),
};
function fetchRealMapTile(provider, z, x, y) {
    const fn = TILE_PROVIDERS[provider];
    if (!fn) return Promise.resolve(null);
    const key = provider + '/' + z + '/' + x + '/' + y;
    const hit = mapTileCache.get(key);
    if (hit && Date.now() - hit.at < 1800000) return Promise.resolve(hit);
    const target = fn(z, x, y);
    return new Promise((resolve) => {
        const req = https.get({
            hostname: target.hostname,
            path: target.path,
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
            timeout: 5000,
        }, (r) => {
            if (r.statusCode !== 200) { r.resume(); return resolve(null); }
            const ct = r.headers['content-type'] || 'image/png';
            const chunks = [];
            r.on('data', (c) => chunks.push(c));
            r.on('end', () => {
                const entry = { buf: Buffer.concat(chunks), ct, at: Date.now() };
                if (mapTileCache.size >= MAP_TILE_MAX) mapTileCache.delete(mapTileCache.keys().next().value);
                mapTileCache.set(key, entry);
                resolve(entry);
            });
        });
        req.on('timeout', () => { req.destroy(); resolve(null); });
        req.on('error', () => resolve(null));
    });
}
let activeCidApp = 'ab_x5live';
let activeSheet = null;
let activeSheetTouches = [];
const cidFrames = { ab_x5live: null, ab_x5radar: null, ab_x5cluster: null };

function loadApp(appId, appDir, dataDir, defaultSettings) {
    const settingsMap = Object.assign({}, defaultSettings);
    const clickHandlers = {};
    const btnLabels = {};
    const settingsRows = [];
    const settingListeners = [];
    let tabHandler = null;
    const loops = [];
    const cr = createMockCr(appId);

    const ctx = {
        isSimulator: true,
        appId,
        dataDir,
        cr,
        theme: () => THEME,
        canvas: (w, h) => {
            const rec = new Recorder(w, h);
            if (appId === 'ab_x5live') rec.chrome = {};
            return rec;
        },
        settings: {
            get: (k) => settingsMap[k],
            set: (k, v) => { settingsMap[k] = v; settingListeners.forEach((fn) => { try { fn(k, v); } catch (e) { /* */ } }); },
            onChange: (fn) => { settingListeners.push(fn); },
            all: () => Object.assign({}, settingsMap),
        },
        ui: {
            onClick: (id, fn) => { clickHandlers[id] = fn; },
            text: (id, txt) => { btnLabels[id] = String(txt); },
            image: (_id, rec) => {
                // the kit's page frame leaves its tab hit rects on the recorder: taps use them, as on the unit
                if (Array.isArray(rec.tabRects) && rec.tabRects.length && appRuntimes[appId]) appRuntimes[appId].tabRects = rec.tabRects.slice();
                if (rec.chrome && rec.chrome.tabs && appRuntimes[appId]) appRuntimes[appId].chromeTabs = rec.chrome.tabs;
                const words = typeof rec.words === 'function' ? rec.words() : rec.words;
                const cv = new Canvas(1600, 520);
                play(words, cv);
                cidFrames[appId] = cv.png();
                if (appId === activeCidApp && !activeSheet) cidVer++;
            },
        },
        onTab: (fn) => { tabHandler = fn; },
        settingsRow: (row) => { if (row && typeof row.open === 'function') settingsRows.push(row); },
        onTap: (fn) => { ctx.onTapFn = fn; },
        sheet: (sh) => {
            if (!sh) return false;
            activeSheet = sh;
            renderSheet();
            return true;
        },
        loop: (_id, hz, fn) => {
            const iv = setInterval(() => {
                try { fn(); } catch (e) { /* */ }
            }, Math.max(100, Math.round(1000 / (hz || 2))));
            loops.push(iv);
            try { fn(); } catch (e) { /* */ }
        },
        someip: {
            subscribe: (iface, handlers) => {
                someipSubs.push({ iface, handlers });
                return () => {};
            },
            call: async () => ({}),
        },
        signals: {
            watch: (iface, _inst, handlers) => {
                someipSubs.push({ iface, handlers });
                return { close() {} };
            },
        },
        system: { language: () => ({ ru: 'ru_RU', ro: 'ro_RO', en: 'en_US' }[simLang] || 'ru_RU') },
        log: { info() {}, warn() {}, error() {} },
    };

    const liveSchema = JSON.parse(fs.readFileSync(path.join(appDir, 'app.json'), 'utf8')).settings || [];
    appRuntimes[appId] = { ctx, settingsMap, clickHandlers, btnLabels, settingsRows, tabRects: [], getTabHandler: () => tabHandler, schema: liveSchema };

    const mockMguFile = path.join(SIM_DIR, 'mgu_' + appId + '.js');
    fs.writeFileSync(mockMguFile, `module.exports = { run(def) { global.__SIM_RUN[${JSON.stringify(appId)}] = def; } };\n`);
    const mockSigFile = path.join(SIM_DIR, 'signals_sim.js');
    if (!fs.existsSync(mockSigFile)) {
        fs.writeFileSync(mockSigFile, `module.exports = { watch(iface, _inst, handlers) { global.__SIM_WATCH(iface, handlers); return { close() {} }; } };\n`);
    }
    global.__SIM_WATCH = (iface, handlers) => someipSubs.push({ iface, handlers });

    const origResolve = Module._resolveFilename;
    Module._resolveFilename = function (req, parent, isMain, opts) {
        if (req === './kit/mgu') return origResolve.call(this, mockMguFile, parent, isMain, opts);
        if (req === './kit/signals') return origResolve.call(this, mockSigFile, parent, isMain, opts);
        if (req.indexOf('./kit/') === 0) return origResolve.call(this, path.join(KIT_RT, req.slice(6)), parent, isMain, opts);
        return origResolve.call(this, req, parent, isMain, opts);
    };

    global.__SIM_RUN = global.__SIM_RUN || {};
    require(path.join(appDir, 'main.js'));
    Module._resolveFilename = origResolve;

    const def = global.__SIM_RUN[appId];
    return { def, ctx };
}

let sheetPngCache = null;
function renderSheet() {
    if (!activeSheet) return null;
    const rec = new Recorder(1600, 720);
    rec.extra = 720 - 520;   // the sheet fills the CID down to the bottom, as on the unit with no bar under the page
    activeSheetTouches = activeSheet.draw(rec, THEME) || [];
    const words = typeof rec.words === 'function' ? rec.words() : rec.words;
    const cv = new Canvas(1600, 720);
    play(words, cv);
    sheetPngCache = cv.png();
    cidVer++;
    return sheetPngCache;
}

// Composite RGBA overlay layers onto target canvas (cached by version)
function renderTargetPng(targetName, width, height) {
    if (targetName === 'hud' && hudPngCache && hudPngVer === hudVer) return hudPngCache;
    if (targetName === 'panel' && kombiPngCache && kombiPngVer === kombiVer) return kombiPngCache;
    const cv = new Canvas(width, height);
    const out = cv.d; // Uint8ClampedArray or Buffer RGBA
    if (targetName === 'panel' && activeCidApp === 'ab_x5cluster' && panelState.hosted && panelState.hosted.card_w > 0) {
        const cw = panelState.hosted.card_w, cx = Math.round(panelState.hosted.card_x - cw / 2), cy = panelState.hosted.card_top;
        cv.roundRect(cx, cy, cw, 74, 14, [10, 14, 22, 224]);
        cv.strokeRoundRect(cx, cy, cw, 74, 14, 1.5, [255, 255, 255, 72]);
        cv.fillRect(cx + 34, cy + 22, 6, 34, '#FFFFFF');
        cv.fillRect(cx + 34, cy + 22, 26, 6, '#FFFFFF');
        cv.quad([[cx + 56, cy + 14], [cx + 72, cy + 25], [cx + 56, cy + 36], [cx + 56, cy + 36]], '#FFFFFF');
        cv.text('110 m', cx + 96, cy + 38, 28, '#F59E0B', { font: 'bold', literal: true });
        cv.text('bd. Stefan cel Mare', cx + 96, cy + 62, 17, '#CBD5E1', { literal: true });
    }
    const list = [];
    for (const l of layers.values()) {
        if (l.target !== targetName || !l.visible || !l.rgba) continue;
        if (targetName === 'panel' && l.appId === 'ab_x5cluster' && activeCidApp !== 'ab_x5cluster') continue;
        list.push(l);
    }
    list.sort((a, b) => a.z - b.z);
    for (const l of list) {
        const src = l.rgba;
        const lw = l.w, lh = l.h;
        if (src.length < lw * lh * 4) continue;
        for (let sy = 0; sy < lh; sy++) {
            const dy = Math.round(l.y + sy);
            if (dy < 0 || dy >= height) continue;
            for (let sx = 0; sx < lw; sx++) {
                const dx = Math.round(l.x + sx);
                if (dx < 0 || dx >= width) continue;
                const si = (sy * lw + sx) * 4;
                const a = src[si + 3] / 255;
                if (a <= 0) continue;
                const di = (dy * width + dx) * 4;
                if (a >= 0.99) {
                    out[di] = src[si];
                    out[di + 1] = src[si + 1];
                    out[di + 2] = src[si + 2];
                    out[di + 3] = 255;
                } else {
                    const oa = out[di + 3] / 255 * (1 - a), na = a + oa; // source over, straight alpha
                    out[di] = Math.round((src[si] * a + out[di] * oa) / na);
                    out[di + 1] = Math.round((src[si + 1] * a + out[di + 1] * oa) / na);
                    out[di + 2] = Math.round((src[si + 2] * a + out[di + 2] * oa) / na);
                    out[di + 3] = Math.round(na * 255);
                }
            }
        }
    }
    // Punch transparent alpha=0 windows for active panel cutouts (e.g. OEM bottom strip)
    if (targetName === 'panel' && panelState.cutouts.size > 0) {
        for (const r of panelState.cutouts.values()) {
            const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y);
            const x1 = Math.min(width, r.x + r.w), y1 = Math.min(height, r.y + r.h);
            for (let y = y0; y < y1; y++) {
                let di = (y * width + x0) * 4;
                for (let x = x0; x < x1; x++, di += 4) {
                    out[di] = 0; out[di + 1] = 0; out[di + 2] = 0; out[di + 3] = 0;
                }
            }
        }
    }
    const png = cv.png();
    if (targetName === 'hud') { hudPngCache = png; hudPngVer = hudVer; }
    if (targetName === 'panel') { kombiPngCache = png; kombiPngVer = kombiVer; }
    return png;
}

/* ---------- "Now playing" mock for the music card (X5 Sim only: apps without media.js are left alone) ----------
 * Invented tracks; covers are drawn here (two-colour geometric art), no third-party artwork. */
const MEDIA_TRACKS = [
    { title: 'Nocturne pe Calea Iesilor', artist: 'Orchestra Nistru', album: 'Drumuri de noapte', duration: 214, hue: [46, 123, 255], hue2: [10, 14, 22] },
    { title: 'Linia de orizont', artist: 'Ana Ceban', album: 'Sud-Est', duration: 187, hue: [232, 163, 61], hue2: [40, 20, 8] },
    { title: 'Kilometrul zero', artist: 'Trio Prut', album: 'Vama veche', duration: 241, hue: [52, 199, 123], hue2: [8, 30, 20] },
    { title: 'Ploaie pe autostrada', artist: 'Mira & Vlad', album: 'Ploaie', duration: 198, hue: [255, 77, 79], hue2: [30, 8, 10] },
];
function mediaCover(t, i) {
    const w = 120, h = 120, d = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        const k = (x + y) / (w + h);
        const ring = Math.abs(Math.hypot(x - 60, y - 66) - 34) < 7;
        const band = y > 92 && y < 100;
        const c = ring || band ? t.hue : [0, 1, 2].map((j) => Math.round(t.hue2[j] * (1 - k) + t.hue[j] * k * 0.35));
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    return { w: w, h: h, d: d, key: 'sim-cover-' + i };
}
function startMediaMock(appDir) {
    let media = null;
    try { media = require(path.join(appDir, 'media.js')); } catch (e) { return; }
    let idx = 0, pos = 37, playing = true;
    const covers = MEDIA_TRACKS.map(mediaCover);
    const publish = () => {
        const t = MEDIA_TRACKS[idx];
        media.set({ title: t.title, artist: t.artist, album: t.album, source: 'Bluetooth: telefon', position: pos, duration: t.duration, playing: playing, cover: covers[idx] });
    };
    media.setController((cmd) => {
        if (cmd === 'play') playing = !playing;
        else if (cmd === 'next') { idx = (idx + 1) % MEDIA_TRACKS.length; pos = 0; }
        else if (cmd === 'prev') { if (pos > 5) pos = 0; else { idx = (idx + MEDIA_TRACKS.length - 1) % MEDIA_TRACKS.length; pos = 0; } }
        publish(); cidVer++;
    });
    setInterval(() => {
        if (playing) { pos++; if (pos >= MEDIA_TRACKS[idx].duration) { idx = (idx + 1) % MEDIA_TRACKS.length; pos = 0; } }
        publish();
    }, 1000);
    publish();
}

// Boot both apps
async function boot() {
    fs.writeFileSync(path.join(LIVE_DATA, 'x5live.json'), JSON.stringify({
        host: '127.0.0.1',
        port: PORT,
        proxyPort: 0,
        token: 'sim-token',
    }));
    const live = loadApp('ab_x5live', path.join(REPO, 'apps', SIM_APP), LIVE_DATA, {
        appPower: 'on',
        hudAll: 'on',
        kombiAll: 'on',
        sending: 'on',
        location: 'park',
        interval: 1,
        parkAfter: 30,
        hudB58: 'on',
        hudTpms: 'on',
        hudWheel: 'on',
        clusterAlertPos: 'center_low',
        radarService: 'on',
        hud: 'on',
        cluster: 'on',
        mdLimits: 'hud_only',
        warnDist: 'auto',
        overspeed: 10,
        mobile: 'on',
        redlight: 'on',
        onlyOverspeed: 'off',
        sound: 'off',
        lang: simLang,
        theme: 'm_tricolour',
    });

    if (live.def.background) live.ctx.background = await live.def.background(live.ctx);
    await live.def.start(live.ctx);
    startMediaMock(path.join(REPO, 'apps', SIM_APP));

    // Boot KombiCluster (ab_x5cluster) alongside BMW Live so both can be switched live in the web UI
    const clusterAppDir = path.join(REPO, 'apps', 'ab_x5cluster');
    if (fs.existsSync(path.join(clusterAppDir, 'main.js'))) {
        const clu = loadApp('ab_x5cluster', clusterAppDir, CLUSTER_DATA, {
            mode: 'off',
            theme: 'g05_hybrid',
            showSpeed: 'on',
            showConsumption: 'on',
            rightWidget: 'bc',
            showAlerts: 'on',
            mapHost: 'on',
            showMask: 'on',
            bottomStrip: 'oem',
            lang: 'ro',
        });
        if (clu.def && clu.def.background) clu.ctx.background = await clu.def.background(clu.ctx);
        if (clu.def && clu.def.start) await clu.def.start(clu.ctx);
    }

    // Pick a real Chisinau camera for "Simulate Radar Approach"
    try {
        const seed = require(path.join(REPO, 'apps', 'ab_x5radar', 'cameras_seed'));
        const cams = Array.isArray(seed) ? seed : (seed.cameras || []);
        const mdCam = cams.find((c) => c && c.lat > 46.98 && c.lat < 47.06 && c.lon > 28.78 && c.lon < 28.88 && c.dt === 1);
        if (mdCam) approachCam = mdCam;
    } catch (e) { /* */ }

    // Push simulated SOME/IP signals using exact BMW MGU interface & member names
    function emitAllSignals() {
        if (sim.approachRadar && approachCam) {
            const c = approachCam;
            // Seed cameras carry `hdg` (camera azimuth); the car must drive within it so the join is
            // accepted by the detector's direction filter. Place the car `distM` before the camera.
            const hdg = typeof c.hdg === 'number' ? c.hdg : (typeof c.dir === 'number' ? c.dir : 0);
            const rad = hdg * Math.PI / 180;
            const distM = Math.max(20, 460 - sim.approachIdx * 22);
            const dLat = (distM / 111320) * Math.cos(rad);
            const dLon = (distM / (111320 * Math.cos(c.lat * Math.PI / 180))) * Math.sin(rad);
            sim.lat = c.lat - dLat;
            sim.lon = c.lon - dLon;
            sim.heading = hdg;
            sim.approachIdx = (sim.approachIdx + 1) % 22;
        }

        emitSomeIp('de.bmw.infrastructure.VehicleInformation', 'VehicleCondition', {
            statusConditionVehicle: sim.speed > 0 ? 'FAHREN' : 'WOHNEN',
        });
        emitSomeIp('de.bmw.infrastructure.VehicleCondition', 'VehicleCondition', { statusConditionVehicle: 'FAHREN' }); // always ready to drive
        emitSomeIp('de.bmw.infrastructure.VehicleInformation', 'DataPowerTrain2', {
            statusGearSelectionDrive: sim.gear || 'D',
        });
        emitSomeIp('de.bmw.infotainment.drivingexcitement.FES', 'statusFESVehicleDynamicSwitchHMI', {
            driveMode: sim.driveMode || 'HYBRID',
            actualValueModeDrivingExperience: { ELECTRIC: 'PHEV_ELECTRIC_INDIVIDUAL', HYBRID: 'PHEV_HYBRID_STANDARD', COMFORT: 4, ADAPTIVE: 10, BATTERY: 'PHEV_BATTERY_CONTROL', SPORT: 'SPORT_INDIVIDUAL' }[sim.driveMode || 'HYBRID'],
        });
        emitSomeIp('de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', 'playerMetadata', {
            firstLineText: MEDIA_TRACKS[0].title,
            secondLineText: MEDIA_TRACKS[0].artist,
        });
        emitSomeIp('de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', 'trackProgress', {
            elapsed: Math.floor((Date.now() / 1000) % MEDIA_TRACKS[0].duration),
            total: MEDIA_TRACKS[0].duration,
        });
        emitSomeIp('de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2', {
            speedVehicleCentreOfGravity: Math.round(sim.speed / 0.015625),
        });
        emitSomeIp('de.bmw.infotainment.vehicle.CDS', 'statusEngineSpeed2', {
            actualValueRPMEngineCrankshaft: Math.round(sim.rpm / 0.25),
        });
        emitSomeIp('de.bmw.infotainment.vehicle.CDS', 'statusEngineTemperature', {
            temperatureEngineOilDrive: sim.oilC + 48,
            temperatureEngineCoolantDrive: sim.coolantC + 48,
        });
        emitSomeIp('de.bmw.infotainment.vehicle.CDS', 'statusBattery2', {
            conditionBatteryChargingCondition: Math.round((sim.bat12v >= 13.5 ? 92 : sim.bat12v >= 12.4 ? 78 : 38)),
        });
        emitSomeIp('de.bmw.infotainment.KombiIF', 'statusRangeTankStatus', {
            fluidLevelFuelTank: sim.fuel,
            range: sim.range,
            mileageKilometre: sim.odo,
        });
        // Trip computer: synthetic values using BMW's field names and scales
        emitSomeIp('de.bmw.infotainment.KombiIF', 'statusBordcomputerAverage', {
            consumptionAverage1BC1: 74, speedAverage1BC1: 463, consumptionAverage2BC2: 91, speedAverage2BC2: 512,
            statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_L_S_100KM', statusUnitOfMeasurementSpeedBC: 'KM_S_H__KM',
        });
        emitSomeIp('de.bmw.infotainment.KombiIF', 'statusBordcomputerTravelData', { rideDurationHours: 1, rideDurationMinutes: 12, wayPassed: 63 });
        emitSomeIp('de.bmw.infotainment.KombiIF', 'displayRangeElectricVehicle', {
            displayRangeElectricVehicle: sim.rangeEl,
        });
        emitSomeIp('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', 'statusChargeOfBatteryHybrid', {
            displayChargingConditionHighVoltageStorage: sim.soc * 2,
        });
        // Synthetic load from speed and acceleration; nothing electric while the engine runs
        const dv = sim.speed - (typeof sim.lastV === 'number' ? sim.lastV : sim.speed);
        sim.lastV = sim.speed;
        const load = sim.speed > 0 && sim.rpm < 300 ? Math.max(-100, Math.min(100, 6 + sim.speed * 0.45 + dv * 9)) : 0;
        emitSomeIp('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', 'statusPowerRelativHybrid', {
            displayActualValuePowerRelativeDrivingElectric: Math.round(Math.max(0, load)),
            displayActualValuePowerRelativeRecuperation: Math.round(Math.max(0, -load)),
        });
        emitSomeIp('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', 'statusBatteryTemperature', {
            actualValueTemperatureHighVoltageStorage: sim.hvTemp + 50,
        });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'statusCharging', {
            statusCharging: sim.charge,
            forecastPowerCharging: sim.chargeKw,
        });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'statusHighVoltageStorage', {
            actualValueVoltageHighVoltageStorage: Math.round(sim.hvV * 10),
        });
        emitSomeIp('de.bmw.infrastructure.EnvironmentalInformation', 'ExteriorTemperature', {
            temperatureExterior: Math.round((sim.outsideC + 40) / 0.5),
        });
        emitSomeIp('de.bmw.infotainment.vehicle.TPMS', 'statusTyrePressure', {
            actualValuePressureTyreFLH: Math.round(sim.fl * 10),
            actualValuePressureTyreFRH: Math.round(sim.fr * 10),
            actualValuePressureTyreRLH: Math.round(sim.rl * 10),
            actualValuePressureTyreRRH: Math.round(sim.rr * 10),
        });
        emitSomeIp('de.bmw.infotainment.navigation.positioning.Positioning', 'currentLocation', {
            coordinatesValid: true,
            latitude: sim.lat,
            longitude: sim.lon,
            heading: sim.heading,
        });
        // body (doors / windows / lock) and service (CBS): sim-only state, changed through POST /api/body
        const B = simBody, door = (o) => (o ? 'TUER_OFFEN' : 'TUER_GESCHLOSSEN'), win = (o) => (o ? 'FENSTER_OFFEN' : 'FENSTER_GESCHLOSSEN');
        emitSomeIp('de.bmw.body.DoorsWindowsRoofMirrors', 'CentralLockingSystemAndPanelStatus', {
            statusCentralLockingSystem: B.locked ? 4 : 1,
            statusDoorSwitchDRD: door(B.doors.driverFront), statusDoorSwitchPSD: door(B.doors.passengerFront),
            statusDoorSwitchDRDR: door(B.doors.driverRear), statusDoorSwitchPSDR: door(B.doors.passengerRear),
            statusContactBootLid: B.trunk ? 'HECKKLAPPE_OFFEN' : 'HECKKLAPPE_GESCHLOSSEN', statusContactBonnet: B.hood ? 1 : 0,
        });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'positionWindowRegulatorDRD', { statusPositionWindowRegulatorDRD: win(B.windows.driverFront) });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'positionWindowRegulatorPSD', { statusPositionWindowRegulatorPSD: win(B.windows.passengerFront) });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'positionWindowRegulatorDRDR', { statusPositionWindowRegulatorDRDR: win(B.windows.driverRear) });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'positionWindowRegulatorPSDR', { statusPositionWindowRegulatorPSDR: win(B.windows.passengerRear) });
        emitSomeIp('de.bmw.infotainment.lsc.LSCDataSink', 'positionSHD', { statusPositionSHD: B.sunroof ? 2 : 0 });
        emitSomeIp('de.bmw.infotainment.KombiInterface_2', 'cbsDataServiceList', { cbsDataServiceList: B.service });
        emitSomeIp('de.bmw.body.steeringwheelcomfort.SteeringWheelClimate', 'heatingState', { heating: !!sim.wheelHeat });
    }
    emitAllSignals();
    setInterval(emitAllSignals, 250);
}

function readBody(req) {
    return new Promise((resolve) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
            try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
            catch (e) { resolve({}); }
        });
    });
}

const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && urlPath === '/') {
        const html = fs.readFileSync(path.join(__dirname, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate' });
        return res.end(html);
    }

    const STATIC_JS = {
        '/core/tokens.js': path.join(REPO, 'core', 'tokens.js'),
        '/core/signal_store.js': path.join(REPO, 'core', 'signal_store.js'),
        '/core/nav_engine.js': path.join(REPO, 'core', 'nav_engine.js'),
        '/render_hud.js': path.join(__dirname, 'render_hud.js'),
        '/render_kombi.js': path.join(__dirname, 'render_kombi.js'),
    };
    if (req.method === 'GET' && STATIC_JS[urlPath]) {
        const js = fs.readFileSync(STATIC_JS[urlPath]);
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(js);
    }
    const STATIC_IMG = {
        '/assets/ar-preview.png': path.join(__dirname, 'assets', 'ar-preview.png'),
        '/assets/kombi_electric.jpg': path.join(__dirname, 'assets', 'kombi_electric.jpg'),
        '/assets/kombi_sport.jpg': path.join(__dirname, 'assets', 'kombi_sport.jpg'),
        '/assets/hud_windshield.jpg': path.join(__dirname, 'assets', 'hud_windshield.jpg'),
        '/assets/map_chisinau_dark.jpg': path.join(__dirname, 'assets', 'map_chisinau_dark.jpg'),
    };
    if (req.method === 'GET' && STATIC_IMG[urlPath] && fs.existsSync(STATIC_IMG[urlPath])) {
        res.writeHead(200, { 'Content-Type': urlPath.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'no-store' });
        return res.end(fs.readFileSync(STATIC_IMG[urlPath]));
    }

    const tileMatch = req.method === 'GET' && /^\/api\/map-tile\/(waze|google|google_sat)\/(\d{2})\/(\d{1,6})\/(\d{1,6})\.png$/.exec(urlPath);
    if (tileMatch) {
        const provider = tileMatch[1];
        const z = Number(tileMatch[2]), x = Number(tileMatch[3]), y = Number(tileMatch[4]);
        const lim = 1 << z;
        if (z < 12 || z > 17 || x < 0 || x >= lim || y < 0 || y >= lim) {
            res.writeHead(400); return res.end('Bad tile');
        }
        const tile = await fetchRealMapTile(provider, z, x, y);
        if (!tile) { res.writeHead(204); return res.end(); }
        res.writeHead(200, { 'Content-Type': tile.ct, 'Cache-Control': 'public, max-age=1800' });
        return res.end(tile.buf);
    }
    if (req.method === 'GET' && urlPath === '/api/sim-routes') {
        const rp = process.env.SIM_ROUTES_FILE || '/sim-routes.json';
        let body = '{"routes":[]}';
        try {
            if (fs.existsSync(rp)) body = fs.readFileSync(rp, 'utf8');
        } catch (e) { /* optional private host file */ }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(body);
    }
    if (req.method === 'POST' && urlPath === '/api/lang') {
        const body = await readBody(req);
        const l = body && (body.lang === 'ro' || body.lang === 'ru' || body.lang === 'en') ? body.lang : 'ru';
        simLang = l;
        if (appRuntimes.ab_x5live) appRuntimes.ab_x5live.ctx.settings.set('lang', l);
        if (appRuntimes.ab_x5cluster) {
            appRuntimes.ab_x5cluster.ctx.settings.set('lang', l);
            if (appRuntimes.ab_x5cluster.ctx.background && appRuntimes.ab_x5cluster.ctx.background.tick) {
                appRuntimes.ab_x5cluster.ctx.background.tick();
            }
        }
        if (activeSheet) renderSheet();
        cidVer++; kombiVer++; hudVer++;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, lang: simLang }));
    }
    if (req.method === 'GET' && urlPath === '/api/versions') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        const rt = appRuntimes.ab_x5live;
        const navigation = {};
        if (rt) rt.schema.forEach(it => {
            if (/^nav[A-Z]/.test(it.key)) {
                const v = rt.settingsMap[it.key];
                navigation[it.key] = v == null ? it.default : v;
            }
        });
        const crt = appRuntimes.ab_x5cluster;
        const cset = crt ? crt.settingsMap : {};
        const clusterState = {
            active: activeCidApp === 'ab_x5cluster' && (cset.mode || 'off') !== 'off',
            dialStyle: cset.dialStyle || 'oem_poly',
            theme: cset.theme || 'g05_hybrid',
            centerView: cset.centerView || 'map',
            mapHost: (cset.mapHost || 'on') !== 'off',
            showMask: (cset.showMask || 'on') !== 'off',
            bottomOem: (cset.bottomStrip || 'oem') !== 'full',
            showSpeed: (cset.showSpeed || 'on') !== 'off',
            showConsumption: (cset.showConsumption || 'on') !== 'off',
            rightWidget: cset.rightWidget || 'bc',
            showAlerts: (cset.showAlerts || 'on') !== 'off',
            cal: (crt && crt.ctx && crt.ctx.background && crt.ctx.background.calStore) ? crt.ctx.background.calStore.get() : null,
            calGuide: !!(crt && crt.ctx && crt.ctx.background && crt.ctx.background.calUi && crt.ctx.background.calUi.active && crt.ctx.background.calUi.guide),
        };
        const liveRt = appRuntimes.ab_x5live;
        const settingsLabel = { ru: 'НАСТРОЙКИ', ro: 'SETARI', en: 'SETTINGS' }[simLang] || 'SETTINGS';
        const chromeTabs = liveRt && liveRt.chromeTabs ? Object.assign({}, liveRt.chromeTabs, { settingsLabel }) : null;
        return res.end(JSON.stringify({ navigation, activeCidApp, lang: simLang, chromeTabs, clusterState, wheelHeat: !!sim.wheelHeat, cidVer, hudVer, kombiVer, sheetOpen: !!activeSheet, cidH: activeSheet ? 720 : 520 }));
    }
    if (req.method === 'GET' && urlPath === '/frame/cid.png') {
        const png = activeSheet ? (sheetPngCache || renderSheet()) : (cidFrames[activeCidApp] || Buffer.alloc(0));
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        return res.end(png);
    }
    if (req.method === 'GET' && urlPath === '/frame/hud.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        return res.end(renderTargetPng('hud', 800, 480));
    }
    if (req.method === 'GET' && urlPath === '/frame/kombi.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        return res.end(renderTargetPng('panel', 1920, 720));
    }
    if (req.method === 'GET' && urlPath === '/api/state') {
        let radarStatus = null;
        try {
            if (fs.existsSync('/tmp/x5radar_status.json')) radarStatus = JSON.parse(fs.readFileSync('/tmp/x5radar_status.json', 'utf8'));
        } catch (e) { /* */ }
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({
            sim,
            activeCidApp,
            lang: simLang,
            chromeTabs: appRuntimes.ab_x5live ? appRuntimes.ab_x5live.chromeTabs || null : null,
            sheetOpen: !!activeSheet,
            radarStatus,
            settings: {
                ab_x5live: appRuntimes.ab_x5live ? appRuntimes.ab_x5live.settingsMap : {},
                ab_x5radar: appRuntimes.ab_x5radar ? appRuntimes.ab_x5radar.settingsMap : {},
                ab_x5cluster: appRuntimes.ab_x5cluster ? appRuntimes.ab_x5cluster.settingsMap : {},
            },
            labels: {
                ab_x5live: appRuntimes.ab_x5live ? appRuntimes.ab_x5live.btnLabels : {},
                ab_x5cluster: appRuntimes.ab_x5cluster ? appRuntimes.ab_x5cluster.btnLabels : {},
            },
            settingsRows: appRuntimes[activeCidApp] ? appRuntimes[activeCidApp].settingsRows.map((r) => ({ label: r.label, value: r.value })) : [],
            settingsButton: !!(appRuntimes[activeCidApp] && appRuntimes[activeCidApp].clickHandlers.BTN_SETTINGS),
            simApp: SIM_APP,
            hasClusterApp: !!appRuntimes.ab_x5cluster,
            schemas: {
                ab_x5live: appRuntimes.ab_x5live ? appRuntimes.ab_x5live.schema : [],
                ab_x5radar: appRuntimes.ab_x5radar ? appRuntimes.ab_x5radar.schema : [],
                ab_x5cluster: appRuntimes.ab_x5cluster ? appRuntimes.ab_x5cluster.schema : [],
            },
        }));
    }

    if (req.method === 'POST' && urlPath === '/api/car/logs') {
        req.resume();
        req.on('end', () => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, id: 'sim-log' }));
        });
        return;
    }

    if (req.method === 'GET' && urlPath === '/api/car/info') {
        if (!cachedCarInfo || Date.now() - cachedCarInfoAt > 300000) {
            if (CAR_TOKEN) {
                try {
                    const r = await fetch(PORTAL_URL + '/api/car/info', { headers: { Authorization: 'Bearer ' + CAR_TOKEN } });
                    if (r.ok) { cachedCarInfo = await r.text(); cachedCarInfoAt = Date.now(); }
                } catch (e) { /* */ }
            }
            if (!cachedCarInfo) {
                cachedCarInfo = JSON.stringify({
                    weather: { tempC: 4.2, minC: 1, maxC: 7, precipPct: 10, windKmh: 14, label: 'Cer variabil', iceRisk: false },
                    bnm: { date: '11.12.2026', eur: 19.42, usd: 18.21, ron: 3.91 },
                    fuel: { date: '11.12.2026', petrol95: 27.97, powerKwh: 4.58 },
                    borders: {
                        mdRo: [
                            { name: 'Leuseni - Albita', toRoMin: 25, toMdMin: 15 },
                            { name: 'Sculeni - Sculeni', toRoMin: 15, toMdMin: 10 },
                            { name: 'Costesti - Stanca', toRoMin: 10, toMdMin: 10 },
                            { name: 'Cahul - Oancea', toRoMin: 20, toMdMin: 15 },
                            { name: 'Giurgiulesti - Galati', toRoMin: 45, toMdMin: 30 },
                        ],
                        bestToRo: { name: 'Costesti - Stanca', min: 10 },
                        bestToMd: { name: 'Sculeni - Sculeni', min: 10 },
                    },
                });
                cachedCarInfoAt = Date.now();
            }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(cachedCarInfo);
    }

    if (req.method === 'POST' && (urlPath === '/api/car/state' || urlPath === '/api/car/logs')) {
        await readBody(req);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true }));
    }

    if (req.method === 'POST' && urlPath === '/api/touch') {
        const body = await readBody(req);
        const x = Number(body.x), y = Number(body.y);
        if (activeSheet && Array.isArray(activeSheetTouches)) {
            for (const t of activeSheetTouches) {
                if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) {
                    const ret = t.act();
                    if (ret === 'close') {
                        if (activeSheet.onClose) activeSheet.onClose();
                        activeSheet = null;
                        activeSheetTouches = [];
                        sheetPngCache = null;
                        cidVer++;
                    } else {
                        renderSheet();
                    }
                    break;
                }
            }
        } else if (!activeSheet && activeCidApp === 'ab_x5live' && y <= 62) {
            // 4 unified tabs in G.frame: X5 Live | Radar | Briefing | Vami
            const fn = appRuntimes.ab_x5live && appRuntimes.ab_x5live.getTabHandler();
            if (fn && x >= 180 && x <= 980) {
                const idx = Math.floor((x - 180) / 200);
                if (idx >= 0 && idx <= 3) fn(idx);
            }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, sheetOpen: !!activeSheet }));
    }

    if (req.method === 'POST' && urlPath === '/api/action') {
        const body = await readBody(req);
        if (body.action === 'switchApp') {
            activeSheet = null;
            sheetPngCache = null;
            activeCidApp = (body.app === 'ab_x5cluster' && appRuntimes.ab_x5cluster) ? 'ab_x5cluster'
                : (body.app === 'ab_x5radar' ? 'ab_x5radar' : 'ab_x5live');
            if (activeCidApp === 'ab_x5cluster' && appRuntimes.ab_x5cluster) {
                const crt = appRuntimes.ab_x5cluster;
                if (crt.settingsMap.mode === 'off') {
                    crt.ctx.settings.set('mode', 'drive');
                    if (crt.ctx.background && crt.ctx.background.tick) crt.ctx.background.tick();
                }
            }
            cidVer++;
            kombiVer++;
        } else if (body.action === 'tab') {
            activeSheet = null;
            sheetPngCache = null;
            activeCidApp = 'ab_x5live';
            const fn = appRuntimes.ab_x5live && appRuntimes.ab_x5live.getTabHandler();
            if (fn) fn(Number(body.index) || 0);
            cidVer++;
        } else if (body.action === 'closeSheet' && activeSheet) {
            if (activeSheet.onClose) activeSheet.onClose();
            activeSheet = null;
            sheetPngCache = null;
            cidVer++;
        } else if (body.action === 'openRow') {
            const rt = appRuntimes[activeCidApp];
            const row = rt && rt.settingsRows[Number(body.index) || 0];
            if (row) { activeSheet = null; rt.ctx.sheet(row.open()); }
        } else if (body.action === 'sheetKey' && activeSheet) {
            // iDrive controller on a sheet: turn (move) / press / back
            let ret = null;
            if (body.key === 'left' && activeSheet.move) activeSheet.move(-1);
            else if (body.key === 'right' && activeSheet.move) activeSheet.move(1);
            else if (body.key === 'press' && activeSheet.press) ret = activeSheet.press();
            else if (body.key === 'back') ret = activeSheet.back ? activeSheet.back() : 'close';
            if (ret === 'close') {
                if (activeSheet.onClose) activeSheet.onClose();
                activeSheet = null; activeSheetTouches = []; sheetPngCache = null; cidVer++;
            } else renderSheet();
        } else if (body.action === 'cidClick' && activeSheet) {
            const x = Number(body.x) || 0, y = Number(body.y) || 0;
            for (const t of activeSheetTouches) {
                if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) {
                    const ret = t.act();
                    if (ret === 'close') {
                        if (activeSheet.onClose) activeSheet.onClose();
                        activeSheet = null; activeSheetTouches = []; sheetPngCache = null; cidVer++;
                    } else renderSheet();
                    break;
                }
            }
        } else if (body.action === 'cidClick') {
            const rt = appRuntimes[body.app || activeCidApp];
            const x = Number(body.x) || 0, y = Number(body.y) || 0;
            const tab = rt && (rt.tabRects || []).filter((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)[0];
            const tabFn = rt && rt.getTabHandler();
            if (tab && tabFn) {
                tabFn(tab.i);
                cidVer++;
            } else if (rt && rt.ctx && typeof rt.ctx.onTapFn === 'function') {
                rt.ctx.onTapFn(x, y);
                cidVer++;
            } else if (rt && rt.clickHandlers.CID_TAP) {
                rt.clickHandlers.CID_TAP(x, y);
                cidVer++;
            }
        } else {
            const rt = appRuntimes[body.app || activeCidApp];
            if (rt && rt.clickHandlers[body.action]) {
                rt.clickHandlers[body.action]();
                cidVer++;
            }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, activeCidApp, sheetOpen: !!activeSheet }));
    }

    if (req.method === 'POST' && urlPath === '/api/body') {
        const body = await readBody(req);
        ['locked', 'trunk', 'hood', 'sunroof'].forEach((k) => { if (typeof body[k] === 'boolean') simBody[k] = body[k]; });
        ['doors', 'windows'].forEach((k) => { if (body[k] && typeof body[k] === 'object') Object.keys(simBody[k]).forEach((d) => { if (typeof body[k][d] === 'boolean') simBody[k][d] = body[k][d]; }); });
        if (Array.isArray(body.service)) simBody.service = body.service.slice(0, 12);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, body: simBody }));
    }

    if (req.method === 'POST' && urlPath === '/api/sim') {
        const body = await readBody(req);
        const next = store.patch(body);
        Object.assign(sim, next);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, sim }));
    }

    if (req.method === 'POST' && urlPath === '/api/preset') {
        const body = await readBody(req);
        const next = store.applyPreset(body.preset);
        Object.assign(sim, next);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, sim }));
    }

    if (req.method === 'POST' && urlPath === '/api/setting') {
        const body = await readBody(req);
        const rt = appRuntimes[body.app];
        if (rt && body.key) { rt.ctx.settings.set(body.key, body.value); cidVer++; }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true }));
    }

    res.writeHead(404);
    res.end('Not found');
});

const HOST = process.env.SIM_HOST || '127.0.0.1';
boot().then(() => {
    server.listen(PORT, HOST, () => {
        console.log('X5 Full 3-Screen Simulator (' + SIM_APP + ') listening on http://' + HOST + ':' + PORT);
    });
});
