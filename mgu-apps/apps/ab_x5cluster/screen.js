'use strict';
const RR = require('./cluster_renderer');
const BC = RR.BC_PAGES, nextBc = RR.nextBc;
/**
 * screen.js - KombiCluster's page on the centre display (Node.js v8 strict). Three pages, one job each:
 *   home     : what the cluster shows (three choices) + a preview
 *   settings : the rarely used switches and the logs
 *   adjust   : move what is on the cluster now, one "- value +" row per direction
 * drawPage() only draws and calls zone(x, y, w, h, key, act); main.js owns the state.
 */
const W = 1600, H = 520;

const UI_STR = {
    ro: {
        on: 'Pornit', off: 'Oprit', back: 'Inapoi', settings: 'Alte setari', adjust: 'Potriveste pozitiile',
        mode: 'Imaginea pe bord', mOff: 'Oprita', mPark: 'Doar in P', mDrive: 'Mereu',
        right: 'In dreapta', wVit: 'Motor / roti', wMed: 'Muzica', wNone: 'Nimic',
        dials: 'Cadrane', dOem: 'BMW', dCustom: 'Copie BMW',
        sActive: 'Se vede pe bord', sOff: 'Oprita', sPark: 'Asteapta: treci in P', sNoRend: 'Asteapta: bordul nu raspunde', sNoSpd: 'Asteapta viteza de la masina', sRetry: 'Reincearca...',
        center: 'In mijloc', cBmw: 'Asistenta BMW', map: 'Harta', alerts: 'Viraje si alerte', mask: 'Margini line la harta', speed: 'Viteza cu cifre', sAuto: 'Auto', always: 'Mereu',
        theme: 'Culori', bottom: 'Bara de jos', bTheme: 'Desenata', autoLogs: 'Loguri permanente',
        sendLogs: 'Trimite logurile acum', sending: 'Se trimit...', logsOk: 'Loguri trimise', logsErr: 'Netrimise', noLive: 'porneste BMW Live',
        pick: 'Ce muti?', step: 'Pas', fine: 'Mic', coarse: 'Mare', rstEl: 'Reseteaza', rstAll: 'Reseteaza tot',
        hint: 'Se vede imediat pe bord.', hintOff: 'Porneste imaginea ca sa vezi mutarea pe bord.',
        tMap: 'Harta', tSpeed: 'Viteza', tRight: 'Panou dreapta', tDials: 'Cadrane', tTurn: 'Viraj', tAlert: 'Alerte', tBot: 'Bara de jos',
        aLR: 'Stanga / dreapta', aUD: 'Sus / jos', aSize: 'Marime', aWidth: 'Latime', aIn: 'Spre centru', aSide: 'Margini laterale', aTop: 'Marginea de sus', aBot: 'Marginea de jos', aSoft: 'Margine lina',
    },
    ru: {
        on: 'Вкл', off: 'Выкл', back: 'Назад', settings: 'Другие настройки', adjust: 'Подвинуть элементы',
        mode: 'Картинка на приборке', mOff: 'Выкл', mPark: 'Только в P', mDrive: 'Всегда',
        right: 'Справа', wVit: 'Мотор / шины', wMed: 'Музыка', wNone: 'Ничего',
        dials: 'Шкалы', dOem: 'BMW', dCustom: 'Копия BMW',
        sActive: 'Видно на приборке', sOff: 'Выключено', sPark: 'Ждёт: включите P', sNoRend: 'Ждёт: приборка не отвечает', sNoSpd: 'Ждёт скорость от машины', sRetry: 'Повтор...',
        center: 'В центре', cBmw: 'Ассистент BMW', map: 'Карта', alerts: 'Повороты и предупреждения', mask: 'Мягкие края карты', speed: 'Скорость цифрами', sAuto: 'Авто', always: 'Всегда',
        theme: 'Цвета', bottom: 'Нижняя полоса', bTheme: 'Рисованная', autoLogs: 'Логи постоянно',
        sendLogs: 'Отправить логи сейчас', sending: 'Отправка...', logsOk: 'Логи отправлены', logsErr: 'Не отправлены', noLive: 'запустите BMW Live',
        pick: 'Что двигать?', step: 'Шаг', fine: 'Мелкий', coarse: 'Крупный', rstEl: 'Сбросить', rstAll: 'Сбросить всё',
        hint: 'Сразу видно на приборке.', hintOff: 'Включите картинку, чтобы видеть сдвиг.',
        tMap: 'Карта', tSpeed: 'Скорость', tRight: 'Панель справа', tDials: 'Шкалы', tTurn: 'Поворот', tAlert: 'Предупреждения', tBot: 'Нижняя полоса',
        aLR: 'Влево / вправо', aUD: 'Вверх / вниз', aSize: 'Размер', aWidth: 'Ширина', aIn: 'К центру', aSide: 'Боковые края', aTop: 'Верхний край', aBot: 'Нижний край', aSoft: 'Мягкий край',
    },
    en: {
        on: 'On', off: 'Off', back: 'Back', settings: 'More settings', adjust: 'Adjust positions',
        mode: 'Picture on the cluster', mOff: 'Off', mPark: 'Only in P', mDrive: 'Always',
        right: 'On the right', wVit: 'Engine / tyres', wMed: 'Music', wNone: 'Nothing',
        dials: 'Dials', dOem: 'BMW', dCustom: 'BMW replica',
        sActive: 'Showing on the cluster', sOff: 'Off', sPark: 'Waiting: shift to P', sNoRend: 'Waiting: cluster not answering', sNoSpd: 'Waiting for the car speed', sRetry: 'Trying again...',
        center: 'In the middle', cBmw: 'BMW assist view', map: 'Map', alerts: 'Turns and alerts', mask: 'Soft map edges', speed: 'Digital speed', sAuto: 'Auto', always: 'Always',
        theme: 'Colours', bottom: 'Bottom bar', bTheme: 'Drawn', autoLogs: 'Permanent logs',
        sendLogs: 'Send the logs now', sending: 'Sending...', logsOk: 'Logs sent', logsErr: 'Not sent', noLive: 'start BMW Live',
        pick: 'What to move?', step: 'Step', fine: 'Small', coarse: 'Large', rstEl: 'Reset', rstAll: 'Reset all',
        hint: 'Shows on the cluster at once.', hintOff: 'Turn the picture on to see it move.',
        tMap: 'Map', tSpeed: 'Speed', tRight: 'Right panel', tDials: 'Dials', tTurn: 'Turn', tAlert: 'Alerts', tBot: 'Bottom bar',
        aLR: 'Left / right', aUD: 'Up / down', aSize: 'Size', aWidth: 'Width', aIn: 'Towards the centre', aSide: 'Side edges', aTop: 'Top edge', aBot: 'Bottom edge', aSoft: 'Soft edge',
    },
};

// Per element: [field, label, unit, small step, large step, glyphs]
const ROWS = {
    map: [['insetX', 'aSide', '', 2, 10, 'pm'], ['topY', 'aTop', '', 2, 10, 'ud'], ['botY', 'aBot', '', 2, 10, 'ud'], ['feather', 'aSoft', '', 2, 6, 'pm']],
    speed: [['dx', 'aLR', '', 2, 12, 'lr'], ['dy', 'aUD', '', 2, 12, 'ud'], ['scale', 'aSize', '%', 1, 5, 'pm']],
    right: [['dx', 'aLR', '', 2, 12, 'lr'], ['dy', 'aUD', '', 2, 12, 'ud'], ['scale', 'aSize', '%', 1, 5, 'pm']],
    dials: [['insetX', 'aIn', '', 2, 12, 'pm'], ['dy', 'aUD', '', 2, 12, 'ud']],
    turn: [['dx', 'aLR', '', 2, 12, 'lr'], ['dy', 'aUD', '', 2, 12, 'ud'], ['dw', 'aWidth', '', 4, 20, 'pm']],
    alert: [['dx', 'aLR', '', 2, 12, 'lr'], ['dy', 'aUD', '', 2, 12, 'ud']],
    bottom: [['dy', 'aUD', '', 2, 12, 'ud']],
};

/** Only what is on the cluster now can be moved. */
function adjustTargets(f) {
    const out = [], own = f.dialStyle === 'custom_m'; // the replica has fixed places, measured on the genuine cluster
    if (!own && (f.mapHost || f.showMask)) out.push(['map', 'tMap']);
    if (!own) out.push(['dials', 'tDials']);
    if (f.showConsumption) out.push(['right', 'tRight']);
    if (!own && f.showSpeed) out.push(['speed', 'tSpeed']);
    if (f.showAlerts) out.push(['turn', 'tTurn'], ['alert', 'tAlert']);
    if (!own) out.push(['bottom', 'tBot']);
    if (!out.length) out.push(['right', 'tRight']);
    return out;
}

function statusOf(L, m) {
    if (m.active) return { text: L.sActive, col: '#34C759' };
    if (m.why === 'off') return { text: L.sOff, col: '#94A3B8' };
    if (m.why === 'gear' || m.why === 'moving') return { text: L.sPark, col: '#F59E0B' };
    if (m.why === 'no_speed') return { text: L.sNoSpd, col: '#F59E0B' };
    if (m.why === 'no_renderer') return { text: L.sNoRend, col: '#F59E0B' };
    return { text: L.sRetry, col: '#F59E0B' };
}

/**
 * m = { page, lang, flags, themes: [[id, label]], accent, active, why, speed, gear, cal, target, coarse, logSending, notice: {text, err}|null, version }
 * a = { go(page), set(key, value), widget(id), pick(target), step(coarse), nudge(field, delta), resetEl(), resetAll(), sendLogs() }
 */
function drawPage(cv, m, a, zone) {
    const L = UI_STR[m.lang] || UI_STR.ro, f = m.flags;
    const txt = (s, x, y, size, col, align, bold) => cv.text(s, x, y, size, col, { font: bold ? 'bold' : 'label', align: align || 'left', literal: true });
    // text never leaves its button: a longer one gets smaller
    const fit = (s, x, y, max, size, col, align, bold) => {
        const w = typeof cv.textWidth === 'function' ? cv.textWidth(s, size, { font: bold ? 'bold' : 'label', literal: true }) : 0;
        txt(s, x, y, w > max ? Math.max(12, Math.floor(size * max / w)) : size, col, align, bold);
    };
    const btn = (x, y, w, h, label, key, act, on, col) => {
        const c = col || '#38BDF8';
        cv.roundRect(x, y, w, h, 12, on ? '#14385A' : '#111827');
        cv.strokeRoundRect(x, y, w, h, 12, on ? 2.5 : 1.5, on ? c : [255, 255, 255, 46]);
        if (label) fit(label, x + w / 2, y + h / 2 + 8, w - 20, 23, on ? '#FFFFFF' : '#CBD5E1', 'center', on);
        zone(x, y, w, h, key, act);
    };
    // one choice = one row of buttons, the chosen one lit
    const choice = (x, y, w, h, opts) => {
        const gap = 10, bw = Math.floor((w - gap * (opts.length - 1)) / opts.length);
        opts.forEach((o, i) => btn(x + i * (bw + gap), y, bw, h, o[1], o[0], o[3], o[2]));
    };
    const header = (title) => {
        btn(32, 14, 170, 60, L.back, 'back', () => a.go('home'), false);
        txt(title, 226, 54, 30, '#F8FAFC', 'left', true);
    };

    cv.clear('#070A12');

    if (m.page === 'adjust') {
        header(L.adjust);
        fit(m.active ? L.hint : L.hintOff, 1568, 52, 700, 20, m.active ? '#94A3B8' : '#F59E0B', 'right');
        const tg = adjustTargets(f);
        const cur = tg.some((t) => t[0] === m.target) ? m.target : tg[0][0];
        txt(L.pick, 32, 116, 20, '#94A3B8');
        tg.forEach((t, i) => btn(32 + (i % 2) * 226, 132 + Math.floor(i / 2) * 74, 216, 62, L[t[1]], 'pick_' + t[0], () => a.pick(t[0]), t[0] === cur));
        btn(32, 440, 216, 60, L.rstAll, 'reset_all', a.resetAll, false);

        cv.roundRect(504, 92, 1064, 408, 16, '#0B111E');
        const vals = m.cal[cur] || {};
        ROWS[cur].forEach((r, i) => {
            const y = 108 + i * 76, st = m.coarse ? r[4] : r[3];
            fit(L[r[1]], 532, y + 40, 380, 24, '#F8FAFC');
            [[-1, 930], [1, 1320]].forEach((d) => {
                btn(d[1], y, 220, 62, '', 'adj_' + r[0] + (d[0] < 0 ? '_m' : '_p'), () => a.nudge(cur, r[0], d[0] * st), false);
                const cx = d[1] + 110, cy = y + 31, s = d[0], k = '#38BDF8';
                if (r[5] === 'pm') {
                    cv.roundRect(cx - 14, cy - 2.5, 28, 5, 2, k);
                    if (s > 0) cv.roundRect(cx - 2.5, cy - 14, 5, 28, 2, k);
                } else if (r[5] === 'lr') cv.triangle([[cx + 15 * s, cy], [cx - 11 * s, cy - 15], [cx - 11 * s, cy + 15]], k);
                else cv.triangle([[cx, cy + 14 * s], [cx - 16, cy - 10 * s], [cx + 16, cy - 10 * s]], k);
            });
            txt(String(vals[r[0]]) + r[2], 1235, y + 41, 26, '#F8FAFC', 'center', true);
        });
        txt(L.step, 532, 466, 22, '#94A3B8');
        choice(640, 430, 380, 56, [['step_fine', L.fine, !m.coarse, () => a.step(false)], ['step_coarse', L.coarse, !!m.coarse, () => a.step(true)]]);
        btn(1320, 430, 220, 56, L.rstEl, 'reset_el', () => a.resetEl(cur), false);
        return;
    }

    if (m.page === 'settings') {
        header(L.settings);
        const custom = f.dialStyle === 'custom_m';
        const onOff = (key, on) => [[key + '_on', L.on, on, () => a.set(key, 'on')], [key + '_off', L.off, !on, () => a.set(key, 'off')]];
        const rows = [
            [L.map, onOff('mapHost', f.mapHost)],
            [L.alerts, onOff('showAlerts', f.showAlerts)],
            [L.autoLogs, onOff('autoLogs', f.autoLogs)],
        ];
        // The replica always has its mask, its speed and the BMW strip with the telltales
        if (!custom) rows.push(
            [L.mask, onOff('showMask', f.showMask)],
            [L.speed, [['speed_on', L.sAuto, f.speedMode === 'on', () => a.set('showSpeed', 'on')], ['speed_always', L.always, f.speedMode === 'always', () => a.set('showSpeed', 'always')], ['speed_off', L.off, f.speedMode === 'off', () => a.set('showSpeed', 'off')]]],
            [L.bottom, [['bottom_oem', 'BMW', f.bottomOem, () => a.set('bottomStrip', 'oem')], ['bottom_full', L.bTheme, !f.bottomOem, () => a.set('bottomStrip', 'full')]]]
        );
        else rows.push([L.center, [['center_map', L.map, f.centerView !== 'bmw', () => a.set('centerView', 'map')], ['center_bmw', L.cBmw, f.centerView === 'bmw', () => a.set('centerView', 'bmw')]]]);
        rows.push([L.theme, m.themes.map((t) => ['theme_' + t[0], t[1], f.theme === t[0], () => a.set('theme', t[0])])]);
        rows.forEach((r, i) => {
            const x = i < 4 ? 32 : 816, y = 96 + (i % 4) * 80;
            fit(r[0], x, y + 40, 270, 22, '#E2E8F0');
            choice(x + 284, y, 468, 62, r[1]);
        });
        btn(32, 434, 420, 66, m.logSending ? L.sending : L.sendLogs, 'send_logs', a.sendLogs, m.logSending, '#F59E0B');
        if (m.notice && !m.logSending) fit((m.notice.err ? L.logsErr + ': ' + m.notice.text : L.logsOk), 476, 476, 780, 21, m.notice.err ? '#F87171' : '#34C759');
        txt('v' + m.version, 1568, 476, 18, '#64748B', 'right');
        return;
    }

    // home
    const st = statusOf(L, m);
    txt('KombiCluster', 32, 54, 32, '#F8FAFC', 'left', true);
    cv.circle(296, 43, 9, st.col);
    fit(st.text, 316, 52, 390, 23, st.col);

    // preview: what the cluster shows with these choices, no words the driver does not need
    const px = 32, py = 88, pw = 672, ph = 320, dim = f.mode === 'off';
    cv.roundRect(px, py, pw, ph, 18, '#0B1222');
    cv.strokeRoundRect(px, py, pw, ph, 18, 2, m.active ? '#34C759' : [255, 255, 255, 46]);
    if (f.mapHost) {
        cv.roundRect(px + 92, py + 18, pw - 184, ph - 74, f.showMask ? 44 : 8, dim ? '#0D1829' : '#12305A');
        cv.polyline([[px + 170, py + 236], [px + 260, py + 180], [px + 330, py + 196], [px + 400, py + 120], [px + 470, py + 40]], 7, dim ? '#1E3A5F' : '#38BDF8');
    }
    [[px + 48, f.dialStyle], [px + pw - 48, f.dialStyle]].forEach((d) => {
        cv.arc(d[0], py + 130, 30, 36, 220, 500, dim ? '#334155' : (d[1] === 'custom_m' ? m.accent : '#CBD5E1'));
    });
    if (f.showAlerts) {
        cv.roundRect(px + pw / 2 - 80, py + 30, 160, 36, 9, '#0B101A');
        fit(L.tTurn, px + pw / 2, py + 55, 140, 18, '#F59E0B', 'center', true);
    }
    if (f.showSpeed) {
        cv.roundRect(px + 112, py + 88, 110, 74, 12, '#0B101A');
        txt(String(Math.round(m.speed || 0)), px + 167, py + 138, 34, '#FFFFFF', 'center', true);
    }
    if (f.showConsumption) {
        cv.roundRect(px + pw - 256, py + 100, 146, 90, 12, '#0B101A');
        cv.strokeRoundRect(px + pw - 256, py + 100, 146, 90, 12, 1.5, m.accent);
        fit(BC.indexOf(f.rightWidget) >= 0 ? 'BC ' + (BC.indexOf(f.rightWidget) + 1) + '/' + BC.length : (f.rightWidget === 'vitals' ? L.wVit : L.wMed), px + pw - 183, py + 152, 130, 20, '#F8FAFC', 'center', true);
    }
    cv.roundRect(px + 24, py + ph - 42, pw - 48, 28, 8, f.bottomOem ? '#1B2435' : m.accent);

    const x = 744, w = 824;
    const group = (y, label, opts) => { txt(label, x, y + 20, 21, '#94A3B8'); choice(x, y + 34, w, 74, opts); };
    group(20, L.mode, [['mode_off', L.mOff, f.mode === 'off', () => a.set('mode', 'off')], ['mode_parked', L.mPark, f.mode === 'parked', () => a.set('mode', 'parked')], ['mode_drive', L.mDrive, f.mode === 'drive', () => a.set('mode', 'drive')]]);
    const wid = (id, l) => ['widget_' + id, l, f.showConsumption && f.rightWidget === id, () => a.widget(id)];
    const n = BC.indexOf(f.rightWidget), bcOn = f.showConsumption && n >= 0; // pressed again: the next page
    const bc = ['widget_bc', bcOn ? 'BC ' + (n + 1) + '/' + BC.length : 'BC', bcOn, () => a.widget(bcOn ? nextBc(f.rightWidget) : (n >= 0 ? f.rightWidget : 'bc'))];
    group(154, L.right, [bc, wid('vitals', L.wVit), wid('media', L.wMed), ['widget_none', L.wNone, !f.showConsumption, () => a.widget('')]]);
    group(288, L.dials, [['dials_oem', L.dOem, f.dialStyle !== 'custom_m', () => a.set('dialStyle', 'oem_poly')], ['dials_custom', L.dCustom, f.dialStyle === 'custom_m', () => a.set('dialStyle', 'custom_m')]]);
    btn(32, 430, 672, 70, L.adjust, 'open_adjust', () => a.go('adjust'), false);
    btn(x, 430, w, 70, L.settings, 'open_settings', () => a.go('settings'), false);
}

module.exports = { W, H, UI_STR, ROWS, adjustTargets, statusOf, drawPage };
