'use strict';
/**
 * pos_store.js — Persistent (x, y) pixel coordinates + interactive GPU sheet (Node.js v8 strict).
 */
const fs = require('fs');
const path = require('path');

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, Math.round(v)));
}

function createPosStore(dataDir, defaults, bounds) {
    const file = dataDir ? path.join(dataDir, 'positions.json') : null;
    let state = {};

    function cloneDefaults() {
        const out = {};
        Object.keys(defaults).forEach((k) => {
            out[k] = { x: defaults[k].x, y: defaults[k].y };
        });
        return out;
    }

    function load() {
        state = cloneDefaults();
        if (!file) return;
        try {
            if (!fs.existsSync(file)) return;
            const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (!raw || typeof raw !== 'object') return;
            Object.keys(defaults).forEach((k) => {
                if (raw[k] && typeof raw[k].x === 'number' && typeof raw[k].y === 'number') {
                    const b = bounds[k];
                    state[k] = {
                        x: clamp(raw[k].x, 0, b.maxX),
                        y: clamp(raw[k].y, 0, b.maxY),
                    };
                }
            });
        } catch (e) { /* keep defaults */ }
    }

    function save() {
        if (!file) return;
        try {
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
            fs.renameSync(tmp, file);
        } catch (e) { /* non-fatal on EROFS */ }
    }

    load();

    return {
        get(key) {
            return state[key] ? { x: state[key].x, y: state[key].y } : null;
        },
        nudge(key, dx, dy) {
            const cur = state[key] || defaults[key];
            const b = bounds[key];
            if (!cur || !b) return null;
            state[key] = {
                x: clamp(cur.x + dx, 0, b.maxX),
                y: clamp(cur.y + dy, 0, b.maxY),
            };
            save();
            return { x: state[key].x, y: state[key].y };
        },
        set(key, x, y) {
            const b = bounds[key];
            if (!b) return null;
            state[key] = {
                x: clamp(x, 0, b.maxX),
                y: clamp(y, 0, b.maxY),
            };
            save();
            return { x: state[key].x, y: state[key].y };
        },
        reset(key) {
            if (!defaults[key]) return null;
            state[key] = { x: defaults[key].x, y: defaults[key].y };
            save();
            return { x: state[key].x, y: state[key].y };
        },
    };
}

function drawArrow(r, cx, cy, dir, sz, color) {
    const s = sz || 11;
    let pts;
    if (dir === 'up') pts = [[cx, cy - s], [cx - s * 1.15, cy + s * 0.75], [cx + s * 1.15, cy + s * 0.75]];
    else if (dir === 'down') pts = [[cx, cy + s], [cx - s * 1.15, cy - s * 0.75], [cx + s * 1.15, cy - s * 0.75]];
    else if (dir === 'left') pts = [[cx - s, cy], [cx + s * 0.75, cy - s * 1.15], [cx + s * 0.75, cy + s * 1.15]];
    else pts = [[cx + s, cy], [cx - s * 0.75, cy - s * 1.15], [cx - s * 0.75, cy + s * 1.15]];
    if (typeof r.fill === 'function') {
        r.fill(pts, color || '#FFFFFF');
    } else {
        const lbl = dir === 'up' ? '^' : dir === 'down' ? 'v' : dir === 'left' ? '<' : '>';
        r.text(lbl, cx, cy + 8, 24, color || '#FFFFFF', { align: 'center', font: 'bold', literal: true });
    }
}

function drawBtn(r, t, x, y, w, h, label, focused, accent) {
    const c = accent || t.sel || t.accent;
    r.roundRect(x, y, w, h, 14, focused ? c : [255, 255, 255, 22]);
    if (!focused) r.strokeRoundRect(x, y, w, h, 14, 1.5, [255, 255, 255, 68]);
    if (label === 'up' || label === 'down' || label === 'left' || label === 'right') {
        drawArrow(r, x + Math.round(w / 2), y + Math.round(h / 2), label, 11, '#FFFFFF');
    } else {
        r.text(label, x + Math.round(w / 2), y + Math.round(h / 2) + 8, 22, '#FFFFFF', { align: 'center', font: 'bold', literal: true });
    }
}

function drawPreviewWidget(r, t, tgt, px, py, pw, ph) {
    const w = Math.max(24, pw), h = Math.max(18, ph);
    if (tgt.key === 'wheelHud') {
        const cx = px + Math.round(w / 2);
        const cy = py + Math.round(h * 0.64);
        const rad = Math.max(7, Math.round(Math.min(w, h) * 0.34));
        r.roundRect(px, py, w, h, 8, [12, 18, 30, 235]);
        r.strokeRoundRect(px, py, w, h, 8, 1.5, '#FF9F0A');
        r.arc(cx, cy, Math.max(4, rad - 3), rad, 0, 360, '#F4F7FC');
        r.line(cx - rad + 2, cy, cx + rad - 2, cy, 2, '#F4F7FC');
        r.line(cx, cy, cx, cy + rad - 2, 2, '#F4F7FC');
        [-5, 0, 5].forEach((dx) => {
            r.line(cx + dx, py + 4, cx + dx, Math.max(py + 6, cy - rad - 3), 2, '#FF9F0A');
        });
        return;
    }
    const isLimit = tgt.key === 'limitHud' || tgt.key === 'limitKombi';
    const isRadar = !isLimit && (String(tgt.label || '').toLowerCase().indexOf('radar') >= 0 || tgt.bh >= 80);

    if (isLimit) {
        const d = Math.max(22, Math.min(w, h));
        const cx = px + Math.round((w - d) / 2), cy = py + Math.round((h - d) / 2);
        const rad = Math.round(d / 2);
        r.roundRect(cx - 2, cy - 2, d + 4, d + 4, rad + 2, [12, 18, 30, 235]);
        r.strokeRoundRect(cx - 2, cy - 2, d + 4, d + 4, rad + 2, 1.5, '#38BDF8');
        r.roundRect(cx + 2, cy + 2, d - 4, d - 4, Math.max(4, rad - 2), '#FFFFFF');
        r.strokeRoundRect(cx + 2, cy + 2, d - 4, d - 4, Math.max(4, rad - 2), Math.max(2, Math.round(d * 0.12)), '#E11D48');
        const fs = Math.max(10, Math.round(d * 0.44));
        r.text('50', cx + Math.round(d / 2), cy + Math.round(d / 2) + Math.round(fs * 0.36), fs, '#111827', { align: 'center', font: 'bold', literal: true });
        return;
    }

    if (isRadar) {
        r.roundRect(px, py, w, h, 8, [12, 18, 30, 235]);
        r.strokeRoundRect(px, py, w, h, 8, 1.5, '#38BDF8');
        const d = Math.max(14, Math.min(h - 6, Math.round(w * 0.34)));
        const sx = px + 4, sy = py + Math.round((h - d) / 2);
        const rad = Math.round(d / 2);
        r.roundRect(sx, sy, d, d, rad, '#FFFFFF');
        r.strokeRoundRect(sx, sy, d, d, rad, Math.max(2, Math.round(d * 0.13)), '#E11D48');
        const sfs = Math.max(8, Math.round(d * 0.44));
        r.text('60', sx + Math.round(d / 2), sy + Math.round(d / 2) + Math.round(sfs * 0.36), sfs, '#111827', { align: 'center', font: 'bold', literal: true });
        const tx = sx + d + 6;
        const lfs = Math.max(8, Math.round(h * 0.28));
        r.text('240m', tx, py + Math.round(h * 0.62), lfs, '#38BDF8', { font: 'bold', literal: true });
        return;
    }

    r.roundRect(px, py, w, h, 8, [12, 18, 30, 235]);
    r.strokeRoundRect(px, py, w, h, 8, 1.5, t.accent || '#38BDF8');
    const pfs = Math.max(9, Math.round(h * 0.44));
    r.text('B58 · TPMS', px + Math.round(w / 2), py + Math.round(h / 2) + Math.round(pfs * 0.36), pfs, '#FFFFFF', { align: 'center', font: 'bold', literal: true });
}

function createPosSheet(opts) {
    const targets = opts.targets;
    const posStore = opts.posStore;
    const getIdx = opts.getIdx;
    const setIdx = opts.setIdx;
    const onActive = opts.onActive || (() => {});
    const onDone = opts.onDone || (() => {});
    const STEPS = [4, 16, 40];
    let stepIdx = 0;
    const activeStep = (tgt) => (stepIdx === 0 ? tgt.step : STEPS[stepIdx]);

    const actions = [
        () => { setIdx((getIdx() + 1) % targets.length); onActive(); },
        () => { const tgt = targets[getIdx() % targets.length]; posStore.nudge(tgt.key, 0, -activeStep(tgt)); onActive(); },
        () => { const tgt = targets[getIdx() % targets.length]; posStore.nudge(tgt.key, -activeStep(tgt), 0); onActive(); },
        () => { const tgt = targets[getIdx() % targets.length]; posStore.nudge(tgt.key, activeStep(tgt), 0); onActive(); },
        () => { const tgt = targets[getIdx() % targets.length]; posStore.nudge(tgt.key, 0, activeStep(tgt)); onActive(); },
        () => { const tgt = targets[getIdx() % targets.length]; posStore.reset(tgt.key); onActive(); },
        () => 'close',
        () => { stepIdx = (stepIdx + 1) % STEPS.length; onActive(); },
    ];

    return {
        title: opts.title || 'Position HUD / KOMBI',
        focus: 1,
        controller: false,
        onClose: onDone,
        draw(r, t) {
            onActive();
            r.clear('#000000');
            if (t.bg && t.bg !== '#000000') r.fillRect(-40, 0, 1680, 560 + (r.extra || 0), t.bg);
            const tgt = targets[getIdx() % targets.length];
            const xy = posStore.get(tgt.key) || { x: 0, y: 0 };
            const curStep = activeStep(tgt);
            const bottom = 508 + (r.extra || 0);

            const lx = 36, ly = 58, lw = 840, lh = bottom - ly;
            r.roundRect(lx, ly, lw, lh, 18, [255, 255, 255, 14]);
            r.text(tgt.screen + '  ·  Tap preview to jump', lx + 24, ly + 38, 20, t.dim, { font: 'bold', literal: true });
            const maxW = lw - 48, maxH = lh - 72;
            const sc = Math.min(maxW / tgt.w, maxH / tgt.h);
            const sw = Math.round(tgt.w * sc), sh = Math.round(tgt.h * sc);
            const sx = lx + Math.round((lw - sw) / 2), sy = ly + 54 + Math.round((maxH - sh) / 2);
            r.roundRect(sx, sy, sw, sh, 10, [10, 14, 22, 235]);
            r.strokeRoundRect(sx, sy, sw, sh, 10, 2, [255, 255, 255, 72]);
            if (tgt.w === 800) {
                r.strokeRoundRect(sx + Math.round(120 * sc), sy + Math.round(120 * sc), Math.round(560 * sc), Math.round(240 * sc), 6, 1.5, [102, 178, 255, 115]);
            }
            drawPreviewWidget(r, t, tgt, sx + Math.round(xy.x * sc), sy + Math.round(xy.y * sc), Math.round(tgt.bw * sc), Math.round(tgt.bh * sc));

            const rx = 900, ry = 58, rw = 1564 - rx, rh = bottom - ry;
            r.roundRect(rx, ry, rw, rh, 18, [255, 255, 255, 14]);
            r.text(tgt.label, rx + 24, ry + 46, 28, t.text, { font: 'bold', literal: true });
            r.text('X: ' + xy.x + ' px   ·   Y: ' + xy.y + ' px', rx + 24, ry + 84, 22, t.accent, { font: 'bold', literal: true });

            const touch = [];
            const addBtn = (idx, bx, by, bw, bh, lbl, acc) => {
                drawBtn(r, t, bx, by, bw, bh, lbl, this.controller && this.focus === idx, acc);
                touch.push({ x: bx, y: by, w: bw, h: bh, act: actions[idx] });
            };

            addBtn(0, rx + 24, ry + 106, rw - 48, 52, 'Target: ' + tgt.label);
            addBtn(1, rx + 236, ry + 174, 192, 58, 'up');
            addBtn(2, rx + 24, ry + 242, 192, 58, 'left');
            addBtn(3, rx + 448, ry + 242, 192, 58, 'right');
            addBtn(4, rx + 236, ry + 310, 192, 58, 'down');
            addBtn(5, rx + 24, ry + rh - 72, 200, 52, 'Reset', '#FF9F0A');
            addBtn(6, rx + rw - 224, ry + rh - 72, 200, 52, 'Close');
            addBtn(7, rx + 236, ry + 242, 192, 58, curStep + ' px', '#334155');

            const cols = 6, rows = 4;
            const cw = sw / cols, ch = sh / rows;
            for (let row = 0; row < rows; row++) {
                for (let col = 0; col < cols; col++) {
                    const zx = Math.round(sx + col * cw), zy = Math.round(sy + row * ch);
                    const tx = Math.round(((col + 0.5) / cols) * tgt.w - tgt.bw / 2);
                    const ty = Math.round(((row + 0.5) / rows) * tgt.h - tgt.bh / 2);
                    touch.push({
                        x: zx, y: zy, w: Math.max(1, Math.round(cw)), h: Math.max(1, Math.round(ch)),
                        act: () => { posStore.set(tgt.key, tx, ty); onActive(); },
                    });
                }
            }

            return touch;
        },
        move(d) {
            this.controller = true;
            this.focus = (this.focus + d + actions.length) % actions.length;
        },
        press() {
            this.controller = true;
            const fn = actions[this.focus];
            return fn ? fn() : null;
        },
        back() { return 'close'; },
    };
}

module.exports = { createPosStore, createPosSheet };
