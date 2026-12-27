'use strict';
/**
 * overlay.js — Native BMW HUD (800x480 transparent RGBA) & KOMBI Instrument Cluster (1920x720)
 * speed-camera alert renderer via cluster-render (Node 8 compatible).
 *
 *   - Draws ZERO pixels (drops layers completely) when no camera is ahead or GPS is stale.
 *   - Smooth outer pulsing red ring on HUD & KOMBI when speeding >= +20 km/h (fast rise, smooth fade).
 *   - Translucent dark backing on KOMBI + separate red "+XX" overspeed badge.
 *   - Displays control type + real camera model (when present in DB; never invented).
 */

const { Canvas, withAlpha } = require('./kit/canvas');
const { STR } = require('./lang');
let ClusterRender = null;
try { ClusterRender = require('./cluster_render_client').ClusterRender; } catch (e) { /* */ }

const HUD_W = 248, HUD_H = 78;
const PANEL_W = 310, PANEL_H = 92;

const PULSE_RISE_MS = 80;
const PULSE_FADE_MS = 720;
const PULSE_PAUSE_MS = 200;
const PULSE_PERIOD_MS = PULSE_RISE_MS + PULSE_FADE_MS + PULSE_PAUSE_MS;

const asBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length);
const safe = (log, name, fn) => function () {
    try { return fn.apply(this, arguments); }
    catch (e) { if (log) log.warn('overlay ' + name + ': ' + (e && e.message || e)); }
};

function pulseOpacity(elapsedMs) {
    if (typeof elapsedMs !== 'number' || !isFinite(elapsedMs)) return 0;
    const t = Math.max(0, elapsedMs) % PULSE_PERIOD_MS;
    if (t < PULSE_RISE_MS) {
        const u = t / PULSE_RISE_MS;
        return 1 - Math.pow(1 - u, 3);
    }
    if (t < PULSE_RISE_MS + PULSE_FADE_MS) {
        const u = (t - PULSE_RISE_MS) / PULSE_FADE_MS;
        return 1 - u * u * (3 - 2 * u);
    }
    return 0;
}

function fmtDist(m) {
    if (m == null || !isFinite(m)) return '-';
    if (m >= 1000) return (m / 1000).toFixed(1) + ' km';
    const rounded = m > 100 ? Math.round(m / 10) * 10 : Math.max(10, Math.round(m / 5) * 5);
    return rounded + ' m';
}

function drawSpeedSign(cv, cx, cy, r, limit, overspeed, blinkOn, severePulseAlpha) {
    // Severe overspeed (+20 km/h): bright outer red pulsing ring (fast snap-on, smooth fade)
    if (severePulseAlpha > 0.05) {
        cv.arc(cx, cy, r + 3, r + 9, 0, 360, withAlpha('#FF2D20', Math.min(0.95, severePulseAlpha)));
    } else if (overspeed && blinkOn) {
        cv.arc(cx, cy, r + 2, r + 6, 0, 360, withAlpha('#FF3B30', 0.85));
    } else {
        // Subtle 2 px BMW M-Blue outer rim to distinguish X5 Radar sign from native OEM sign at identical size
        cv.circle(cx, cy, r, '#38BDF8');
    }
    const bodyR = (!overspeed && severePulseAlpha <= 0.05) ? r - 2 : r;
    cv.circle(cx, cy, bodyR, overspeed ? '#FF2D2D' : '#E62B2B');
    cv.circle(cx, cy, Math.round(bodyR * 0.76), '#FFFFFF');
    const txt = limit !== null && limit !== undefined ? String(limit) : '!';
    const fSize = txt.length >= 3 ? Math.round(bodyR * 0.78) : Math.round(bodyR * 0.96);
    cv.text(txt, cx, Math.round(cy + fSize * 0.35), fSize, '#0B0F17', { font: 'bold', align: 'center', literal: true });
}

function camTypeLabel(shortT, langCode) {
    const L = STR[langCode] || STR.ro;
    if (shortT === 'VITEZA MEDIE') return L.t_avg;
    if (shortT === 'STOP-LINIE') return L.t_stopline;
    if (shortT === 'SEMAFOR') return L.t_redlight;
    if (shortT === 'BANDA BUS') return L.t_bus;
    if (shortT === 'TRAFIC') return L.t_traffic;
    if (shortT === 'RADAR MOBIL') return L.t_mobile;
    if (shortT === 'CANTAR') return L.t_weight;
    return L.t_fixed;
}

function accentForType(shortT, isMob) {
    if (shortT === 'SEMAFOR' || shortT === 'STOP-LINIE') return '#FF7A45';
    if (isMob) return '#FFAE33';
    return '#58B4FF';
}

function drawHudCanvas(cv, alert, blinkOn, langCode, pulseAlpha, posHint) {
    const L = STR[langCode] || STR.ro;
    cv.clear([0, 0, 0, 0]);
    const severe = !!(alert.severeOver || (alert.overBy != null && alert.overBy >= 20));
    const pAlpha = severe ? (typeof pulseAlpha === 'number' ? pulseAlpha : (blinkOn ? 0.95 : 0.25)) : 0;

    if (alert.roadLimitOnly) {
        const isRight = posHint === 'bottom_right' || posHint === 'top_right';
        const isCenter = posHint === 'top_center' || posHint === 'mid_center' || posHint === 'top' || posHint === 'mid';
        const cx = isRight ? HUD_W - 40 : isCenter ? Math.round(HUD_W / 2) : 40;
        drawSpeedSign(cv, cx, Math.round(HUD_H / 2), 28, alert.limit, !!alert.overspeed, blinkOn, pAlpha);
        return;
    }
    const over = !!alert.overspeed;
    const isMob = alert.cam && alert.cam.fam === 'm';
    const shortT = alert.cam && alert.cam.shortT;
    const model = alert.cam && alert.cam.model ? String(alert.cam.model).slice(0, 14) : null;

    if (over) {
        cv.roundRect(2, 2, HUD_W - 4, HUD_H - 4, 15, blinkOn ? [175, 18, 22, 155] : [88, 10, 14, 108]);
        cv.strokeRoundRect(2, 2, HUD_W - 4, HUD_H - 4, 15, 2, blinkOn ? '#FF453A' : withAlpha('#FF453A', 0.55));
    }

    drawSpeedSign(cv, 41, Math.round(HUD_H / 2), 26, alert.limit, over, blinkOn, pAlpha);

    if (alert.isSector) {
        cv.text(L.avg_prefix + ' ' + alert.avgKmh, 80, 34, 24, '#FFFFFF', { font: 'bold', literal: true });
        cv.text(L.sector_lbl + ' ' + fmtDist(alert.distM), 80, 56, 15, over ? '#FFD166' : '#58B4FF', { font: 'bold', literal: true });
        const bw = HUD_W - 92;
        cv.roundRect(80, 66, bw, 5, 2.5, over ? '#FF3B30' : '#2B84FF');
        return;
    }

    const distStr = alert.rearHold ? L.rear_prefix + ' ' + fmtDist(alert.dist) : fmtDist(alert.dist);
    cv.text(distStr, 80, 34, 25, '#FFFFFF', { font: 'bold', literal: true });

    // Separate red "+XX" overspeed tile on the top-right when exceeding limit
    if (over && alert.overBy > 0) {
        cv.roundRect(HUD_W - 58, 10, 48, 24, 6, '#FF2D20');
        cv.text('+' + alert.overBy, HUD_W - 34, 28, 16, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
    }

    const lbl = camTypeLabel(shortT, langCode);
    cv.text(lbl, 80, 58, 18, over ? '#FFD166' : accentForType(shortT, isMob), { font: 'bold', literal: true });

    const maxD = alert.maxDist || 500;
    const pct = Math.max(0.05, Math.min(1, 1 - (alert.dist / maxD)));
    const bw = HUD_W - 92;
    cv.roundRect(80, 68, bw, 5, 2.5, [255, 255, 255, 56]);
    cv.roundRect(80, 68, Math.max(6, Math.round(bw * pct)), 5, 2.5, over ? '#FF3B30' : (isMob ? '#FF9F0A' : '#2B84FF'));
}

function drawPanelCanvas(cv, alert, blinkOn, langCode, pulseAlpha, posHint) {
    const L = STR[langCode] || STR.ro;
    cv.clear([0, 0, 0, 0]);
    const severe = !!(alert.severeOver || (alert.overBy != null && alert.overBy >= 20));
    const pAlpha = severe ? (typeof pulseAlpha === 'number' ? pulseAlpha : (blinkOn ? 0.95 : 0.25)) : 0;

    if (alert.roadLimitOnly) {
        if (posHint === 'next_native') {
            drawSpeedSign(cv, 32, 46, 27, alert.limit, !!alert.overspeed, blinkOn, pAlpha);
            return;
        }
        const isRight = posHint === 'right_top' || posHint === 'right_low' || posHint === 'right';
        const isCenter = posHint === 'center_top' || posHint === 'center_low' || posHint === 'center';
        const bx = isRight ? PANEL_W - 84 : isCenter ? Math.round((PANEL_W - 76) / 2) : 8;
        drawSpeedSign(cv, bx + 38, 46, 27, alert.limit, !!alert.overspeed, blinkOn, pAlpha);
        return;
    }
    const over = !!alert.overspeed;
    const isMob = alert.cam && alert.cam.fam === 'm';
    const shortT = alert.cam && alert.cam.shortT;
    const model = alert.cam && alert.cam.model ? String(alert.cam.model).slice(0, 18) : null;

    if (posHint === 'next_native') {
        drawSpeedSign(cv, 32, 46, 27, alert.limit, over, blinkOn, pAlpha);
        cv.roundRect(68, 19, 160, 54, 14, over && blinkOn ? [66, 12, 18, 240] : [10, 14, 22, 232]);
        cv.strokeRoundRect(68, 19, 160, 54, 14, 1.5, over ? (blinkOn ? '#FF453A' : withAlpha('#FF453A', 0.58)) : [255, 255, 255, 58]);
        const dTxt = alert.isSector ? (L.avg_prefix + ' ' + alert.avgKmh) : (alert.rearHold ? L.rear_prefix + ' ' + fmtDist(alert.dist) : fmtDist(alert.dist));
        cv.text(dTxt, 78, 43, 21, '#FFFFFF', { font: 'bold', literal: true });
        if (over && alert.overBy > 0) {
            cv.roundRect(176, 24, 44, 20, 6, '#FF2D20');
            cv.text('+' + alert.overBy, 198, 39, 13, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
        }
        cv.text(alert.isSector ? L.sector_lbl : camTypeLabel(shortT, langCode), 78, 63, 13, over ? '#FFBF3C' : accentForType(shortT, isMob), { font: 'bold', literal: true });
        return;
    }

    // High-contrast translucent dark backing readable over BMW KOMBI navigation map
    cv.roundRect(3, 3, PANEL_W - 6, PANEL_H - 6, 18, over && blinkOn ? [66, 12, 18, 240] : [10, 14, 22, 234]);
    cv.strokeRoundRect(3, 3, PANEL_W - 6, PANEL_H - 6, 18, 1.8, over ? (blinkOn ? '#FF453A' : withAlpha('#FF453A', 0.58)) : [255, 255, 255, 62]);

    drawSpeedSign(cv, 48, Math.round(PANEL_H / 2), 29, alert.limit, over, blinkOn, pAlpha);

    if (alert.isSector) {
        cv.text(L.avg_prefix + ' ' + alert.avgKmh, 94, 40, 28, '#FFFFFF', { font: 'bold', literal: true });
        if (over && alert.overBy > 0) {
            cv.roundRect(PANEL_W - 68, 13, 56, 26, 7, '#FF2D20');
            cv.text('+' + alert.overBy, PANEL_W - 40, 32, 17, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
        }
        cv.text(L.sector_lbl + '  ·  ' + fmtDist(alert.distM), 94, 65, 16, over ? '#FFBF3C' : '#66B2FF', { font: 'bold', literal: true });
        const bw = PANEL_W - 108;
        cv.roundRect(94, 77, bw, 5, 2.5, over ? '#FF3B30' : '#2B84FF');
        return;
    }

    const distStr = alert.rearHold ? L.rear_prefix + ' ' + fmtDist(alert.dist) : fmtDist(alert.dist);
    cv.text(distStr, 94, 40, 29, '#FFFFFF', { font: 'bold', literal: true });

    if (over && alert.overBy > 0) {
        cv.roundRect(PANEL_W - 68, 13, 56, 26, 7, '#FF2D20');
        cv.text('+' + alert.overBy, PANEL_W - 40, 32, 17, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
    }

    const lbl = camTypeLabel(shortT, langCode);
    if (model) {
        cv.text(lbl, 94, 59, 15, over ? '#FFBF3C' : accentForType(shortT, isMob), { font: 'bold', literal: true });
        cv.text(model, 94, 74, 13, [215, 224, 238, 225], { literal: true });
    } else {
        cv.text(lbl, 94, 64, 16, over ? '#FFBF3C' : accentForType(shortT, isMob), { font: 'bold', literal: true });
    }

    const maxD = alert.maxDist || 500;
    const pct = Math.max(0.05, Math.min(1, 1 - (alert.dist / maxD)));
    const bw = PANEL_W - 108;
    cv.roundRect(94, 79, bw, 5, 2.5, [255, 255, 255, 44]);
    cv.roundRect(94, 79, Math.max(6, Math.round(bw * pct)), 5, 2.5, over ? '#FF3B30' : (isMob ? '#FF9F0A' : '#2B84FF'));
}

function hudRect(pos, scalePct, customXY) {
    const k = Math.max(65, Math.min(100, Number(scalePct) || 85)) / 100;
    const w = Math.round(HUD_W * k);
    const h = Math.round(HUD_H * k);
    if (customXY && typeof customXY.x === 'number' && typeof customXY.y === 'number') {
        return {
            x: Math.max(0, Math.min(800 - w, Math.round(customXY.x))),
            y: Math.max(0, Math.min(480 - h, Math.round(customXY.y))),
            w: w,
            h: h,
        };
    }
    let p = pos || 'bottom_right';
    if (p === 'top') p = 'top_center';
    else if (p === 'mid') p = 'mid_center';
    else if (p === 'low') p = 'bottom_right';

    let x = Math.round((800 - w) / 2);
    let y = 124;
    if (p === 'bottom_right') { x = 674 - w; y = 348 - h; }
    else if (p === 'bottom_left') { x = 126; y = 348 - h; }
    else if (p === 'top_right') { x = 674 - w; y = 124; }
    else if (p === 'top_left') { x = 126; y = 124; }
    else if (p === 'mid_center') { x = Math.round((800 - w) / 2); y = Math.round(236 - h / 2); }
    else { x = Math.round((800 - w) / 2); y = 124; }
    return { x: x, y: y, w: w, h: h };
}

function panelRect(pos, customXY) {
    if (customXY && typeof customXY.x === 'number' && typeof customXY.y === 'number') {
        return {
            x: Math.max(0, Math.min(1920 - PANEL_W, Math.round(customXY.x))),
            y: Math.max(0, Math.min(720 - PANEL_H, Math.round(customXY.y))),
            w: PANEL_W,
            h: PANEL_H,
        };
    }
    let p = pos || 'next_native';
    if (p === 'right') p = 'right_top';
    else if (p === 'center') p = 'center_top';
    else if (p === 'left') p = 'left_top';

    if (p === 'next_native') return { x: 590, y: 552, w: PANEL_W, h: PANEL_H };
    if (p === 'right_top') return { x: 1410, y: 54, w: PANEL_W, h: PANEL_H };
    if (p === 'left_top') return { x: 200, y: 54, w: PANEL_W, h: PANEL_H };
    if (p === 'center_low') return { x: 805, y: 564, w: PANEL_W, h: PANEL_H };
    if (p === 'right_low') return { x: 1410, y: 564, w: PANEL_W, h: PANEL_H };
    if (p === 'left_low') return { x: 200, y: 564, w: PANEL_W, h: PANEL_H };
    return { x: 805, y: 76, w: PANEL_W, h: PANEL_H };
}

class RadarOverlay {
    constructor(appId, log) {
        this.appId = appId;
        this.log = log;
        this.cr = null;
        this.connected = false;
        this.hudLayer = null;
        this.panelLayer = null;
        this.hudCv = new Canvas(HUD_W, HUD_H);
        this.panelCv = new Canvas(PANEL_W, PANEL_H);
        this.lastHudKey = '';
        this.lastPanelKey = '';
        this.lastHudRectKey = '';
        this.lastPanelRectKey = '';
        this.pulseT0 = Date.now();
    }

    connect() {
        if (this.cr || !ClusterRender) return;
        const cr = new ClusterRender(this.appId);
        this.cr = cr;
        cr.on('ready', safe(this.log, 'ready', () => {
            this.connected = true;
            this.lastHudKey = '';
            this.lastPanelKey = '';
            this.log.info('x5radar: connected to cluster-render (' + cr.backend + ', targets ' + cr.targets + ')');
        }));
        // Observe existing events only. Do not claim a slot or request a map.
        const last = Object.create(null);
        const record = (key, value) => {
            if (last[key] === value) return;
            last[key] = value;
            this.log.info('x5map ' + key + ' ' + value);
        };
        cr.on('ready', safe(this.log, 'map features', () => {
            const f = cr.mapFeatures || {};
            record('features', 'layers=' + Number(!!f.layers) + ' layout=' + Number(!!f.layout) +
                ' cutout=' + Number(!!f.cutout));
            const backend = String(cr.backend || 'unknown').replace(/[^a-z0-9_.-]/gi, '').slice(0, 16);
            const targets = String(cr.targets || '-').replace(/[^a-z0-9_:,.-]/gi, '').slice(0, 96);
            record('targets', 'backend=' + backend + ' targets=' + targets);
        }));
        cr.on('hosting', safe(this.log, 'map hosting', (target, ev) => {
            const tgt = String(target || 'map').replace(/[^a-z0-9_]/gi, '').slice(0, 16);
            const state = String((ev && ev.state) || 'unknown').replace(/[^a-z0-9_]/gi, '').slice(0, 24);
            const reason = String((ev && ev.reason) || '-').replace(/[^a-z0-9_ .-]/gi, '').trim().replace(/\s+/g, '_').slice(0, 48) || '-';
            this.log.info('x5map hosting ' + tgt + ' state=' + state + ' reason=' + reason);
        }));
        cr.on('refused', safe(this.log, 'map refused', (op, ref, reason) => {
            const opS = String(op || 'unknown').replace(/[^a-z0-9_]/gi, '').slice(0, 20);
            const refS = ref != null ? String(ref).replace(/[^0-9]/g, '').slice(0, 8) : '-';
            const rsn = String(reason || '-').replace(/[^a-z0-9_ .-]/gi, '').trim().replace(/\s+/g, '_').slice(0, 48) || '-';
            this.log.info('x5map refused op=' + opS + ' ref=' + (refS || '-') + ' reason=' + rsn);
            if (typeof this.onRefused === 'function') this.onRefused(op, ref);
        }));
        cr.on('target', safe(this.log, 'map target', (target, state, holder) => {
            if (target !== 'map' && target !== 'panel') return;
            const label = holder === 'stock' || holder === 'foreign' ? holder : 'other';
            record(target, String(state).replace(/[^a-z_]/gi, '').slice(0,24) + ' holder=' + label);
        }));
        cr.on('layer', safe(this.log, 'panel layer', (ref, state, reason) => {
            if (this.panelLayer && ref === this.panelLayer) {
                record('radar', String(state).replace(/[^a-z_]/gi, '').slice(0,24));
            } else if (typeof this.onLayerState === 'function') {
                this.onLayerState(ref, String(state).replace(/[^a-z_]/gi, '').slice(0, 24),
                    String(reason || '').replace(/[^a-z0-9_ .-]/gi, '').trim().replace(/\s+/g, '_').slice(0, 32));
            }
        }));
        cr.on('disconnected', safe(this.log, 'disconnect', () => {
            Object.keys(last).forEach(key => { delete last[key]; });
            this.connected = false;
            if (typeof this.onDisconnect === 'function') this.onDisconnect();
        }));
        cr.on('close', safe(this.log, 'close', () => {
            this.connected = false;
        }));
        try { cr.connect(); } catch (e) { this.log.warn('x5radar cluster-render connect: ' + e.message); }
    }

    dropHud() {
        if (this.cr && this.hudLayer) {
            try { this.cr.drop(this.hudLayer); } catch (e) { /* */ }
        }
        this.hudLayer = null;
        this.lastHudKey = '';
        this.lastHudRectKey = '';
    }

    dropPanel() {
        if (this.cr && this.panelLayer) {
            try { this.cr.drop(this.panelLayer); } catch (e) { /* */ }
        }
        this.panelLayer = null;
        this.lastPanelKey = '';
        this.lastPanelRectKey = '';
    }

    clear() {
        this.dropHud();
        this.dropPanel();
    }

    update(alert, opts) {
        if (!this.cr || !this.connected) return;
        const o = opts || {};
        if (!alert) {
            this.clear();
            return;
        }
        const lc = o.lang || 'ro';
        const now = Date.now();
        const blinkOn = Math.floor(now / 350) % 2 === 0;
        const severe = !!(alert.severeOver || (alert.overBy != null && alert.overBy >= 20));
        const pAlpha = severe ? pulseOpacity(now - this.pulseT0) : 0;
        const pBucket = severe ? Math.round(pAlpha * 4) : 0;

        const activeHudPos = alert.roadLimitOnly && o.limitHudPos && o.limitHudPos !== 'same' ? o.limitHudPos : o.hudPos;
        const activePanelPos = alert.roadLimitOnly && o.limitClusterPos && o.limitClusterPos !== 'same' ? o.limitClusterPos : o.clusterPos;
        const activeHudXY = alert.roadLimitOnly && o.limitHudXY ? o.limitHudXY : o.hudXY;
        const activePanelXY = alert.roadLimitOnly && o.limitClusterXY ? o.limitClusterXY : o.clusterXY;

        const frameKey = lc + '|' + pBucket + '|' + (alert.roadLimitOnly
            ? ('LIM|' + activeHudPos + '|' + activePanelPos + '|' + alert.limit + '|' + (alert.overspeed ? (blinkOn ? 'O1' : 'O0') : 'N'))
            : alert.isSector
                ? ('SEC|' + alert.avgKmh + '|' + Math.round(alert.distM / 50) + '|' + (alert.overspeed ? (blinkOn ? 'O1' : 'O0') : 'N'))
                : ((alert.cam ? alert.cam.id : 'test') + '|' + (alert.dist > 100 ? Math.round(alert.dist / 10) * 10 : Math.round(alert.dist / 5) * 5) + '|' + (alert.overspeed ? (blinkOn ? 'O1' : 'O0') : 'N') + '|' + (alert.rearHold ? 'R' : 'F')));

        if (o.hud !== false) {
            const hr = hudRect(activeHudPos, o.hudScale, activeHudXY);
            const rKey = hr.x + ',' + hr.y + ',' + hr.w + ',' + hr.h;
            if (!this.hudLayer) {
                try {
                    this.hudLayer = this.cr.image({
                        target: 'hud', klass: 'overlay', z: 6,
                        x: hr.x, y: hr.y, w: hr.w, h: hr.h,
                        iw: HUD_W, ih: HUD_H, fps: 4, sampling: 'bilinear',
                    });
                    this.lastHudRectKey = rKey;
                    this.lastHudKey = '';
                } catch (e) { this.hudLayer = null; }
            } else if (rKey !== this.lastHudRectKey) {
                try { this.cr.set(this.hudLayer, hr); this.lastHudRectKey = rKey; } catch (e) { /* */ }
            }
            if (this.hudLayer && frameKey !== this.lastHudKey) {
                try {
                    drawHudCanvas(this.hudCv, alert, blinkOn, lc, pAlpha, activeHudPos);
                    this.cr.pixels(this.hudLayer, null, asBuffer(this.hudCv.d));
                    this.lastHudKey = frameKey;
                } catch (e) { /* */ }
            }
        } else {
            this.dropHud();
        }

        if (o.cluster !== false && !alert.hudOnly) {
            const pr = panelRect(activePanelPos, activePanelXY);
            const rKey = pr.x + ',' + pr.y + ',' + pr.w + ',' + pr.h;
            if (!this.panelLayer) {
                try {
                    this.panelLayer = this.cr.image({
                        target: 'panel', klass: 'overlay', z: 6,
                        x: pr.x, y: pr.y, w: pr.w, h: pr.h,
                        iw: PANEL_W, ih: PANEL_H, fps: 4, sampling: 'bilinear',
                    });
                    this.lastPanelRectKey = rKey;
                    this.lastPanelKey = '';
                } catch (e) { this.panelLayer = null; }
            } else if (rKey !== this.lastPanelRectKey) {
                try { this.cr.set(this.panelLayer, pr); this.lastPanelRectKey = rKey; } catch (e) { /* */ }
            }
            if (this.panelLayer && frameKey !== this.lastPanelKey) {
                try {
                    drawPanelCanvas(this.panelCv, alert, blinkOn, lc, pAlpha, activePanelPos);
                    this.cr.pixels(this.panelLayer, null, asBuffer(this.panelCv.d));
                    this.lastPanelKey = frameKey;
                } catch (e) { /* */ }
            }
        } else {
            this.dropPanel();
        }
    }

    close() {
        this.clear();
        if (this.cr) {
            try { this.cr.close(); } catch (e) { /* */ }
            this.cr = null;
        }
        this.connected = false;
    }
}

module.exports = { RadarOverlay, drawHudCanvas, drawPanelCanvas, camTypeLabel, pulseOpacity, hudRect, panelRect, HUD_W, HUD_H, PANEL_W, PANEL_H };
