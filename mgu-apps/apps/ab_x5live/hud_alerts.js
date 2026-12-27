'use strict';
/**
 * hud_alerts.js — Ultra-light on-demand HUD & KOMBI mini-pills + HUD steering-wheel heat icon (Node 8 compatible):
 *   1. B58 Cold Engine Protector ("B58 RECE 38C") when combustion engine runs < 75 C; auto-drops at 75 C.
 *   2. Smart TPMS relative drop alert (wheel >= 0.25 bar below axle pair, or < 1.90 bar).
 *   3. Cold 12V battery alert (< 50% at <= 2 C, shown briefly at start).
 *   4. Heated steering wheel icon on HUD only (SteeringWheelClimate.heatingState, 100% read-only).
 *
 *   - Draws ZERO pixels and calls cr.drop() when everything is normal (0 GPU / 0 FPS overhead).
 *   - Positioned so it NEVER overlaps ab_x5radar's center-top HUD or upper-right KOMBI banner.
 */

const { Canvas } = require('./kit/canvas');
const { STR } = require('./lang');
let ClusterRender = null;
try { ClusterRender = require('./cluster_render_client').ClusterRender; } catch (e) { /* */ }

const WHEEL_LABELS = {
    fl: 'ROATA STANGA FATA',
    fr: 'ROATA DREAPTA FATA',
    rl: 'ROATA STANGA SPATE',
    rr: 'ROATA DREAPTA SPATE',
};

const asBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length);
const isNum = (x) => typeof x === 'number' && isFinite(x);

function checkTpmsSmart(tyres, deltaThreshold) {
    if (!tyres || typeof tyres !== 'object') return null;
    const th = isNum(deltaThreshold) && deltaThreshold >= 0.15 ? deltaThreshold : 0.25;
    const pairs = [['fl', 'fr'], ['rl', 'rr']];
    let worst = null;
    for (let i = 0; i < pairs.length; i++) {
        const a = pairs[i][0], b = pairs[i][1];
        const va = tyres[a], vb = tyres[b];
        if (isNum(va) && va < 1.90) {
            if (!worst || va < worst.bar) worst = { kind: 'tpms', wheel: a, label: WHEEL_LABELS[a], bar: va, diff: null };
        }
        if (isNum(vb) && vb < 1.90) {
            if (!worst || vb < worst.bar) worst = { kind: 'tpms', wheel: b, label: WHEEL_LABELS[b], bar: vb, diff: null };
        }
        if (isNum(va) && isNum(vb)) {
            const diff = Math.round((vb - va) * 100) / 100;
            if (diff >= th && (!worst || diff > (worst.diff || 0))) {
                worst = { kind: 'tpms', wheel: a, label: WHEEL_LABELS[a], bar: va, diff: diff };
            } else if (-diff >= th && (!worst || -diff > (worst.diff || 0))) {
                worst = { kind: 'tpms', wheel: b, label: WHEEL_LABELS[b], bar: vb, diff: -diff };
            }
        }
    }
    return worst;
}

function checkB58Cold(rpm, oilC, coolantC, warmTarget) {
    if (!isNum(rpm) || rpm < 300) return null;
    const temp = isNum(oilC) ? oilC : isNum(coolantC) ? coolantC : null;
    const target = isNum(warmTarget) ? warmTarget : 75;
    if (temp === null || temp >= target) return null;
    return {
        kind: 'b58',
        tempC: Math.round(temp),
        src: isNum(oilC) ? 'Ulei' : 'Apa',
    };
}

function checkCold12v(b12Pct, outsideC) {
    if (!isNum(b12Pct) || b12Pct >= 50) return null;
    if (isNum(outsideC) && outsideC > 2) return null;
    return { kind: 'b12', pct: Math.round(b12Pct), outsideC: isNum(outsideC) ? Math.round(outsideC) : null };
}

function parseWheelBool(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number' && isFinite(v)) {
        if (v === 1) return true;
        if (v === 0) return false;
        return null;
    }
    if (typeof v === 'string') {
        const s = v.trim().toUpperCase();
        if (/(^|_)(ON|EIN|ACTIVE|ACTIVATED|TRUE)$/.test(s)) return true;
        if (/(^|_)(OFF|AUS|INACTIVE|DEACTIVATED|FALSE)$/.test(s)) return false;
    }
    return null;
}

/**
 * Decode SteeringWheelClimate.heatingState safely: inspects only explicit `heating` / `heatingState` fields
 * (never arbitrary booleans such as `valid` or `available`). Returns true, false, or null if unknown.
 */
function decodeWheelHeat(v, depth) {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'object') return parseWheelBool(v);
    if ((depth || 0) > 5) return null;
    if (Object.prototype.hasOwnProperty.call(v, 'heating')) {
        const direct = decodeWheelHeat(v.heating, (depth || 0) + 1);
        if (direct !== null) return direct;
    }
    if (Object.prototype.hasOwnProperty.call(v, 'heatingState')) {
        const nested = decodeWheelHeat(v.heatingState, (depth || 0) + 1);
        if (nested !== null) return nested;
    }
    const keys = Object.keys(v);
    for (let i = 0; i < keys.length; i++) {
        const val = v[keys[i]];
        if (val && typeof val === 'object') {
            const found = decodeWheelHeat(val, (depth || 0) + 1);
            if (found !== null) return found;
        }
    }
    return null;
}

/*
 * The engine / tyre / 12V notification uses the radar notification's geometry (overlay.js), so the two
 * read as one family and have the same length on both screens:
 *   HUD   : 248 x 78 canvas, shown at the radar's HUD scale (85% -> 211 x 66), disc at x 41, text at x 80
 *   KOMBI : 310 x 92 layer, disc at (32, 46) r 27 + the same 160 x 54 card at x 68 as the radar's "next_native" card
 */
const HUD_W = 248, HUD_H = 78, HUD_SCALE = 0.85;
const PANEL_W = 310, PANEL_H = 92;
const WHEEL_W = 56, WHEEL_H = 60;
const ACCENT = { b58: '#E8A33D', tpms: '#E8A33D', b12: '#FF4D4F' };

function alertText(alert, L) {
    if (alert.kind === 'tpms') {
        return { glyph: '!', main: alert.bar.toFixed(2) + ' bar', sub: L['tpms_' + alert.wheel] || alert.label };
    }
    if (alert.kind === 'b12') {
        return { glyph: '12V', main: alert.pct + '%', sub: L.b12_low };
    }
    return { glyph: 'B58', main: alert.tempC + '°C', sub: L.b58_hint || L.b58_cold };
}

/* The disc sits where the radar's speed sign sits: accent ring, dark face, short glyph. */
function drawDisc(cv, cx, cy, r, accent, glyph) {
    cv.circle(cx, cy, r, accent);
    cv.circle(cx, cy, r - 4, [14, 17, 23, 255]);
    const fs = glyph.length >= 3 ? Math.round(r * 0.62) : Math.round(r * 1.0);
    cv.text(glyph, cx, Math.round(cy + fs * 0.35), fs, accent, { font: 'bold', align: 'center', literal: true });
}

/* Largest size <= max at which str fits in w (the long Romanian / Russian wheel names). */
function fit(cv, str, max, w, font) {
    let size = max;
    while (size > 11 && cv.textWidth && cv.textWidth(str, size, { font: font }) > w) size--;
    return size;
}

function drawPillCanvas(cv, alert, langCode, target) {
    const L = STR[langCode] || STR.ro;
    const a = ACCENT[alert.kind] || ACCENT.b58;
    const tx = alertText(alert, L);
    cv.clear([0, 0, 0, 0]);
    if (target === 'panel') {
        drawDisc(cv, 32, 46, 27, a, tx.glyph);
        cv.roundRect(68, 19, 160, 54, 14, [10, 14, 22, 232]);
        cv.strokeRoundRect(68, 19, 160, 54, 14, 1.5, [255, 255, 255, 58]);
        cv.text(tx.main, 78, 43, 21, '#FFFFFF', { font: 'bold', literal: true });
        cv.text(tx.sub, 78, 63, fit(cv, tx.sub, 13, 142, 'bold'), a, { font: 'bold', literal: true });
        return;
    }
    cv.roundRect(2, 2, HUD_W - 4, HUD_H - 4, 15, [10, 14, 22, 150]);
    cv.strokeRoundRect(2, 2, HUD_W - 4, HUD_H - 4, 15, 2, [255, 255, 255, 70]);
    drawDisc(cv, 41, Math.round(HUD_H / 2), 26, a, tx.glyph);
    cv.text(tx.main, 80, 34, 25, '#FFFFFF', { font: 'bold', literal: true });
    cv.text(tx.sub, 80, 58, fit(cv, tx.sub, 18, HUD_W - 92, 'bold'), a, { font: 'bold', literal: true });
}

function drawWheelHeatCanvas(cv) {
    const k = 2;
    const hi = new Canvas(WHEEL_W * k, WHEEL_H * k);
    hi.clear([0, 0, 0, 0]);

    const cx = 28 * k, cy = 40 * k, R = 17.5 * k;
    const rimW = 3.2 * k;
    const innerR = R - rimW;
    const rimCol = '#FFA62B';
    const spokeCol = '#FF9F0A';
    const waveCol = '#FFC05C';

    // Sleek BMW 3-spoke steering wheel (monochrome OEM HUD amber, 2x supersampled)
    hi.line(cx - innerR - 0.8 * k, cy - 1.6 * k, cx - 3.2 * k, cy + 0.4 * k, 2.8 * k, spokeCol);
    hi.line(cx + innerR + 0.8 * k, cy - 1.6 * k, cx + 3.2 * k, cy + 0.4 * k, 2.8 * k, spokeCol);
    hi.line(cx - 1.4 * k, cy + 3 * k, cx - 1.0 * k, cy + innerR + 0.8 * k, 2.0 * k, spokeCol);
    hi.line(cx + 1.4 * k, cy + 3 * k, cx + 1.0 * k, cy + innerR + 0.8 * k, 2.0 * k, spokeCol);
    hi.arc(cx, cy, innerR, R, 0, 360, rimCol);
    hi.circle(cx, cy + 0.5 * k, 5.2 * k, spokeCol);
    hi.arc(cx, cy + 0.5 * k, 2.0 * k, 3.0 * k, 0, 360, [10, 14, 22, 165]);

    // Three OEM wavy heat arrows rising above the rim
    const heatXs = [18, 28, 38];
    const yBot = 18.5 * k, yTop = 5.5 * k, lineTop = yTop + 2.4 * k, amp = 1.6 * k;
    const steps = 16;
    for (let i = 0; i < heatXs.length; i++) {
        const wx = heatXs[i] * k;
        const pts = [];
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            pts.push([wx + Math.sin(t * Math.PI * 1.85) * amp, yBot + (lineTop - yBot) * t]);
        }
        hi.polyline(pts, 2.0 * k, waveCol);
        const tipX = pts[steps][0];
        const tipY = yTop - 1.2 * k;
        hi.fill([[tipX, tipY], [tipX - 2.4 * k, tipY + 4.0 * k], [tipX + 2.4 * k, tipY + 4.0 * k]], waveCol);
    }

    // Premultiplied 2x2 box downsample into target 56x60 RGBA buffer
    cv.clear([0, 0, 0, 0]);
    const hiW = WHEEL_W * k;
    for (let y = 0; y < WHEEL_H; y++) {
        for (let x = 0; x < WHEEL_W; x++) {
            let r = 0, g = 0, b = 0, a = 0;
            for (let dy = 0; dy < k; dy++) {
                for (let dx = 0; dx < k; dx++) {
                    const si = ((y * k + dy) * hiW + (x * k + dx)) * 4;
                    const sa = hi.d[si + 3];
                    a += sa;
                    r += hi.d[si] * sa;
                    g += hi.d[si + 1] * sa;
                    b += hi.d[si + 2] * sa;
                }
            }
            const di = (y * WHEEL_W + x) * 4;
            if (a > 0) {
                cv.d[di] = Math.round(r / a);
                cv.d[di + 1] = Math.round(g / a);
                cv.d[di + 2] = Math.round(b / a);
                cv.d[di + 3] = Math.round(a / (k * k));
            }
        }
    }
}

function wheelHudRect(customXY) {
    const w = WHEEL_W, h = WHEEL_H;
    if (customXY && typeof customXY.x === 'number' && typeof customXY.y === 'number') {
        return {
            x: Math.max(0, Math.min(800 - w, Math.round(customXY.x))),
            y: Math.max(0, Math.min(480 - h, Math.round(customXY.y))),
            w: w,
            h: h,
        };
    }
    return { x: 126, y: 216, w: w, h: h };
}

function pillHudRect(pos, customXY) {
    const w = Math.round(HUD_W * HUD_SCALE), h = Math.round(HUD_H * HUD_SCALE);
    if (customXY && typeof customXY.x === 'number' && typeof customXY.y === 'number') {
        return {
            x: Math.max(0, Math.min(800 - w, Math.round(customXY.x))),
            y: Math.max(0, Math.min(480 - h, Math.round(customXY.y))),
            w: w,
            h: h,
        };
    }
    const p = pos || 'top_right';
    if (p === 'top_left') return { x: 126, y: 124, w: w, h: h };
    if (p === 'top_center') return { x: Math.round((800 - w) / 2), y: 124, w: w, h: h };
    if (p === 'bottom_left') return { x: 126, y: 348 - h, w: w, h: h };
    if (p === 'bottom_right') return { x: 674 - w, y: 348 - h, w: w, h: h };
    return { x: 674 - w, y: 124, w: w, h: h };
}

function pillPanelRect(pos, customXY) {
    const w = PANEL_W, h = PANEL_H;
    if (customXY && typeof customXY.x === 'number' && typeof customXY.y === 'number') {
        return {
            x: Math.max(0, Math.min(1920 - w, Math.round(customXY.x))),
            y: Math.max(0, Math.min(720 - h, Math.round(customXY.y))),
            w: w,
            h: h,
        };
    }
    const p = pos || 'left_low';
    const cx = Math.round((1920 - w) / 2);
    // beside the radar card ('next_native' at 590, 552; its card ends at x 818): one row of equal cards
    if (p === 'center_low') return { x: 834, y: 552, w: w, h: h };
    if (p === 'right_low') return { x: 1410, y: 510, w: w, h: h };
    if (p === 'left_top') return { x: 200, y: 54, w: w, h: h };
    if (p === 'center_top') return { x: cx, y: 64, w: w, h: h };
    if (p === 'right_top') return { x: 1410, y: 54, w: w, h: h };
    return { x: 200, y: 510, w: w, h: h };
}

class LiveHudAlerts {
    constructor(appId, log) {
        this.appId = appId;
        this.log = log;
        this.cr = null;
        this.connected = false;
        this.panelLayer = null;
        this.hudLayer = null;
        this.wheelLayer = null;
        this.cvHud = new Canvas(HUD_W, HUD_H);
        this.cvPanel = new Canvas(PANEL_W, PANEL_H);
        this.cvWheel = new Canvas(WHEEL_W, WHEEL_H);
        this.lastKey = '';
        this.lastHudRectKey = '';
        this.lastPanelRectKey = '';
        this.wheelDrawn = false;
        this.lastWheelRectKey = '';
    }

    connect() {
        if (this.cr || !ClusterRender) return;
        const cr = new ClusterRender(this.appId);
        this.cr = cr;
        cr.on('ready', () => {
            this.connected = true;
            this.lastKey = '';
            this.lastHudRectKey = '';
            this.lastPanelRectKey = '';
            this.wheelDrawn = false;
            this.lastWheelRectKey = '';
        });
        cr.on('disconnected', () => { this.connected = false; this.wheelDrawn = false; });
        cr.on('close', () => { this.connected = false; this.wheelDrawn = false; });
        try { cr.connect(); } catch (e) { if (this.log) this.log.warn('x5live hud connect: ' + e.message); }
    }

    clearAlert() {
        if (this.cr && this.panelLayer) { try { this.cr.drop(this.panelLayer); } catch (e) { /* */ } }
        if (this.cr && this.hudLayer) { try { this.cr.drop(this.hudLayer); } catch (e) { /* */ } }
        this.panelLayer = null;
        this.hudLayer = null;
        this.lastKey = '';
        this.lastHudRectKey = '';
        this.lastPanelRectKey = '';
    }

    dropWheel() {
        if (this.cr && this.wheelLayer) { try { this.cr.drop(this.wheelLayer); } catch (e) { /* */ } }
        this.wheelLayer = null;
        this.wheelDrawn = false;
        this.lastWheelRectKey = '';
    }

    clear() {
        this.clearAlert();
        this.dropWheel();
    }

    updateWheel(active, opts) {
        if (!this.cr || !this.connected) return;
        const o = opts || {};
        if (!active || o.hud === false) { this.dropWheel(); return; }
        const wr = wheelHudRect(o.hudXY);
        const wrKey = wr.x + ',' + wr.y + ',' + wr.w + ',' + wr.h;
        if (!this.wheelLayer) {
            try {
                this.wheelLayer = this.cr.image({
                    target: 'hud', klass: 'overlay', z: 5,
                    x: wr.x, y: wr.y, w: wr.w, h: wr.h,
                    iw: WHEEL_W, ih: WHEEL_H, fps: 1, sampling: 'bilinear',
                });
                this.lastWheelRectKey = wrKey;
                this.wheelDrawn = false;
            } catch (e) { this.wheelLayer = null; }
        } else if (wrKey !== this.lastWheelRectKey) {
            try { this.cr.set(this.wheelLayer, wr); this.lastWheelRectKey = wrKey; } catch (e) { /* */ }
        }
        if (this.wheelLayer && !this.wheelDrawn) {
            try {
                drawWheelHeatCanvas(this.cvWheel);
                this.cr.pixels(this.wheelLayer, null, asBuffer(this.cvWheel.d));
                this.wheelDrawn = true;
            } catch (e) { /* */ }
        }
    }

    update(alert, langCode, opts) {
        if (!this.cr || !this.connected) return;
        const o = opts || {};
        if (!alert || (o.hud === false && o.clusterPos === 'off')) { this.clearAlert(); return; }
        const lc = langCode || 'ro';
        const key = lc + '|' + alert.kind + '|' + (alert.tempC || '') + '|' + (alert.wheel || '') + '|' + (alert.bar || '') + '|' + (alert.pct || '');
        if (o.clusterPos === 'off') {
            if (this.panelLayer) { try { this.cr.drop(this.panelLayer); } catch (e) { /* */ } }
            this.panelLayer = null;
            this.lastPanelRectKey = '';
        } else {
            const pr = pillPanelRect(o.clusterPos, o.clusterXY);
            const prKey = pr.x + ',' + pr.y + ',' + pr.w + ',' + pr.h;
            if (!this.panelLayer) {
                try {
                    this.panelLayer = this.cr.image({
                        target: 'panel', klass: 'overlay', z: 5,
                        x: pr.x, y: pr.y, w: pr.w, h: pr.h,
                        iw: PANEL_W, ih: PANEL_H, fps: 1, sampling: 'bilinear',
                    });
                    this.lastPanelRectKey = prKey;
                    this.lastKey = '';
                } catch (e) { this.panelLayer = null; }
            } else if (prKey !== this.lastPanelRectKey) {
                try { this.cr.set(this.panelLayer, pr); this.lastPanelRectKey = prKey; } catch (e) { /* */ }
            }
        }
        if (o.hud === false) {
            if (this.hudLayer) { try { this.cr.drop(this.hudLayer); } catch (e) { /* */ } }
            this.hudLayer = null;
            this.lastHudRectKey = '';
        }
        const hr = pillHudRect(o.hudPos, o.hudXY);
        const hrKey = hr.x + ',' + hr.y + ',' + hr.w + ',' + hr.h;
        if (o.hud === false) {
            /* master HUD switch off: no HUD layer */
        } else if (!this.hudLayer) {
            try {
                this.hudLayer = this.cr.image({
                    target: 'hud', klass: 'overlay', z: 5,
                    x: hr.x, y: hr.y, w: hr.w, h: hr.h,
                    iw: HUD_W, ih: HUD_H, fps: 1, sampling: 'bilinear',
                });
                this.lastHudRectKey = hrKey;
                this.lastKey = '';
            } catch (e) { this.hudLayer = null; }
        } else if (hrKey !== this.lastHudRectKey) {
            try { this.cr.set(this.hudLayer, hr); this.lastHudRectKey = hrKey; } catch (e) { /* */ }
        }
        if (key !== this.lastKey) {
            try {
                if (this.panelLayer) {
                    drawPillCanvas(this.cvPanel, alert, lc, 'panel');
                    this.cr.pixels(this.panelLayer, null, asBuffer(this.cvPanel.d));
                }
                if (this.hudLayer) {
                    drawPillCanvas(this.cvHud, alert, lc, 'hud');
                    this.cr.pixels(this.hudLayer, null, asBuffer(this.cvHud.d));
                }
                this.lastKey = key;
            } catch (e) { /* */ }
        }
    }
}

module.exports = { LiveHudAlerts, checkTpmsSmart, checkB58Cold, checkCold12v, decodeWheelHeat, drawPillCanvas, drawWheelHeatCanvas, pillHudRect, pillPanelRect, wheelHudRect, HUD_W, HUD_H, PANEL_W, PANEL_H, WHEEL_W, WHEEL_H, PILL_W: PANEL_W, PILL_H: PANEL_H };
