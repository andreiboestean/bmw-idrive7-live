'use strict';
/**
 * Settings hub (X5 Sim): every app.json setting on one sheet, by topic.
 *
 *   left   the topics (Switches, Radar, Radar warnings, Engine and tyres, Position, Portal, General)
 *   right  the chosen topic: one row per setting, every value visible as a button; the lit one is
 *          the current value, a tap on another sets it. Nothing is hidden behind "tap to cycle".
 *
 * iDrive controller, as in the car's own menus: turn = next topic (it opens), press = go into its rows;
 * there turn = next row (Close is after the last), press = next value; BACK = back to the topics, and
 * from the topics BACK closes. Opened from the Radar tab, it starts on Radar.
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
let SPEC = null;
try { SPEC = require('./kit/app-spec.json'); } catch (e) {
    try { SPEC = require('./app.json'); } catch (e2) { SPEC = { settings: [] }; }
}

const INK = {
    bg: '#000000', surface: '#0E1117', raised: '#1A1F27', ink: '#EEF1F4', ink2: '#8C96A3', ink3: '#5B6470',
    hair: [255, 255, 255, 22], focus: '#2E7BFF', red: '#FF4D4F',
};

/* One grid for every topic (0.4.6): row height, button height, gap, the value block's width, type sizes. */
const BTN_GAP = 10, SEG_W = 760, BTN_MIN = 20;
/**
 * The sheet fills the screen: on the unit it reaches down to the bottom (r.extra px below the 520 page),
 * so rows, buttons and type grow with the height there is; the smallest case (extra 0) keeps 60 px buttons.
 */
function sizes(r) {
    const bottom = 508 + ((r && r.extra) || 0), most = Math.max.apply(null, SECTIONS.map((q) => (q.door ? 1 : q.keys.length)));
    const y0 = TOP + 92, rowH = Math.floor((bottom - y0 - 8) / most);
    const bh = Math.min(80, rowH - 16, Math.max(60, Math.round(rowH * 0.66)));
    const big = bh >= 70;
    return { bottom, y0, rowH, bh, big, btn: big ? 26 : 24, label: big ? 28 : 26, rail: big ? 28 : 26 };
}
const TOP = 28;
/** The button type size: the grid's size, smaller only when a label would not fit (tests keep that from happening). */
function fitSize(r, label, w) {
    let size = sizes(r).btn;
    while (size > BTN_MIN && r.textWidth(label, size, { font: 'bold', literal: true }) > w) size--;
    return size;
}
function clip(r, str, w, size) {
    let t = String(str || '');
    if (r.textWidth(t, size, { literal: true }) <= w) return t;
    while (t.length > 1 && r.textWidth(t + '...', size, { literal: true }) > w) t = t.slice(0, -1);
    return t + '...';
}

const SECTIONS = [
    { id: 'master', keys: ['appPower', 'hudAll', 'kombiAll'] },
    { id: 'radar', keys: ['radarService', 'hud', 'cluster', 'mobile', 'redlight'] },
    { id: 'warn', keys: ['warnDist', 'overspeed', 'onlyOverspeed', 'mdLimits', 'sound'] },
    { id: 'engine', keys: ['hudB58', 'hudTpms', 'clusterAlertPos'] },
    { id: 'pos', keys: [], door: 'pos' },
    { id: 'portal', keys: ['sending', 'location', 'interval', 'parkAfter'] },
    { id: 'general', keys: ['lang', 'theme', 'autoCard'] },
];

/* The kit fonts have no Romanian diacritics: Romanian is written without them, as elsewhere in the app. */
const TXT = {
    ro: {
        title: 'Setari', close: 'Inchide',
        sec: { master: 'Comutatoare', radar: 'Radar', warn: 'Avertizare radar', engine: 'Motor si anvelope', pos: 'Pozitie pe ecrane', portal: 'Portal', general: 'General' },
        hint: { master: 'Opresc tot dintr-o atingere', pos: 'Muta notificarile pe HUD si pe bord', portal: 'Ce trimite masina spre portal' },
        posOpen: 'Ajusteaza pozitia', posRow: 'Notificarile pe HUD si bord',
        key: {
            appPower: 'Aplicatia', hudAll: 'Toate notificarile pe HUD', kombiAll: 'Toate notificarile pe bord',
            radarService: 'Alerte radar', hud: 'Radar pe HUD', cluster: 'Radar pe bord', mobile: 'Radare mobile',
            redlight: 'Semafor / linie de stop', onlyOverspeed: 'Arata radarul',
            warnDist: 'Distanta de avertizare', overspeed: 'Rosu peste limita cu', mdLimits: 'Limita drumului permanenta', sound: 'Sunet BMW',
            hudB58: 'Motor B58 rece', hudTpms: 'Anvelope si baterie 12 V', clusterAlertPos: 'Aceste alerte pe bord',
            sending: 'Trimite spre portal', location: 'Trimite locatia', interval: 'In mers, trimite la', parkAfter: 'Parcat dupa',
            lang: 'Limba', theme: 'Culori', autoCard: 'Cardul din Live se schimba singur',
        },
        val: {
            mdOn: 'HUD + bord', on: 'Pornit', off: 'Oprit', auto: 'Auto', hud_only: 'Doar HUD', moving: 'In mers', park: 'Doar parcat',
            all: 'Mereu', overspeed: 'Peste limita', center_low: 'Jos, centru', always: 'Mereu', onlyOver: 'Doar peste limita',
            ro: 'Romana', ru: 'Русский', en: 'English',
        },
    },
    ru: {
        title: 'Настройки', close: 'Закрыть',
        sec: { master: 'Выключатели', radar: 'Радар', warn: 'Предупреждения', engine: 'Мотор и шины', pos: 'Положение', portal: 'Портал', general: 'Общие' },
        hint: { master: 'Выключают всё одним касанием', pos: 'Где показывать уведомления', portal: 'Что машина отправляет на портал' },
        posOpen: 'Настроить положение', posRow: 'Уведомления на HUD и приборах',
        key: {
            appPower: 'Приложение', hudAll: 'Все уведомления на HUD', kombiAll: 'Все уведомления на приборах',
            radarService: 'Радар', hud: 'Радар на HUD', cluster: 'Радар на приборах', mobile: 'Мобильные радары',
            redlight: 'Светофор / стоп-линия', onlyOverspeed: 'Показывать радар',
            warnDist: 'Дистанция предупреждения', overspeed: 'Красный при превышении на', mdLimits: 'Постоянное ограничение', sound: 'Звук BMW',
            hudB58: 'Холодный мотор B58', hudTpms: 'Шины и АКБ 12 В', clusterAlertPos: 'Эти уведомления на приборах',
            sending: 'Отправка на портал', location: 'Отправлять место', interval: 'В движении каждые', parkAfter: 'Парковка через',
            lang: 'Язык', theme: 'Цвета', autoCard: 'Карточка Live меняется сама',
        },
        val: {
            mdOn: 'HUD + приборы', on: 'Вкл', off: 'Выкл', auto: 'Авто', hud_only: 'Только HUD', moving: 'В движении', park: 'На парковке',
            all: 'Всегда', overspeed: 'При превышении', center_low: 'Внизу, центр', always: 'Всегда', onlyOver: 'При превышении',
            ro: 'Romana', ru: 'Русский', en: 'English',
        },
    },
    en: {
        title: 'Settings', close: 'Close',
        sec: { master: 'Switches', radar: 'Radar', warn: 'Radar warnings', engine: 'Engine and tyres', pos: 'Position', portal: 'Portal', general: 'General' },
        hint: { master: 'Turn everything off with one tap', pos: 'Where the notifications sit on HUD and cluster', portal: 'What the car sends to the portal' },
        posOpen: 'Adjust position', posRow: 'Notifications on HUD and cluster',
        key: {},
        val: { auto: 'Auto', mdOn: 'HUD + cluster', hud_only: 'HUD only', moving: 'When moving', always: 'Always', onlyOver: 'Only when speeding', center_low: 'Bottom centre', park: 'Parked only', ro: 'Romana', ru: 'Русский', en: 'English' },
    },
};

function item(key) {
    const list = (SPEC && SPEC.settings) || [];
    for (let i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
}

function rawOptions(it) {
    if (it.type === 'choice') return it.options.map((o) => ({ v: o[0], label: o[1] }));
    if (it.type === 'number') return (it.steps || []).map((n) => ({ v: n, label: String(n) }));
    if (it.type === 'bool') return [{ v: true, label: 'On' }, { v: false, label: 'Off' }];
    return [];
}

/** The options of a setting with short labels in the driver's language (what the buttons say). */
function optionsOf(it, lc) {
    const T = TXT[lc] || TXT.en;
    return rawOptions(it).map((o) => {
        let label = o.label;
        if (it.type === 'number') label = o.v + (it.unit ? ' ' + it.unit : '');
        else if (it.key === 'warnDist' && o.v !== 'auto') label = o.v + ' m';
        else if (it.key === 'onlyOverspeed') label = o.v === 'on' ? (T.val.onlyOver || 'Only when speeding') : (T.val.always || 'Always');
        else if (it.key === 'theme') label = o.label;
        else if (it.key === 'mdLimits' && o.v === 'on' && T.val.mdOn) label = T.val.mdOn;
        else if (T.val[o.v]) label = T.val[o.v];
        return { v: o.v, label: label };
    });
}

function current(settings, it) {
    const v = settings.get(it.key);
    return v === undefined || v === null ? it.default : v;
}

function stepValue(settings, it) {
    const opts = rawOptions(it);
    if (!opts.length) return;
    const cur = String(current(settings, it));
    let i = 0;
    for (let k = 0; k < opts.length; k++) if (String(opts[k].v) === cur) i = k;
    settings.set(it.key, opts[(i + 1) % opts.length].v);
}

/**
 * opts: { settings, lang: () => 'ro'|'ru'|'en', start: section id, openPos: () => void, onClose }
 */
function createSettingsHub(opts) {
    const lcOf = () => (opts.lang ? opts.lang() : 'ro');
    const sections = SECTIONS.map((s) => ({ id: s.id, door: s.door, keys: s.keys.filter((k) => item(k)) }))
        .filter((s) => s.door || s.keys.length);
    let sel = 0;
    for (let i = 0; i < sections.length; i++) if (sections[i].id === opts.start) sel = i;

    /* controller: in the topics (inRows false) or in the open topic's rows, where index rowCount() is Close */
    let inRows = false, row = 0;
    const rowCount = () => (sections[sel].door ? 1 : sections[sel].keys.length);
    const runRow = (i) => {
        const s = sections[sel];
        if (s.door) { if (opts.openPos) opts.openPos(); return null; }
        stepValue(opts.settings, item(s.keys[i]));
        return null;
    };

    return {
        title: (TXT[lcOf()] || TXT.en).title,
        controller: false,
        onClose: opts.onClose,
        section() { return sections[sel].id; },
        /** Width of a row's label as drawn (tests check the value buttons never cover it). */
        labelWidth(r, key) { const T = TXT[lcOf()] || TXT.en, it = item(key); return Math.round(r.textWidth((T.key && T.key[it.key]) || it.label, sizes(r).label, { literal: true })); },
        /** The type size a value button gets (tests: every label fits at full size). */
        buttonSize(r, label, n) { return fitSize(r, label, Math.floor((SEG_W - BTN_GAP * (n - 1)) / n) - 24); },
        draw(r) {
            const lc = lcOf();
            const T = TXT[lc] || TXT.en;
            const fz = (i) => this.controller && (i < sections.length ? !inRows && i === sel : inRows && i - sections.length === row);
            const fClose = this.controller && inRows && row === rowCount();
            const Z = sizes(r), bottom = Z.bottom;
            r.clear(INK.bg);
            const touch = [];

            // topics rail
            const railX = 24, railW = 340, top = TOP;
            r.text(T.title, railX + 16, top + 34, 32, INK.ink, { font: 'bold', literal: true });
            const itemH = Math.floor((bottom - top - 72) / sections.length);
            for (let i = 0; i < sections.length; i++) {
                const y = top + 64 + i * itemH, on = i === sel;
                if (on) r.roundRect(railX, y + 4, railW, itemH - 8, 10, INK.raised);
                if (on) r.roundRect(railX, y + 14, 4, itemH - 28, 2, INK.ink);
                if (fz(i)) r.strokeRoundRect(railX, y + 4, railW, itemH - 8, 10, 2, INK.focus);
                r.text(T.sec[sections[i].id], railX + 20, y + Math.round(itemH / 2) + Math.round(Z.rail * 0.36), Z.rail, on ? INK.ink : INK.ink2, { font: on ? 'bold' : 'label', literal: true });
                const idx = i;
                touch.push({ x: railX, y: y, w: railW, h: itemH, act: () => { sel = idx; inRows = false; row = 0; return null; } });
            }

            // the open topic
            const px = railX + railW + 40, pw = 1600 - 40 - px;
            const s = sections[sel];
            r.text(T.sec[s.id], px, top + 34, 32, INK.ink, { font: 'bold', literal: true });
            if (T.hint[s.id]) r.text(T.hint[s.id], px, top + 66, 20, INK.ink2, { literal: true });
            const y0 = Z.y0; // the same start on every topic, with or without a hint line

            // Every topic uses the same grid: one row height for all, and the values of a setting split one
            // fixed-width block equally, so every row ends in the same place and the buttons stay proportional.
            const rowH = Z.rowH, bh = Z.bh, segX = px + pw - SEG_W, labelW = segX - px - 24;
            const button = (bx, mid, bw, label, on, f) => {
                r.roundRect(bx, mid - bh / 2, bw, bh, 14, on ? INK.ink : INK.surface);
                if (f) r.strokeRoundRect(bx, mid - bh / 2, bw, bh, 14, 2, INK.focus);
                const size = fitSize(r, label, bw - 24);
                r.text(label, bx + bw / 2, mid + Math.round(size * 0.36), size, on ? INK.bg : INK.ink2, { font: 'bold', align: 'center', literal: true });
            };
            const rowLabel = (label, mid) => r.text(clip(r, label, labelW, Z.label), px, mid + Math.round(Z.label * 0.36), Z.label, INK.ink, { literal: true });
            if (s.door) {
                const mid = y0 + Math.round(rowH / 2), f = fz(sections.length);
                rowLabel(T.posRow, mid);
                button(segX, mid, SEG_W, T.posOpen + '  >', false, f);
                touch.push({ x: segX - BTN_GAP / 2, y: mid - bh / 2 - 6, w: SEG_W + BTN_GAP, h: bh + 12, act: () => runRow(0) });
            } else {
                for (let i = 0; i < s.keys.length; i++) {
                    const it = item(s.keys[i]);
                    const y = y0 + i * rowH, mid = y + Math.round(rowH / 2);
                    const f = fz(sections.length + i);
                    if (f) r.roundRect(px - 12, y + 4, pw + 24, rowH - 8, 10, [46, 123, 255, 28]);
                    rowLabel((T.key && T.key[it.key]) || it.label, mid);
                    const list = optionsOf(it, lc), cur = String(current(opts.settings, it));
                    const bw = Math.floor((SEG_W - BTN_GAP * (list.length - 1)) / list.length);
                    for (let k = 0; k < list.length; k++) {
                        const bx = segX + k * (bw + BTN_GAP);
                        button(bx, mid, bw, list[k].label, String(list[k].v) === cur, false);
                        const key = it.key, v = list[k].v;
                        touch.push({ x: bx - BTN_GAP / 2, y: mid - bh / 2 - 6, w: bw + BTN_GAP, h: bh + 12, act: () => { opts.settings.set(key, v); return null; } });
                    }
                    if (i < s.keys.length - 1) r.fillRect(px, y + rowH - 1, pw, 1, INK.hair);
                }
            }

            // Close: top right, the same place on every sheet of the app
            const cw = 200, ch = 60, cx = 1600 - 40 - cw, cy = top;
            r.roundRect(cx, cy, cw, ch, 10, INK.raised);
            if (fClose) r.strokeRoundRect(cx, cy, cw, ch, 10, 2, INK.focus);
            r.text(T.close, cx + cw / 2, cy + 39, 26, INK.ink, { font: 'bold', align: 'center', literal: true });
            touch.push({ x: cx, y: cy, w: cw, h: ch, act: () => 'close' });
            return touch;
        },
        move(d) {
            this.controller = true;
            if (!inRows) { sel = (sel + d + sections.length) % sections.length; return; }
            const n = rowCount() + 1;
            row = (row + d + n) % n;
        },
        press() {
            this.controller = true;
            if (!inRows) { inRows = true; row = 0; return null; }
            if (row === rowCount()) return 'close';
            return runRow(row);
        },
        back() {
            if (this.controller && inRows) { inRows = false; return null; }
            return 'close';
        },
    };
}

module.exports = { createSettingsHub, SECTIONS, optionsOf, item };
