'use strict';
/**
 * touchpad.js - the iDrive controller's top touchpad (ZBE touch, RideTube Mode 3 protocol) for BMW Live (0.4.25).
 *
 * The circular pad on top of the knob reports 2D coordinates (0..470, Y growing upwards, ~50 Hz, doubled samples)
 * ONLY in statusSystemModeFrontSide === 3, which is enabled while BMW Live is visible by writing
 * FrontCCU.ccsControlTouchCCU = TOUCH_AKTIV (and restored to TOUCH_NICHT_AKTIV on hide/off/shutdown, max 5 writes
 * per show to never fight the HMI's speller). This is the user-approved exception matching JustAnotherPU/ridetube.
 *
 * Hardware facts (car logs 2026-12-19 / 2026-12-21 & RideTube measurements):
 *   - Top pad only: statusSystemModeFrontSide === 3, touchCoordinatesZ1FrontSide !== 2 (z1 === 0 while touching,
 *     x1=0 y1=0 z1=1 lifted/idle), coordinates 0..470.
 *   - Lateral/side knob touch reports X1 = 1, Z1 = 2, Y1 = 1439..2723 (with slowly drifting X2 baseline, Y2 = 0)
 *     in both mode 0 and mode 3 — ignored completely so knob grip/turns never trigger touchpad actions.
 *   - statusSystemModeFrontSide === 15 or coordinate >= 4095 is startup invalid.
 *   - finger 2 X member is spelled touchCcoordinatesX2FrontSide (sic, BMW schema typo).
 *   - 1 finger = pointer dot with velocity acceleration (Y inverted: pad up = screen down); short still touch = tap.
 *   - 2 fingers = natural vertical scroll.
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap, object spread.
 */

const IFACE = 'de.bmw.infotainment.ControllerElements';
const CCU_IFACE = 'de.bmw.infotainment.controlelements.FrontCCU';
const FIELDS = ['ZBETouchFrontSide'];
const MODE = 3;
const START = 6;
const PX = 2.5;
const TAP_MS = 220;
const TAP_MOVE = 12;
const G_MIN = 1.6;
const G_MAX = 7;
const V_LO = 0.08;
const V_HI = 0.9;
const PTR_MS = 5000;

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/**
 * One finger = pointer with acceleration (move(dx, dy) screen px); short still touch = tap().
 * Two fingers = natural vertical scroll(dy) page px. Gesture kind stays fixed until all fingers lift.
 */
class Touchpad {
    constructor(scroll, move, tap) {
        this.scroll = scroll || null;
        this.move = move || null;
        this.tap = tap || null;
        this.reset();
    }

    reset() {
        this.d = null;
        this.last = null;
        this.acc = 0;
        this.rx = 0;
        this.ry = 0;
        this.v = 0;
        this.mt = 0;
    }

    lift(now) {
        const d = this.d;
        if (d && d.n === 1 && this.tap && now - d.t <= TAP_MS && d.moved <= TAP_MOVE) {
            try { this.tap(); } catch (e) { /* handler error */ }
        }
        this.reset();
    }

    feed(v, now) {
        now = now || Date.now();
        const x1 = v ? v.touchCoordinatesX1FrontSide | 0 : 0;
        const y1 = v ? v.touchCoordinatesY1FrontSide | 0 : 0;
        const x2 = v ? (v.touchCcoordinatesX2FrontSide || v.touchCoordinatesX2FrontSide) | 0 : 0;
        const y2 = v ? v.touchCoordinatesY2FrontSide | 0 : 0;
        if (x1 >= 4095 || y1 >= 4095 || x2 >= 4095 || y2 >= 4095) {
            this.reset();
            return;
        }
        const f1 = !!(x1 || y1);
        const f2 = !!(x2 || y2);
        const n = (f1 ? 1 : 0) + (f2 ? 1 : 0);
        if (!v || v.statusSystemModeFrontSide !== MODE || !n || (v.touchCoordinatesZ1FrontSide | 0) === 2 || (x1 === 1 && y1 > 500)) {
            if (this.d) this.lift(now);
            else this.reset();
            return;
        }
        const pt = n === 2
            ? { n: n, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
            : f1 ? { n: n, x: x1, y: y1 } : { n: n, x: x2, y: y2 };
        if (!this.d) this.d = { t: now, n: n, moved: 0, x0: pt.x, y0: pt.y, on: false };
        const d = this.d;
        const l = this.last;
        d.n = Math.max(d.n, n);
        if (l && l.x === pt.x && l.y === pt.y && l.n === pt.n) return;
        this.last = { n: pt.n, x: pt.x, y: pt.y, t: now };
        if (!l || l.n !== pt.n) {
            d.x0 = pt.x;
            d.y0 = pt.y;
            return;
        }
        const dx = pt.x - l.x;
        const dy = pt.y - l.y;
        d.moved = Math.max(d.moved, Math.abs(pt.x - d.x0) + Math.abs(pt.y - d.y0));
        if (d.n === 2) {
            if (n !== 2) return;
            if (!d.on && Math.abs(pt.y - d.y0) < START) return;
            d.on = true;
            this.acc += dy * PX;
            const k = this.acc < 0 ? Math.ceil(this.acc) : Math.floor(this.acc);
            if (k && this.scroll) {
                this.acc -= k;
                try { this.scroll(k); } catch (e) { /* handler error */ }
            }
            return;
        }
        if (!this.move || (now - d.t < TAP_MS && d.moved <= TAP_MOVE)) return;
        let ex = dx;
        let ey = dy;
        let dt = clamp(now - l.t, 10, 100);
        if (!d.on) {
            d.on = true;
            ex = pt.x - d.x0;
            ey = pt.y - d.y0;
            dt = Math.max(10, now - d.t);
        }
        const sp = Math.sqrt(ex * ex + ey * ey) / dt;
        this.v = this.mt && now - this.mt <= 100 ? 0.6 * sp + 0.4 * this.v : sp;
        this.mt = now;
        const g = G_MIN + (G_MAX - G_MIN) * clamp((this.v - V_LO) / (V_HI - V_LO), 0, 1);
        this.rx += ex * g;
        this.ry -= ey * g;
        const mx = this.rx < 0 ? Math.ceil(this.rx) : Math.floor(this.rx);
        const my = this.ry < 0 ? Math.ceil(this.ry) : Math.floor(this.ry);
        if (mx || my) {
            this.rx -= mx;
            this.ry -= my;
            try { this.move(mx, my); } catch (e) { /* handler error */ }
        }
    }
}

/**
 * Enables top-pad touch mode (FrontCCU.ccsControlTouchCCU) while the app is visible, disables on hide/off/shutdown.
 * Max 5 TOUCH_AKTIV writes per show so it never fights the HMI's own speller.
 */
class TouchMode {
    constructor(signals, log, opts) {
        this.signals = signals;
        this.log = log;
        this.now = (opts && opts.now) || Date.now;
        this.p = null;
        this.on = false;
        this.writes = 0;
        this.alive = 0;
        this.t = 0;
        this.ready = Promise.resolve()
            .then(() => signals.proxy(CCU_IFACE, '1'))
            .then((p) => {
                this.p = p;
                return this.write(false);
            }, (e) => {
                if (this.log && this.log.warn) this.log.warn('x5live touchpad mode: ' + e);
            });
    }

    want(on) {
        on = !!on;
        if (!on) this.writes = 0;
        if (on === this.on) return Promise.resolve();
        if (on && this.writes >= 5) return Promise.resolve();
        this.on = on;
        return this.ready.then(() => this.write(on));
    }

    lost() {
        if (this.on && this.writes < 5 && this.now() - this.t > 1500) {
            this.on = false;
            this.want(true);
        }
    }

    write(on) {
        if (!this.p) return Promise.resolve();
        if (on) this.writes++;
        this.t = this.now();
        this.alive = (this.alive + 1) % 15;
        const v = {
            aliveControlTouchZBEFrontSide: this.alive,
            controlTouchActiveFrontSide: on ? 'TOUCH_AKTIV' : 'TOUCH_NICHT_AKTIV',
            controlIcon: 15,
        };
        return this.signals.set(this.p, 'ccsControlTouchCCU', v).then(() => {
            if (this.log && this.log.info) this.log.info('x5live touchpad mode ' + v.controlTouchActiveFrontSide);
        }, (e) => {
            if (this.log && this.log.warn) this.log.warn('x5live touchpad mode ' + v.controlTouchActiveFrontSide + ': ' + e);
        });
    }
}

/**
 * createTouchpad({ signals?, log?, now?, onMove?, onTap?, onScroll?, wanted?, noStatsTimer? }) ->
 *   { handlers, feed, sync, attach, pad, touchMode, IFACE, CCU_IFACE, FIELDS, MODE }
 */
function createTouchpad(o) {
    o = o || {};
    const log = o.log;
    const now = o.now || Date.now;
    const directCallbacks = !!(o.onMove || o.onTap || o.onScroll);
    const hooks = {
        move: o.onMove || null,
        tap: o.onTap || null,
        scroll: o.onScroll || null,
        wanted: o.wanted || (() => directCallbacks),
    };
    const stats = { frames: 0, mode0: 0, moves: 0, scrolls: 0, taps: 0 };

    const pad = new Touchpad(
        (dy) => {
            stats.scrolls++;
            if (hooks.scroll) hooks.scroll(dy);
        },
        (dx, dy) => {
            stats.moves++;
            if (hooks.move) hooks.move(dx, dy);
        },
        () => {
            stats.taps++;
            if (hooks.tap) hooks.tap();
        }
    );

    const touchMode = o.signals && typeof o.signals.proxy === 'function' && typeof o.signals.set === 'function'
        ? new TouchMode(o.signals, log, { now: now })
        : null;

    if (!o.noStatsTimer && typeof setInterval === 'function') {
        const iv = setInterval(() => {
            if (!stats.frames) return;
            if (log && log.info) {
                log.info('x5live touchpad: frames=' + stats.frames + ' mode0=' + stats.mode0 +
                    ' moves=' + stats.moves + ' scrolls=' + stats.scrolls + ' taps=' + stats.taps);
            }
            stats.frames = 0;
            stats.mode0 = 0;
            stats.moves = 0;
            stats.scrolls = 0;
            stats.taps = 0;
        }, 5000);
        if (iv && typeof iv.unref === 'function') iv.unref();
    }

    function feed(_field, v) {
        if (!hooks.wanted()) {
            pad.reset();
            if (touchMode) touchMode.want(false);
            return;
        }
        stats.frames++;
        if (v && v.statusSystemModeFrontSide !== MODE && v.statusSystemModeFrontSide !== 15) {
            stats.mode0++;
            if (touchMode) touchMode.lost();
        }
        pad.feed(v, now());
    }

    function sync() {
        const w = !!hooks.wanted();
        if (!w) pad.reset();
        if (touchMode) return touchMode.want(w);
        return Promise.resolve();
    }

    function attach(nextHooks) {
        if (nextHooks) {
            if (nextHooks.move !== undefined) hooks.move = nextHooks.move;
            if (nextHooks.tap !== undefined) hooks.tap = nextHooks.tap;
            if (nextHooks.scroll !== undefined) hooks.scroll = nextHooks.scroll;
            if (nextHooks.wanted !== undefined) hooks.wanted = nextHooks.wanted;
        }
        return sync();
    }

    const handlers = {};
    FIELDS.forEach((f) => {
        handlers[f] = (v) => {
            try { feed(f, v); } catch (e) { if (log && log.warn) log.warn('x5live touchpad ' + f + ' err: ' + (e && e.message)); }
        };
    });

    return {
        handlers: handlers,
        feed: feed,
        sync: sync,
        attach: attach,
        pad: pad,
        touchMode: touchMode,
        IFACE: IFACE,
        CCU_IFACE: CCU_IFACE,
        FIELDS: FIELDS,
        MODE: MODE,
    };
}

/**
 * Attaches the touchpad pointer dot, focus tracking, tap activation, 2-finger scroll and TouchMode lifecycle
 * to the CID Display (both full-screen GPU chrome and fallback canvas).
 */
function attachPointer(opts) {
    const ctx = opts.ctx;
    const touchpad = opts.touchpad;
    const powerOn = opts.powerOn;
    const tapAt = opts.tapAt;
    const selectTab = opts.selectTab;
    const getTab = opts.getTab;
    const renderMain = opts.renderMain;
    const log = opts.log;
    const d = ctx && ctx.display;

    let ptr = null;
    let ptrPaint = null;
    let ptrHide = null;
    let scrollAcc = 0;

    const padWanted = () => (
        powerOn() &&
        ctx.settings.get('touchpad') !== 'off' &&
        !ctx.isSimulator &&
        !!(d && typeof d.own === 'function' && d.own() && typeof d.active === 'function' && d.active('MAIN'))
    );

    const ptrShown = () => !!(
        ptr &&
        Date.now() - ptr.t < PTR_MS &&
        powerOn() &&
        ctx.settings.get('touchpad') !== 'off'
    );

    const paintDisplay = () => {
        if (!d) return;
        d.lastWords = null;
        try {
            if (d.sheet && typeof d._paintSheet === 'function') d._paintSheet();
            else if (typeof d._repaint === 'function') d._repaint();
        } catch (e) {
            if (log && log.warn) log.warn('x5live cursor paint: ' + (e && e.message));
        }
    };

    const pointAt = () => {
        if (!d || typeof d.own !== 'function' || !d.own() || !ptr) return;
        if (d.sheet) {
            const tabs = (d.chromeRec && d.chromeRec.tabRects) || [];
            let hitTab = null;
            for (let i = 0; i < tabs.length; i++) {
                const tb = tabs[i];
                if (ptr.x >= tb.x && ptr.x < tb.x + tb.w && ptr.y >= tb.y && ptr.y < tb.y + tb.h) {
                    hitTab = tb.i;
                    break;
                }
            }
            d.focusTab = hitTab;
            return;
        }
        if (typeof d._ring !== 'function' || typeof d._rectOf !== 'function' || typeof d._focus !== 'function') return;
        const ring = d._ring();
        let best = null;
        let area = Infinity;
        for (let i = 0; i < ring.length; i++) {
            const q = ring[i];
            if (q.scroll) continue;
            const r = d._rectOf(q);
            if (r && ptr.x >= r.x && ptr.x < r.x + r.w && ptr.y >= r.y && ptr.y < r.y + r.h && r.w * r.h < area) {
                best = q;
                area = r.w * r.h;
            }
        }
        if ((best ? best.k : null) !== d.focusKey) {
            d.pointing = true;
            try { d._focus(best); } finally { d.pointing = false; }
        }
    };

    const onMove = (dx, dy) => {
        if (!powerOn() || ctx.settings.get('touchpad') === 'off') return;
        if (d && typeof d.own === 'function' && d.own() && d.place) {
            const pl = d.place;
            const minX = Math.max(0, 84 - (pl.x || 0));
            if (!ptrShown()) {
                let startX = Math.round((minX + pl.w) / 2);
                let startY = Math.round(pl.h / 2);
                if (!d.sheet && typeof d._ring === 'function' && typeof d._rectOf === 'function') {
                    const at = d._ring().find((q) => q.k === d.focusKey);
                    const r = at && d._rectOf(at);
                    if (r) {
                        const cx = r.x + r.w / 2;
                        const cy = r.y + r.h / 2;
                        if (cx >= minX && cx < pl.w && cy >= 0 && cy < pl.h) {
                            startX = cx;
                            startY = cy;
                        }
                    }
                }
                ptr = { x: startX, y: startY, t: 0 };
            }
            ptr.x = clamp(ptr.x + dx, minX, pl.w - 1);
            ptr.y = clamp(ptr.y + dy, 0, pl.h - 1);
            ptr.t = Date.now();
            pointAt();
            if (!ptrPaint) {
                ptrPaint = setTimeout(() => {
                    ptrPaint = null;
                    paintDisplay();
                }, 30);
            }
            if (ptrHide) clearTimeout(ptrHide);
            ptrHide = setTimeout(() => {
                ptrHide = null;
                paintDisplay();
            }, PTR_MS + 50);
            return;
        }
        const nowMs = Date.now();
        if (!ptrShown()) ptr = { x: 800, y: 260, t: 0 };
        ptr.x = clamp(ptr.x + dx, 0, 1599);
        ptr.y = clamp(ptr.y + dy, 0, 519);
        ptr.t = nowMs;
        if (!ptrPaint) {
            ptrPaint = setTimeout(() => {
                ptrPaint = null;
                try { if (renderMain) renderMain(); } catch (e) { if (log && log.warn) log.warn('x5live cursor paint: ' + (e && e.message)); }
            }, 40);
        }
    };

    const onTap = () => {
        if (!ptrShown()) return false;
        ptr.t = Date.now();
        if (d && typeof d.own === 'function' && d.own() && d.place) {
            const pl = d.place;
            const barH = typeof d.barH === 'function' ? d.barH() : 0;
            if (barH > 0 && ptr.y >= pl.h - barH && typeof d.buttons === 'function') {
                const btns = d.buttons();
                for (let i = 0; i < btns.length; i++) {
                    const b = btns[i];
                    const bx = b.x - (d.barOff || 0) - (pl.x || 0);
                    if (ptr.x >= bx && ptr.x < bx + b.w) {
                        if (log && log.info) log.info('x5live cursor bar ' + b.id);
                        d._click(b.id);
                        return true;
                    }
                }
            }
            const tabs = (d.chromeRec && d.chromeRec.tabRects) || [];
            for (let i = 0; i < tabs.length; i++) {
                const tb = tabs[i];
                if (ptr.x >= tb.x && ptr.x < tb.x + tb.w && ptr.y >= tb.y && ptr.y < tb.y + tb.h) {
                    if (log && log.info) log.info('x5live cursor tab ' + tb.i);
                    d._openTab(tb.i);
                    return true;
                }
            }
            if (d.sheet) {
                const lx = (ptr.x - pl.ox) / pl.scale;
                const ly = (ptr.y - pl.oy) / pl.scale;
                const tgts = d.sheetTargets || [];
                let best = null;
                let area = Infinity;
                for (let i = 0; i < tgts.length; i++) {
                    const q = tgts[i];
                    if (lx >= q.x && lx < q.x + q.w && ly >= q.y && ly < q.y + q.h && q.w * q.h < area) {
                        best = q;
                        area = q.w * q.h;
                    }
                }
                if (best) {
                    if (log && log.info) log.info('x5live cursor sheet ' + Math.round(lx) + ',' + Math.round(ly));
                    d._sheetResult(() => best.act());
                    return true;
                }
                return false;
            }
            pointAt();
            const p = typeof d._ring === 'function' ? d._ring().find((q) => q.k === d.focusKey && !q.scroll) : null;
            if (p) {
                if (log && log.info) log.info('x5live cursor press ' + p.k);
                if (p.tab != null) d._openTab(p.tab);
                else if (p.tgt) {
                    d.pressed = p.k;
                    d.pressedT = Date.now();
                    paintDisplay();
                    setTimeout(() => paintDisplay(), 320);
                    Promise.resolve(p.tgt.run()).catch((e) => { if (log && log.warn) log.warn('target: ' + e); });
                } else if (p.bar) {
                    d._click(p.bar);
                }
                return true;
            }
            const lx = (ptr.x - pl.ox) / pl.scale;
            const ly = (ptr.y - pl.oy) / pl.scale;
            if (lx >= 0 && lx < 1600 && ly >= 0 && ly < 520 + (pl.extra || 0)) {
                if (log && log.info) log.info('x5live cursor tap ' + Math.round(lx) + ',' + Math.round(ly));
                if (tapAt) tapAt(lx, ly);
                return true;
            }
            return false;
        }
        if (tapAt) tapAt(ptr.x, ptr.y);
        return true;
    };

    const onScroll = (dy) => {
        if (!powerOn() || ctx.settings.get('touchpad') === 'off') return;
        if (d && d.sheet) {
            if (typeof d.sheet.scroll === 'function') {
                d.sheet.scroll(dy);
                if (typeof d.sheet.release === 'function') d.sheet.release();
                paintDisplay();
                return;
            }
            if (typeof d.sheet.move === 'function') {
                scrollAcc += dy;
                let moved = false;
                while (Math.abs(scrollAcc) >= 55) {
                    const s = scrollAcc > 0 ? 1 : -1;
                    scrollAcc -= s * 55;
                    d.sheet.move(s);
                    moved = true;
                }
                if (moved) paintDisplay();
                return;
            }
        }
        scrollAcc += dy;
        if (Math.abs(scrollAcc) >= 90 && selectTab && getTab) {
            const s = scrollAcc > 0 ? 1 : -1;
            scrollAcc = 0;
            selectTab((getTab() + s + 4) % 4);
        }
    };

    if (d && typeof d._drawChrome === 'function') {
        const origDrawChrome = d._drawChrome.bind(d);
        d._drawChrome = (r) => {
            origDrawChrome(r);
            if (ptrShown() && typeof d.own === 'function' && d.own()) {
                r.xf(1, 0, 0);
                r.circle(ptr.x, ptr.y, 22, [255, 255, 255, 46]);
                r.circle(ptr.x, ptr.y, 11, [0, 0, 0, 115]);
                r.circle(ptr.x, ptr.y, 8, '#FFFFFF');
                r.xf();
            }
        };
    }

    if (d && typeof d._ccu === 'function') {
        const origCcu = d._ccu.bind(d);
        d._ccu = (v) => {
            if (v && ptrShown()) {
                const k = Number(v.frontRotaryEncoderOperation);
                const pb = Number(v.frontRotaryEncoderPushButton);
                const df = Number(v.frontRotaryEncoderDeflection);
                if (pb !== 15 || df !== 15) {
                    const L = d.ccuLast;
                    let dKnob = L ? ((k - L.k + 32768) & 0xffff) - 32768 : 0;
                    if (Math.abs(dKnob) > 64) dKnob = 0;
                    const down = (x) => x === 1 || x === 2;
                    const press = down(pb) && !(L && down(L.pb));
                    const TILT_MAP = { 1: 'N', 2: 'N', 4: 'E', 5: 'E', 7: 'S', 8: 'S', 10: 'W', 11: 'W' };
                    const tilt = TILT_MAP[df] && !(L && TILT_MAP[L.df] === TILT_MAP[df]) ? TILT_MAP[df] : null;
                    if (dKnob || tilt) {
                        ptr.t = 0;
                        d.lastWords = null;
                    } else if (press && d.sheet) {
                        if (onTap()) {
                            d.ccuLast = { k: k, pb: pb, df: df };
                            return;
                        }
                    }
                }
            }
            return origCcu(v);
        };
    }

    if (touchpad) {
        touchpad.attach({ wanted: padWanted, move: onMove, tap: onTap, scroll: onScroll });
        if (ctx.ui && typeof ctx.ui.onVisible === 'function') ctx.ui.onVisible(() => touchpad.sync());
        if (ctx.ui && typeof ctx.ui.onFocus === 'function') ctx.ui.onFocus(() => touchpad.sync());
        if (ctx.settings && typeof ctx.settings.onChange === 'function') {
            ctx.settings.onChange((k) => {
                if (k === 'touchpad' || k === 'appPower') {
                    if (!padWanted() && ptr) {
                        ptr.t = 0;
                        if (d && typeof d.own === 'function' && d.own()) paintDisplay();
                    }
                    touchpad.sync();
                }
            });
        }
        if (ctx.app && typeof ctx.app.on === 'function') {
            ctx.app.on('shutdown', () => {
                if (touchpad.touchMode) touchpad.touchMode.want(false);
            });
        }
        if (typeof setInterval === 'function') {
            const iv = setInterval(() => {
                try { touchpad.sync(); } catch (e) { if (log && log.warn) log.warn('x5live touchpad sync: ' + (e && e.message)); }
            }, 500);
            if (iv && typeof iv.unref === 'function') iv.unref();
        }
    }

    return {
        drawFallback(cv) {
            if ((!d || typeof d.own !== 'function' || !d.own()) && ptrShown() && cv && typeof cv.circle === 'function') {
                cv.circle(ptr.x, ptr.y, 14, [0, 0, 0, 115]);
                cv.circle(ptr.x, ptr.y, 10, '#FFFFFF');
            }
        },
        ptrShown: ptrShown,
        _onMove: onMove,
        _onTap: onTap,
        _onScroll: onScroll,
    };
}

module.exports = {
    Touchpad: Touchpad,
    TouchMode: TouchMode,
    createTouchpad: createTouchpad,
    attachPointer: attachPointer,
    IFACE: IFACE,
    CCU_IFACE: CCU_IFACE,
    FIELDS: FIELDS,
    MODE: MODE,
    PTR_MS: PTR_MS,
};
