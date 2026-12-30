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
        try { REC = require(require('path').join(process.env.IDRIVE7_APPS_DIR || require('path').resolve(__dirname, '..', '..', '..', '..', 'idrive7-apps'), 'kit', 'runtime', 'record')); } catch (e3) { REC = null; }
    }
}
const COVER_CELLS = 30;
let coverKey = '', coverLayer = null, coverSize = 0;
function coverMosaic(cover, size) { return coverFill(cover, size, size, null); }

/**
 * 0.4.22: the cover over the whole music card (aspect fill), as cells of COVER_CELL px averaged from the source,
 * colours quantized to 5 bits and equal neighbours in a row merged (a few thousand rects, made once per cover:
 * the renderer keeps a layer as a texture). shade = { top, from } bakes the scrims the white text sits on:
 * darker towards the bottom from y = from, and a light one along the top `top` px.
 */
const COVER_CELL = 4;
function coverFill(cover, w, h, shade) {
    if (!cover || !cover.d || !(cover.w > 0) || !(cover.h > 0) || !REC || typeof REC.makeLayer !== 'function') return null;
    w = Math.round(w); h = Math.round(h);
    const key = (cover.key || (cover.w + 'x' + cover.h)) + '@' + w + 'x' + h + (shade ? '/' + shade.top + '/' + shade.from + '/' + (shade.light ? 'l' : 'd') : '');
    const veil = shade && shade.light ? 255 : 0;   // light look: the scrim fades to white (black text), dark: to black
    if (key === coverKey && coverLayer) return coverLayer;
    if (coverLayer && typeof REC.dropLayer === 'function') REC.dropLayer(coverLayer);
    const cell = shade ? COVER_CELL : w / COVER_CELLS;
    const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell);
    // aspect fill: the source square scaled to cover w x h, centred
    const k = Math.max(w / cover.w, h / cover.h), ox = (cover.w * k - w) / 2, oy = (cover.h * k - h) / 2;
    const q = (v) => Math.min(255, Math.round(v / 8) * 8);
    coverLayer = REC.makeLayer(w, h, (r) => {
        for (let j = 0; j < ny; j++) {
            const y0 = Math.floor(j * cell), yc = (j + 0.5) * cell;
            let dark = 0;
            if (shade) {
                const most = shade.light ? 0.86 : 0.8;
                if (yc > shade.from) dark = Math.min(1, (yc - shade.from) / Math.max(1, (h - 40) - shade.from)) * most;
                if (yc < shade.top) dark = Math.max(dark, (1 - yc / shade.top) * (shade.light ? 0.6 : 0.45));
            }
            let runX = 0, runC = null;
            const flush = (xEnd) => { if (runC) r.fillRect(runX, y0, xEnd - runX + 1, Math.ceil(cell) + 1, [runC[0], runC[1], runC[2], 255]); };
            for (let i = 0; i < nx; i++) {
                let R = 0, Gc = 0, B = 0, n = 0;
                for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
                    const px = Math.max(0, Math.min(cover.w - 1, Math.floor(((i + (sx + 0.5) / 3) * cell + ox) / k)));
                    const py = Math.max(0, Math.min(cover.h - 1, Math.floor(((j + (sy + 0.5) / 3) * cell + oy) / k)));
                    const o = (py * cover.w + px) * 4;
                    R += cover.d[o]; Gc += cover.d[o + 1]; B += cover.d[o + 2]; n++;
                }
                const f = 1 - dark, v = veil * dark;
                const c = [q(R / n * f + v), q(Gc / n * f + v), q(B / n * f + v)];
                const x0 = Math.floor(i * cell);
                if (runC && c[0] === runC[0] && c[1] === runC[1] && c[2] === runC[2]) continue;
                flush(x0); runX = x0; runC = c;
            }
            flush(w);
        }
    });
    coverKey = key; coverSize = w;
    return coverLayer;
}

let TOKENS = null;
try {
    TOKENS = require('../../core/tokens');
} catch (e) {
    try { TOKENS = require('./core/tokens'); } catch (e2) { TOKENS = null; }
}

/*
 * Design pass (2026-12-13) - "calm when OK, loud only when something needs you".
 * Colour carries meaning, never decoration:
 *   eDrive blue  = electric energy only     fuel amber = petrol / B58 only
 *   alert red    = something needs the driver (and nothing else)
 * When everything is fine the page is ink on true black (OLED, night driving).
 * One family (Barlow from the kit), bold for figures. Sentence case, no numbering, no eyebrows.
 */
const INK = {
    // 0.4.22: CarPlay dark (iOS system colours); meanings unchanged: blue = electric, amber = petrol / B58, red = alerts, green = fine
    night: '#000000',
    surface: '#1C1C1E',
    ink: '#FFFFFF',
    ink2: '#8E8E93',
    ink3: '#636366',
    hair: [84, 84, 88, 150],
    track: [118, 118, 128, 90],
    blue: '#0A84FF',
    amber: '#FF9F0A',
    red: '#FF453A',
    green: '#30D158',
    violet: '#BF5AF2',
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
        volt: 'V', km: 'km', min: 'min', h: 'h', kwh: 'kWh', kw: 'kW', l: 'L', mdl: 'MDL', bar: 'bar', psi: 'psi', kmh: 'km/h',
        range: 'Autonomie', battery: 'Baterie', electric: 'electric', petrol: 'benzina', charging: 'Se incarca',
        trip: 'Cursa curenta', lastTrip: 'Ultima cursa', tyres: 'Anvelope', limit: 'Limita drumului',
        engine: 'Motor si 12 V', portal: 'Portal', oil: 'ulei', coolant: 'racire', tank: 'Rezervor', sinceStart: 'De la pornire', hvBattery: 'Baterie', sentPortal: 'Trimis la portal', logsSent: 'Loguri trimise', logsOff: 'Trimitere loguri oprita', logsPending: 'Se trimit logurile', logsFailed: 'Eroare trimitere loguri', cold: 'motor rece', queued: 'in coada',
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
        volt: 'V', km: 'km', min: 'min', h: 'h', kwh: 'kWh', kw: 'kW', l: 'L', mdl: 'MDL', bar: 'bar', psi: 'psi', kmh: 'km/h',
        range: 'Range', battery: 'Battery', electric: 'electric', petrol: 'petrol', charging: 'Charging',
        trip: 'Current trip', lastTrip: 'Last trip', tyres: 'Tyres', limit: 'Road limit',
        engine: 'Engine and 12 V', portal: 'Portal', oil: 'oil', coolant: 'coolant', tank: 'Tank', sinceStart: 'Since start', hvBattery: 'Battery', sentPortal: 'Sent to the portal', logsSent: 'Logs sent', logsOff: 'Log uploads off', logsPending: 'Sending logs', logsFailed: 'Log upload failed', cold: 'engine cold', queued: 'queued',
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
        volt: 'В', km: 'км', min: 'мин', h: 'ч', kwh: 'кВт·ч', kw: 'кВт', l: 'л', mdl: 'лей', bar: 'бар', psi: 'psi', kmh: 'км/ч',
        range: 'Запас хода', battery: 'Батарея', electric: 'электро', petrol: 'бензин', charging: 'Зарядка',
        trip: 'Текущая поездка', lastTrip: 'Прошлая поездка', tyres: 'Шины', limit: 'Ограничение',
        engine: 'Мотор и 12 В', portal: 'Портал', oil: 'масло', coolant: 'ОЖ', tank: 'Бак', sinceStart: 'С момента запуска', hvBattery: 'Батарея', sentPortal: 'Отправлено на портал', logsSent: 'Логи отправлены', logsOff: 'Отправка отключена', logsPending: 'Отправка логов', logsFailed: 'Ошибка отправки', cold: 'мотор холодный', queued: 'в очереди',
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
const TABS_LC = { ro: ['Acum', 'Radar', 'Info', 'Vami'], ru: ['Сейчас', 'Радар', 'Сводка', 'Границы'], en: ['Live', 'Radar', 'Briefing', 'Borders'] };
/** The header's tab names in the app's language (ro / ru / en). */
function tabsFor(lc) { return TABS_LC[lc] || TABS_LC.ro; }

/** 0.4.19: SPLIT's colours again from INK, after look.js recoloured it (day / night / BMW PAD). */
function refreshPalette() {
    SPLIT.bgOled = INK.night; SPLIT.cardBg = INK.surface; SPLIT.cardBorder = INK.hair; SPLIT.trackBg = INK.track; SPLIT.glassBg = INK.track;
    SPLIT.textPrimary = INK.ink; SPLIT.textSecondary = INK.ink2; SPLIT.textMuted = INK.ink3;
    SPLIT.accents.cyan = INK.blue; SPLIT.accents.amber = INK.amber; SPLIT.accents.crimson = INK.red; SPLIT.accents.violet = INK.ink2; SPLIT.accents.emerald = INK.green;
    HEAD_THEME.bg = INK.night; HEAD_THEME.dim = INK.ink2; HEAD_THEME.sel = INK.ink;
    HEAD_THEME.selText = INK.ink; HEAD_THEME.accent = INK.blue; HEAD_THEME.warn = INK.amber;
    HEAD_THEME.emerald = INK.green; HEAD_THEME.crimson = INK.red; HEAD_THEME.violet = INK.ink2;
}

/** Palette handed to the kit's page frame (it draws in the app's colours). */
const HEAD_THEME = {
    bg: INK.night, dim: INK.ink2, sel: INK.ink,
    selText: INK.ink, accent: INK.blue, warn: INK.amber,
    emerald: INK.green, crimson: INK.red, violet: INK.ink2,
};

/** Kit page header (tabs + badges). Without the kit, fall back to the old drawn strip. */
function drawPageHeader(cv, activeTab, badges, lc) {
    // 0.4.22: one badge (callers order them by importance): with more, the kit drops the app's name from the header
    badges = (badges || []).filter(Boolean).slice(0, 1);
    if (G && typeof G.frame === 'function') {
        G.frame(cv, HEAD_THEME, tabsFor(lc), activeTab, badges);
        return;
    }
    drawHeader(cv, cv.w, activeTab, badges, lc);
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
function drawHeader(cv, W, activeTab, badges, lc) {
    const tabs = tabsFor(lc);
    cv.fillRect(0, 0, W, 44, INK.night);
    cv.line(0, 44, W, 44, 1, INK.hair);
    for (let i = 0; i < tabs.length; i++) {
        const x = 24 + i * 150, on = i === activeTab;
        cv.text(tabs[i], x, 30, 20, on ? INK.ink : INK.ink2, { font: on ? 'bold' : 'label', literal: true });
        if (on) cv.fillRect(x, 40, cv.textWidth(tabs[i], 20, { font: 'bold', literal: true }), 3, INK.ink);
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

/** Quiet surface used by Briefing & Vami. In BMW PAD mode, upgrades automatically to satin architectural card with M tricolor bar. */
function drawSplitCard(cv, x, y, w, h, accent, numLabel, title, subtitle) {
    const isPad = INK.night === '#070A10' || INK.night === '#F2F4F8';
    const r = isPad ? 18 : 12;
    cv.roundRect(x, y, w, h, r, INK.surface);
    if (isPad) {
        cv.strokeRoundRect(x, y, w, h, r, 1.5, INK.hair);
        drawPadMBar(cv, x + 24, y + 10, 56, 3, -1);
    }
    if (title) cv.text(title, x + 24, y + (isPad ? 46 : 42), 20, isPad ? INK.ink : INK.ink2, { font: isPad ? 'bold' : 'label', literal: true });
    if (subtitle) cv.text(subtitle, x + 24, y + (isPad ? 72 : 68), 20, INK.ink3, { literal: true });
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
/** 0.4.22: light look (CarPlay / BMW PAD Light): no halos - coloured glow at low alpha turns white into haze. */
function lightLook() { return INK.night === '#E5E5EA' || INK.night === '#F2F4F8'; }

function neonRect(cv, x, y, w, h, r, col, strength) {
    const k = strength == null ? 1 : strength;
    // 0.4.22: CarPlay style in both looks - one thin line, no halo
    cv.strokeRoundRect(x, y, w, h, r, 1.5, rgba(col, Math.round(150 * k)));
}

/** A filled bar with a neon halo. */
function neonBar(cv, x, y, w, h, r, col) {
    if (w <= 0) return;
    // 0.4.22: no halo (CarPlay style)
    cv.roundRect(x, y, w, h, r, col);
}

function dot(cv, x, y, col) { cv.circle(x, y, 5, col); }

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

function drawTransport(cv, L, playing, onArt) {
    // onArt (0.4.22): over the cover - icons in the scrim's ink (white on dark, black on light), the play disc likewise
    const art = onArt && !lightLook() ? '#FFFFFF' : onArt ? '#000000' : null;
    const col = art || INK.ink, disc = art || INK.ink, glyph = art ? (art === '#FFFFFF' ? '#000000' : '#FFFFFF') : INK.night;
    for (let i = 0; i < L.controls.length; i++) {
        const z = L.controls[i], cx = z.x + Math.round(z.w / 2), cy = z.y + Math.round(z.h / 2);
        if (z.key === 'media:play') {
            cv.circle(cx, cy, 30, disc);
            if (playing) { cv.fillRect(cx - 10, cy - 12, 7, 24, glyph); cv.fillRect(cx + 3, cy - 12, 7, 24, glyph); }
            else cv.quad([[cx - 8, cy - 14], [cx + 14, cy], [cx - 8, cy + 14], [cx - 8, cy + 14]], glyph);
        } else if (z.key === 'media:prev') {
            cv.fillRect(cx - 16, cy - 12, 4, 24, col);
            cv.quad([[cx + 14, cy - 12], [cx - 10, cy], [cx + 14, cy + 12], [cx + 14, cy + 12]], col);
        } else {
            cv.fillRect(cx + 12, cy - 12, 4, 24, col);
            cv.quad([[cx - 14, cy - 12], [cx + 10, cy], [cx - 14, cy + 12], [cx - 14, cy + 12]], col);
        }
    }
}

function drawMediaCard(cv, L, m, lc, pixmap) {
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
    if (m.cover && drawMediaOnArt(cv, L, m, lc, pixmap)) return;
    const art = 150;
    const layer = coverMosaic(m.cover, art);
    if (layer && typeof cv.blit === 'function') { cv.blit(layer, x, y + 20); neonRect(cv, x, y + 20, art, art, 2, INK.violet, 0.6); }
    else {
        // KOMBI-style fallback artwork when HmiMediaState.coverArt is empty (e.g. Bluetooth)
        const seedStr = String(m.title || '') + '|' + String(m.artist || '');
        let h = 2166136261;
        for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
        const palettes = [
            ['#1D4ED8', '#2563EB', '#F59E0B', '#22C55E'],
            ['#7C3AED', '#A855F7', '#EC4899', '#38BDF8'],
            ['#0F766E', '#14B8A6', '#F59E0B', '#38BDF8'],
            ['#B45309', '#F59E0B', '#EA580C', '#1D4ED8'],
        ];
        const pal = palettes[(h >>> 0) % palettes.length];
        const cell = art / 4;
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                const idx = ((h >>> ((r * 4 + c) % 16)) + r * 3 + c) & 3;
                cv.fillRect(x + c * cell, y + 20 + r * cell, Math.ceil(cell), Math.ceil(cell), rgba(pal[idx], 210));
            }
        }
        cv.circle(x + art / 2, y + 20 + art / 2, 42, rgba('#0B1119', 150));
        cv.circle(x + art / 2, y + 20 + art / 2, 14, rgba('#F1F5F9', 220));
        neonRect(cv, x, y + 20, art, art, 2, INK.violet, 0.6);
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

/** Top rounded corners of the card body painted back in the page colour (the cover is square-cornered). */
function cardCorners(cv, x, y, w, r, col) {
    for (let k = 0; k < r; k += 2) {
        const d = r - Math.sqrt(Math.max(0, r * r - (r - k - 1) * (r - k - 1)));
        if (d < 0.5) continue;
        cv.fillRect(x, y + k, Math.ceil(d), 2, col);
        cv.fillRect(x + w - Math.ceil(d), y + k, Math.ceil(d), 2, col);
    }
}

/**
 * 0.4.22: the cover fills the whole music card; source on a light top scrim, title / artist / progress / buttons in
 * white on a dark bottom scrim (baked into the cover layer). Returns false when the cover layer can't be made.
 */
function drawMediaOnArt(cv, L, m, lc, pixmap) {
    const X = L.mapX, Y = L.y, Wc = L.mapW, Hc = L.stack.h;
    const cy = L.controls.length ? L.controls[0].y : Y + Hc - 74;
    const py = cy - 22;                       // progress bar
    const light = lightLook();
    // the real picture on the car's renderer (cover_pixmap.js), with the scrims as gradients over it
    if (typeof pixmap === 'function' && pixmap(cv, m.cover, X, Y, Wc, Hc, 14)) {
        const veil = light ? '#FFFFFF' : '#000000', yS = py - 150;
        if (typeof cv.card === 'function') {
            cv.card(X, Y, Wc, 64, 14, [[0, rgba(veil, light ? 150 : 115)], [1, rgba(veil, 0)]]);
            cv.card(X, yS, Wc, Y + Hc - yS, 14, [[0, rgba(veil, 0)], [0.28, rgba(veil, light ? 190 : 170)], [0.6, rgba(veil, light ? 228 : 215)], [1, rgba(veil, light ? 238 : 228)]]);
        }
    } else {
        // mosaic (renderers without pixmaps, the simulator): scrims baked into the layer
        if (typeof cv.blit !== 'function') return false;
        const layer = coverFill(m.cover, Wc, Hc, { top: 64, from: py - 150 - Y, light: light });
        if (!layer) return false;
        cv.blit(layer, X, Y);
        cardCorners(cv, X, Y, Wc, 14, INK.night);
    }
    const x = X + 24, w = Wc - 48;
    const artInk = light ? '#000000' : '#FFFFFF', soft = rgba(artInk, light ? 190 : 215), faint = rgba(artInk, light ? 140 : 160);
    if (m.source) cv.text(clipText(cv, m.source, w - 90, 18), x, Y + 36, 18, soft, { literal: true });
    if (!m.playing) cv.text(lc.paused, x + w, Y + 36, 18, soft, { align: 'right', literal: true });
    if (m.album) cv.text(clipText(cv, m.album, w, 20), x, py - 86, 20, faint, { literal: true });
    cv.text(clipText(cv, m.title, w, 30, 'bold'), x, py - 50, 30, artInk, { font: 'bold', literal: true });
    cv.text(clipText(cv, m.artist || '', w, 22), x, py - 18, 22, soft, { literal: true });
    cv.roundRect(x, py, w, 4, 2, rgba(artInk, 70));
    if (m.duration > 0) {
        cv.roundRect(x, py, Math.max(4, Math.round(w * Math.min(1, (m.position || 0) / m.duration))), 4, 2, artInk);
        cv.text(mmss(m.position), x, py + 24, 18, faint, { literal: true });
        cv.text('-' + mmss(m.duration - (m.position || 0)), x + w, py + 24, 18, faint, { align: 'right', literal: true });
    }
    if (m.canControl) drawTransport(cv, L, !!m.playing, true);
    return true;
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
        if (c.powerKw != null) valueUnit(cv, x + w, y + 112, num1(c.powerKw), lc.kw, 36, INK.ink, 'right');
        cv.roundRect(x, y + 132, w, 6, 3, INK.track);
        if (soc != null) cv.roundRect(x, y + 132, Math.max(6, Math.round(w * Math.min(100, soc) / 100)), 6, 3, INK.blue);
        let rate = null;
        if (c.minutes >= 5 && c.socStartPct != null && soc != null && soc > c.socStartPct) rate = (soc - c.socStartPct) / c.minutes * 60;
        else if (c.powerKw > 0) rate = c.powerKw / 22 * 100;
        const left = rate && soc != null ? Math.max(0, (100 - soc) / rate) : null;
        const hm = (h) => { const m = Math.round(h * 60); return m >= 60 ? Math.floor(m / 60) + ' ' + lc.h + ' ' + (m % 60) + ' ' + lc.min : m + ' ' + lc.min; };
        stat(lc.rate, rate ? '+' + Math.round(rate) + ' %/h' : lc.rateWait, y + 196, rate ? INK.ink : INK.ink3);
        stat(lc.fullIn, left != null ? hm(left) : '--', y + 252);
        const chargePrice = e.chargePower != null ? e.chargePower : e.power;
        const kwh = c.kwhEst, cost = kwh != null && chargePrice != null ? kwh * chargePrice : null;
        stat(lc.added, (kwh != null ? num1(kwh) + ' ' + lc.kwh : '--') + (cost != null ? '   ' + money(cost) + ' ' + lc.mdl : ''), y + 308);
        return;
    }
    // 0.4.23: two blocks, as the driver reads them: since the last start (parked: the last trip) and today -
    // km, litres, kWh and what they cost (-- without prices)
    const t = e.trip, priced = e.petrol != null && e.power != null;
    const costOf = (fuelL, kwh) => (priced ? (fuelL || 0) * e.petrol + (kwh || 0) * e.power : null);
    const block = (title, q, ty) => {
        cv.text(title, x, ty, 20, INK.ink2, { literal: true });
        const c = q ? costOf(q.fuelL, q.kwh) : null;
        valueUnit(cv, x + w, ty + 4, c != null ? money(c) : '--', lc.mdl, 36, INK.ink, 'right');
        let lx = x;
        const part = (s, col) => { cv.text(s, lx, ty + 54, 24, col, { font: 'bold', literal: true }); lx += cv.textWidth(s, 24, { font: 'bold', literal: true }) + 22; };
        part((q && q.km ? Math.round(q.km * 10) / 10 : 0) + ' ' + lc.km, INK.ink);
        part(num1(q ? q.fuelL || 0 : 0) + ' ' + lc.l, INK.amber);
        part(num1(q ? q.kwh || 0 : 0) + ' ' + lc.kwh, INK.blue);
    };
    block(t && t.last ? lc.lastTrip : lc.sinceStart, t, y + 40);
    cv.fillRect(x, y + 136, w, 1, INK.hair);
    block(lc.today, e.day, y + 184);
    cv.fillRect(x, y + 280, w, 1, INK.hair);
    const note = !priced ? lc.noPrices : e.fromPortal ? lc.approxPortal : lc.approx + (e.priceDate ? ', ANRE ' + e.priceDate : '');
    cv.text(clipText(cv, note, w, 18), x, y + 316, 18, INK.ink3, { literal: true });
}

/**
 * Which card the situation asks for: driving -> music; charging or parked -> energy (the session, or what the
 * last trip cost). main.js switches only when the answer changes, so a card the driver picks stays until then.
 */
function autoCardFor(x) {
    if (x.charging) return 'energy';
    // 0.4.23: put in P after a drive -> energy, even with music on (0.4.22 kept music; the driver asked otherwise)
    if (x.parked && !x.moving) return 'energy';
    // stopped without P (traffic) with music playing stays on the music card
    return x.moving || x.playing ? 'media' : 'energy';
}

function clearPage(cv, bg) {
    cv.clear('#000000');
    if (bg && bg !== '#000000' && typeof cv.fillRect === 'function') {
        cv.fillRect(-40, 0, (cv.w || 1600) + 80, (cv.h || 520) + (cv.extra || 0) + 40, bg);
    }
    return cv;
}

function drawStack(cv, L, data, lc) {
    const card = CARDS.indexOf(data.card) >= 0 ? data.card : 'media';
    const isPad = data && data.uiStyle === 'bmw_pad';
    const cardAccent = isPad ? INK.blue : (card === 'media' && INK.focus === INK.blue ? INK.violet : INK.focus);
    const rad = isPad ? 18 : 14;
    cv.roundRect(L.mapX, L.y, L.mapW, L.h, rad, INK.surface);
    if (isPad) {
        cv.strokeRoundRect(L.mapX, L.y, L.mapW, L.h, rad, 1.5, INK.hair);
        drawPadMBar(cv, L.mapX + 20, L.y + 8, 54, 3, data.animPhase || 0);
    } else if (lightLook()) {
        cv.strokeRoundRect(L.mapX, L.y, L.mapW, L.h, rad, 1, INK.hair);
    } else {
        neonRect(cv, L.mapX, L.y, L.mapW, L.h, rad, cardAccent, 0.8);
    }
    cv.clip(L.mapX, L.y, L.mapW, L.h);
    if (card === 'media') drawMediaCard(cv, L, data.media, lc, data.coverPixmap);
    else drawEnergyCard(cv, L, data.energy, lc);
    cv.noclip();
    // pager: every card by name; BMW PAD uses a crisp segmented pill, CarPlay uses an underline
    cv.fillRect(L.mapX + 16, L.pager[0].y, L.mapW - 32, 1, INK.hair);
    for (let i = 0; i < L.pager.length; i++) {
        const z = L.pager[i], on = z.key === 'card:' + card;
        const label = lc[CARD_LABEL[CARDS[i]]];
        if (isPad) {
            if (on) cv.roundRect(z.x + 12, z.y + 8, z.w - 24, z.h - 14, 12, cardAccent);
            cv.text(label, z.x + z.w / 2, z.y + 34, 20, on ? '#FFFFFF' : INK.ink2, { font: on ? 'bold' : 'label', align: 'center', literal: true });
        } else {
            cv.text(label, z.x + z.w / 2, z.y + 34, 20, on ? INK.ink : INK.ink3, { font: on ? 'bold' : 'label', align: 'center', literal: true });
            if (on) {
                const tw = cv.textWidth(label, 20, { font: 'bold', literal: true });
                neonBar(cv, Math.round(z.x + z.w / 2 - tw / 2), z.y + 44, Math.round(tw), 3, 1.5, cardAccent);
            }
        }
    }
}

/* ---------- MY BMW PAD (0.4.44): Neue Klasse architectural panels + smooth vector animations ---------- */

/** BMW M tricolor signature bar (#00A0E3 / #1C69D4 / #E2231A) with optional subtle animated light gleam. */
function drawPadMBar(cv, x, y, w, h, phase) {
    const seg = Math.floor(w / 3);
    cv.fillRect(x, y, seg, h, '#00A0E3');
    cv.fillRect(x + seg, y, seg, h, '#1C69D4');
    cv.fillRect(x + seg * 2, y, w - seg * 2, h, '#E2231A');
    if (typeof phase === 'number' && phase >= 0) {
        const p = phase % 1;
        if (p < 0.35) {
            const gx = x + Math.round((p / 0.35) * (w - 10));
            cv.fillRect(gx, y, 10, h, [255, 255, 255, 170]);
        }
    }
}

/** Smooth 240-deg BMW Neue Klasse open-arc SoC gauge with animated charging pulse ring. */
function drawPadArcGauge(cv, cx, cy, r, soc, charging, phase) {
    const startA = 240, span = 240, endA = startA + span;
    const pct = soc != null ? Math.max(0, Math.min(100, soc)) : 0;
    const inner = r - 10;
    // subtle breathing outer halo while charging
    if (charging && typeof phase === 'number') {
        const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
        cv.arc(cx, cy, r + 2, r + 5, startA, endA, rgba('#22C55E', Math.round(45 + 75 * pulse)));
    }
    // background track (symmetric 240-deg horseshoe open at bottom: 240 deg -> 480 deg)
    cv.arc(cx, cy, inner, r, startA, endA, INK.track);
    // filled value arc
    if (pct > 0) {
        const fillCol = charging ? INK.green : (pct <= 18 ? INK.red : '#00A0E3');
        cv.arc(cx, cy, inner, r, startA, startA + Math.max(8, Math.round(span * pct / 100)), fillCol);
    }
    // center readout
    const txt = soc != null ? String(Math.round(soc)) : '--';
    cv.text(txt, cx, cy + 10, 36, charging ? INK.green : INK.ink, { font: 'bold', align: 'center', literal: true });
    cv.text('% HV', cx, cy + 31, 14, INK.ink2, { font: 'bold', align: 'center', literal: true });
}

/** Sculpted architectural PAD tile with subtle top accent cap. */
function drawPadTileBox(cv, z, accentCol) {
    cv.roundRect(z.x, z.y, z.w, z.h, 16, INK.surface);
    cv.strokeRoundRect(z.x, z.y, z.w, z.h, 16, 1.5, INK.hair);
    if (accentCol) {
        const capW = Math.min(44, Math.round(z.w * 0.24));
        cv.roundRect(z.x + Math.round((z.w - capW) / 2), z.y + 4, capW, 3, 1.5, accentCol);
    }
}

/** My BMW PAD LIVE screen: architectural showroom hero card, 240-deg SoC arc, animated shimmer & 5 sculpted tiles. */
function renderPadLive(cv, W, H, data) {
    const lc = tr(data.lc);
    const phase = typeof data.animPhase === 'number' ? data.animPhase : 0;
    const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
    const reveal = typeof data.padReveal === 'number' ? Math.max(0, Math.min(1, data.padReveal)) : 1;
    clearPage(cv, INK.night);
    drawPageHeader(cv, 0, data.badges, data.lc);
    const L = liveLayout(cv);
    drawStack(cv, L, data, lc);
    liveTargets(cv, L, data);

    const rx = L.rx, rw = L.rw, right = rx + rw;
    const hy = L.heroY, hh = L.heroH;

    // 1. Panoramic BMW PAD Hero Card (left: total range + animated dual bar; right: 240-deg SoC arc + HV stats)
    cv.roundRect(rx, hy, rw, hh, 18, INK.surface);
    cv.strokeRoundRect(rx, hy, rw, hh, 18, 1.5, INK.hair);
    drawPadMBar(cv, rx + 24, hy + 10, 72, 3, phase);

    const rp = rangeParts(data), el = rp.el, total = rp.total, fuelKm = rp.fuelKm;
    const gaugeR = 54, gcx = right - 92, gcy = hy + 96;
    const barW = rw - 248;

    // Top row: mode badge + range heading
    const modeTxt = data.modeLabel || (data.charging ? 'CHARGING' : 'eDRIVE');
    const modeCol = data.charging ? INK.green : (modeTxt.indexOf('HYBRID') >= 0 ? INK.amber : '#00A0E3');
    const modeW = Math.max(100, Math.round(cv.textWidth(modeTxt, 16, { font: 'bold', literal: true }) + 28));
    cv.roundRect(rx + 24, hy + 24, modeW, 26, 13, rgba(modeCol, lightLook() ? 32 : 44));
    cv.circle(rx + 38, hy + 37, 4, modeCol);
    cv.text(modeTxt, rx + 48, hy + 43, 16, modeCol, { font: 'bold', literal: true });
    cv.text(data.charging ? lc.charging : lc.range, rx + 24 + modeW + 14, hy + 43, 18, INK.ink2, { literal: true });

    // Big total range figure
    valueUnit(cv, rx + 24, hy + 114, total != null ? total : '--', lc.km, 68, INK.ink);

    // Animated dual energy bar (electric BMW Blue + animated light shimmer + petrol Amber)
    const by = hy + 132, bh = 14, bx = rx + 24;
    cv.roundRect(bx, by, barW, bh, 7, INK.track);
    const full = fullRange(el, fuelKm, data.full);
    const ew = el ? Math.max(bh, Math.round(barW * Math.min(1, el / full) * reveal)) : 0;
    const fx = bx + (ew ? ew + 4 : 0);
    const fw = fuelKm ? Math.min(bx + barW - fx, Math.max(bh, Math.round(barW * (fuelKm / full) * reveal))) : 0;
    if (fw > 0) cv.roundRect(fx, by, fw, bh, 7, INK.amber);
    if (ew > 0) {
        cv.roundRect(bx, by, Math.min(ew, barW), bh, 7, data.charging ? INK.green : '#00A0E3');
        // smooth kinetic shimmer gliding across electric bar
        if (ew > 28) {
            const sw = 24;
            const sx = bx + Math.round(((phase * 1.4) % 1) * (ew - sw));
            cv.roundRect(sx, by + 2, sw, bh - 4, 5, [255, 255, 255, Math.round(80 + 70 * pulse)]);
        }
    }
    dot(cv, bx + 6, hy + 170, data.charging ? INK.green : '#00A0E3');
    cv.text((el != null ? el : '--') + ' ' + lc.km + ' ' + lc.electric, bx + 18, hy + 176, 18, INK.ink, { literal: true });
    const fl = (fuelKm != null ? fuelKm : '--') + ' ' + lc.km + ' ' + lc.petrol;
    const flw = cv.textWidth(fl, 18, { literal: true });
    cv.text(fl, bx + barW, hy + 176, 18, INK.ink, { align: 'right', literal: true });
    dot(cv, bx + barW - flw - 14, hy + 170, INK.amber);

    // Right: 240-deg SoC Arc Gauge + HV voltage/temp
    cv.fillRect(gcx - gaugeR - 28, hy + 24, 1, hh - 48, INK.hair);
    drawPadArcGauge(cv, gcx, gcy, gaugeR, data.soc != null ? Math.round(data.soc * reveal) : null, !!data.charging, phase);
    const hvBits = [];
    if (data.hvV != null) hvBits.push(data.hvV + ' V');
    if (data.hvTemp != null) hvBits.push(data.hvTemp + ' °C');
    if (hvBits.length) cv.text(hvBits.join('  '), gcx, hy + hh - 16, 16, INK.ink2, { align: 'center', literal: true });

    // 2. Architectural Status Pill Banner
    const sy = L.statusY + 8, sh = L.statusH - 12;
    const sCol = data.carWarn ? INK.red : (data.charging ? INK.green : INK.blue);
    cv.roundRect(rx, sy, rw, sh, 14, INK.surface);
    cv.strokeRoundRect(rx, sy, rw, sh, 14, 1.5, data.carWarn ? rgba(INK.red, 160) : INK.hair);
    cv.roundRect(rx + 6, sy + 10, 4, sh - 20, 2, sCol);
    // breathing live status indicator dot
    cv.circle(rx + 28, sy + Math.round(sh / 2), 8, rgba(sCol, Math.round(40 + 55 * pulse)));
    cv.circle(rx + 28, sy + Math.round(sh / 2), 4.5, sCol);
    cv.text(data.carStatus || '', rx + 46, sy + Math.round(sh / 2) + 8, 22, data.carWarn ? INK.red : INK.ink, { font: data.carWarn ? 'bold' : 'label', literal: true });

    // 3. Five Sculpted Architectural Telemetry Tiles
    const tile = {};
    L.zones.forEach((z) => { tile[z.key] = z; });
    const mid = (z) => z.x + Math.round(z.w / 2);
    const lbl = (z, s, col) => cv.text(s, mid(z), z.y + 30, 18, col || INK.ink2, { align: 'center', literal: true });
    const sub = (z, s, col) => cv.text(clipText(cv, s, z.w - 16, 18), mid(z), z.y + z.h - 14, 18, col || INK.ink2, { align: 'center', literal: true });

    // trip tile
    let z = tile.trip;
    drawPadTileBox(cv, z, '#00A0E3');
    lbl(z, data.showLastTrip ? lc.lastTrip : lc.trip);
    valueUnit(cv, mid(z), z.y + 92, data.tripKm != null ? data.tripKm : 0, lc.km, 42, INK.ink, 'center');
    const tripSub = [];
    if (data.tripMins != null) tripSub.push(data.tripMins + ' ' + lc.min);
    if (data.tripElPct != null) tripSub.push(data.tripElPct + '% ' + lc.electricPct);
    sub(z, tripSub.join(', '));

    // tyres tile (with subtle PAD platform ring behind top-down X5)
    z = tile.tyres;
    const tp = data.tpms || {};
    const psi = !!data.tpmsPsi;
    drawPadTileBox(cv, z, data.tpmsAlert ? INK.red : INK.green);
    lbl(z, lc.tyres + ' (' + (psi ? lc.psi : lc.bar) + ')');
    const fmt = (v) => (v != null ? (psi ? String(Math.round(Number(v) * 14.5038)) : Number(v).toFixed(1)) : '--');
    const bad = (w) => !!(data.tpmsAlert && (!data.tpmsWheel || data.tpmsWheel === w));
    const tcol = (w) => (bad(w) ? INK.red : INK.ink);
    const wcol = (w) => (bad(w) ? INK.red : tp[w] != null ? INK.green : INK.ink3);
    const ccx = mid(z), ccy = z.y + 96, carH = Math.min(100, z.h - 66);
    cv.arc(ccx, ccy, Math.round(carH * 0.44), Math.round(carH * 0.46), 0, 360, rgba(data.tpmsAlert ? INK.red : '#00A0E3', 60));
    drawCarTop(cv, ccx, ccy, carH, data.tpmsAlert ? INK.red : '#00A0E3', wcol);
    const off = Math.round(carH * 0.36) + 11, fy = ccy - Math.round(carH * 0.25), ry = ccy + Math.round(carH * 0.35);
    cv.text(fmt(tp.fl), ccx - off, fy, 22, tcol('fl'), { font: 'bold', align: 'right', literal: true });
    cv.text(fmt(tp.fr), ccx + off, fy, 22, tcol('fr'), { font: 'bold', literal: true });
    cv.text(fmt(tp.rl), ccx - off, ry, 22, tcol('rl'), { font: 'bold', align: 'right', literal: true });
    cv.text(fmt(tp.rr), ccx + off, ry, 22, tcol('rr'), { font: 'bold', literal: true });

    // road limit tile
    z = tile.limit;
    drawPadTileBox(cv, z, data.radarActive ? INK.red : INK.ink3);
    lbl(z, lc.limit);
    if (data.roadLimit) {
        cv.circle(mid(z), z.y + 86, 42, rgba(INK.red, data.radarActive ? Math.round(40 + 55 * pulse) : 34));
        drawLimitSign(cv, mid(z), z.y + 86, 35, data.roadLimit);
    } else {
        cv.text(lc.noLimit, mid(z), z.y + 92, 18, INK.ink3, { align: 'center', literal: true });
    }
    if (data.radarActive && data.radarDist != null) sub(z, lc.cameraAt + ' ' + Math.round(data.radarDist) + ' m', INK.red);
    else sub(z, (data.camCount || 0) + ' ' + lc.camerasLoaded);

    // engine & 12V tile
    z = tile.engine;
    const low12 = data.b12 != null && data.b12 < 50;
    drawPadTileBox(cv, z, low12 ? INK.red : (data.b58Cold ? INK.amber : INK.blue));
    lbl(z, lc.engine);
    const cool = !!data.engineCoolant;
    valueUnit(cv, mid(z), z.y + 92, (cool ? data.coolantC : data.oilC) != null ? (cool ? data.coolantC : data.oilC) : '--', '°C ' + (cool ? lc.coolant : lc.oil), 40, data.b58Cold ? INK.amber : INK.ink, 'center');
    sub(z, '12 ' + lc.volt + ': ' + (data.b12 != null ? data.b12 + '%' : '--') + (data.b58Cold ? ', ' + lc.cold : ''), low12 ? INK.red : INK.ink2);

    // portal tile
    z = tile.portal;
    const pc = data.sendingOff ? INK.ink3 : (data.netOffline ? INK.red : data.portalOk ? INK.green : INK.amber);
    drawPadTileBox(cv, z, pc);
    lbl(z, lc.portal);
    if (data.sendingOff) {
        cv.text(lc.notSending, mid(z), z.y + 92, 18, INK.ink2, { font: 'bold', align: 'center', literal: true });
    } else {
        const ago = String(data.portalAgo || '--');
        const aw = cv.textWidth(ago, 34, { font: 'bold', literal: true });
        const px0 = Math.round(mid(z) - (aw + 26) / 2);
        cv.circle(px0 + 7, z.y + 80, 8, rgba(pc, Math.round(40 + 50 * pulse)));
        dot(cv, px0 + 7, z.y + 80, pc);
        cv.text(ago, px0 + 26, z.y + 92, 34, INK.ink, { font: 'bold', literal: true });
    }
    sub(z, (data.netLabel ? data.netLabel + ' - ' : '') + (data.queue || 0) + ' ' + lc.queued, data.netOffline ? INK.red : INK.ink2);
}

/* ---------- LIVE ---------- */

/**
 * 0.4.19: the LIVE page's zones as kit targets (cv.target), so the iDrive controller (knob, press, touchpad) goes
 * through them and a tap runs them, like any kit button: media controls, the card pager, hero, status, tiles.
 * data.onPress(key) gets the same keys liveHit gives. Without cv.target (tests, old kits) taps still use liveHit.
 */
function liveTargets(cv, L, data) {
    if (!cv || typeof cv.target !== 'function' || typeof data.onPress !== 'function') return;
    const add = (z, r) => cv.target(z.x, z.y, z.w, z.h, () => data.onPress(z.key), z.key, r);
    const card = CARDS.indexOf(data.card) >= 0 ? data.card : 'media';
    if (card === 'media' && data.media && data.media.canControl) L.controls.forEach((z) => add(z, 30));
    L.pager.forEach((z) => add(z, 10));
    L.zones.forEach((z) => add(z, 12));
}

/**
 * 0.4.22: km with a full battery + a full tank: data.full = { el, petrol } learned from the car's recent consumption
 * (range_learn.js); without it 60 km + 657 km (69 L at 10.5 L/100). Never shorter than what is left now.
 */
/** Electric / total / petrol km of the hero. 0.4.23: the car sends 4093 (no value) for the electric range at times:
 * the petrol part is then the whole range, not '--' (no amber bar on the car). */
function rangeParts(data) {
    const el = data.rangeEl != null ? Math.max(0, data.rangeEl) : null;
    const total = data.range != null ? Math.max(data.range, el || 0) : (el != null ? el : null);
    return { el: el, total: total, fuelKm: total != null ? Math.max(0, total - (el || 0)) : null };
}

function fullRange(elKm, fuelKm, full) {
    const f = full && full.el > 0 && full.petrol > 0 ? full : { el: 60, petrol: 657 };
    return Math.max(f.el + f.petrol, (elKm || 0) + (fuelKm || 0));
}

function renderSplitLive(cv, W, H, data) {
    if (data && data.uiStyle === 'bmw_pad') return renderPadLive(cv, W, H, data);
    const lc = tr(data.lc);
    clearPage(cv, INK.night);
    drawPageHeader(cv, 0, data.badges, data.lc);
    const L = liveLayout(cv);
    drawStack(cv, L, data, lc);
    liveTargets(cv, L, data);

    const rx = L.rx, rw = L.rw, right = rx + rw;

    // Hero: total range and the energy bar (electric | petrol, to scale)
    const rp = rangeParts(data), el = rp.el, total = rp.total, fuelKm = rp.fuelKm;
    const hy = L.heroY;
    cv.text(data.charging ? lc.charging : lc.range, rx, hy + 34, 20, data.charging ? INK.blue : INK.ink2, { literal: true });
    valueUnit(cv, rx, hy + 112, total != null ? total : '--', lc.km, 82, INK.ink);

    cv.text(lc.battery, right, hy + 34, 20, INK.ink2, { align: 'right', literal: true });
    valueUnit(cv, right, hy + 96, data.soc != null ? data.soc : '--', '%', 56, data.charging ? INK.blue : INK.ink, 'right');
    const hvBits = [];
    if (data.hvV != null) hvBits.push(data.hvV + ' V');
    if (data.hvTemp != null) hvBits.push(data.hvTemp + ' °C');
    if (hvBits.length) cv.text(hvBits.join(',  '), right, hy + 124, 20, INK.ink2, { align: 'right', literal: true });

    // 0.4.22: the whole bar = the range with a full battery and a full tank; electric (blue) then petrol (amber)
    // shrink as they are used, the rest of the bar stays an empty track at the end
    const by = hy + 142, bh = 16;
    cv.roundRect(rx, by, rw, bh, 8, INK.track);
    const full = fullRange(el, fuelKm, data.full);
    const ew = el ? Math.max(bh, Math.round(rw * Math.min(1, el / full))) : 0;
    const fx = rx + (ew ? ew + 3 : 0);
    const fw = fuelKm ? Math.min(rx + rw - fx, Math.max(bh, Math.round(rw * fuelKm / full))) : 0;
    if (fw > 0) neonBar(cv, fx, by, fw, bh, 8, INK.amber);
    if (ew) neonBar(cv, rx, by, Math.min(ew, rw), bh, 8, INK.blue);
    dot(cv, rx + 6, hy + 184, INK.blue);
    cv.text((el != null ? el : '--') + ' ' + lc.km + ' ' + lc.electric, rx + 20, hy + 190, 20, INK.ink, { literal: true });
    const fl = (fuelKm != null ? fuelKm : '--') + ' ' + lc.km + ' ' + lc.petrol;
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

    // Tiles: label, one figure, one line of context, each centred in its column; hairlines between them.
    const tile = {};
    L.zones.forEach((z) => { tile[z.key] = z; });
    const mid = (z) => z.x + Math.round(z.w / 2);
    const lbl = (z, s, col) => cv.text(s, mid(z), z.y + 28, 20, col || INK.ink2, { align: 'center', literal: true });
    const sub = (z, s, col) => cv.text(clipText(cv, s, z.w, 20), mid(z), z.y + z.h - 14, 20, col || INK.ink2, { align: 'center', literal: true });
    ['tyres', 'limit', 'engine', 'portal'].forEach((k) => {
        const z = tile[k], gx = z.x - Math.round(L.gap / 2);
        cv.fillRect(gx, z.y + 10, 1, z.h - 20, INK.hair);   // 0.4.22: CarPlay hairline
    });

    // trip
    let z = tile.trip;
    lbl(z, data.showLastTrip ? lc.lastTrip : lc.trip);
    valueUnit(cv, mid(z), z.y + 92, data.tripKm != null ? data.tripKm : 0, lc.km, 44, INK.ink, 'center');
    const tripSub = [];
    if (data.tripMins != null) tripSub.push(data.tripMins + ' ' + lc.min);
    if (data.tripElPct != null) tripSub.push(data.tripElPct + '% ' + lc.electricPct);
    sub(z, tripSub.join(',  '));

    // tyres: the car seen from above (shapes), pressures beside its wheels, wheels green / red
    z = tile.tyres;
    const tp = data.tpms || {};
    const psi = !!data.tpmsPsi;
    lbl(z, lc.tyres + ' (' + (psi ? lc.psi : lc.bar) + ')');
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
    const cool = !!data.engineCoolant;   // 0.4.23: a tap shows the coolant instead of the oil
    valueUnit(cv, mid(z), z.y + 92, (cool ? data.coolantC : data.oilC) != null ? (cool ? data.coolantC : data.oilC) : '--', '°C ' + (cool ? lc.coolant : lc.oil), 44, data.b58Cold ? INK.amber : INK.ink, 'center');
    const low12 = data.b12 != null && data.b12 < 50;
    sub(z, '12 ' + lc.volt + ': ' + (data.b12 != null ? data.b12 + '%' : '--') + (data.b58Cold ? ',  ' + lc.cold : ''), low12 ? INK.red : INK.ink2);

    // portal: a status light and how long ago it last took a state
    z = tile.portal;
    lbl(z, lc.portal);
    if (data.sendingOff) {
        cv.text(lc.notSending, mid(z), z.y + 92, 20, INK.ink2, { font: 'bold', align: 'center', literal: true });
    } else {
        const pc = data.netOffline ? INK.red : data.portalOk ? INK.green : INK.amber;
        const ago = String(data.portalAgo || '--');
        const aw = cv.textWidth(ago, 36, { font: 'bold', literal: true });
        const px0 = Math.round(mid(z) - (aw + 26) / 2);
        dot(cv, px0 + 7, z.y + 80, pc);
        cv.text(ago, px0 + 26, z.y + 92, 36, INK.ink, { font: 'bold', literal: true });
    }
    // 0.4.18: the network the unit is on (mgu-uplink), red when offline
    sub(z, (data.netLabel ? data.netLabel + ' · ' : '') + (data.queue || 0) + ' ' + lc.queued, data.netOffline ? INK.red : INK.ink2);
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
    const isPad = data && data.uiStyle === 'bmw_pad';
    clearPage(cv, INK.night);
    drawPageHeader(cv, 1, data.badges, data.lc);
    const y = pageTop(), bot = pageBottom(cv);
    const lx = 32, sideX = 1060, sideW = W - sideX - 32;
    if (isPad) {
        cv.roundRect(lx - 8, y + 4, sideX - lx - 28, bot - y - 14, 18, INK.surface);
        cv.strokeRoundRect(lx - 8, y + 4, sideX - lx - 28, bot - y - 14, 18, 1.5, INK.hair);
        drawPadMBar(cv, lx + 14, y + 14, 66, 3, data.animPhase || 0);
        cv.roundRect(sideX - 16, y + 4, sideW + 28, bot - y - 14, 18, INK.surface);
        cv.strokeRoundRect(sideX - 16, y + 4, sideW + 28, bot - y - 14, 18, 1.5, INK.hair);
    } else {
        cv.fillRect(sideX - 36, y + 8, 1, bot - y - 24, INK.hair);
    }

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
    coverFill: coverFill,
    fullRange: fullRange,
    rangeParts: rangeParts,
    word: (lang, key) => { const t = tr(lang); return t && t[key] ? t[key] : ''; },
    SPLIT: SPLIT,
    TABS: TABS,
    tabsFor: tabsFor,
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
    clearPage: clearPage,
    refreshPalette: refreshPalette,
    renderSplitLive: renderSplitLive,
    renderPadLive: renderPadLive,
    renderSplitRadar: renderSplitRadar,
    drawPadMBar: drawPadMBar,
    drawPadArcGauge: drawPadArcGauge,
};
