'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// The kit draws the page's tab bar and registers its hit rects (cv.tabRects / cv.chrome.tabs),
// so touches and the iDrive controller reach the tabs on the unit. A hand-drawn header does not.
let G = null;
try { G = require('./kit/gauges'); } catch (e) { G = null; }

/**
 * One file of the app's assets/ folder, as bytes. On the car the build ships the folder as assets.pack
 * (kit/tools/pack_data.py: "MGUPACK1", index length, deflated index { files: { name: [offset, length] } },
 * then each file deflated on its own); kit/pack.js reads only JSON from it, so binary files are read here.
 * In the simulator and the tests the plain folder is there. Throws when the file is in neither.
 */
function readAsset(rel) {
    const plain = path.join(__dirname, 'assets', rel);
    if (fs.existsSync(plain)) return fs.readFileSync(plain);
    const buf = fs.readFileSync(path.join(__dirname, 'assets.pack'));
    if (buf.toString('latin1', 0, 8) !== 'MGUPACK1') throw new Error('assets.pack: not a data pack');
    const ilen = buf.readUInt32LE(8);
    const index = JSON.parse(zlib.inflateRawSync(buf.slice(12, 12 + ilen)).toString('utf8'));
    const e = index.files && index.files[rel];
    if (!e) throw new Error('assets.pack: no ' + rel);
    const base = 12 + ilen;
    return zlib.inflateRawSync(buf.slice(base + e[0], base + e[0] + e[1]));
}

/* 0.4.13: the car on the Tyres tile is drawn with shapes (drawCarTop). The unit's renderer (mgu-render/1) does not
 * draw pixel images (kit renderd.js: "pixel images need the upstream dialect"), so the RGBA sprite of 0.4.9 never
 * showed on the car: only in the simulator, which plays frames on a software canvas. */

/* Album cover: an RGBA image from the media source, drawn as a mosaic of COVER_CELLS x COVER_CELLS squares in a
 * cached vector layer (the unit's renderer has no pixel images); the layer is made again only when the cover changes. */
let REC = null;
try { REC = require('./kit/record'); } catch (e) {
    try { REC = require('/kit-rt/record'); } catch (e2) {
        try { REC = require((process.env.KIT_RT || '') + '/record'); } catch (e3) { REC = null; }
    }
}
const COVER_CELLS = 30;
let coverKey = '', coverLayer = null, coverSize = 0;
function coverMosaic(cover, size) {
    if (!cover || !cover.d || !(cover.w > 0) || !(cover.h > 0) || !REC || typeof REC.makeLayer !== 'function') return null;
    const key = (cover.key || (cover.w + 'x' + cover.h)) + '@' + size;
    if (key === coverKey && coverLayer) return coverLayer;
    if (coverLayer && typeof REC.dropLayer === 'function') REC.dropLayer(coverLayer);
    const n = COVER_CELLS, cell = size / n;
    coverLayer = REC.makeLayer(size, size, (r) => {
        for (let j = 0; j < n; j++) {
            for (let i = 0; i < n; i++) {
                // average of the source pixels under this cell (a few samples)
                let R = 0, Gc = 0, B = 0, k = 0;
                for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
                    const px = Math.min(cover.w - 1, Math.floor((i + (sx + 0.5) / 2) * cover.w / n));
                    const py = Math.min(cover.h - 1, Math.floor((j + (sy + 0.5) / 2) * cover.h / n));
                    const o = (py * cover.w + px) * 4;
                    R += cover.d[o]; Gc += cover.d[o + 1]; B += cover.d[o + 2]; k++;
                }
                r.fillRect(Math.floor(i * cell), Math.floor(j * cell), Math.ceil(cell) + 1, Math.ceil(cell) + 1, [Math.round(R / k), Math.round(Gc / k), Math.round(B / k), 255]);
            }
        }
    });
    coverKey = key; coverSize = size;
    return coverLayer;
}

let TOKENS = null;
try {
    TOKENS = require('../../core/tokens');
} catch (e) {
    try { TOKENS = require('./core/tokens'); } catch (e2) { TOKENS = null; }
}

/*
 * X5 Sim design pass (2026-12-13) - "calm when OK, loud only when something needs you".
 * Colour carries meaning, never decoration:
 *   eDrive blue  = electric energy only     fuel amber = petrol / B58 only
 *   alert red    = something needs the driver (and nothing else)
 * When everything is fine the page is ink on true black (OLED, night driving).
 * One family (Barlow from the kit), bold for figures. Sentence case, no numbering, no eyebrows.
 */
const INK = {
    night: '#000000',
    surface: '#0E1117',
    ink: '#EEF1F4',
    ink2: '#8C96A3',
    ink3: '#5B6470',
    hair: [255, 255, 255, 22],
    track: [255, 255, 255, 18],
    // 0.4.13 neon: same meanings (blue = electric, amber = petrol / B58, red = alerts, green = fine), brighter
    blue: '#1FB6FF',
    amber: '#FFB21E',
    red: '#FF3D6E',
    green: '#2EF29A',
    violet: '#B455FF',
    signRing: '#E02424',
};

/* Legacy names kept for callers (main.js badges, Briefing / Vami). Accents now map onto meanings. */
const SPLIT = {
    bgOled: INK.night,
    cardBg: INK.surface,
    cardBorder: INK.hair,
    gridStroke: [0, 0, 0, 0],
    trackBg: INK.track,
    glassBg: INK.track,
    textPrimary: INK.ink,
    textSecondary: INK.ink2,
    textMuted: INK.ink3,
    accents: {
        cyan: INK.blue,
        amber: INK.amber,
        crimson: INK.red,
        violet: INK.ink2,
        emerald: INK.green,
    },
    mStripes: ['#38BDF8', '#1D4ED8', '#EF4444'],
};

const T = {
    ro: {
        range: 'Autonomie', battery: 'Baterie', electric: 'electric', petrol: 'benzina', charging: 'Se incarca',
        trip: 'Cursa curenta', lastTrip: 'Ultima cursa', tyres: 'Anvelope', limit: 'Limita drumului',
        engine: 'Motor si 12 V', portal: 'Portal', oil: 'ulei', cold: 'motor rece', queued: 'in coada',
        notSending: 'Trimiterea e oprita', electricPct: 'electric', camerasLoaded: 'camere in baza',
        cameraAt: 'Camera la', odo: 'Kilometraj', clear: 'Drum liber', clearSub: 'Nicio camera in raza de avertizare',
        nearby: 'Camere apropiate', over: 'Peste limita', dbCount: 'Camere in baza', hudShow: 'Afisare pe HUD',
        kombiShow: 'Afisare pe bord', on: 'Pornit', off: 'Oprit', offAll: 'Oprit general',
        radarSettings: 'Setari radar', position: 'Pozitie pe HUD si bord', noLimit: 'Fara limita cunoscuta', noGps: 'Astept GPS',
        cMedia: 'Muzica', cEnergy: 'Energie',
        noMedia: 'Nu canta nimic', noMediaSub: 'Porneste muzica din iDrive sau de pe telefon', paused: 'Pauza',
        tripCost: 'Costul cursei', lastTripCost: 'Costul ultimei curse', petrolL: 'Benzina', electricKwh: 'Electric', today: 'Azi',
        approx: 'aprox., din rezervor si baterie', approxPortal: 'pret mediu rezervor si baterie (portal)', noPrices: 'fara preturi ANRE', rate: 'Ritm', rateWait: 'dupa 5 min', fullIn: 'Plina in', added: 'Adaugat',
    },
    en: {
        range: 'Range', battery: 'Battery', electric: 'electric', petrol: 'petrol', charging: 'Charging',
        trip: 'Current trip', lastTrip: 'Last trip', tyres: 'Tyres', limit: 'Road limit',
        engine: 'Engine and 12 V', portal: 'Portal', oil: 'oil', cold: 'engine cold', queued: 'queued',
        notSending: 'Sending is off', electricPct: 'electric', camerasLoaded: 'cameras loaded',
        cameraAt: 'Camera in', odo: 'Odometer', clear: 'Road clear', clearSub: 'No camera within warning range',
        nearby: 'Nearby cameras', over: 'Over the limit', dbCount: 'Cameras loaded', hudShow: 'Show on HUD',
        kombiShow: 'Show on cluster', on: 'On', off: 'Off', offAll: 'Off (master)',
        radarSettings: 'Radar settings', position: 'Position on HUD and cluster', noLimit: 'No known limit', noGps: 'Waiting for GPS',
        cMedia: 'Music', cEnergy: 'Energy',
        noMedia: 'Nothing playing', noMediaSub: 'Start music in iDrive or on your phone', paused: 'Paused',
        tripCost: 'Trip cost', lastTripCost: 'Last trip cost', petrolL: 'Petrol', electricKwh: 'Electric', today: 'Today',
        approx: 'approx., from tank and battery', approxPortal: 'tank and battery average price (portal)', noPrices: 'no ANRE prices', rate: 'Rate', rateWait: 'after 5 min', fullIn: 'Full in', added: 'Added',
    },
    ru: {
        range: 'Запас хода', battery: 'Батарея', electric: 'электро', petrol: 'бензин', charging: 'Зарядка',
        trip: 'Текущая поездка', lastTrip: 'Прошлая поездка', tyres: 'Шины', limit: 'Ограничение',
        engine: 'Мотор и 12 В', portal: 'Портал', oil: 'масло', cold: 'мотор холодный', queued: 'в очереди',
        notSending: 'Отправка выключена', electricPct: 'электро', camerasLoaded: 'камер в базе',
        cameraAt: 'Камера через', odo: 'Пробег', clear: 'Дорога свободна', clearSub: 'Нет камер в зоне предупреждения',
        nearby: 'Камеры рядом', over: 'Превышение', dbCount: 'Камер в базе', hudShow: 'Показ на HUD',
        kombiShow: 'Показ на приборах', on: 'Вкл', off: 'Выкл', offAll: 'Выкл (общий)',
        radarSettings: 'Настройки радара', position: 'Положение на HUD и приборах', noLimit: 'Ограничение неизвестно', noGps: 'Жду GPS',
        cMedia: 'Музыка', cEnergy: 'Энергия',
        noMedia: 'Ничего не играет', noMediaSub: 'Включите музыку в iDrive или на телефоне', paused: 'Пауза',
        tripCost: 'Стоимость поездки', lastTripCost: 'Прошлая поездка', petrolL: 'Бензин', electricKwh: 'Электро', today: 'Сегодня',
        approx: 'примерно, по баку и батарее', approxPortal: 'средняя цена бака и батареи', noPrices: 'нет цен ANRE', rate: 'Темп', rateWait: 'через 5 мин', fullIn: 'Полная через', added: 'Добавлено',
    },
};
const tr = (lc) => T[lc] || T.ro;

/* Grid removed: structure comes from spacing and hairlines, not wallpaper. Kept as a no-op for callers. */
function drawGrid() { /* intentionally empty */ }

/** Tabs of the merged app (kit draws them; a tap or the controller opens one). */
const TABS = ['Live', 'Radar', 'Briefing', 'Vami'];

/** Palette handed to the kit's page frame (it draws in the app's colours). */
const HEAD_THEME = {
    bg: INK.night, dim: INK.ink2, sel: INK.ink,
    selText: INK.ink, accent: INK.blue, warn: INK.amber,
    emerald: INK.green, crimson: INK.red, violet: INK.ink2,
};

/** Kit page header (tabs + badges). Without the kit, fall back to the old drawn strip. */
function drawPageHeader(cv, activeTab, badges) {
    if (G && typeof G.frame === 'function') {
        G.frame(cv, HEAD_THEME, TABS, activeTab, badges);
        return;
    }
    drawHeader(cv, cv.w, activeTab, badges, null);
}

/** First content row and the last one the HMI's own bar leaves free. */
function pageTop() { return (G && G.TOP ? G.TOP : 44) + 8; }
function pageBottom(cv) { return (G && typeof G.pageBottom === 'function' ? G.pageBottom(cv) : 512); }

/* The cards of the stack on the left of LIVE, in pager order. */
// 0.4.6: only what no tab shows; more cards will come (each: a CARDS entry, a CARD_LABEL string, a draw function)
const CARDS = ['media', 'energy'];
const CARD_LABEL = { media: 'cMedia', energy: 'cEnergy' };

/**
 * Geometry of the LIVE page, shared by the drawing code and the tap handler, so a tap lands on
 * what the driver sees. zones: the card stack (pager + its own controls), hero, status line, five tiles.
 */
function liveLayout(cv) {
    const W = (cv && cv.w) || 1600;
    const y = pageTop(), bot = pageBottom(cv);
    const h = bot - y - 8;
    // the same margin left and right (the kit's full layout trims 12 px off both sides)
    const mapX = 28, mapW = 400;
    const rx = mapX + mapW + 36, rw = W - rx - mapX;
    const heroY = y, heroH = 196;
    const statusY = heroY + heroH, statusH = 64;
    const tileY = statusY + statusH + 14, tileH = bot - 8 - tileY;
    const gap = 20, tw = Math.floor((rw - gap * 4) / 5);
    const tiles = ['trip', 'tyres', 'limit', 'engine', 'portal'].map((k, i) => ({ key: k, x: rx + i * (tw + gap), y: tileY, w: tw, h: tileH }));
    // stack: card body, then a pager row (one label per card) at its foot
    const pagerH = 52, pagerY = y + h - pagerH, pw = Math.floor(mapW / CARDS.length);
    const pager = CARDS.map((c, i) => ({ key: 'card:' + c, x: mapX + i * pw, y: pagerY, w: pw, h: pagerH }));
    // media controls: previous, play / pause, next, in one row above the pager
    const cy = pagerY - 74, cw = Math.floor((mapW - 48) / 3);
    const controls = ['media:prev', 'media:play', 'media:next'].map((k, i) => ({ key: k, x: mapX + 24 + i * cw, y: cy, w: cw, h: 64 }));
    return {
        y: y, h: h, bot: bot, W: W,
        mapX: mapX, mapW: mapW, rx: rx, rw: rw, gap: gap, tw: tw,
        stack: { x: mapX, y: y, w: mapW, h: h - pagerH }, pager: pager, controls: controls,
        heroY: heroY, heroH: heroH, statusY: statusY, statusH: statusH, tileY: tileY, tileH: tileH,
        zones: [{ key: 'hero', x: rx, y: heroY, w: rw, h: heroH }, { key: 'status', x: rx, y: statusY, w: rw, h: statusH }].concat(tiles),
    };
}

const inR = (z, x, y) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;

/**
 * Which zone of the LIVE page a tap at (x, y) hits: 'card:<name>' (pager), 'media:prev|play|next'
 * (only on the music card), 'stack' (the rest of the card), 'hero', 'status', a tile key, or null.
 */
function liveHit(L, x, y, card) {
    for (let i = 0; i < L.pager.length; i++) if (inR(L.pager[i], x, y)) return L.pager[i].key;
    if ((card || 'media') === 'media') for (let i = 0; i < L.controls.length; i++) if (inR(L.controls[i], x, y)) return L.controls[i].key;
    if (inR(L.stack, x, y)) return 'stack';
    for (let i = 0; i < L.zones.length; i++) if (inR(L.zones[i], x, y)) return L.zones[i].key;
    return null;
}

/* Fallback header when the kit frame is missing (tests / old kits). */
function drawHeader(cv, W, activeTab, badges) {
    cv.fillRect(0, 0, W, 44, INK.night);
    cv.line(0, 44, W, 44, 1, INK.hair);
    for (let i = 0; i < TABS.length; i++) {
        const x = 24 + i * 150, on = i === activeTab;
        cv.text(TABS[i], x, 30, 20, on ? INK.ink : INK.ink2, { font: on ? 'bold' : 'label', literal: true });
        if (on) cv.fillRect(x, 40, cv.textWidth(TABS[i], 20, { font: 'bold', literal: true }), 3, INK.ink);
    }
    const list = (badges || []).filter(Boolean);
    let rx = W - 20;
    for (let i = list.length - 1; i >= 0; i--) {
        const txt = String(list[i].text || '');
        const w = cv.textWidth(txt, 16, { font: 'bold', literal: true });
        cv.text(txt, rx, 30, 16, list[i].fg || list[i].border || INK.ink2, { font: 'bold', align: 'right', literal: true });
        rx -= w + 24;
    }
}

/** Quiet surface used by Briefing. Number labels are no longer drawn: the content is not a sequence. */
function drawSplitCard(cv, x, y, w, h, accent, numLabel, title, subtitle) {
    cv.roundRect(x, y, w, h, 12, INK.surface);
    if (title) cv.text(title, x + 24, y + 42, 20, INK.ink2, { literal: true });
    if (subtitle) cv.text(subtitle, x + 24, y + 68, 20, INK.ink3, { literal: true });
}

/* ---------- small, reusable marks ---------- */

/** European speed-limit sign: white disc, red ring, black figures. The radar's own vernacular. */
function drawLimitSign(cv, cx, cy, r, limit) {
    cv.circle(cx, cy, r, '#FFFFFF');
    cv.arc(cx, cy, Math.round(r * 0.8), r, 0, 360, INK.signRing);
    const txt = limit != null ? String(limit) : '?';
    const size = Math.round(r * (txt.length >= 3 ? 0.74 : 0.92));
    cv.text(txt, cx, cy + Math.round(size * 0.36), size, '#000000', { font: 'bold', align: 'center', literal: true });
}

/** Value + unit on one baseline, unit smaller. Returns the end x. */
function valueUnit(cv, x, y, value, unit, size, col, align) {
    const vs = String(value), us = unit ? ' ' + unit : '';
    const us_size = Math.max(20, Math.round(size * 0.42));
    const vw = cv.textWidth(vs, size, { font: 'bold', literal: true });
    const uw = us ? cv.textWidth(us, us_size, { literal: true }) : 0;
    let x0 = x;
    if (align === 'right') x0 = x - vw - uw;
    else if (align === 'center') x0 = Math.round(x - (vw + uw) / 2);
    cv.text(vs, x0, y, size, col, { font: 'bold', literal: true });
    if (us) cv.text(us, x0 + vw, y, us_size, INK.ink2, { literal: true });
    return x0 + vw + uw;
}

/** '#RRGGBB' -> [r, g, b, a] */
function rgba(col, a) {
    const h = String(col).replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), a];
}

/** Neon edge: a soft halo (two wide, faint strokes) under a thin bright line. */
function neonRect(cv, x, y, w, h, r, col, strength) {
    const k = strength == null ? 1 : strength;
    cv.strokeRoundRect(x - 4, y - 4, w + 8, h + 8, r + 4, 6, rgba(col, Math.round(22 * k)));
    cv.strokeRoundRect(x - 2, y - 2, w + 4, h + 4, r + 2, 3, rgba(col, Math.round(55 * k)));
    cv.strokeRoundRect(x, y, w, h, r, 1.5, rgba(col, Math.round(210 * k)));
}

/** A filled bar with a neon halo. */
function neonBar(cv, x, y, w, h, r, col) {
    if (w <= 0) return;
    cv.roundRect(x - 3, y - 3, w + 6, h + 6, r + 3, rgba(col, 40));
    cv.roundRect(x, y, w, h, r, col);
}

function dot(cv, x, y, col) { cv.circle(x, y, 9, rgba(col, 50)); cv.circle(x, y, 5, col); }

/**
 * The X5 seen from above, in shapes (works on the unit's renderer): body, glass, mirrors, lights and four wheels.
 * (cx, cy) centre, h length in px; wheelCol(w) colours each wheel ('fl' | 'fr' | 'rl' | 'rr').
 */
function drawCarTop(cv, cx, cy, h, line, wheelCol) {
    const s = h / 110;
    const X = (v) => cx + v * s, Y = (v) => cy + v * s, S = (v) => v * s;
    // wheels first (under the body), in their state colour with a halo
    [['fl', -1, -33], ['fr', 1, -33], ['rl', -1, 31], ['rr', 1, 31]].forEach((w) => {
        const col = wheelCol(w[0]);
        const wx = X(w[1] * 27 - 4), wy = Y(w[2] - 10);
        cv.roundRect(wx - S(3), wy - S(3), S(8) + S(6), S(20) + S(6), S(5), rgba(col, 45));
        cv.roundRect(wx, wy, S(8), S(20), S(3), col);
    });
    // body
    cv.roundRect(X(-25), Y(-55), S(50), S(110), S(15), '#121A26');
    neonRect(cv, X(-25), Y(-55), S(50), S(110), S(15), line, 0.9);
    // mirrors
    cv.quad([[X(-25), Y(-17)], [X(-32), Y(-15)], [X(-32), Y(-11)], [X(-25), Y(-11)]], line);
    cv.quad([[X(25), Y(-17)], [X(32), Y(-15)], [X(32), Y(-11)], [X(25), Y(-11)]], line);
    // windscreen, roof, rear window
    const glass = rgba(line, 120);
    cv.quad([[X(-20), Y(-26)], [X(20), Y(-26)], [X(16), Y(-12)], [X(-16), Y(-12)]], glass);
    cv.roundRect(X(-16), Y(-10), S(32), S(36), S(6), '#0B1119');
    cv.strokeRoundRect(X(-16), Y(-10), S(32), S(36), S(6), 1, rgba(line, 90));
    cv.quad([[X(-16), Y(28)], [X(16), Y(28)], [X(18), Y(37)], [X(-18), Y(37)]], glass);
    // bonnet lines, head- and tail-lights
    cv.line(X(-9), Y(-50), X(-7), Y(-30), 1, rgba(line, 80));
    cv.line(X(9), Y(-50), X(7), Y(-30), 1, rgba(line, 80));
    cv.line(X(-21), Y(-50), X(-10), Y(-53), 2.5, '#E8FBFF');
    cv.line(X(21), Y(-50), X(10), Y(-53), 2.5, '#E8FBFF');
    cv.line(X(-21), Y(51), X(-9), Y(53), 2.5, INK.red);
    cv.line(X(21), Y(51), X(9), Y(53), 2.5, INK.red);
}

/* ---------- the card stack (left of LIVE) ---------- */

const mmss = (sec) => {
    const t = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(t / 60), ss = t % 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss;
};

/** str, shortened with '...' until it fits w at size (no wrapping on the canvas). */
function clipText(cv, str, w, size, font) {
    let t = String(str || '');
    const o = { font: font, literal: true };
    if (cv.textWidth(t, size, o) <= w) return t;
    while (t.length > 1 && cv.textWidth(t + '...', size, o) > w) t = t.slice(0, -1);
    return t.replace(/\s+$/, '') + '...';
}

function drawTransport(cv, L, playing) {
    const col = INK.ink;
    for (let i = 0; i < L.controls.length; i++) {
        const z = L.controls[i], cx = z.x + Math.round(z.w / 2), cy = z.y + Math.round(z.h / 2);
        if (z.key === 'media:play') {
            cv.circle(cx, cy, 30, INK.ink);
            if (playing) { cv.fillRect(cx - 10, cy - 12, 7, 24, INK.night); cv.fillRect(cx + 3, cy - 12, 7, 24, INK.night); }
            else cv.quad([[cx - 8, cy - 14], [cx + 14, cy], [cx - 8, cy + 14], [cx - 8, cy + 14]], INK.night);
        } else if (z.key === 'media:prev') {
            cv.fillRect(cx - 16, cy - 12, 4, 24, col);
            cv.quad([[cx + 14, cy - 12], [cx - 10, cy], [cx + 14, cy + 12], [cx + 14, cy + 12]], col);
        } else {
            cv.fillRect(cx + 12, cy - 12, 4, 24, col);
            cv.quad([[cx - 14, cy - 12], [cx + 10, cy], [cx - 14, cy + 12], [cx - 14, cy + 12]], col);
        }
    }
}

function drawMediaCard(cv, L, m, lc) {
    const x = L.stack.x + 24, w = L.stack.w - 48, y = L.stack.y;
    if (!m || !m.title) {
        // a quiet note: two bars and two heads, in ink3
        const nx = x + 6, ny = y + 120;
        cv.fillRect(nx + 22, ny - 70, 5, 70, INK.ink3); cv.fillRect(nx + 72, ny - 82, 5, 70, INK.ink3);
        cv.quad([[nx + 22, ny - 70], [nx + 77, ny - 82], [nx + 77, ny - 70], [nx + 22, ny - 58]], INK.ink3);
        cv.circle(nx + 14, ny, 13, INK.ink3); cv.circle(nx + 64, ny - 12, 13, INK.ink3);
        cv.text(lc.noMedia, x, y + 190, 32, INK.ink, { font: 'bold', literal: true });
        cv.text(clipText(cv, lc.noMediaSub, w, 20), x, y + 222, 20, INK.ink2, { literal: true });
        return;
    }
    const art = 150;
    const layer = coverMosaic(m.cover, art);
    if (layer && typeof cv.blit === 'function') { cv.blit(layer, x, y + 20); neonRect(cv, x, y + 20, art, art, 2, INK.violet, 0.6); }
    else {
        cv.roundRect(x, y + 20, art, art, 10, INK.surface);
        cv.text(String(m.title).slice(0, 1).toUpperCase(), x + art / 2, y + 20 + art / 2 + 22, 64, INK.ink3, { font: 'bold', align: 'center', literal: true });
    }
    const sx = x + art + 20, sw = w - art - 20;
    if (m.source) cv.text(clipText(cv, m.source, sw, 20), sx, y + 46, 20, INK.ink2, { literal: true });
    if (!m.playing) cv.text(lc.paused, sx, y + 76, 20, INK.ink3, { literal: true });
    if (m.album) cv.text(clipText(cv, m.album, sw, 20), sx, y + 162, 20, INK.ink3, { literal: true });
    cv.text(clipText(cv, m.title, w, 32, 'bold'), x, y + 214, 32, INK.ink, { font: 'bold', literal: true });
    cv.text(clipText(cv, m.artist || '', w, 24), x, y + 246, 24, INK.ink2, { literal: true });
    // progress
    const py = y + 268;
    cv.roundRect(x, py, w, 4, 2, INK.track);
    if (m.duration > 0) {
        cv.roundRect(x, py, Math.max(4, Math.round(w * Math.min(1, (m.position || 0) / m.duration))), 4, 2, INK.ink);
        cv.text(mmss(m.position), x, py + 28, 20, INK.ink3, { literal: true });
        cv.text('-' + mmss(m.duration - (m.position || 0)), x + w, py + 28, 20, INK.ink3, { align: 'right', literal: true });
    }
    if (m.canControl) drawTransport(cv, L, !!m.playing);
}

const money = (v) => (v == null ? '--' : String(Math.round(v)));
const num1 = (v) => (v == null ? '--' : (Math.round(v * 10) / 10).toFixed(1));

/** Energy: the charging session while plugged in; otherwise what the trip and the day cost. Prices from the portal
 * (0.4.12: average price of the petrol in the tank, price of the next kWh in the battery, the charging place's price),
 * or ANRE when the portal has not answered yet. */
function drawEnergyCard(cv, L, e, lc) {
    const x = L.stack.x + 24, w = L.stack.w - 48, y = L.stack.y;
    e = e || {};
    const stat = (label, value, ry, col) => {
        cv.fillRect(x, ry - 36, w, 1, INK.hair);
        cv.text(label, x, ry, 20, INK.ink2, { literal: true });
        cv.text(value, x + w, ry, 26, col || INK.ink, { font: 'bold', align: 'right', literal: true });
    };
    if (e.charging) {
        const c = e.charge || {}, soc = e.soc;
        cv.text(lc.charging, x, y + 40, 20, INK.blue, { literal: true });
        valueUnit(cv, x, y + 112, soc != null ? soc : '--', '%', 64, INK.blue);
        if (c.powerKw != null) valueUnit(cv, x + w, y + 112, num1(c.powerKw), 'kW', 36, INK.ink, 'right');
        cv.roundRect(x, y + 132, w, 6, 3, INK.track);
        if (soc != null) cv.roundRect(x, y + 132, Math.max(6, Math.round(w * Math.min(100, soc) / 100)), 6, 3, INK.blue);
        let rate = null;
        if (c.minutes >= 5 && c.socStartPct != null && soc != null && soc > c.socStartPct) rate = (soc - c.socStartPct) / c.minutes * 60;
        else if (c.powerKw > 0) rate = c.powerKw / 22 * 100;
        const left = rate && soc != null ? Math.max(0, (100 - soc) / rate) : null;
        const hm = (h) => { const m = Math.round(h * 60); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; };
        stat(lc.rate, rate ? '+' + Math.round(rate) + ' %/h' : lc.rateWait, y + 196, rate ? INK.ink : INK.ink3);
        stat(lc.fullIn, left != null ? hm(left) : '--', y + 252);
        const chargePrice = e.chargePower != null ? e.chargePower : e.power;
        const kwh = c.kwhEst, cost = kwh != null && chargePrice != null ? kwh * chargePrice : null;
        stat(lc.added, (kwh != null ? num1(kwh) + ' kWh' : '--') + (cost != null ? '   ' + money(cost) + ' MDL' : ''), y + 308);
        return;
    }
    const t = e.trip, priced = e.petrol != null && e.power != null;
    const costOf = (fuelL, kwh) => (priced ? (fuelL || 0) * e.petrol + (kwh || 0) * e.power : null);
    cv.text(t && t.last ? lc.lastTripCost : lc.tripCost, x, y + 40, 20, INK.ink2, { literal: true });
    valueUnit(cv, x, y + 112, t ? money(costOf(t.fuelL, t.kwh)) : '--', 'MDL', 64, INK.ink);
    const part = (q, unit, price) => num1(q || 0) + ' ' + unit + (q && price != null ? '   ' + money(q * price) + ' MDL' : '');
    stat(lc.petrolL, t ? part(t.fuelL, 'L', e.petrol) : '--', y + 176, INK.amber);
    stat(lc.electricKwh, t ? part(t.kwh, 'kWh', e.power) : '--', y + 232, INK.blue);
    const day = e.day || {};
    stat(lc.today + (day.km ? ', ' + Math.round(day.km) + ' km' : ''), priced ? money(costOf(day.fuelL, day.kwh)) + ' MDL' : '--', y + 288);
    const note = !priced ? lc.noPrices : e.fromPortal ? lc.approxPortal : lc.approx + (e.priceDate ? ', ANRE ' + e.priceDate : '');
    cv.text(clipText(cv, note, w, 18), x, y + 330, 18, INK.ink3, { literal: true });
}

/**
 * Which card the situation asks for: driving -> music; charging or parked -> energy (the session, or what the
 * last trip cost). main.js switches only when the answer changes, so a card the driver picks stays until then.
 */
function autoCardFor(x) {
    if (x.charging) return 'energy';
    return x.moving ? 'media' : 'energy';
}

function drawStack(cv, L, data, lc) {
    const card = CARDS.indexOf(data.card) >= 0 ? data.card : 'media';
    cv.roundRect(L.mapX, L.y, L.mapW, L.h, 14, INK.surface);
    neonRect(cv, L.mapX, L.y, L.mapW, L.h, 14, card === 'media' ? INK.violet : INK.blue, 0.8);
    cv.clip(L.mapX, L.y, L.mapW, L.h);
    if (card === 'media') drawMediaCard(cv, L, data.media, lc);
    else drawEnergyCard(cv, L, data.energy, lc);
    cv.noclip();
    // pager: every card by name; the open one in ink with a bar under it
    cv.fillRect(L.mapX + 16, L.pager[0].y, L.mapW - 32, 1, INK.hair);
    for (let i = 0; i < L.pager.length; i++) {
        const z = L.pager[i], on = z.key === 'card:' + card;
        const label = lc[CARD_LABEL[CARDS[i]]];
        cv.text(label, z.x + z.w / 2, z.y + 34, 20, on ? INK.ink : INK.ink3, { font: on ? 'bold' : 'label', align: 'center', literal: true });
        if (on) {
            const tw = cv.textWidth(label, 20, { font: 'bold', literal: true });
            neonBar(cv, Math.round(z.x + z.w / 2 - tw / 2), z.y + 44, Math.round(tw), 3, 1.5, card === 'media' ? INK.violet : INK.blue);
        }
    }
}

/* ---------- LIVE ---------- */

function renderSplitLive(cv, W, H, data) {
    const lc = tr(data.lc);
    cv.clear(INK.night);
    drawPageHeader(cv, 0, data.badges);
    const L = liveLayout(cv);
    drawStack(cv, L, data, lc);

    const rx = L.rx, rw = L.rw, right = rx + rw;

    // Hero: total range and the energy bar (electric | petrol, to scale)
    const el = data.rangeEl != null ? Math.max(0, data.rangeEl) : null;
    const total = data.range != null ? Math.max(data.range, el || 0) : (el != null ? el : null);
    const fuelKm = total != null && el != null ? Math.max(0, total - el) : null;
    const hy = L.heroY;
    cv.text(data.charging ? lc.charging : lc.range, rx, hy + 34, 20, data.charging ? INK.blue : INK.ink2, { literal: true });
    valueUnit(cv, rx, hy + 112, total != null ? total : '--', 'km', 82, INK.ink);

    cv.text(lc.battery, right, hy + 34, 20, INK.ink2, { align: 'right', literal: true });
    valueUnit(cv, right, hy + 96, data.soc != null ? data.soc : '--', '%', 56, data.charging ? INK.blue : INK.ink, 'right');
    const hvBits = [];
    if (data.hvV != null) hvBits.push(data.hvV + ' V');
    if (data.hvTemp != null) hvBits.push(data.hvTemp + ' °C');
    if (hvBits.length) cv.text(hvBits.join(',  '), right, hy + 124, 20, INK.ink2, { align: 'right', literal: true });

    const by = hy + 142, bh = 16;
    cv.roundRect(rx, by, rw, bh, 8, INK.track);
    if (total) {
        const ew = el ? Math.max(bh, Math.round(rw * Math.min(1, el / total))) : 0;
        if (fuelKm) neonBar(cv, rx + (ew ? ew + 3 : 0), by, rw - (ew ? ew + 3 : 0), bh, 8, INK.amber);
        if (ew) neonBar(cv, rx, by, Math.min(ew, rw), bh, 8, INK.blue);
    }
    dot(cv, rx + 6, hy + 184, INK.blue);
    cv.text((el != null ? el : '--') + ' km ' + lc.electric, rx + 20, hy + 190, 20, INK.ink, { literal: true });
    const fl = (fuelKm != null ? fuelKm : '--') + ' km ' + lc.petrol;
    const flw = cv.textWidth(fl, 20, { literal: true });
    cv.text(fl, right, hy + 190, 20, INK.ink, { align: 'right', literal: true });
    dot(cv, right - flw - 16, hy + 184, INK.amber);

    // Status line: one sentence. Ink when fine, red when it needs the driver.
    const sy = L.statusY;
    cv.fillRect(rx, sy + 10, rw, 1, INK.hair);
    if (data.carWarn) {
        cv.fillRect(rx, sy + 22, 4, 32, INK.red);
        cv.text(data.carStatus || '', rx + 18, sy + 46, 24, INK.red, { font: 'bold', literal: true });
    } else {
        cv.text(data.carStatus || '', rx, sy + 46, 24, INK.ink, { literal: true });
    }
    cv.fillRect(rx, sy + L.statusH, rw, 1, INK.hair);

    // Tiles: label, one figure, one line of context, each centred in its column; neon gutters between them.
    const tile = {};
    L.zones.forEach((z) => { tile[z.key] = z; });
    const mid = (z) => z.x + Math.round(z.w / 2);
    const lbl = (z, s, col) => cv.text(s, mid(z), z.y + 28, 20, col || INK.ink2, { align: 'center', literal: true });
    const sub = (z, s, col) => cv.text(clipText(cv, s, z.w, 20), mid(z), z.y + z.h - 14, 20, col || INK.ink2, { align: 'center', literal: true });
    ['tyres', 'limit', 'engine', 'portal'].forEach((k) => {
        const z = tile[k], gx = z.x - Math.round(L.gap / 2);
        cv.fillRect(gx - 1, z.y + 10, 3, z.h - 20, rgba(INK.blue, 30));
        cv.fillRect(gx, z.y + 10, 1, z.h - 20, rgba(INK.blue, 110));
    });

    // trip
    let z = tile.trip;
    lbl(z, data.showLastTrip ? lc.lastTrip : lc.trip);
    valueUnit(cv, mid(z), z.y + 92, data.tripKm != null ? data.tripKm : 0, 'km', 44, INK.ink, 'center');
    const tripSub = [];
    if (data.tripMins != null) tripSub.push(data.tripMins + ' min');
    if (data.tripElPct != null) tripSub.push(data.tripElPct + '% ' + lc.electricPct);
    sub(z, tripSub.join(',  '));

    // tyres: the car seen from above (shapes), pressures beside its wheels, wheels green / red
    z = tile.tyres;
    const tp = data.tpms || {};
    const psi = !!data.tpmsPsi;
    lbl(z, lc.tyres + (psi ? ' (psi)' : ' (bar)'));
    const fmt = (v) => (v != null ? (psi ? String(Math.round(Number(v) * 14.5038)) : Number(v).toFixed(1)) : '--');
    const bad = (w) => !!(data.tpmsAlert && (!data.tpmsWheel || data.tpmsWheel === w));
    const tcol = (w) => (bad(w) ? INK.red : INK.ink);
    const wcol = (w) => (bad(w) ? INK.red : tp[w] != null ? INK.green : INK.ink3);
    const ccx = mid(z), ccy = z.y + 96, carH = Math.min(104, z.h - 64);
    drawCarTop(cv, ccx, ccy, carH, data.tpmsAlert ? INK.red : INK.blue, wcol);
    const off = Math.round(carH * 0.36) + 12, fy = ccy - Math.round(carH * 0.25), ry = ccy + Math.round(carH * 0.35);
    cv.text(fmt(tp.fl), ccx - off, fy, 24, tcol('fl'), { font: 'bold', align: 'right', literal: true });
    cv.text(fmt(tp.fr), ccx + off, fy, 24, tcol('fr'), { font: 'bold', literal: true });
    cv.text(fmt(tp.rl), ccx - off, ry, 24, tcol('rl'), { font: 'bold', align: 'right', literal: true });
    cv.text(fmt(tp.rr), ccx + off, ry, 24, tcol('rr'), { font: 'bold', literal: true });

    // road limit: the sign itself, centred
    z = tile.limit;
    lbl(z, lc.limit);
    if (data.roadLimit) {
        cv.circle(mid(z), z.y + 84, 42, rgba(INK.red, 40));
        drawLimitSign(cv, mid(z), z.y + 84, 36, data.roadLimit);
    } else cv.text(lc.noLimit, mid(z), z.y + 92, 20, INK.ink3, { align: 'center', literal: true });
    if (data.radarActive && data.radarDist != null) sub(z, lc.cameraAt + ' ' + Math.round(data.radarDist) + ' m', INK.red);
    else sub(z, (data.camCount || 0) + ' ' + lc.camerasLoaded);

    // engine and 12 V: amber only when the B58 is cold, red when 12 V is low
    z = tile.engine;
    lbl(z, lc.engine);
    valueUnit(cv, mid(z), z.y + 92, data.oilC != null ? data.oilC : '--', '°C ' + lc.oil, 44, data.b58Cold ? INK.amber : INK.ink, 'center');
    const low12 = data.b12 != null && data.b12 < 50;
    sub(z, '12 V: ' + (data.b12 != null ? data.b12 + '%' : '--') + (data.b58Cold ? ',  ' + lc.cold : ''), low12 ? INK.red : INK.ink2);

    // portal: a status light and how long ago it last took a state
    z = tile.portal;
    lbl(z, lc.portal);
    if (data.sendingOff) {
        cv.text(lc.notSending, mid(z), z.y + 92, 20, INK.ink2, { font: 'bold', align: 'center', literal: true });
    } else {
        const pc = data.portalOk ? INK.green : INK.amber;
        const ago = String(data.portalAgo || '--');
        const aw = cv.textWidth(ago, 36, { font: 'bold', literal: true });
        const px0 = Math.round(mid(z) - (aw + 26) / 2);
        dot(cv, px0 + 7, z.y + 80, pc);
        cv.text(ago, px0 + 26, z.y + 92, 36, INK.ink, { font: 'bold', literal: true });
    }
    sub(z, (data.queue || 0) + ' ' + lc.queued);
}

/* ---------- RADAR ---------- */

function dedupeNearby(list) {
    const out = [], seen = {};
    for (let i = 0; i < list.length; i++) {
        const k = list[i].label + '@' + Math.round(list[i].dist / 25);
        if (seen[k]) continue;
        seen[k] = true;
        out.push(list[i]);
    }
    return out;
}

/** Side panel of the RADAR page: rows the driver can tap (shared with the tap handler). */
function radarLayout(cv) {
    const W = (cv && cv.w) || 1600;
    const y = pageTop(), bot = pageBottom(cv);
    const sideX = 1060, sideW = W - sideX - 32, rowH = 52, rowsY = y + 150;
    const keys = ['count', 'hud', 'kombi', 'settings', 'pos'];
    return { y: y, bot: bot, sideX: sideX, sideW: sideW, rowH: rowH,
        rows: keys.map((k, i) => ({ key: k, x: sideX, y: rowsY + i * rowH, w: sideW, h: rowH })) };
}

function radarHit(R, x, y) {
    for (let i = 0; i < R.rows.length; i++) {
        const z = R.rows[i];
        if (z.key !== 'count' && x >= z.x - 12 && x <= z.x + z.w + 12 && y >= z.y && y <= z.y + z.h) return z.key;
    }
    // the camera block on the left (sign, distance): mute, with a second tap
    if (x >= 0 && x < R.sideX - 48 && y >= R.y && y <= R.bot) return 'camera';
    return null;
}

function renderSplitRadar(cv, W, H, data) {
    const lc = tr(data.lc);
    cv.clear(INK.night);
    drawPageHeader(cv, 1, data.badges);
    const y = pageTop(), bot = pageBottom(cv);
    const lx = 32, sideX = 1060, sideW = W - sideX - 32;
    cv.fillRect(sideX - 36, y + 8, 1, bot - y - 24, INK.hair);

    if (data.active) {
        const over = !!data.active.overspeed;
        const cy = y + Math.round((bot - y) / 2) - 6;
        drawLimitSign(cv, lx + 150, cy, 140, data.active.limit || 50);
        const tx = lx + 340;
        valueUnit(cv, tx, cy + 10, Math.round(data.active.dist), 'm', 120, over ? INK.red : INK.ink);
        cv.text(String(data.active.typeLabel || ''), tx, cy + 62, 26, INK.ink2, { literal: true });
        if (over) cv.text(lc.over, tx, cy - 92, 28, INK.red, { font: 'bold', literal: true });
    } else {
        cv.text(lc.clear, lx, y + 88, 60, INK.ink, { font: 'bold', literal: true });
        cv.text(lc.clearSub, lx, y + 124, 20, INK.ink2, { literal: true });
        const nearby = dedupeNearby(data.nearby || []).slice(0, 4);
        if (nearby.length) {
            cv.text(lc.nearby, lx, y + 196, 20, INK.ink2, { literal: true });
            for (let i = 0; i < nearby.length; i++) {
                const ry = y + 212 + i * 62;
                cv.fillRect(lx, ry, 900, 1, INK.hair);
                if (nearby[i].limit) drawLimitSign(cv, lx + 22, ry + 31, 20, nearby[i].limit);
                valueUnit(cv, lx + 170, ry + 42, Math.round(nearby[i].dist), 'm', 32, INK.ink, 'right');
                cv.text(String(nearby[i].label || ''), lx + 196, ry + 41, 24, INK.ink, { literal: true });
            }
        }
    }

    // side: what the road says, then rows the driver can tap
    const R = radarLayout(cv);
    cv.text(lc.limit, sideX, y + 30, 20, INK.ink2, { literal: true });
    if (data.roadLimit) drawLimitSign(cv, sideX + 44, y + 90, 42, data.roadLimit);
    else cv.text(lc.noLimit, sideX, y + 96, 20, INK.ink3, { literal: true });
    const onOff = (on, master) => (master === false ? [lc.offAll, INK.amber] : on ? [lc.on, INK.ink] : [lc.off, INK.amber]);
    const vals = {
        count: [String(data.camCount || 0), INK.ink],
        hud: onOff(data.hudOn, data.hudMaster),
        kombi: onOff(data.kombiOn, data.kombiMaster),
        settings: ['>', INK.ink2],
        pos: ['>', INK.ink2],
    };
    const names = { count: lc.dbCount, hud: lc.hudShow, kombi: lc.kombiShow, settings: lc.radarSettings, pos: lc.position };
    for (let i = 0; i < R.rows.length; i++) {
        const z = R.rows[i];
        cv.fillRect(z.x, z.y, z.w, 1, INK.hair);
        cv.text(names[z.key], z.x, z.y + 34, 20, z.key === 'settings' || z.key === 'pos' ? INK.ink : INK.ink2, { literal: true });
        cv.text(vals[z.key][0], z.x + z.w, z.y + 34, 20, vals[z.key][1], { font: 'bold', align: 'right', literal: true });
    }
    if (data.notice) {
        cv.text(data.notice.text, sideX, bot - 10, 20, data.notice.err ? INK.red : INK.ink2, { literal: true });
    }
}

module.exports = {
    readAsset,
    drawCarTop: drawCarTop,
    coverMosaic: coverMosaic,
    SPLIT: SPLIT,
    TABS: TABS,
    drawGrid: drawGrid,
    drawHeader: drawHeader,
    drawPageHeader: drawPageHeader,
    pageTop: pageTop,
    pageBottom: pageBottom,
    liveLayout: liveLayout,
    drawSplitCard: drawSplitCard,
    drawLimitSign: drawLimitSign,
    liveHit: liveHit,
    CARDS: CARDS,
    autoCardFor: autoCardFor,
    radarLayout: radarLayout,
    radarHit: radarHit,
    INK: INK,
    renderSplitLive: renderSplitLive,
    renderSplitRadar: renderSplitRadar,
};
