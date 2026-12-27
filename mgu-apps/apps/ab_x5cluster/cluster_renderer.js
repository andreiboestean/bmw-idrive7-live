'use strict';
/**
 * cluster_renderer.js - Fullscreen curved KOMBI graphics for KombiCluster (1920x720, Node.js v8 strict).
 *
 * Layer stack on cluster-render `panel` (leaving z=6..8 free for BMW Live radar/B58/TPMS alerts!):
 *   - cutout #0 (optional OEM bottom strip): { x: 0, y: 635, w: 1920, h: 85 }
 *   - hosted map (`ab_x5cluster/full` or `woc/panel`): x=144, y=0, w=1632, h=640 (with card_x/top/w)
 *   - z=1 (`effect` GLSL): curved hexagonal/oval SDF vignette fading map edges smoothly into outer dials
 *   - z=2 (`image` x2): leftDial (440x640 @ 0,0) + rightDial (440x640 @ 1480,0) curved rings + needles
 *   - z=4 (`image` x2): leftOverlay (300x210 @ 380,255) + rightOverlay (340x360 @ 1190,165) transparent HUDs
 *   - z=3 (`image`, only if bottomStrip==='full'): bottomBar (1920x85 @ 0,635)
 */

const HOST_RECT = { x: 144, y: 0, w: 1632, h: 640 };
const HOST_CARD = { card_x: 960, card_top: 20, card_w: 440 };
const BOTTOM_CUTOUT = { x: 0, y: 635, w: 1920, h: 85 };
// Exact passthrough cutouts for genuine BMW X5 G05 polygonal outer dials + OEM bottom strip (oem_poly mode)
const OEM_CUTOUTS = [
    { x: 0, y: 0, w: 1920, h: 112 },
    { x: 0, y: 552, w: 1920, h: 168 },
    { x: 0, y: 112, w: 230, h: 440 },
    { x: 1690, y: 112, w: 230, h: 440 },
];

const RECT_LEFT_DIAL = { x: 0, y: 0, w: 440, h: 640 };
const RECT_RIGHT_DIAL = { x: 1480, y: 0, w: 440, h: 640 };
const RECT_LEFT_OV = { x: 372, y: 245, w: 300, h: 210 };
const RECT_RIGHT_OV = { x: 1185, y: 165, w: 350, h: 370 };
const RECT_BOTTOM = { x: 0, y: 635, w: 1920, h: 85 };
const RECT_ALERT = { x: 690, y: 102, w: 540, h: 64 };

const THEMES = {
    g05_hybrid: {
        id: 'g05_hybrid',
        label: 'G05 Hybrid',
        maxSpeed: 260,
        speedTicks: [0, 20, 40, 60, 80, 100, 140, 180, 220, 260],
        rightMode: 'phev',
        ring: '#E2E8F0',
        glow: '#38BDF8',
        accent: '#0A84FF',
        accent2: '#F59E0B',
        needle: '#FF3B30',
        redline: '#EF4444',
        dim: '#94A3B8',
        text: '#FFFFFF',
    },
    m_sport: {
        id: 'm_sport',
        label: 'M Sport 330',
        maxSpeed: 330,
        speedTicks: [0, 30, 60, 100, 150, 210, 270, 330],
        rightMode: 'rpm',
        ring: '#F8FAFC',
        glow: '#EF4444',
        accent: '#EF4444',
        accent2: '#38BDF8',
        needle: '#FF2D20',
        redline: '#DC2626',
        dim: '#9CA3AF',
        text: '#FFFFFF',
    },
    electric: {
        id: 'electric',
        label: 'eDrive Cyan',
        maxSpeed: 260,
        speedTicks: [0, 20, 40, 60, 80, 100, 140, 180, 220, 260],
        rightMode: 'phev',
        ring: '#E0F2FE',
        glow: '#00D2FF',
        accent: '#00D2FF',
        accent2: '#34C759',
        needle: '#38BDF8',
        redline: '#F59E0B',
        dim: '#7DD3FC',
        text: '#FFFFFF',
    },
};

function themeOf(id) { return THEMES[id] || THEMES.g05_hybrid; }

const STR = {
    ro: {
        kmh: 'km/h', range: 'Autonomie', cons: 'Consum est.', trip: 'Cursa', odo: 'Kilometraj', ev: 'EV',
        oil: 'Ulei B58', cool: 'Racire', hv: 'Baterie HV', b12: 'Baterie 12V', tyres: 'Anvelope (bar)',
        noMedia: 'Fara redare media', coldB58: 'MOTOR B58 RECE', lowTyre: 'PRESIUNE ANVELOPE', low12v: 'BATERIE 12V SLABA',
    },
    ru: {
        kmh: 'км/ч', range: 'Запас хода', cons: 'Расход', trip: 'Поездка', odo: 'Пробег', ev: 'ЭЛ',
        oil: 'Масло B58', cool: 'Охл.', hv: 'Батарея', b12: '12 В', tyres: 'Шины (бар)',
        noMedia: 'Нет медиа', coldB58: 'ХОЛОДНЫЙ B58', lowTyre: 'ДАВЛЕНИЕ ШИН', low12v: 'НИЗКИЙ 12 В',
    },
    en: {
        kmh: 'km/h', range: 'Range', cons: 'Est. cons.', trip: 'Trip', odo: 'Odometer', ev: 'EV',
        oil: 'B58 Oil', cool: 'Coolant', hv: 'HV Battery', b12: '12V', tyres: 'Tyres (bar)',
        noMedia: 'No media', coldB58: 'B58 ENGINE COLD', lowTyre: 'CHECK TYRE PRESSURE', low12v: 'LOW 12V BATTERY',
    },
};

function langOf(lc) { return STR[lc] || STR.en; }

const LATIN_FOLD = {
    '\u0102': 'A', '\u0103': 'a', '\u00c2': 'A', '\u00e2': 'a', '\u00ce': 'I', '\u00ee': 'i',
    '\u0218': 'S', '\u0219': 's', '\u015e': 'S', '\u015f': 's', '\u021a': 'T', '\u021b': 't',
    '\u0162': 'T', '\u0163': 't', '\u00df': 'ss',
};
function safeText(s) {
    if (!s) return '';
    return String(s).replace(/[\u00c0-\u024f]/g, (c) => LATIN_FOLD[c] || (c.normalize ? c.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : c)).trim();
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

/**
 * Curved BMW G05 dial-interior mask shader (z=1 over hosted map).
 * Keeps the curved oval/hexagonal interior completely clear (alpha=0) and fades smoothly over 56 px
 * into opaque black along the curved outer dials and bottom strip — ZERO rectangular cutout boxes!
 */
function contourShader(bottomOem, dialStyle, mapCal) {
    const mc = mapCal || {};
    const ix = Number(mc.insetX) || 0;
    const ty = Number(mc.topY) || 0;
    const by = Number(mc.botY) || 0;
    const fe = clamp(mc.feather == null ? 32 : Number(mc.feather), 4, 72);
    const botY = (bottomOem ? 548.0 : 622.0) + by;
    const isOem = dialStyle !== 'custom_m';
    const lxBot = (isOem ? 378.0 : 310.0) + ix;
    const lxMid = (isOem ? 216.0 : 165.0) + ix;
    const lxTop = (isOem ? 410.0 : 350.0) + ix;
    const rxBot = 1920.0 - lxBot;
    const rxMid = 1920.0 - lxMid;
    const rxTop = 1920.0 - lxTop;
    const topBase = (isOem ? 116.0 : 64.0) + ty;
    return 'precision highp float;varying vec2 v_uv;' +
        'void main(){' +
        'vec2 p=v_uv*vec2(1920.0,720.0);' +
        'float yMid=336.0;' +
        'float uTop=clamp((yMid-p.y)/216.0,0.0,1.0);' +
        'float uBot=clamp((p.y-yMid)/212.0,0.0,1.0);' +
        'float leftEdge=' + lxMid.toFixed(1) + '+(' + (lxTop - lxMid).toFixed(1) + ')*pow(uTop,1.65)+(' + (lxBot - lxMid).toFixed(1) + ')*pow(uBot,1.45);' +
        'float rightEdge=' + rxMid.toFixed(1) + '-(' + (rxMid - rxTop).toFixed(1) + ')*pow(uTop,1.65)-(' + (rxMid - rxBot).toFixed(1) + ')*pow(uBot,1.45);' +
        'float camNotch=step(abs(p.x-960.0),185.0)*34.0*smoothstep(185.0,130.0,abs(p.x-960.0));' +
        'float topEdge=' + topBase.toFixed(1) + '+camNotch+26.0*pow(abs(p.x-960.0)/760.0,2.0);' +
        'float dL=smoothstep(-8.0,' + fe.toFixed(1) + ',p.x-leftEdge);' +
        'float dR=smoothstep(-8.0,' + fe.toFixed(1) + ',rightEdge-p.x);' +
        'float dT=smoothstep(-6.0,' + Math.max(12, Math.round(fe * 0.75)).toFixed(1) + ',p.y-topEdge);' +
        'float dB=smoothstep(-6.0,' + Math.max(10, Math.round(fe * 0.7)).toFixed(1) + ',' + botY.toFixed(1) + '-p.y);' +
        'float vis=dL*dR*dT*dB;' +
        'gl_FragColor=vec4(0.0,0.0,0.0,1.0-vis);' +
        '}';
}

function hostRectFor(cal) {
    const mc = (cal && cal.map) || {};
    const ix = Number(mc.insetX) || 0;
    const ty = Number(mc.topY) || 0;
    const by = Number(mc.botY) || 0;
    const x = clamp(HOST_RECT.x + ix, 0, 520);
    const y = clamp(HOST_RECT.y + ty, 0, 220);
    const w = clamp(HOST_RECT.w - ix * 2, 880, 1920 - x);
    const h = clamp(HOST_RECT.h - ty + by, 320, 720 - y);
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function hostCardFor(cal) {
    const tc = (cal && cal.turn) || {};
    const w = clamp(HOST_CARD.card_w + (Number(tc.dw) || 0), 280, 640);
    const x = clamp(HOST_CARD.card_x + (Number(tc.dx) || 0), Math.round(w / 2) + 40, 1920 - Math.round(w / 2) - 40);
    const top = clamp(HOST_CARD.card_top + (Number(tc.dy) || 0), 4, 220);
    return { card_x: Math.round(x), card_top: Math.round(top), card_w: Math.round(w) };
}

function oemCutoutsFor(cal) {
    const dc = (cal && cal.dials) || {};
    const mc = (cal && cal.map) || {};
    const bc = (cal && cal.bottom) || {};
    const topH = clamp(112 + (Number(mc.topY) || 0), 40, 190);
    const botY = clamp(552 + (Number(bc.dy) || 0) + (Number(mc.botY) || 0), 490, 660);
    const sideW = clamp(230 + (Number(dc.insetX) || 0) + (Number(mc.insetX) || 0), 120, 360);
    const midH = Math.max(40, botY - topH);
    return [
        { x: 0, y: 0, w: 1920, h: topH },
        { x: 0, y: botY, w: 1920, h: 720 - botY },
        { x: 0, y: topH, w: sideW, h: midH },
        { x: 1920 - sideW, y: topH, w: sideW, h: midH },
    ];
}

function bottomCutoutFor(cal) {
    const bc = (cal && cal.bottom) || {};
    const y = clamp(BOTTOM_CUTOUT.y + (Number(bc.dy) || 0), 580, 660);
    return { x: 0, y: y, w: 1920, h: 720 - y };
}

/** Crisp cyan calibration corner brackets drawn around an active element during live in-car calibration. */
function drawCalFrame(cv, label) {
    const w = cv.w, h = cv.h, L = Math.min(28, Math.round(Math.min(w, h) * 0.25));
    const col = '#38BDF8';
    cv.fillRect(0, 0, L, 3, col); cv.fillRect(0, 0, 3, L, col);
    cv.fillRect(w - L, 0, L, 3, col); cv.fillRect(w - 3, 0, 3, L, col);
    cv.fillRect(0, h - 3, L, 3, col); cv.fillRect(0, h - L, 3, L, col);
    cv.fillRect(w - L, h - 3, L, 3, col); cv.fillRect(w - 3, h - L, 3, L, col);
    if (label) {
        cv.roundRect(6, 6, Math.min(w - 12, 130), 22, 6, [6, 12, 24, 210]);
        cv.text(String(label), 14, 22, 14, col, { font: 'bold', literal: true });
    }
    return cv;
}

// Exact BMW G-series faceted polygonal dial vertices (in 440x640 local dial canvas, t in [0..1] bottom->top)
const LEFT_POLY = [
    [356, 562], // 0
    [252, 548], // 30
    [156, 446], // 60
    [118, 342], // 100
    [146, 232], // 150
    [224, 152], // 210
    [332, 118], // 270
    [396, 104], // 330 / 260
];

function dialPoint(side, t, radiusOffset) {
    const u = clamp(t, 0, 1) * (LEFT_POLY.length - 1);
    const i = Math.min(LEFT_POLY.length - 2, Math.floor(u));
    const f = u - i;
    const p0 = LEFT_POLY[i], p1 = LEFT_POLY[i + 1];
    const lx = p0[0] + (p1[0] - p0[0]) * f;
    const ly = p0[1] + (p1[1] - p0[1]) * f;
    // Inward normal pointing toward center of cluster
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // Left rail goes upward (dy < 0); inward normal is (-dy, dx) / len
    const nx = -dy / len, ny = dx / len;
    const r = radiusOffset || 0;
    const fx = lx + nx * r;
    const fy = ly + ny * r;
    if (side < 0) return { x: fx, y: fy };
    return { x: 440 - fx, y: fy };
}

function drawCurvedBand(cv, side, t0, t1, rIn, rOut, col, steps) {
    const n = steps || 36;
    for (let i = 0; i < n; i++) {
        const a = t0 + (t1 - t0) * (i / n);
        const b = t0 + (t1 - t0) * ((i + 1) / n);
        const p1 = dialPoint(side, a, rIn);
        const p2 = dialPoint(side, a, rOut);
        const p3 = dialPoint(side, b, rOut);
        const p4 = dialPoint(side, b, rIn);
        cv.quad([[p1.x, p1.y], [p2.x, p2.y], [p3.x, p3.y], [p4.x, p4.y]], col);
    }
}

function rgbaOf(hex, alpha) {
    const h = String(hex || '#FFFFFF').replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) || 255;
    const g = parseInt(h.slice(2, 4), 16) || 255;
    const b = parseInt(h.slice(4, 6), 16) || 255;
    return [r, g, b, Math.round(clamp(alpha, 0, 1) * 255)];
}

/** Left curved speedometer ring (440x640, transparent interior). */
function drawLeftDial(cv, state, theme) {
    cv.clear([0, 0, 0, 0]);
    const t = themeOf(theme);
    const speed = typeof state.speed === 'number' && isFinite(state.speed) ? Math.max(0, state.speed) : 0;
    const pct = clamp(speed / t.maxSpeed, 0, 1);

    // Subtle dark outer aura + glow halo + crisp white BMW ring
    drawCurvedBand(cv, -1, 0, 1, -18, 12, rgbaOf('#000000', 0.65), 36);
    drawCurvedBand(cv, -1, 0, 1, -8, 16, rgbaOf(t.glow, 0.24), 36);
    drawCurvedBand(cv, -1, 0, 1, -2, 3, t.ring, 40);

    // Active speed sweep glow
    if (pct > 0.005) {
        drawCurvedBand(cv, -1, 0, pct, 3, 24, rgbaOf(t.accent, 0.42), Math.max(6, Math.round(36 * pct)));
        drawCurvedBand(cv, -1, 0, pct, 2, 7, t.accent, Math.max(6, Math.round(36 * pct)));
    }

    // Major ticks + labels
    const ticks = t.speedTicks;
    for (let i = 0; i < ticks.length; i++) {
        const u = ticks[i] / t.maxSpeed;
        const pOut = dialPoint(-1, u, 2);
        const pIn = dialPoint(-1, u, 16);
        cv.line(pOut.x, pOut.y, pIn.x, pIn.y, 2.5, t.ring);
        const pLbl = dialPoint(-1, u, 42);
        cv.text(String(ticks[i]), pLbl.x, pLbl.y + 8, i === ticks.length - 1 ? 22 : 24, t.text, { font: 'bold', align: 'center', literal: true });
    }

    // Crisp needle at current speed
    const nOut = dialPoint(-1, pct, -6);
    const nIn = dialPoint(-1, pct, 34);
    cv.line(nOut.x, nOut.y, nIn.x, nIn.y, 6, rgbaOf(t.needle, 0.45));
    cv.line(nOut.x, nOut.y, nIn.x, nIn.y, 3, t.needle);

    // Bottom fuel mini-bar on far-left corner
    const fuelPct = state.fuel != null ? clamp(state.fuel / 69, 0, 1) : null;
    if (fuelPct != null) {
        cv.roundRect(24, 535, 10, 82, 4, [255, 255, 255, 36]);
        const fh = Math.max(6, Math.round(82 * fuelPct));
        cv.roundRect(24, 535 + 82 - fh, 10, fh, 4, fuelPct < 0.15 ? '#EF4444' : t.accent2);
        cv.text('F', 29, 526, 14, t.dim, { font: 'bold', align: 'center', literal: true });
    }
    return cv;
}

/** Right curved power / RPM ring (440x640, placed at x=1480, transparent interior). */
function drawRightDial(cv, state, theme) {
    cv.clear([0, 0, 0, 0]);
    const t = themeOf(theme);
    const rpm = typeof state.rpm === 'number' && isFinite(state.rpm) ? Math.max(0, state.rpm) : 0;
    const maxRpm = 7000;
    const pct = t.rightMode === 'rpm'
        ? clamp(rpm / maxRpm, 0, 1)
        : clamp(state.powerPct != null ? (state.powerPct + 20) / 120 : (rpm > 0 ? 0.25 + 0.75 * (rpm / maxRpm) : 0.22), 0, 1);

    drawCurvedBand(cv, +1, 0, 1, -18, 12, rgbaOf('#000000', 0.65), 36);
    drawCurvedBand(cv, +1, 0, 1, -8, 16, rgbaOf(t.glow, 0.24), 36);
    drawCurvedBand(cv, +1, 0, 1, -2, 3, t.ring, 40);

    // Redline or eDrive zone
    if (t.rightMode === 'rpm') {
        drawCurvedBand(cv, +1, 6 / 7, 1, 2, 10, t.redline, 10);
    } else {
        drawCurvedBand(cv, +1, 0, 0.18, 2, 10, '#38BDF8', 8);
        drawCurvedBand(cv, +1, 0.18, 0.58, 2, 8, rgbaOf(t.accent, 0.75), 14);
    }

    // Active sweep
    if (pct > 0.005) {
        const swCol = (t.rightMode === 'rpm' && pct > 0.84) ? t.redline : t.accent;
        drawCurvedBand(cv, +1, 0, pct, 3, 24, rgbaOf(swCol, 0.42), Math.max(6, Math.round(36 * pct)));
        drawCurvedBand(cv, +1, 0, pct, 2, 7, swCol, Math.max(6, Math.round(36 * pct)));
    }

    if (t.rightMode === 'rpm') {
        for (let r = 0; r <= 7; r++) {
            const u = r / 7;
            const pOut = dialPoint(+1, u, 2);
            const pIn = dialPoint(+1, u, 16);
            cv.line(pOut.x, pOut.y, pIn.x, pIn.y, 2.5, r >= 6 ? t.redline : t.ring);
            const pLbl = dialPoint(+1, u, 40);
            cv.text(String(r), pLbl.x, pLbl.y + 8, 24, r >= 6 ? t.redline : t.text, { font: 'bold', align: 'center', literal: true });
        }
    } else {
        const labels = [[0.06, 'CHG'], [0.22, 'OFF'], [0.40, '20'], [0.58, '40'], [0.76, '60'], [0.92, '100']];
        for (let i = 0; i < labels.length; i++) {
            const u = labels[i][0];
            const pOut = dialPoint(+1, u, 2);
            const pIn = dialPoint(+1, u, 15);
            cv.line(pOut.x, pOut.y, pIn.x, pIn.y, 2.5, t.ring);
            const pLbl = dialPoint(+1, u, 44);
            cv.text(labels[i][1], pLbl.x, pLbl.y + 7, i < 2 ? 17 : 22, i === 0 ? '#38BDF8' : t.text, { font: 'bold', align: 'center', literal: true });
        }
    }

    // Crisp needle
    const nOut = dialPoint(+1, pct, -6);
    const nIn = dialPoint(+1, pct, 34);
    cv.line(nOut.x, nOut.y, nIn.x, nIn.y, 6, rgbaOf(t.needle, 0.45));
    cv.line(nOut.x, nOut.y, nIn.x, nIn.y, 3, t.needle);

    // Far-right HV SOC mini-bar
    if (state.soc != null) {
        const sp = clamp(state.soc / 100, 0, 1);
        cv.roundRect(404, 535, 10, 82, 4, [255, 255, 255, 36]);
        const sh = Math.max(6, Math.round(82 * sp));
        cv.roundRect(404, 535 + 82 - sh, 10, sh, 4, '#38BDF8');
        cv.text('EV', 409, 526, 13, '#38BDF8', { font: 'bold', align: 'center', literal: true });
    }
    return cv;
}

/** Transparent left digital speed + gear + drive mode floating over the map (300x210). */
function drawLeftOverlay(cv, state, theme, lc) {
    cv.clear([0, 0, 0, 0]);
    const t = themeOf(theme), L = langOf(lc);
    const sp = typeof state.speed === 'number' && isFinite(state.speed) ? String(Math.round(state.speed)) : '--';
    const gear = state.gear || 'P';
    const mode = state.driveMode || (state.rpm > 0 ? 'HYBRID' : 'ELECTRIC');

    // Subtle feathered readability halo only (zero boxy rectangle over the map, BCS style)
    cv.roundRect(26, 20, 248, 168, 28, [4, 8, 16, 72]);

    // Crisp digital speed + unit + BMW horizontal underline + mode/gear
    cv.text(sp, 148, 96, 76, t.text, { font: 'bold', align: 'center', literal: true });
    cv.text(L.kmh, 232, 92, 17, t.dim, { font: 'bold', align: 'left', literal: true });
    cv.fillRect(58, 114, 184, 2, [255, 255, 255, 110]);
    cv.text(mode, 150, 148, 20, t.text, { font: 'bold', align: 'center', literal: true });
    cv.text(gear, 150, 178, 24, t.accent, { font: 'bold', align: 'center', literal: true });
    return cv;
}

/** Transparent right switchable widget (BC / B58+PHEV / Media / Clean) floating over the map (350x370). */
function drawRightOverlay(cv, state, theme, widgetMode, lc) {
    cv.clear([0, 0, 0, 0]);
    if (widgetMode === 'clean') return cv;
    const t = themeOf(theme), L = langOf(lc);

    // Subtle dark glass backing (alpha ~0.52) with theme accent bar on left edge (BCS Image 2 style!)
    cv.roundRect(10, 10, 330, 350, 20, [6, 10, 18, 138]);
    cv.strokeRoundRect(10, 10, 330, 350, 20, 1.5, [255, 255, 255, 34]);
    cv.roundRect(22, 30, 4, 310, 2, t.accent);

    if (widgetMode === 'bc') {
        const range = state.range != null ? String(Math.round(state.range)) : '--';
        const el = state.rangeEl != null ? String(Math.round(state.rangeEl)) : '--';
        const fuelKm = (state.range != null && state.rangeEl != null) ? String(Math.max(0, Math.round(state.range - state.rangeEl))) : range;
        const trip = state.tripKm != null ? Number(state.tripKm).toFixed(1) : '0.0';
        const odo = state.odo != null ? String(Math.round(state.odo)) : '--';

        cv.text(L.range, 42, 54, 18, t.dim, { font: 'bold', literal: true });
        cv.text(range + ' km', 42, 106, 46, t.text, { font: 'bold', literal: true });

        // EV vs Petrol mini split bar
        const total = Math.max(1, Number(state.range || 0));
        const evFrac = clamp(Number(state.rangeEl || 0) / total, 0, 1);
        cv.roundRect(42, 120, 276, 8, 4, [255, 255, 255, 36]);
        if (evFrac > 0.01) cv.roundRect(42, 120, Math.max(8, Math.round(276 * evFrac)), 8, 4, '#38BDF8');
        if (evFrac < 0.99) {
            const x0 = 42 + Math.round(276 * evFrac) + (evFrac > 0.01 ? 3 : 0);
            const fw = Math.max(0, 42 + 276 - x0);
            if (fw > 4) cv.roundRect(x0, 120, fw, 8, 4, '#F59E0B');
        }
        cv.text(el + ' km ' + L.ev + '  |  ' + fuelKm + ' km', 42, 152, 17, t.dim, { literal: true });

        cv.fillRect(42, 168, 276, 1, [255, 255, 255, 36]);
        const consVal = (state.fuel != null && Number(fuelKm) > 10)
            ? ((state.fuel / Number(fuelKm)) * 100).toFixed(1) + ' L/100'
            : (state.rpm > 0 ? '-- L/100' : '0.0 L/100');
        cv.text(L.cons, 42, 196, 16, t.dim, { font: 'bold', literal: true });
        cv.text(L.trip, 206, 196, 16, t.dim, { font: 'bold', literal: true });
        cv.text(consVal, 42, 238, 28, t.accent2, { font: 'bold', literal: true });
        cv.text(trip + ' km', 206, 238, 28, t.text, { font: 'bold', literal: true });

        cv.fillRect(42, 264, 276, 1, [255, 255, 255, 36]);
        cv.text(L.odo, 42, 294, 18, t.dim, { font: 'bold', literal: true });
        cv.text(odo + ' km', 42, 336, 34, t.text, { font: 'bold', literal: true });
    } else if (widgetMode === 'vitals') {
        const oil = state.oilC != null ? Math.round(state.oilC) + ' C' : '--';
        const cool = state.coolantC != null ? Math.round(state.coolantC) + ' C' : '--';
        const soc = state.soc != null ? Math.round(state.soc) + '%' : '--';
        const b12 = state.b12 != null ? Math.round(state.b12) + '%' : '--';
        const tp = state.tpms || {};
        const fp = (v) => (v != null ? Number(v).toFixed(1) : '--');

        cv.text(L.oil, 42, 54, 17, t.dim, { font: 'bold', literal: true });
        cv.text(oil, 42, 92, 34, (state.oilC != null && state.oilC < 75 && state.rpm > 0) ? '#F59E0B' : t.text, { font: 'bold', literal: true });
        cv.text(L.cool, 192, 54, 17, t.dim, { font: 'bold', literal: true });
        cv.text(cool, 192, 92, 34, t.text, { font: 'bold', literal: true });

        cv.fillRect(42, 112, 276, 1, [255, 255, 255, 36]);
        cv.text(L.hv, 42, 140, 17, t.dim, { font: 'bold', literal: true });
        cv.text(soc, 42, 180, 36, '#38BDF8', { font: 'bold', literal: true });
        cv.text(L.b12, 192, 140, 17, t.dim, { font: 'bold', literal: true });
        cv.text(b12, 192, 180, 36, (state.b12 != null && state.b12 < 50) ? '#EF4444' : '#34C759', { font: 'bold', literal: true });

        cv.fillRect(42, 200, 276, 1, [255, 255, 255, 36]);
        cv.text(L.tyres, 42, 228, 17, t.dim, { font: 'bold', literal: true });
        cv.text('FL ' + fp(tp.fl), 42, 274, 28, t.text, { font: 'bold', literal: true });
        cv.text('FR ' + fp(tp.fr), 192, 274, 28, t.text, { font: 'bold', literal: true });
        cv.text('RL ' + fp(tp.rl), 42, 326, 28, t.text, { font: 'bold', literal: true });
        cv.text('RR ' + fp(tp.rr), 192, 326, 28, t.text, { font: 'bold', literal: true });
    } else if (widgetMode === 'media') {
        const m = state.media || {};
        const title = safeText(m.title) || L.noMedia;
        const artist = safeText(m.artist) || '';
        // Stylized cover square on top
        cv.roundRect(42, 30, 276, 176, 14, rgbaOf(t.accent, 0.28));
        cv.strokeRoundRect(42, 30, 276, 176, 14, 1.5, rgbaOf(t.accent, 0.6));
        cv.circle(180, 118, 42, [255, 255, 255, 36]);
        cv.circle(180, 118, 14, [6, 10, 18, 220]);

        const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '...' : s);
        cv.text(clip(title, 20), 42, 248, 26, t.text, { font: 'bold', literal: true });
        if (artist) cv.text(clip(artist, 24), 42, 282, 20, t.dim, { literal: true });

        // Progress bar
        const pos = Number(m.position || 0), dur = Number(m.duration || 0);
        const frac = dur > 0 ? clamp(pos / dur, 0, 1) : 0;
        cv.roundRect(42, 310, 276, 6, 3, [255, 255, 255, 45]);
        if (frac > 0.01) cv.roundRect(42, 310, Math.max(6, Math.round(276 * frac)), 6, 3, t.accent);
        const fmtT = (sec) => { const s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); };
        if (dur > 0) {
            cv.text(fmtT(pos), 42, 342, 16, t.dim, { literal: true });
            cv.text(fmtT(dur), 318, 342, 16, t.dim, { align: 'right', literal: true });
        }
    }
    return cv;
}

/** Evaluate active notification banner (B58 cold / low tyre / low 12V) or null. */
function activeAlert(state, lc) {
    const L = langOf(lc);
    if (state.oilC != null && state.oilC < 75 && state.rpm > 300) {
        return { text: L.coldB58 + '  ·  ' + Math.round(state.oilC) + ' C', col: '#F59E0B' };
    }
    const tp = state.tpms || {};
    const vals = [tp.fl, tp.fr, tp.rl, tp.rr].filter((x) => typeof x === 'number' && isFinite(x));
    if (vals.length && Math.min.apply(null, vals) < 2.0) {
        return { text: L.lowTyre + '  ·  ' + Math.min.apply(null, vals).toFixed(1) + ' bar', col: '#EF4444' };
    }
    if (state.b12 != null && state.b12 < 50) {
        return { text: L.low12v + '  ·  ' + Math.round(state.b12) + '%', col: '#EF4444' };
    }
    return null;
}

/** Transparent notification pill floating below turn card (540x64 @ 690,102). */
function drawAlertBanner(cv, alert) {
    cv.clear([0, 0, 0, 0]);
    if (!alert) return cv;
    cv.roundRect(8, 6, 524, 52, 14, [10, 14, 22, 212]);
    cv.strokeRoundRect(8, 6, 524, 52, 14, 2, alert.col);
    cv.roundRect(18, 16, 6, 32, 3, alert.col);
    cv.text(alert.text, 270, 40, 22, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
    return cv;
}

/** Optional full-theme bottom bar (1920x85 @ 0,635), only when bottomStrip==='full'. */
function drawBottomBar(cv, state, theme) {
    cv.clear([0, 0, 0, 240]);
    const t = themeOf(theme);
    cv.fillRect(140, 0, 1640, 1.5, [255, 255, 255, 40]);
    const range = state.range != null ? Math.round(state.range) + ' km' : '-- km';
    const ext = state.outsideC != null ? (state.outsideC >= 0 ? '+' : '') + Number(state.outsideC).toFixed(1) + ' C' : '-- C';
    const d = new Date();
    const hh = (d.getHours() < 10 ? '0' : '') + d.getHours();
    const mm = (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
    cv.text(range, 240, 52, 26, t.text, { font: 'bold', literal: true });
    cv.text(hh + ':' + mm, 410, 52, 26, t.dim, { font: 'bold', literal: true });
    cv.text((state.driveMode || 'HYBRID') + '   ' + (state.gear || 'P'), 1420, 52, 26, t.text, { font: 'bold', literal: true });
    cv.text(ext, 1680, 52, 26, t.dim, { font: 'bold', literal: true });
    return cv;
}

/** Composite 1:1 1920x720 preview onto a Canvas (for visual verification & sim-web). */
function compositePreview(CanvasCtor, state, opts) {
    const o = opts || {};
    const theme = o.theme || 'g05_hybrid';
    const widget = o.rightWidget || 'bc';
    const lc = o.lc || 'ro';
    const bottomOem = o.bottomStrip !== 'full';

    const full = new CanvasCtor(1920, 720);
    full.clear('#05070B');

    // Simulated dark-blue CarPlay/Waze map inside HOST_RECT (144, 0, 1632, 640)
    full.fillRect(144, 0, 1632, 640, '#0D1B36');
    for (let i = 0; i < 16; i++) {
        full.line(180 + i * 105, 0, 100 + i * 115, 640, 3, [34, 58, 102, 255]);
        full.line(144, 40 + i * 42, 1776, 10 + i * 44, 3, [34, 58, 102, 255]);
    }
    // Highlighted route line + car arrow in safe area
    full.line(960, 520, 960, 330, 14, '#38BDF8');
    full.line(960, 330, 1090, 260, 14, '#38BDF8');
    full.line(1090, 260, 1050, 120, 12, '#38BDF8');
    full.quad([[960, 445], [986, 510], [960, 494], [934, 510]], '#E0F2FE');

    // Software simulation of contourShader() curved vignette (exact same formula!)
    const botY = bottomOem ? 618.0 : 624.0;
    const d = full.d;
    const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
    for (let y = 0; y < 720; y++) {
        const yNorm = clamp((y - 330) / 295, -1, 1);
        const curve = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
        const leftEdge = 320 - 115 * curve;
        const rightEdge = 1600 + 115 * curve;
        const dB = smoothstep(-6, 32, botY - y);
        for (let x = 0; x < 1920; x++) {
            const topEdge = 48 + 36 * Math.pow(Math.abs(x - 960) / 740, 2);
            const vis = smoothstep(-10, 62, x - leftEdge) * smoothstep(-10, 62, rightEdge - x) * smoothstep(-6, 36, y - topEdge) * dB;
            if (vis < 0.999) {
                const idx = (y * 1920 + x) * 4;
                d[idx] = Math.round(d[idx] * vis);
                d[idx + 1] = Math.round(d[idx + 1] * vis);
                d[idx + 2] = Math.round(d[idx + 2] * vis);
                d[idx + 3] = 255;
            }
        }
    }

    // Simulated hosted Turn-by-Turn card from waze-on-cluster (card_x=960, card_top=20, card_w=440)
    full.roundRect(740, 20, 440, 74, 14, [12, 16, 24, 218]);
    full.strokeRoundRect(740, 20, 440, 74, 14, 1.5, [255, 255, 255, 64]);
    full.text('110 m', 835, 58, 28, '#F59E0B', { font: 'bold', literal: true });
    full.text('bd. Stefan cel Mare', 835, 82, 17, '#CBD5E1', { literal: true });
    // Turn arrow vector
    full.fillRect(774, 42, 6, 34, '#FFFFFF');
    full.fillRect(774, 42, 26, 6, '#FFFFFF');
    full.quad([[796, 34], [812, 45], [796, 56], [796, 56]], '#FFFFFF');

    const blit = (sub, ox, oy) => {
        const sd = sub.d, sw = sub.w, sh = sub.h;
        for (let sy = 0; sy < sh; sy++) {
            const dy = oy + sy;
            if (dy < 0 || dy >= 720) continue;
            for (let sx = 0; sx < sw; sx++) {
                const dx = ox + sx;
                if (dx < 0 || dx >= 1920) continue;
                const si = (sy * sw + sx) * 4, a = sd[si + 3] / 255;
                if (a <= 0) continue;
                const di = (dy * 1920 + dx) * 4, ia = 1 - a;
                d[di] = Math.round(sd[si] * a + d[di] * ia);
                d[di + 1] = Math.round(sd[si + 1] * a + d[di + 1] * ia);
                d[di + 2] = Math.round(sd[si + 2] * a + d[di + 2] * ia);
            }
        }
    };

    blit(drawLeftDial(new CanvasCtor(RECT_LEFT_DIAL.w, RECT_LEFT_DIAL.h), state, theme), RECT_LEFT_DIAL.x, RECT_LEFT_DIAL.y);
    blit(drawRightDial(new CanvasCtor(RECT_RIGHT_DIAL.w, RECT_RIGHT_DIAL.h), state, theme), RECT_RIGHT_DIAL.x, RECT_RIGHT_DIAL.y);
    blit(drawLeftOverlay(new CanvasCtor(RECT_LEFT_OV.w, RECT_LEFT_OV.h), state, theme, lc), RECT_LEFT_OV.x, RECT_LEFT_OV.y);
    if (widget !== 'clean') {
        blit(drawRightOverlay(new CanvasCtor(RECT_RIGHT_OV.w, RECT_RIGHT_OV.h), state, theme, widget, lc), RECT_RIGHT_OV.x, RECT_RIGHT_OV.y);
    }
    blit(drawBottomBar(new CanvasCtor(RECT_BOTTOM.w, RECT_BOTTOM.h), state, theme), RECT_BOTTOM.x, RECT_BOTTOM.y);
    // OEM speed sign [50] in bottom strip preview
    if (bottomOem) {
        full.circle(610, 676, 26, '#FFFFFF');
        full.arc(610, 676, 20, 26, 0, 360, '#DC2626');
        full.text('50', 610, 686, 28, '#111827', { font: 'bold', align: 'center', literal: true });
    }
    return full;
}

module.exports = {
    HOST_RECT, HOST_CARD, BOTTOM_CUTOUT, OEM_CUTOUTS,
    RECT_LEFT_DIAL, RECT_RIGHT_DIAL, RECT_LEFT_OV, RECT_RIGHT_OV, RECT_BOTTOM, RECT_ALERT,
    THEMES, themeOf, contourShader, hostRectFor, hostCardFor, oemCutoutsFor, bottomCutoutFor, drawCalFrame,
    drawLeftDial, drawRightDial, drawLeftOverlay, drawRightOverlay, drawBottomBar, activeAlert, drawAlertBanner,
    compositePreview, safeText,
};
