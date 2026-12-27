'use strict';
/**
 * net_sheet.js - the network card (0.4.19), opened from the Portal tile: state, connection, Wi-Fi, saved networks in
 * range and why the unit is offline (net_status.wifiSummary), all in the app's language, with two buttons:
 * "Send now" and Close (top right, as on every sheet of the app). Read only: nothing here changes the network.
 *
 * iDrive controller: turn = Send now / Close, press = that one, BACK = close.
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */

const INK = {
    bg: '#000000', raised: '#2C2C2E', ink: '#FFFFFF', ink2: '#8E8E93', ink3: '#636366',
    hair: [84, 84, 88, 150], focus: '#0A84FF', green: '#30D158', red: '#FF453A',   // 0.4.22: CarPlay dark
};
const TOP = 28;
const TXT = {
    ro: { title: 'Retea', close: 'Inchide', send: 'Trimite acum' },
    ru: { title: 'Сеть', close: 'Закрыть', send: 'Отправить сейчас' },
    en: { title: 'Network', close: 'Close', send: 'Send now' },
};

/** Words of text cut into lines no wider than w (no hyphenation). */
function wrap(r, text, w, size) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
        const next = cur ? cur + ' ' + words[i] : words[i];
        if (cur && r.textWidth(next, size, { literal: true }) > w) { lines.push(cur); cur = words[i]; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
}

/**
 * opts: { lang: () => 'ro'|'ru'|'en', summary: () => { rows, note }, head: () => { label, detail, online }, send: () => void }
 */
function createNetSheet(opts) {
    const lcOf = () => (TXT[opts.lang()] ? opts.lang() : 'en');
    let focus = 0; // 0 send, 1 close
    return {
        get title() { return (TXT[lcOf()] || TXT.en).title; },
        controller: false,
        draw(r) {
            const T = TXT[lcOf()] || TXT.en;
            const h = opts.head() || {}, sum = opts.summary() || { rows: [], note: '' };
            const bottom = 508 + ((r && r.extra) || 0);
            const accent = h.online === true ? INK.green : h.online === false ? INK.red : INK.ink2;
            const touch = [];
            r.clear('#000000');
            if (INK.bg && INK.bg !== '#000000') r.fillRect(-40, 0, 1680, 560 + (r.extra || 0), INK.bg);
            r.roundRect(24, TOP + 6, 6, 92, 3, accent);
            r.text(T.title, 48, TOP + 38, 26, INK.ink2, { font: 'bold', literal: true });
            r.text(String(h.label || '--'), 48, TOP + 86, 40, INK.ink, { font: 'bold', literal: true });
            if (h.detail) r.text(String(h.detail), 48, TOP + 122, 24, accent, { literal: true });

            // close: top right, the same place on every sheet of the app
            const cw = 200, ch = 60, cx = 1600 - 40 - cw, cy = TOP;
            r.roundRect(cx, cy, cw, ch, 10, INK.raised);
            if (this.controller && focus === 1) r.strokeRoundRect(cx, cy, cw, ch, 10, 2, INK.focus);
            r.text(T.close, cx + cw / 2, cy + 39, 26, INK.ink, { font: 'bold', align: 'center', literal: true });
            touch.push({ x: cx, y: cy, w: cw, h: ch, act: () => 'close' });

            // label / value tiles
            const rows = (sum.rows || []).filter(Boolean);
            const n = Math.max(1, rows.length), gap = 16, x0 = 40, tw = Math.floor((1600 - 80 - gap * (n - 1)) / n), ty = TOP + 150, th = 120;
            rows.forEach((rw, i) => {
                const tx = x0 + i * (tw + gap);
                r.roundRect(tx, ty, tw, th, 12, INK.raised);
                r.text(String(rw[0]), tx + 22, ty + 38, 22, INK.ink2, { literal: true });
                let v = String(rw[1] == null ? '--' : rw[1]);
                while (v.length > 1 && r.textWidth(v, 36, { font: 'bold', literal: true }) > tw - 44) v = v.slice(0, -1);
                r.text(v, tx + 22, ty + 92, 36, rw[2] || INK.ink, { font: 'bold', literal: true });
            });

            // why / how, wrapped, left of the Send button
            const bw = 340, bh = 64, bx = 1600 - 40 - bw, by = bottom - bh - 12;
            const lines = wrap(r, sum.note, bx - 40 - 40, 22).slice(0, 4);
            lines.forEach((l, i) => r.text(l, 40, ty + th + 44 + i * 32, 22, INK.ink2, { literal: true }));
            r.roundRect(bx, by, bw, bh, 32, INK.focus);
            if (this.controller && focus === 0) r.strokeRoundRect(bx - 4, by - 4, bw + 8, bh + 8, 36, 2, INK.ink);
            r.text(T.send, bx + bw / 2, by + 42, 26, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
            touch.push({ x: bx, y: by, w: bw, h: bh, act: () => { opts.send(); return 'close'; } });
            return touch;
        },
        move(d) { this.controller = true; if (d) focus = focus === 0 ? 1 : 0; },
        press() {
            this.controller = true;
            if (focus === 1) return 'close';
            opts.send();
            return 'close';
        },
        back() { return 'close'; },
    };
}

module.exports = { createNetSheet, TXT, INK };
