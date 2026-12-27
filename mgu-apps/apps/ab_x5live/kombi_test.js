'use strict';
/**
 * kombi_test.js — Parked-only 15 s live KOMBI diagnostic tests (Node.js v8 strict).
 *
 * Replaces the synthetic CID preview with direct instrument-cluster tests:
 *   - map:    8 OEM gauge cutouts + woc/panel fullscreen map host via cluster-render
 *   - camera: 15 s speed-camera radar alert overlay on KOMBI (+ HUD)
 *   - turn:   vector turn-by-turn card (+ optional ETA card) on KOMBI panel (z=7)
 *   - all:    map host + camera alert + turn/ETA cards together
 *   - full:   map host on the whole 1920x720 panel with NO cutouts (0.4.30, parked-only look test: does OEM
 *             still draw telltales / speed above a fullscreen map?)
 *   - blend:  fullscreen map between the genuine dials (0.4.33): scaled map host, 5 cutouts for the
 *             scales, strips and digital speed, a soft dark contour along their edges; cards on the left
 *
 * Safety invariants:
 *   - Starts ONLY when appPower=on, kombiAll=on, car in P (< 0.5 km/h), not demo, renderer ready.
 *   - Auto-stops after 15 s or immediately on gear != P, speed >= 0.5 km/h, master off,
 *     cluster-render disconnect, manual Stop, or app shutdown.
 *   - Teardown always unhosts map, clears all 8 cutouts, drops test layers, clears test alert.
 *   - Never replays host/cutout across reconnects.
 *   - Pure vector arrows (no Unicode symbols in bitmap font).
 */

const { Canvas } = require('./kit/canvas');

const DURATION_MS = 15000;
const TURN_W = 440, TURN_H = 68;
const ETA_W = 440, ETA_H = 52;
const CENTER_X = Math.round((1920 - TURN_W) / 2);

// 8 non-overlapping passthrough windows around OEM gauges, top strip and bottom bar (1920x720)
const PANEL_WINDOWS = [
    { x: 0, y: 0, w: 1920, h: 194 },
    { x: 0, y: 520, w: 1920, h: 200 },
    { x: 0, y: 194, w: 340, h: 326 },
    { x: 1580, y: 194, w: 340, h: 326 },
    { x: 340, y: 252, w: 211, h: 166 },
    { x: 1340, y: 215, w: 240, h: 290 },
    { x: 340, y: 460, w: 120, h: 60 },
    { x: 1460, y: 505, w: 120, h: 15 },
];

const MAP_LAYOUT = { target: 'map', layout: 'woc/panel', x: 0, y: 0, w: 1920, h: 720 };
const KINDS = ['map', 'camera', 'turn', 'all', 'full', 'blend'];

// Fullscreen look, panel px, estimated from the 22 Dec 2026 cluster photos. The map keeps its own 1088:480
// shape; its position arrow (centre, near the lower edge) lands in the middle of the visible map.
// The service draws into the same frame as the genuine dials, so only cutouts can show them: one straight
// window per side, as finer steps leave thin map slivers. The contour layer softens the hard window edges.
const BLEND_LAYOUT = { target: 'map', layout: 'woc/panel', x: 523, y: 0, w: 1224, h: 540 };
const BLEND_WINDOWS = [
    { x: 0, y: 0, w: 1920, h: 166 },        // top arcs, 140
    { x: 0, y: 545, w: 1920, h: 175 },      // bottom strip, needle base, signs
    { x: 0, y: 166, w: 306, h: 379 },       // 100, 60, 40, 20
    { x: 306, y: 335, w: 387, h: 120 },     // digital speed with its line and unit
    { x: 1580, y: 166, w: 340, h: 379 },    // 40, 20, eDRIVE, READY, CHARGE
];
// Contour only: the column of the digital speed and the cards stays dark, so no map strips show around them.
const BLEND_SHADE = { x: 306, y: 166, w: 387, h: 379 };
const CONTOUR_SOLID = 6, CONTOUR_SOFT = 54, CONTOUR_SOFT_BOTTOM = 24;
const BLEND_CARDS = { x: 420, turnY: 200, etaY: 480 };

/** Black, opaque next to every window and fading out towards the map (shorter at the bottom, for the arrow). */
function contourShader() {
    const f = (n) => Number(n).toFixed(1);
    return 'precision highp float;varying vec2 v_uv;' +
        'float w(vec2 p,vec4 r){return length(max(abs(p-r.xy)-r.zw,0.0));}' +
        'void main(){vec2 p=v_uv*vec2(1920.0,720.0);float k=1.0;' +
        BLEND_WINDOWS.concat(BLEND_SHADE).map((r, i) => 'k*=smoothstep(' + f(CONTOUR_SOLID) + ',' +
            f(CONTOUR_SOLID + (i === 1 ? CONTOUR_SOFT_BOTTOM : CONTOUR_SOFT)) + ',w(p,vec4(' + f(r.x + r.w / 2) + ',' + f(r.y + r.h / 2) + ',' +
            f(r.w / 2) + ',' + f(r.h / 2) + ')));').join('') +
        'gl_FragColor=vec4(0.0,0.0,0.0,1.0-k);}';
}

// Below every card and alert layer (z 5-7), so it is the anchor the map is drawn under.
const CONTOUR_LAYER = { target: 'panel', klass: 'overlay', z: 1, x: 0, y: 0, w: 1920, h: 720 };

const asBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length);

/** Below 0.5 km/h counts as stopped: speed arrives only on change, so last sample in P can be 0.015625 km/h. */
function why(car, now) {
    if (!car) return 'nocar';
    if (car.demo) return 'demo';
    if (car.previewPark === false) return 'gear';
    if (!(car.previewSpeedAt > 0) || now < car.previewSpeedAt) return 'nospeed';
    if (!(typeof car.speed === 'number' && Math.abs(car.speed) < 0.5)) {
        return 'speed=' + (typeof car.speed === 'number' ? Math.round(car.speed * 10) / 10 : String(car.speed));
    }
    return '';
}

function parked(car, now) { return why(car, now) === ''; }

/** Pure vector turn arrow (left / right / straight) — safe for MGU bitmap font (no Unicode glyphs). */
function drawTurnArrow(cv, cx, cy, dir, color) {
    // Vertical stem from bottom up to turn elbow
    cv.roundRect(cx - 4, cy - 10, 8, 28, 3, color);
    if (dir === 'right') {
        cv.roundRect(cx - 4, cy - 12, 20, 8, 3, color);
        cv.fill([[cx + 12, cy - 22], [cx + 28, cy - 8], [cx + 12, cy + 6]], color);
    } else if (dir === 'straight') {
        cv.roundRect(cx - 4, cy - 14, 8, 32, 3, color);
        cv.fill([[cx - 14, cy - 10], [cx, cy - 26], [cx + 14, cy - 10]], color);
    } else {
        // default: left turn
        cv.roundRect(cx - 16, cy - 12, 20, 8, 3, color);
        cv.fill([[cx - 12, cy - 22], [cx - 28, cy - 8], [cx - 12, cy + 6]], color);
    }
}

function drawTurnCard(cv, opts) {
    const o = opts || {};
    const dist = o.distM != null ? o.distM : 130;
    const remS = o.remainingS != null ? o.remainingS : 15;
    const dir = o.dir || 'left';
    const street = o.street || (dir === 'right' ? 'BD. DACIA' : dir === 'straight' ? 'STR. STEFAN' : 'STR. PUSKIN');
    cv.clear([0, 0, 0, 0]);
    cv.roundRect(2, 2, TURN_W - 4, TURN_H - 4, 14, [14, 24, 44, 232]);
    cv.strokeRoundRect(2, 2, TURN_W - 4, TURN_H - 4, 14, 2, [96, 184, 255, 190]);
    // Left accent bar
    cv.roundRect(6, 12, 5, TURN_H - 24, 2.5, '#38BDF8');
    // Vector turn arrow
    drawTurnArrow(cv, 46, Math.round(TURN_H / 2) + 2, dir, '#38BDF8');
    // Distance + street label
    cv.text(dist + ' m', 92, 34, 28, '#FFFFFF', { font: 'bold', literal: true });
    cv.text(street, 92, 56, 16, [186, 210, 236, 240], { literal: true });
    // Right countdown pill
    cv.roundRect(TURN_W - 92, 16, 76, 36, 10, [24, 48, 82, 230]);
    cv.text('TEST ' + remS + 's', TURN_W - 54, 40, 15, '#71CAFF', { font: 'bold', align: 'center', literal: true });
}

function drawEtaCard(cv, opts) {
    const o = opts || {};
    const label = o.label || '09:28  |  30 min  |  27 km';
    cv.clear([0, 0, 0, 0]);
    cv.roundRect(2, 2, ETA_W - 4, ETA_H - 4, 12, [14, 24, 44, 224]);
    cv.strokeRoundRect(2, 2, ETA_W - 4, ETA_H - 4, 12, 1.5, [118, 157, 196, 140]);
    cv.text(label, Math.round(ETA_W / 2), 34, 22, '#EEF6FF', { font: 'bold', align: 'center', literal: true });
}

function create(opts) {
    const o = opts || {};
    const getCr = o.getCr || (() => null);
    const getCar = o.getCar || (() => null);
    const settings = o.settings;
    const powerOn = o.powerOn || (() => true);
    const kombiOn = o.kombiOn || (() => true);
    const log = o.log || { info() {}, warn() {} };
    const onCameraStart = o.onCameraStart || (() => {});
    const onCameraStop = o.onCameraStop || (() => {});
    const onChange = o.onChange || (() => {});

    let active = null; // { kind, started, until, hosted, cutouts, contourLayer, turnLayer, etaLayer, lastKey, turnPos, etaOn }
    const turnCv = new Canvas(TURN_W, TURN_H);
    const etaCv = new Canvas(ETA_W, ETA_H);

    function logInfo(msg) { log.info('x5map ' + msg); }

    /** The phone map is on the cluster; without it the test would only cover the dials. */
    function mapOn(cr) {
        const s = cr && cr.targetStates && cr.targetStates.map;
        return !!s && s !== 'idle';
    }

    function canStart(kind, now) {
        const k = kind || 'all';
        if (KINDS.indexOf(k) < 0) return 'badkind';
        if (!powerOn()) return 'power';
        if (!kombiOn()) return 'kombi';
        const r = why(getCar(), now || Date.now());
        if (r) return r;
        const cr = getCr();
        if (!cr || !cr.ready) return 'renderer';
        if ((k === 'map' || k === 'all' || k === 'full' || k === 'blend') && typeof cr.supportsPanelMap === 'function' && !cr.supportsPanelMap()) {
            return 'unsupported';
        }
        // While a test hosts the map its own target reads idle, so a switch keeps the earlier answer.
        if (k === 'blend' && !(active && active.hosted ? active.mapOn : mapOn(cr))) return 'nomap';
        return '';
    }

    function clearCutouts(cr) {
        for (let id = 0; id < PANEL_WINDOWS.length; id++) {
            try { cr.cutout('panel', null, id); } catch (e) { /* */ }
        }
    }

    function dropLayers(cr, st) {
        if (!st) return;
        if (cr && st.turnLayer) {
            try { cr.drop(st.turnLayer); } catch (e) { /* */ }
        }
        if (cr && st.etaLayer) {
            try { cr.drop(st.etaLayer); } catch (e) { /* */ }
        }
        if (cr && st.contourLayer) {
            try { cr.drop(st.contourLayer); } catch (e) { /* */ }
        }
        st.contourLayer = null;
        st.turnLayer = null;
        st.etaLayer = null;
    }

    function stop(reason) {
        if (!active) return false;
        const st = active;
        active = null;
        const cr = getCr();
        if (cr && st.hosted) {
            try { cr.unhost('map'); } catch (e) { /* */ }
        }
        // Cutouts go last, so the contour never covers the dials.
        dropLayers(cr, st);
        if (cr && st.cutouts) clearCutouts(cr);
        if (st.camera) {
            try { onCameraStop(); } catch (e) { /* */ }
        }
        const dur = Math.max(0, Date.now() - st.started);
        logInfo('test stop kind=' + st.kind + ' reason=' + String(reason || 'manual').replace(/[^a-z0-9_=.-]/gi, '') + ' dur=' + dur);
        try { onChange(); } catch (e) { /* */ }
        return true;
    }

    function paintTurn(cr, st, now) {
        if (!cr || !st) return;
        const elapsed = Math.max(0, now - st.started);
        const remS = Math.max(1, Math.ceil((st.until - now) / 1000));
        const distM = Math.max(30, Math.round(250 - (elapsed / DURATION_MS) * 220));
        const distStep = Math.round(distM / 10) * 10;
        const dir = elapsed < 5000 ? 'left' : elapsed < 10000 ? 'right' : 'straight';
        const key = dir + '|' + distStep + '|' + remS;
        if (key === st.lastKey) return;
        st.lastKey = key;
        if (st.turnLayer) {
            try {
                drawTurnCard(turnCv, { distM: distStep, remainingS: remS, dir: dir });
                cr.pixels(st.turnLayer, null, asBuffer(turnCv.d));
            } catch (e) { /* */ }
        }
        if (st.etaLayer && !st.etaDrawn) {
            try {
                drawEtaCard(etaCv, { label: '09:28  |  30 min  |  27 km' });
                cr.pixels(st.etaLayer, null, asBuffer(etaCv.d));
                st.etaDrawn = true;
            } catch (e) { /* */ }
        }
    }

    function start(kind, now) {
        const t = now || Date.now();
        const k = kind || 'all';
        const reason = canStart(k, t);
        if (reason) {
            logInfo('test refused kind=' + k + ' reason=' + reason);
            return { ok: false, reason: reason };
        }
        const cr = getCr();
        const mapWasOn = active && active.hosted ? active.mapOn : mapOn(cr);
        if (active) stop('switch');

        const navTurn = (settings && settings.get('navTurn')) || 'top';
        const navEta = (settings && settings.get('navEta')) || 'on';
        const navFull = (settings && settings.get('navFull')) || 'off';
        const vertPct = Math.max(0, Math.min(15, Number(settings && settings.get('navVertical')) || 0));
        const topY = 204 + Math.round(480 * vertPct / 100);
        const botY = Math.max(topY + TURN_H + 12, 452 - Math.round(240 * vertPct / 100));

        const wantMap = k === 'map' || k === 'all' || k === 'full' || k === 'blend';
        const wantCamera = k === 'camera' || k === 'all';
        const blend = k === 'blend';
        const wantTurn = k === 'turn' || k === 'all' || blend;

        let cutouts = 0;
        let hosted = false;
        let contourLayer = null;
        const windows = blend ? BLEND_WINDOWS : k === 'full' || !wantMap ? [] : PANEL_WINDOWS;
        for (let id = 0; id < windows.length; id++) {
            if (cr.cutout('panel', windows[id], id)) cutouts++;
        }
        if (blend) {
            // Windows, contour, then the map; a missing window would leave a dial covered.
            try { contourLayer = cr.effect(Object.assign({ fs: contourShader() }, CONTOUR_LAYER)); } catch (e) { contourLayer = null; }
            if (!contourLayer || cutouts !== windows.length) {
                dropLayers(cr, { contourLayer: contourLayer });
                clearCutouts(cr);
                logInfo('test refused kind=blend reason=contour');
                return { ok: false, reason: 'unsupported' };
            }
        }
        if (wantMap) {
            hosted = !!cr.host('panel', blend ? BLEND_LAYOUT : MAP_LAYOUT);
            logInfo('test host sent=' + (hosted ? 1 : 0) + ' cutouts=' + cutouts);
        }

        let turnLayer = null;
        let etaLayer = null;
        const effTurn = blend ? 'top' : wantTurn ? (navTurn === 'off' ? (k === 'turn' ? 'top' : 'off') : navTurn) : 'off';
        const effEta = blend || (wantTurn && navEta !== 'off');
        const cardX = blend ? BLEND_CARDS.x : CENTER_X;
        if (effTurn !== 'off') {
            const ty = blend ? BLEND_CARDS.turnY : effTurn === 'bottom' ? botY : topY;
            try {
                turnLayer = cr.image({
                    target: 'panel', klass: 'overlay', z: 7,
                    x: cardX, y: ty, w: TURN_W, h: TURN_H,
                    iw: TURN_W, ih: TURN_H, fps: 2, sampling: 'bilinear',
                });
            } catch (e) { turnLayer = null; }
        }
        if (effEta) {
            const ey = blend ? BLEND_CARDS.etaY : effTurn === 'bottom' ? topY : botY + 12;
            try {
                etaLayer = cr.image({
                    target: 'panel', klass: 'overlay', z: 7,
                    x: cardX, y: ey, w: ETA_W, h: ETA_H,
                    iw: ETA_W, ih: ETA_H, fps: 2, sampling: 'bilinear',
                });
            } catch (e) { etaLayer = null; }
        }

        const until = t + DURATION_MS;
        if (wantCamera) {
            try { onCameraStart(until); } catch (e) { /* */ }
        }

        active = {
            kind: k, started: t, until: until,
            hosted: hosted, mapOn: mapWasOn, cutouts: cutouts > 0, camera: wantCamera,
            contourLayer: contourLayer, turnLayer: turnLayer, etaLayer: etaLayer, etaDrawn: false, lastKey: '',
        };
        logInfo('test start kind=' + k + ' host=' + (hosted ? 1 : 0) + ' cutouts=' + cutouts +
            ' turn=' + effTurn + ' eta=' + (effEta ? 'on' : 'off') + ' camera=' + (wantCamera ? 1 : 0) +
            ' navFull=' + navFull + ' contour=' + (contourLayer ? 1 : 0));
        paintTurn(cr, active, t);
        try { onChange(); } catch (e) { /* */ }
        return { ok: true };
    }

    function tick(now) {
        if (!active) return false;
        const t = now || Date.now();
        if (!powerOn()) { stop('power'); return false; }
        if (!kombiOn()) { stop('kombi'); return false; }
        const r = why(getCar(), t);
        if (r) { stop(r); return false; }
        const cr = getCr();
        if (!cr || !cr.ready) { stop('disconnect'); return false; }
        if (t >= active.until) { stop('timeout'); return false; }
        paintTurn(cr, active, t);
        return true;
    }

    function status(now) {
        if (!active) return null;
        const t = now || Date.now();
        const remS = Math.max(0, Math.ceil((active.until - t) / 1000));
        return { kind: active.kind, remainingS: remS, hosted: active.hosted };
    }

    function ownsLayer(ref) {
        return !!(active && ref && (ref === active.turnLayer || ref === active.etaLayer || ref === active.contourLayer));
    }

    /** The service refused the contour (e.g. its shader): end the test instead of showing a raw map. */
    function onRefused(op, ref) {
        if (active && active.contourLayer && ref === active.contourLayer) stop('contour');
    }

    return { start, stop, tick, status, canStart, ownsLayer, onRefused };
}

module.exports = {
    DURATION_MS, PANEL_WINDOWS, MAP_LAYOUT, BLEND_LAYOUT, BLEND_WINDOWS, BLEND_CARDS, CONTOUR_LAYER, KINDS, contourShader,
    TURN_W, TURN_H, ETA_W, ETA_H,
    parked, why, drawTurnArrow, drawTurnCard, drawEtaCard, create,
};
