'use strict';
/**
 * cal_store.js - Automatic & manual live KOMBI calibration store for KombiCluster (Node.js v8 strict).
 * Calibrates EVERY KOMBI element independently:
 *   - map    : insetX, topY, botY, feather (mask + hosted map geometry)
 *   - speed  : dx, dy, scalePct (digital speed + gear/mode overlay)
 *   - right  : dx, dy, scalePct (Consumption/BC, B58/TPMS Vitals, Media panel)
 *   - dials  : insetX, dy (OEM cutouts width OR Custom M dials horizontal/vertical offset)
 *   - turn   : dx, dy, dw (hosted Turn-by-Turn card position & width)
 *   - alert  : dx, dy (B58 cold / TPMS / 12V alert banner)
 *   - bottom : dy (bottom strip cutout / custom bottom bar vertical offset)
 */
const fs = require('fs');
const path = require('path');

const TARGETS = ['map', 'speed', 'right', 'dials', 'turn', 'alert', 'bottom'];

const LIMITS = {
    map:    { insetX: [-60, 100], topY: [-45, 70], botY: [-45, 70], feather: [0, 72] },
    speed:  { dx: [-180, 220], dy: [-160, 160], scale: [75, 130] },
    right:  { dx: [-220, 180], dy: [-140, 140], scale: [75, 130] },
    dials:  { insetX: [-45, 70], dy: [-35, 35] },
    turn:   { dx: [-260, 260], dy: [-15, 160], dw: [-120, 160] },
    alert:  { dx: [-260, 260], dy: [-80, 220] },
    bottom: { dy: [-40, 25] },
};

function clamp(v, a, b) {
    const n = Number(v);
    if (!isFinite(n)) return a;
    return Math.max(a, Math.min(b, Math.round(n)));
}

// v2 (0.4.1): new dial windows, turn card and alert places. Offsets saved for the old ones would misplace them, so they reset.
const CAL_V = 2;

function defaultCal() {
    return {
        v: CAL_V,
        preset: 'g05_oem',
        map:    { insetX: 0, topY: 0, botY: 0, feather: 32 },
        speed:  { dx: 0, dy: 0, scale: 100 },
        right:  { dx: 0, dy: 0, scale: 100 },
        dials:  { insetX: 0, dy: 0 },
        turn:   { dx: 0, dy: 0, dw: 0 },
        alert:  { dx: 0, dy: 0 },
        bottom: { dy: 0 },
    };
}

function sanitize(raw) {
    const out = defaultCal();
    if (!raw || typeof raw !== 'object') return out;
    const old = raw.v !== CAL_V;
    if (typeof raw.preset === 'string') out.preset = raw.preset;
    for (let i = 0; i < TARGETS.length; i++) {
        const tk = TARGETS[i];
        const src = raw[tk];
        const lim = LIMITS[tk];
        if (!src || typeof src !== 'object') continue;
        if (old && tk !== 'speed' && tk !== 'right') continue;
        const keys = Object.keys(lim);
        for (let j = 0; j < keys.length; j++) {
            const k = keys[j];
            if (src[k] !== undefined) out[tk][k] = clamp(src[k], lim[k][0], lim[k][1]);
        }
    }
    return out;
}

/**
 * Automatic calibration presets tailored to BMW X5 G05 hardware & cluster-render capabilities.
 */
function autoProfile(kind, caps, dialStyle, driveMode) {
    const c = defaultCal();
    if (kind === 'auto_msport' || (kind === 'auto' && dialStyle === 'custom_m')) {
        c.preset = 'auto_msport';
        c.map = { insetX: -18, topY: -10, botY: 14, feather: 28 };
        c.speed = { dx: 12, dy: 0, scale: 100 };
        c.right = { dx: -10, dy: 0, scale: 100 };
        c.dials = { insetX: 0, dy: 0 };
        c.turn = { dx: 0, dy: 0, dw: 0 };
        return c;
    }
    if (kind === 'auto_compact') {
        // Extra-safe inward margins if OEM chrome bezel edges slightly touch the map
        c.preset = 'auto_compact';
        c.map = { insetX: 18, topY: 10, botY: -10, feather: 40 };
        c.speed = { dx: 24, dy: 0, scale: 95 };
        c.right = { dx: -24, dy: 0, scale: 95 };
        c.dials = { insetX: 12, dy: 0 };
        c.turn = { dx: 0, dy: 14, dw: -40 };
        return c;
    }
    // Default auto_g05_oem: exact measured G05 Live Cockpit Professional polygonal profile
    c.preset = 'auto_g05_oem';
    c.map = { insetX: 0, topY: 0, botY: 0, feather: 34 };
    c.speed = { dx: 0, dy: 0, scale: 100 };
    c.right = { dx: 0, dy: 0, scale: 100 };
    c.dials = { insetX: 0, dy: 0 };
    c.turn = { dx: 0, dy: (caps && caps.host_card) ? 0 : 12, dw: 0 };
    return c;
}

function applyRect(base, dx, dy, scalePct, maxW, maxH) {
    const sc = clamp(scalePct == null ? 100 : scalePct, 75, 130) / 100;
    const w = Math.max(40, Math.min(maxW || 1920, Math.round(base.w * sc)));
    const h = Math.max(30, Math.min(maxH || 720, Math.round(base.h * sc)));
    const cx = base.x + base.w / 2 + (Number(dx) || 0);
    const cy = base.y + base.h / 2 + (Number(dy) || 0);
    const x = clamp(Math.round(cx - w / 2), 0, (maxW || 1920) - w);
    const y = clamp(Math.round(cy - h / 2), 0, (maxH || 720) - h);
    return { x: x, y: y, w: w, h: h };
}

function createCalStore(dataDir) {
    const file = dataDir ? path.join(dataDir, 'cal.json') : '';
    let data = defaultCal();

    function load() {
        if (!file) return data;
        try {
            if (fs.existsSync(file)) {
                data = sanitize(JSON.parse(fs.readFileSync(file, 'utf8')));
            }
        } catch (e) { /* keep defaults */ }
        return data;
    }

    function save() {
        if (!file) return false;
        try {
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
            fs.renameSync(tmp, file);
            return true;
        } catch (e) {
            return false;
        }
    }

    load();

    return {
        get: () => data,
        nudge: (target, field, delta) => {
            const lim = LIMITS[target] && LIMITS[target][field];
            if (!lim) return data;
            data[target][field] = clamp((data[target][field] || 0) + (Number(delta) || 0), lim[0], lim[1]);
            data.preset = 'manual';
            save();
            return data;
        },
        resetTarget: (target) => {
            const def = defaultCal();
            if (def[target]) {
                data[target] = def[target];
                save();
            }
            return data;
        },
        resetAll: () => {
            data = defaultCal();
            save();
            return data;
        },
        applyAuto: (kind, caps, dialStyle, driveMode) => {
            data = autoProfile(kind, caps, dialStyle, driveMode);
            save();
            return data;
        },
        summary: () => JSON.stringify(data),
    };
}

module.exports = {
    TARGETS,
    LIMITS,
    defaultCal,
    sanitize,
    autoProfile,
    applyRect,
    createCalStore,
};
