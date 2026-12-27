'use strict';
/**
 * price_chart.js - the price history sheet of the Briefing page: petrol 95 and electricity (ANRE, lei) and the
 * BNM rates (lei for 1 EUR / USD / RON, the last year). Opened by a tap on the price; one sheet, three charts,
 * the knob or the pills switch between them.
 *
 * Light on the head unit by construction:
 *  - the series (<= 120 points a line, ~1 KB gzipped) is fetched once per tap and kept 6 h by InfoClient;
 *  - the geometry is computed once when the series arrives (layout()); the kit calls draw() every 33 ms while a
 *    sheet is open, and draw() only replays it: 1-3 polylines and a few labels, an unchanged frame is not sent;
 *  - the sheet closes itself after IDLE_MS without a touch or a turn of the knob.
 *
 * Series (portal /api/car/info?h=): { k, unit, labels, from: 'YYYY-MM-DD', to, pts: [[day, v1, v2..]], n }.
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
const KINDS = ['petrol', 'power', 'fx'];
const IDLE_MS = 60000;
const BOX = { x: 70, y: 150, w: 1250, h: 270 };
const LABEL_X = 1350;          // the values' column, right of the chart
const COLORS = { petrol: ['#FF9F0A'], power: ['#30D158'], fx: ['#38BDF8', '#30D158', '#FF9F0A'] };
const DIM = '#8FA0B8', GRID = [255, 255, 255, 26], TEXT = '#FFFFFF';

const TXT = {
    ro: { petrol: 'Benzina 95', power: 'Electricitate', fx: 'Curs BNM', title: 'Evolutia preturilor', loading: 'Se incarca...',
        empty: 'Inca nu exista istoric', since: 'Istoric din', close: 'Inchide', year: 'ultimul an', err: 'Portal indisponibil' },
    ru: { petrol: 'Бензин 95', power: 'Электричество', fx: 'Курс НБМ', title: 'Динамика цен', loading: 'Загрузка...',
        empty: 'Истории пока нет', since: 'История с', close: 'Закрыть', year: 'за год', err: 'Портал недоступен' },
    en: { petrol: 'Petrol 95', power: 'Electricity', fx: 'BNM rates', title: 'Price history', loading: 'Loading...',
        empty: 'No history yet', since: 'History since', close: 'Close', year: 'last year', err: 'Portal unavailable' },
};

/** 'YYYY-MM-DD' (+ days) -> 'DD.MM.YYYY' */
function dmy(from, plusDays) {
    const t = Date.parse(from) + (plusDays || 0) * 86400000;
    if (!isFinite(t)) return '';
    const d = new Date(t);
    const p = (n) => (n < 10 ? '0' : '') + n;
    return p(d.getUTCDate()) + '.' + p(d.getUTCMonth() + 1) + '.' + d.getUTCFullYear();
}

function fmt(v, unit) { return v == null ? '--' : v.toFixed(2) + (unit ? ' ' + unit : ''); }

/**
 * The drawing of one series in a box: per line its own scale (fx: EUR ~20, RON ~3.8 lei), points in px, the first
 * and last value and the change. step: the line holds its value until the next point (a tariff).
 */
function layout(series, box, step) {
    const b = box || BOX;
    const pts = (series && series.pts) || [];
    const nLines = series && series.labels ? series.labels.length : 0;
    const span = pts.length ? Math.max(1, pts[pts.length - 1][0]) : 1;
    const lines = [];
    const rowH = nLines > 1 ? Math.floor(b.h / nLines) : b.h;
    for (let li = 0; li < nLines; li++) {
        const vals = [];
        for (let i = 0; i < pts.length; i++) if (pts[i][li + 1] != null) vals.push([pts[i][0], pts[i][li + 1]]);
        if (!vals.length) { lines.push({ label: series.labels[li], pts: [], first: null, last: null }); continue; }
        let lo = Infinity, hi = -Infinity;
        vals.forEach((p) => { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; });
        const pad = hi - lo < 1e-9 ? Math.max(0.05, hi * 0.01) : (hi - lo) * 0.12;
        const y0 = b.y + li * rowH + 8, y1 = b.y + (li + 1) * rowH - 8;
        const X = (d) => b.x + (pts.length > 1 ? (d / span) * b.w : b.w / 2);
        const Y = (v) => y1 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (y1 - y0);
        const px = [];
        for (let i = 0; i < vals.length; i++) {
            if (step && i) px.push([X(vals[i][0]), Y(vals[i - 1][1])]);
            px.push([X(vals[i][0]), Y(vals[i][1])]);
        }
        if (step && vals.length) px.push([b.x + b.w, Y(vals[vals.length - 1][1])]);
        if (step && vals.length === 1) px[0][0] = b.x;     // one tariff known: it holds across the chart
        const first = vals[0][1], last = vals[vals.length - 1][1];
        lines.push({ label: series.labels[li], pts: px, lo: lo, hi: hi, yLo: Y(lo), yHi: Y(hi), top: y0, bottom: y1,
            first: first, last: last, change: last - first, pct: first ? ((last - first) / first) * 100 : 0 });
    }
    return { lines: lines, from: series && series.from, to: series && series.to, n: (series && series.n) || 0 };
}

/**
 * The sheet. opts: { kind, lang: () => 'ro'|'ru'|'en', fetch: (kind, cb), close: () => void (closes from outside, after
 * IDLE_MS), now: () => ms (tests) }.
 */
function createPriceSheet(opts) {
    const now = opts.now || Date.now;
    let kind = KINDS.indexOf(opts.kind) >= 0 ? opts.kind : 'petrol';
    const state = {};          // kind -> { busy, err, series, geo }
    let lastAct = now(), idleTimer = null;

    const L = () => TXT[(opts.lang && opts.lang()) || 'ro'] || TXT.ro;
    const load = (k) => {
        const s = state[k] || (state[k] = {});
        if (s.series || s.busy) return;
        s.busy = true; s.err = null;
        opts.fetch(k, (err, series) => {
            s.busy = false;
            if (err) { s.err = err.message || String(err); return; }
            s.series = series;
            s.geo = layout(series, BOX, k === 'power');
        });
    };
    const touch = () => {
        lastAct = now();
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => { idleTimer = null; if (opts.close) opts.close(); }, IDLE_MS);
    };
    const select = (k) => { kind = k; load(k); touch(); };

    const sheet = {
        title: 'BMW Live  ·  ' + L().title,
        kind: () => kind,
        draw(r) {
            const T = L(), s = state[kind] || {};
            const targets = [];
            // the three charts as pills (a tap switches), close on the right
            KINDS.forEach((k, i) => {
                const x = 70 + i * 250, on = k === kind;
                r.roundRect(x, 62, 230, 52, 26, on ? [56, 189, 248, 220] : [255, 255, 255, 20]);
                r.text(T[k], x + 115, 96, 22, on ? TEXT : DIM, { align: 'center', font: 'bold', literal: true });
                targets.push({ x: x, y: 62, w: 230, h: 52, act: () => { select(k); } });
            });
            r.roundRect(1330, 62, 200, 52, 26, [255, 255, 255, 20]);
            r.text(T.close, 1430, 96, 22, TEXT, { align: 'center', font: 'bold', literal: true });
            targets.push({ x: 1330, y: 62, w: 200, h: 52, act: () => 'close' });

            const geo = s.geo;
            if (!geo || !geo.n) {
                const msg = s.err ? T.err + ' (' + s.err + ')' : s.busy || !s.series ? T.loading : T.empty;
                r.text(msg, 800, 300, 28, DIM, { align: 'center', literal: true });
                return targets;
            }
            const unit = s.series.unit || '';
            const colors = COLORS[kind] || COLORS.petrol;
            const multi = geo.lines.length > 1;
            geo.lines.forEach((ln, i) => {
                if (!ln.pts.length) return;
                const c = colors[i % colors.length];
                // the band of this line: its low and high, the line, the last value and the change since the start
                r.fillRect(BOX.x, ln.yHi, BOX.w, 1, GRID);
                r.fillRect(BOX.x, ln.yLo, BOX.w, 1, GRID);
                r.text(fmt(ln.hi), BOX.x - 8, ln.yHi + 7, 18, DIM, { align: 'right', literal: true });
                r.text(fmt(ln.lo), BOX.x - 8, ln.yLo + 7, 18, DIM, { align: 'right', literal: true });
                if (ln.pts.length === 1) r.circle(ln.pts[0][0], ln.pts[0][1], 6, c);
                else r.polyline(ln.pts, 3, c);
                const sign = ln.change > 0.0049 ? '+' : ln.change < -0.0049 ? '' : '±';
                const chg = sign + ln.change.toFixed(2) + ' (' + sign + ln.pct.toFixed(1) + '%)';
                const ty = multi ? ln.top + 30 : BOX.y + 40;
                if (multi) r.text(ln.label, LABEL_X, ty, 22, c, { font: 'bold', literal: true });
                r.text(fmt(ln.last, multi ? '' : unit), LABEL_X + (multi ? 70 : 0), ty, multi ? 26 : 32, c, { font: 'bold', literal: true });
                r.text(chg, LABEL_X, ty + (multi ? 28 : 36), 19, DIM, { literal: true });
            });
            // time axis: first and last day; one point: since when the history is kept
            const from = dmy(geo.from), to = dmy(geo.to);
            if (geo.n === 1) r.text(T.since + ' ' + from, BOX.x, BOX.y + BOX.h + 40, 20, DIM, { literal: true });
            else {
                r.text(from, BOX.x, BOX.y + BOX.h + 40, 20, DIM, { literal: true });
                r.text(to, BOX.x + BOX.w, BOX.y + BOX.h + 40, 20, DIM, { align: 'right', literal: true });
                r.text((kind === 'fx' ? T.year + ' · ' : '') + unit, BOX.x + BOX.w / 2, BOX.y + BOX.h + 40, 20, DIM, { align: 'center', literal: true });
            }
            return targets;
        },
        move(d) { const i = KINDS.indexOf(kind); select(KINDS[(i + (d > 0 ? 1 : KINDS.length - 1)) % KINDS.length]); },
        press() { return 'close'; },
        back() { return 'close'; },
        onClose() { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } },
        idleFor() { return now() - lastAct; },
    };
    load(kind);
    touch();
    return sheet;
}

module.exports = { KINDS, IDLE_MS, TXT, layout, createPriceSheet, dmy };
