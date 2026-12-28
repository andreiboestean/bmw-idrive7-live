'use strict';
/**
 * KombiCluster (ab_x5cluster) - Dedicated fullscreen curved KOMBI cluster app for BMW G05 45e.
 * 100% read-only SOME/IP via kit/mgu.run + kit/signals.watch.
 * Keeps z=1..5 on cluster-render `panel` so BMW Live radar/B58/TPMS alerts at z=6..8 always render on top.
 * Safe default on car: autostart=false, mode='off'.
 */
const fs = require('fs');
const path = require('path');
const mgu = require('./kit/mgu');
const signals = require('./kit/signals');
const { Canvas } = require('./kit/canvas');
const { ClusterClient } = require('./cluster_client');
const R = require('./cluster_renderer');
const OEM = require('./oem_layers');
const oemCutoutsNow = require('./oem_dials').cutoutsFor, oemLook = require('./oem_dials').lookOf, oemMid = require('./oem_dials').midOf;
const LOG_SENDER = require('./log_sender');
const CAL = require('./cal_store');
const SCREEN = require('./screen');

const driveModeOf = require('./drive_mode').driveModeOf;
const VERSION = '0.4.4';
const LOG_FIRST_MS = 60000, LOG_EVERY_MS = 30 * 60000, LOG_ERR_GAP_MS = 10 * 60000;
const LOG_RETRY_MS = [60000, 120000, 300000, 600000];
const WOC_STATUS_PATH = '/run/waze-on-cluster/status.json';
const OEM_CARD_DY = 24; // below the fade of the replica plate
const THEME_IDS = ['g05_hybrid', 'm_sport', 'electric'];

function pickNum(v, keys) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (!v || typeof v !== 'object') return null;
    for (let i = 0; i < keys.length; i++) {
        const x = v[keys[i]];
        if (typeof x === 'number' && isFinite(x)) return x;
    }
    return null;
}

function gearFromPowerTrain(v) {
    if (!v || typeof v !== 'object') return null;
    const raw = String(v.statusGearSelectionDrive || v.gearSelection || v.gear || '').toUpperCase();
    if (!raw) return null;
    if (raw === 'P' || raw.indexOf('PARK') >= 0) return 'P';
    if (raw === 'R' || raw.indexOf('REV') >= 0) return 'R';
    if (raw === 'N' || raw.indexOf('NEUT') >= 0) return 'N';
    if (raw === 'D' || raw.indexOf('DRIVE') >= 0 || /^_\d$/.test(raw)) return 'D';
    if (raw === 'S' || raw.indexOf('SPORT') >= 0) return 'S';
    return null;
}

function readWocStatus() {
    try {
        const st = fs.statSync(WOC_STATUS_PATH);
        if (Date.now() - st.mtimeMs > 15000) return { state: 'stale' };
        return JSON.parse(fs.readFileSync(WOC_STATUS_PATH, 'utf8'));
    } catch (e) {
        return { state: 'none' };
    }
}

function asBuffer(u8) { return Buffer.from(u8.buffer, u8.byteOffset, u8.length); }

async function background(ctx) {
    const rawLog = ctx.log || { info: () => {}, warn: () => {}, error: () => {} };
    const logBuf = LOG_SENDER.createLogBuffer(300);
    const log = {
        info: (m) => { logBuf.info(m); rawLog.info(m); },
        warn: (m) => { logBuf.warn(m); rawLog.warn(m); },
        error: (m) => { logBuf.error(m); rawLog.error(m); },
    };
    const settings = ctx.settings;
    const startedAt = Date.now();
    const dataDir = ctx.dataDir || '';
    const calStore = CAL.createCalStore(dataDir);
    // The last line the portal already has, so every upload continues where the previous one stopped, also after a restart
    const cursorFile = dataDir ? path.join(dataDir, 'log-cursor.json') : '';
    let lastSentLine = '';
    try { lastSentLine = String(JSON.parse(fs.readFileSync(cursorFile, 'utf8')).last || ''); } catch (e) { /* first run */ }
    const calUi = { active: false, target: 'map', guide: true };

    const state = {
        speed: 0, speedAt: 0, rpm: 0, rpmAt: 0, gear: 'P', driveMode: null, driveRaw: undefined, ready: false,
        soc: null, range: null, rangeEl: null, fuel: null, odo: null,
        oilC: null, coolantC: null, b12: null, outsideC: null, powerPct: null, powerAt: 0,
        tripKm: 0, lastOdo: null,
        bc: { cons1: null, spd1: null, cons2: null, spd2: null, consUnit: '', spdUnit: '', km: null, min: null }, // BMW's own trip computer
        tpms: { fl: null, fr: null, rl: null, rr: null },
        media: { title: '', artist: '', position: 0, duration: 0 },
    };

    const cr = new ClusterClient('ab_x5cluster');
    const rt = {
        active: false, hosted: false, cutoutSet: false,
        contourRef: 0, oem: false, leftOvRef: 0, rightOvRef: 0, bottomRef: 0, alertRef: 0,
        powerLogAt: 0, lastOvKey: '', lastRightKey: '', lastBotKey: '', lastAlertKey: '',
        woc: { state: 'none' }, lastWocAt: 0,
        lastStructKey: '',
        capsLine: 'waiting for cluster-render...',
        refusedReason: '',
        retryAt: 0, wantKey: '', wantAt: 0,
        logDueAt: 0, logFails: 0, errReason: '', errSentAt: 0, wasActive: false,
        logSending: false,
        logNotice: '',
        logNoticeErr: false,
        logNoticeAt: 0,
    };

    const oem = OEM.createOemLayers(cr, Canvas);
    const leftOvCv = new Canvas(R.RECT_LEFT_OV.w, R.RECT_LEFT_OV.h);
    const rightOvCv = new Canvas(R.RECT_RIGHT_OV.w, R.RECT_RIGHT_OV.h);
    const bottomCv = new Canvas(R.RECT_BOTTOM.w, R.RECT_BOTTOM.h);
    const alertCv = new Canvas(R.RECT_ALERT.w, R.RECT_ALERT.h);

    function currentLang() {
        const l = settings.get('lang') || 'auto';
        if (l === 'ro' || l === 'ru' || l === 'en') return l;
        const sys = ctx.system && typeof ctx.system.language === 'function' ? String(ctx.system.language() || '') : '';
        if (sys.indexOf('ru') === 0) return 'ru';
        if (sys.indexOf('en') === 0) return 'en';
        return 'ro';
    }

    function readFlags() {
        const dialStyle = settings.get('dialStyle') || 'oem_poly';
        const speedMode = settings.get('showSpeed') || 'on';
        return {
            mode: settings.get('mode') || 'off',
            dialStyle: dialStyle,
            theme: settings.get('theme') || 'g05_hybrid',
            // 'on' = automatic: the genuine speed is always visible next to the genuine dials, so no second one there
            speedMode: speedMode,
            showSpeed: speedMode === 'always' && dialStyle === 'oem_poly', // the replica has its own digits
            showConsumption: (settings.get('showConsumption') || 'on') !== 'off',
            rightWidget: settings.get('rightWidget') || 'bc',
            centerView: dialStyle === 'custom_m' && settings.get('centerView') === 'bmw' ? 'bmw' : 'map',
            showAlerts: (settings.get('showAlerts') || 'on') !== 'off',
            mapHost: (settings.get('mapHost') || 'on') !== 'off',
            showMask: dialStyle === 'custom_m' || (settings.get('showMask') || 'on') !== 'off',
            bottomOem: dialStyle === 'custom_m' || (settings.get('bottomStrip') || 'oem') !== 'full',
            autoLogs: (settings.get('autoLogs') || 'on') !== 'off',
        };
    }

    function shouldRun() {
        const m = settings.get('mode') || 'off';
        if (m === 'off') return { ok: false, why: 'off' };
        if (!cr.hasPanel()) return { ok: false, why: 'no_renderer' };
        if (settings.get('dialStyle') === 'custom_m') {
            // It covers the genuine speed and dials: only with windows for the telltales, and only while the car sends its speed
            if (!cr.caps.cutout) return { ok: false, why: 'no_renderer' };
            if (!OEM.speedFresh(state, Date.now())) return { ok: false, why: 'no_speed' };
        }
        if (m === 'parked') {
            if (state.gear !== 'P') return { ok: false, why: 'gear' };
            if (!(typeof state.speed === 'number' && Math.abs(state.speed) < 0.5)) return { ok: false, why: 'moving' };
        }
        return { ok: true, why: 'ok' };
    }

    function dropRef(key) {
        if (rt[key]) {
            try { cr.drop(rt[key]); } catch (e) { /* */ }
            rt[key] = 0;
        }
    }

    function teardown(reason) {
        if (!rt.active && !rt.hosted && !rt.cutoutSet) return;
        if (rt.hosted) { try { cr.unhost('map'); } catch (e) { /* */ } }
        if (rt.cutoutSet) { for (let ci = 0; ci < 8; ci++) { try { cr.cutout('panel', null, ci); } catch (e) { /* */ } } }
        oem.stop(); rt.oem = false;
        ['contourRef', 'leftOvRef', 'rightOvRef', 'bottomRef', 'alertRef'].forEach(dropRef);
        rt.active = false; rt.hosted = false; rt.cutoutSet = false;
        rt.lastStructKey = '';
        rt.lastOvKey = ''; rt.lastRightKey = ''; rt.lastBotKey = ''; rt.lastAlertKey = '';
        log.info('kombicluster: stopped (' + (reason || 'off') + ')');
    }

    function ensureStarted() {
        const f = readFlags(), own = f.dialStyle === 'custom_m';
        const cal = calStore.get();
        const structKey = own ? [f.dialStyle, f.mapHost, f.showAlerts, cal.turn.dx, cal.turn.dy, cal.turn.dw].join('|') : [
            f.dialStyle, f.bottomOem, f.mapHost, f.showMask, f.showAlerts,
            cal.map.insetX, cal.map.topY, cal.map.botY, cal.map.feather,
            cal.dials.insetX, cal.dials.dy,
            cal.turn.dx, cal.turn.dy, cal.turn.dw,
            cal.bottom.dy,
        ].join('|');

        if (rt.active && rt.lastStructKey !== structKey) {
            // A rebuild makes the map blink, so a series of calibration taps gives one rebuild, after the last tap
            if (rt.wantKey !== structKey) { rt.wantKey = structKey; rt.wantAt = Date.now(); }
            if (Date.now() - rt.wantAt >= 400) teardown('reconfigure');
        } else {
            rt.wantKey = '';
        }

        if (!rt.active) {
            if (Date.now() < rt.retryAt) return;
            if (cr.caps.cutout) {
                if (own || f.dialStyle === 'oem_poly') {
                    const cuts = own ? oemCutoutsNow(oemLook(state), f.centerView, !!(f.showAlerts && R.activeAlert(state, currentLang()))) : R.oemCutoutsFor(cal);
                    rt.cuts = cuts;
                    let any = false;
                    for (let ci = 0; ci < cuts.length; ci++) {
                        if (cr.cutout('panel', cuts[ci], ci)) any = true;
                    }
                    rt.cutoutSet = any;
                } else if (f.bottomOem) {
                    rt.cutoutSet = cr.cutout('panel', R.bottomCutoutFor(cal), 0);
                }
            }
            if (own) {
                oem.setWindow(rt.cutoutSet ? oemMid(rt.cuts) : null);
                rt.oem = oem.start(state);
                if (!rt.oem) { rt.active = true; teardown('no_layers'); rt.retryAt = Date.now() + 10000; return; }
            } else if (f.showMask) {
                rt.contourRef = cr.effect({
                    target: 'panel', klass: 'overlay', z: 1,
                    x: 0, y: 0, w: 1920, h: 720,
                    fs: R.contourShader(f.bottomOem, f.dialStyle, cal.map, cal),
                });
            }
            if (!f.bottomOem) {
                const br = CAL.applyRect(R.RECT_BOTTOM, 0, cal.bottom.dy, 100, 1920, 720);
                rt.bottomRef = cr.image({
                    target: 'panel', klass: 'overlay', z: 3,
                    x: br.x, y: br.y, w: br.w, h: br.h,
                    iw: R.RECT_BOTTOM.w, ih: R.RECT_BOTTOM.h, fps: 2, sampling: 'bilinear',
                });
            }
            if (f.mapHost && cr.supportsHosting()) {
                const hostOpts = Object.assign({ target: 'map' }, R.hostRectFor(own ? null : cal), {
                    layout: cr.caps.host_layout ? 'ab_x5cluster/full' : 'woc/panel',
                });
                if (f.showAlerts) Object.assign(hostOpts, R.hostCardFor(own ? { turn: Object.assign({}, cal.turn, { dy: cal.turn.dy + OEM_CARD_DY }) } : cal));
                rt.hosted = cr.host('panel', hostOpts);
            }
            rt.active = true;
            rt.lastStructKey = structKey;
            log.info('kombicluster: started theme=' + f.theme + ' dials=' + f.dialStyle +
                ' speed=' + Number(f.showSpeed) + ' cons=' + Number(f.showConsumption) +
                ' widget=' + f.rightWidget + ' alerts=' + Number(f.showAlerts) +
                ' hosted=' + Number(rt.hosted) + ' cutout=' + Number(rt.cutoutSet));
        }

        if (!f.showSpeed) {
            dropRef('leftOvRef'); rt.lastOvKey = '';
        } else if (!rt.leftOvRef) {
            rt.leftOvRef = cr.image({
                target: 'panel', klass: 'overlay', z: 4,
                x: R.RECT_LEFT_OV.x, y: R.RECT_LEFT_OV.y, w: R.RECT_LEFT_OV.w, h: R.RECT_LEFT_OV.h,
                iw: R.RECT_LEFT_OV.w, ih: R.RECT_LEFT_OV.h, fps: 10, sampling: 'bilinear',
            });
            rt.lastOvKey = '';
        }

        if (!f.showConsumption) {
            dropRef('rightOvRef'); rt.lastRightKey = '';
        } else if (!rt.rightOvRef) {
            rt.rightOvRef = cr.image({
                target: 'panel', klass: 'overlay', z: 4,
                x: R.RECT_RIGHT_OV.x, y: R.RECT_RIGHT_OV.y, w: R.RECT_RIGHT_OV.w, h: R.RECT_RIGHT_OV.h,
                iw: R.RECT_RIGHT_OV.w, ih: R.RECT_RIGHT_OV.h, fps: 4, sampling: 'bilinear',
            });
            rt.lastRightKey = '';
        }

        const lc = currentLang();
        const alertObj = f.showAlerts ? R.activeAlert(state, lc) : null;
        if (!alertObj) {
            dropRef('alertRef'); rt.lastAlertKey = '';
        } else {
            if (!rt.alertRef) {
                rt.alertRef = cr.image({
                    target: 'panel', klass: 'overlay', z: 5,
                    x: R.RECT_ALERT.x, y: R.RECT_ALERT.y, w: R.RECT_ALERT.w, h: R.RECT_ALERT.h,
                    iw: R.RECT_ALERT.w, ih: R.RECT_ALERT.h, fps: 2, sampling: 'bilinear',
                });
                rt.lastAlertKey = '';
            }
            const ak = alertObj.text + '|' + alertObj.col;
            if (rt.alertRef && ak !== rt.lastAlertKey) {
                rt.lastAlertKey = ak;
                R.drawAlertBanner(alertCv, alertObj);
                cr.pixels(rt.alertRef, asBuffer(alertCv.d));
            }
        }

        // The replica's windows follow the look (icons above or below the speed), the middle view and a warning of ours
        if (own && rt.cutoutSet) {
            const want = oemCutoutsNow(oemLook(state), f.centerView, !!alertObj);
            const same = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
            const diff = want.map((c, i) => i).filter((i) => !same(want[i], rt.cuts[i]));
            let ok = true;
            diff.forEach((i) => { if (!cr.cutout('panel', want[i], i)) ok = false; });
            if (!ok) { teardown('cutout'); rt.retryAt = Date.now() + 10000; return; } // half-moved windows would hide telltales
            rt.cuts = want;
            oem.setWindow(oemMid(want));
        }

        const guideOn = !!(calUi.active && calUi.guide);
        if (rt.leftOvRef) {
            const sr = CAL.applyRect(R.RECT_LEFT_OV, cal.speed.dx, cal.speed.dy, cal.speed.scale, 1920, 720);
            const ovKey = [f.theme, lc, Math.round(state.speed || 0), state.gear, state.driveMode, sr.x, sr.y, sr.w, sr.h, guideOn && calUi.target === 'speed'].join('|');
            if (ovKey !== rt.lastOvKey) {
                rt.lastOvKey = ovKey;
                cr.set(rt.leftOvRef, { x: sr.x, y: sr.y, w: sr.w, h: sr.h });
                R.drawLeftOverlay(leftOvCv, state, f.theme, lc);
                if (guideOn && calUi.target === 'speed') R.drawCalFrame(leftOvCv, 'SPEED');
                cr.pixels(rt.leftOvRef, asBuffer(leftOvCv.d));
            }
        }

        if (rt.rightOvRef) {
            const rr = CAL.applyRect(own ? (R.isBc(f.rightWidget) ? R.RECT_RIGHT_BC : R.RECT_RIGHT_OWN) : R.RECT_RIGHT_OV, cal.right.dx, cal.right.dy, cal.right.scale, 1920, 720);
            const rk = [f.theme, lc, f.rightWidget, state.range, state.rangeEl, state.fuel, state.tripKm.toFixed(1), state.odo, JSON.stringify(state.bc),
                state.oilC, state.coolantC, state.soc, state.b12,
                state.tpms.fl, state.tpms.fr, state.tpms.rl, state.tpms.rr,
                state.media.title, state.media.artist, Math.floor((state.media.position || 0) / 2),
                rr.x, rr.y, rr.w, rr.h, own, guideOn && calUi.target === 'right'].join('|');
            if (rk !== rt.lastRightKey) {
                rt.lastRightKey = rk;
                cr.set(rt.rightOvRef, { x: rr.x, y: rr.y, w: rr.w, h: rr.h });
                R.drawRightOverlay(rightOvCv, state, f.theme, f.rightWidget, lc, own);
                if (guideOn && calUi.target === 'right') R.drawCalFrame(rightOvCv, 'BC / RIGHT');
                cr.pixels(rt.rightOvRef, asBuffer(rightOvCv.d));
            }
        }

        if (rt.alertRef) {
            const ar = CAL.applyRect(R.RECT_ALERT, cal.alert.dx, cal.alert.dy + (own ? OEM_CARD_DY : 0), 100, 1920, 720);
            cr.set(rt.alertRef, { x: ar.x, y: ar.y, w: ar.w, h: ar.h });
        }

        if (rt.bottomRef) {
            const bk = [f.theme, state.range, state.gear, state.driveMode, state.outsideC, Math.floor(Date.now() / 15000), guideOn && calUi.target === 'bottom'].join('|');
            if (bk !== rt.lastBotKey) {
                rt.lastBotKey = bk;
                R.drawBottomBar(bottomCv, state, f.theme);
                if (guideOn && calUi.target === 'bottom') R.drawCalFrame(bottomCv, 'BOTTOM');
                cr.pixels(rt.bottomRef, asBuffer(bottomCv.d));
            }
        }
    }

    function readLines() {
        const disk = LOG_SENDER.readDiskLog(dataDir, 'ab_x5cluster', 1500);
        return disk.length ? disk : logBuf.lines();
    }

    /** By hand: the whole log. auto = { trigger, reason }: only what the portal does not have yet. */
    function sendLogsNow(onDone, auto) {
        if (rt.logSending) return false;
        const f = readFlags();
        log.info('kombicluster snapshot: v=' + VERSION + ' backend=' + cr.backend + ' targets=' + cr.targets +
            ' caps=' + rt.capsLine + ' woc=' + (rt.woc.state || 'none') +
            ' mode=' + f.mode + ' active=' + Number(rt.active) + ' hosted=' + Number(rt.hosted) +
            ' dials=' + f.dialStyle + ' speed=' + Number(f.showSpeed) +
            ' cons=' + Number(f.showConsumption) + ' widget=' + f.rightWidget +
            ' alerts=' + Number(f.showAlerts) + ' mask=' + Number(f.showMask) +
            ' bottom=' + (f.bottomOem ? 'oem' : 'full') + ' refused=' + (rt.refusedReason || '-') + ' drive=' + String(state.driveRaw) + ' range=' + state.range + '/' + state.rangeEl +
            ' fuel=' + state.fuel + ' soc=' + state.soc + ' oil=' + state.oilC + ' v12=' + state.b12 + ' gear=' + state.gear + ' spd=' + Math.round(state.speed || 0) + ' power=' + state.powerPct + ' rpm=' + Math.round(state.rpm || 0) + ' cal=' + calStore.summary());
        const all = readLines();
        const lines = auto ? LOG_SENDER.linesAfter(all, lastSentLine) : all;
        rt.logSending = true;
        rt.logNotice = '';
        rt.logNoticeErr = false;
        const rssMb = typeof process.memoryUsage === 'function' ? Math.round(process.memoryUsage().rss / (1024 * 1024)) : null;
        const payload = {
            at: new Date().toISOString(),
            app: 'KombiCluster ' + VERSION,
            trigger: auto ? auto.trigger : 'manual',
            reason: auto ? auto.reason : 'KombiCluster diagnostics',
            stats: { upMin: Math.floor((Date.now() - startedAt) / 60000), rssMb: rssMb },
            lines: lines,
        };
        LOG_SENDER.postLogs(dataDir, payload, (err) => {
            rt.logSending = false;
            rt.logNoticeAt = Date.now();
            if (err) {
                rt.logNoticeErr = true;
                rt.logNotice = err.code === 'NO_LIVE' ? 'NO_LIVE' : (err.message || 'upload error');
                if (rt.logNotice !== rt.lastLogErr) { rt.lastLogErr = rt.logNotice; log.warn('kombicluster log upload failed: ' + (err.message || 'upload error')); }
            } else {
                rt.logNoticeErr = false;
                rt.logNotice = lines.length + ' lines';
                rt.lastLogErr = '';
                lastSentLine = lines[lines.length - 1] || lastSentLine;
                if (cursorFile) { try { fs.writeFileSync(cursorFile, JSON.stringify({ last: lastSentLine })); } catch (e) { /* */ } }
            }
            if (onDone) onDone(err);
        });
        return true;
    }

    /** Something went wrong: send within seconds, at most once every 10 min (the periodic upload brings the rest). */
    function requestAutoLogs(reason) {
        if (rt.errReason || (rt.errSentAt && Date.now() - rt.errSentAt < LOG_ERR_GAP_MS)) return;
        rt.errReason = String(reason).slice(0, 120);
        rt.logDueAt = Math.min(rt.logDueAt || Infinity, Date.now() + 5000); // the lines right after the error go along
    }

    /** Permanent logs: 1 min after start, every 30 min, and when the picture goes off. Nothing new = nothing sent. */
    function autoLogs(now) {
        if (!rt.logDueAt) rt.logDueAt = now + LOG_FIRST_MS;
        if (rt.wasActive && !rt.active && now >= rt.retryAt) rt.logDueAt = Math.min(rt.logDueAt, now + 5000);
        rt.wasActive = rt.active;
        if (now < rt.logDueAt || rt.logSending) return;
        rt.logDueAt = now + LOG_EVERY_MS;
        if (!readFlags().autoLogs) { rt.errReason = ''; return; }
        const why = rt.errReason;
        if (!why && !rt.active && !LOG_SENDER.linesAfter(readLines(), lastSentLine).length) return;
        sendLogsNow((err) => {
            if (err) { // keep the lines and try again: the uplink can be missing for a while
                rt.logDueAt = Date.now() + LOG_RETRY_MS[Math.min(rt.logFails++, LOG_RETRY_MS.length - 1)];
                return;
            }
            rt.logFails = 0;
            if (why) { rt.errReason = ''; rt.errSentAt = Date.now(); }
        }, why ? { trigger: 'auto_error', reason: why } : { trigger: 'periodic', reason: 'KombiCluster permanent logs' });
    }

    function tick() {
        try { _tickInner(); } catch (e) {
            const m = 'tick err: ' + (e && e.message || e);
            if (m !== rt.lastTickErr) { rt.lastTickErr = m; log.error('kombicluster ' + m); } // 8 ticks/s: once per error
            requestAutoLogs(m);
        }
        try { autoLogs(Date.now()); } catch (e) { rt.logDueAt = Date.now() + LOG_EVERY_MS; }
    }
    function _tickInner() {
        const now = Date.now();
        if (now - rt.lastWocAt > 2000) {
            rt.lastWocAt = now;
            rt.woc = readWocStatus();
        }
        const gate = shouldRun();
        if (!gate.ok) {
            teardown(gate.why);
            return;
        }
        ensureStarted();
    }

    cr.on('ready', (caps) => {
        const flags = Object.keys(caps).filter((k) => caps[k]).join(',');
        rt.capsLine = cr.backend + ' | ' + (flags || 'basic');
        log.info('kombicluster ' + VERSION + ': connected (' + cr.backend + ', targets=' + cr.targets + ', caps=' + (flags || 'none') + ')');
        tick();
    });
    cr.on('disconnected', () => {
        rt.capsLine = 'disconnected';
        teardown('disconnect');
    });
    cr.on('hosting', (target, ev) => {
        log.info('kombicluster hosting target=' + target + ' state=' + (ev && ev.state || '') + ' reason=' + (ev && ev.reason || '-'));
    });
    cr.on('target', (target, st, holder) => {
        if (target === 'map' || target === 'panel') log.info('kombicluster target ' + target + '=' + st + ' holder=' + (holder || '-'));
    });
    cr.on('refused', (op, ref, reason) => {
        rt.refusedReason = op + ': ' + reason;
        log.warn('kombicluster refused op=' + op + ' ref=' + ref + ' reason=' + reason);
        // Without its windows, mask or map the picture would cover genuine dials: take it down, try again later
        if (op === 'host' || op === 'cutout' || (op === 'layer' && ref && (ref === rt.contourRef || oem.owns(ref)))) {
            teardown(op + '_refused');
            rt.retryAt = Date.now() + 10000;
        }
        requestAutoLogs('refused ' + op + ': ' + reason);
    });

    // 100% Read-only SOME/IP watches via kit/signals (exact G05 binary scaling)
    const watch = (iface, handlers, inst) => {
        if (!signals || typeof signals.watch !== 'function') return;
        try { signals.watch(iface, inst || '1', handlers, log); } catch (e) { /* optional */ }
    };

    watch('de.bmw.infotainment.vehicle.Vehicle2', {
        statusCarSpeed2: (v) => {
            const raw = pickNum(v, ['speedVehicleCentreOfGravity', 'actualValueSpeedVehicle', 'speedVehicle', 'speedDisplayed', 'speed', 'value']);
            if (raw !== null) {
                const scaled = v && (v.speedVehicleCentreOfGravity != null || v.actualValueSpeedVehicle != null);
                const kmh = scaled ? raw * 0.015625 : raw;
                if (kmh >= 0 && kmh < 400) { state.speed = kmh; state.speedAt = Date.now(); }
            }
        },
    });
    watch('de.bmw.infotainment.vehicle.CDS', {
        statusEngineSpeed2: (v) => {
            const raw = pickNum(v, ['actualValueRPMEngineCrankshaft', 'engineSpeed', 'rpm', 'value']);
            if (raw !== null) {
                const rpm = (v && v.actualValueRPMEngineCrankshaft != null) ? raw * 0.25 : raw;
                if (rpm >= 0 && rpm < 12000) { state.rpm = rpm; state.rpmAt = Date.now(); }
            }
        },
        statusEngineTemperature: (v) => {
            if (!v || typeof v !== 'object') return;
            if (typeof v.temperatureEngineOilDrive === 'number' && v.temperatureEngineOilDrive < 250) state.oilC = v.temperatureEngineOilDrive - 48;
            else if (typeof v.oilTemperature === 'number') state.oilC = v.oilTemperature;
            if (typeof v.temperatureEngineCoolantDrive === 'number' && v.temperatureEngineCoolantDrive < 250) state.coolantC = v.temperatureEngineCoolantDrive - 48;
            else if (typeof v.coolantTemperature === 'number') state.coolantC = v.coolantTemperature;
        },
        statusBattery2: (v) => {
            const n = pickNum(v, ['conditionBatteryChargingCondition', 'stateOfCharge', 'soc', 'value']);
            if (n !== null && n >= 0 && n <= 100) state.b12 = n;
        },
    });
    watch('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', {
        statusChargeOfBatteryHybrid: (v) => {
            const raw = pickNum(v, ['displayChargingConditionHighVoltageStorage', 'soc', 'value']);
            if (raw !== null && raw <= 200) state.soc = Math.min(100, Math.round(raw * 0.5));
        },
    });
    watch('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', {
        // Shares of the electric and of the recuperation maximum, 255 = invalid. The scale is not checked on this car yet: the log has the raw values.
        statusPowerRelativHybrid: (v) => {
            if (!v || typeof v !== 'object') return;
            const d = Number(v.displayActualValuePowerRelativeDrivingElectric), c = Number(v.displayActualValuePowerRelativeRecuperation);
            const okD = d >= 0 && d <= 254, okC = c >= 0 && c <= 254, now = Date.now();
            if (!okD && !okC) state.powerPct = null;
            else state.powerPct = okC && c > 0 ? -Math.min(100, c) : (okD ? Math.min(100, d) : 0);
            state.powerAt = now;
            if (rt.active && now - rt.powerLogAt > 20000) { rt.powerLogAt = now; log.info('kombicluster power raw drive=' + d + ' charge=' + c + ' rpm=' + Math.round(state.rpm || 0)); }
        },
    });
    // 10 / FAHREN = ready to drive (also in P); anything else is not
    watch('de.bmw.infrastructure.VehicleCondition', {
        VehicleCondition: (v) => {
            const x = v && (v.statusConditionVehicle !== undefined ? v.statusConditionVehicle : (v.VehicleCondition && v.VehicleCondition.statusConditionVehicle));
            if (x !== undefined) state.ready = x === 10 || x === 'FAHREN';
        },
    });
    watch('de.bmw.infrastructure.VehicleInformation', {
        DataPowerTrain2: (v) => { const g = gearFromPowerTrain(v); if (g) state.gear = g; },
        statusGearboxDrive: (v) => { const g = gearFromPowerTrain(v); if (g) state.gear = g; },
    });
    watch('de.bmw.infotainment.drivingexcitement.FES', {
        statusFESVehicleDynamicSwitchHMI: (v) => {
            state.driveMode = driveModeOf(v);
            const raw = v && v.actualValueModeDrivingExperience;
            if (raw !== state.driveRaw) {
                state.driveRaw = raw;
                log.info('kombicluster drive mode raw=' + String(raw) + ' shown=' + (state.driveMode || '-'));
            }
        },
    });
    watch('de.bmw.infotainment.KombiIF', {
        statusRangeTankStatus: (v) => {
            const r = pickNum(v, ['range', 'rangeTotal', 'totalRange']);
            const f = pickNum(v, ['fluidLevelFuelTank', 'fuelLitres', 'tankContent', 'fuel']);
            const o = pickNum(v, ['mileageKilometre', 'odometer', 'mileage', 'totalMileage']);
            if (r !== null && r < 4000) state.range = r;
            if (f !== null && f < 200) state.fuel = f;
            if (o !== null && o > 0) {
                if (state.lastOdo !== null && o > state.lastOdo && o - state.lastOdo < 50) state.tripKm += (o - state.lastOdo);
                state.lastOdo = o;
                state.odo = o;
            }
        },
        // Not seen on this car yet; what does not come stays '--' on the page
        statusBordcomputerAverage: (v) => {
            if (!v || typeof v !== 'object') return;
            const val = (x) => (typeof x === 'number' && x >= 0 && x < 65535 ? x * 0.1 : null), b = state.bc;
            b.cons1 = val(v.consumptionAverage1BC1); b.spd1 = val(v.speedAverage1BC1);
            b.cons2 = val(v.consumptionAverage2BC2); b.spd2 = val(v.speedAverage2BC2);
            const cu = v.statusUnitOfMeasurementConsumptionBC, su = v.statusUnitOfMeasurementSpeedBC;
            b.consUnit = cu === 1 || /100KM/.test(cu) ? 'L/100' : (cu === 4 || /KM_/.test(cu) ? 'km/L' : (cu === 2 || cu === 3 || /MPG|MIL/.test(cu) ? 'mpg' : ''));
            b.spdUnit = su === 1 || /^KM/.test(su) ? 'km/h' : (su === 2 || /^MPH/.test(su) ? 'mph' : '');
        },
        statusBordcomputerTravelData: (v) => {
            if (!v || typeof v !== 'object') return;
            state.bc.km = typeof v.wayPassed === 'number' && v.wayPassed >= 0 && v.wayPassed < 65535 ? v.wayPassed : null;
            state.bc.min = v.rideDurationHours >= 0 && v.rideDurationHours < 65535 && v.rideDurationMinutes >= 0 && v.rideDurationMinutes < 60 ? v.rideDurationHours * 60 + v.rideDurationMinutes : null;
        },
        displayRangeElectricVehicle: (v) => {
            const n = pickNum(v, ['displayRangeElectricVehicle', 'value']);
            if (n !== null && n < 500) state.rangeEl = n;
        },
    });
    watch('de.bmw.infotainment.vehicle.TPMS', {
        statusTyrePressure: (v) => {
            if (!v || typeof v !== 'object') return;
            const bar = (x) => (typeof x === 'number' && isFinite(x) && x > 0 && x < 60 ? Number((x / 10).toFixed(1)) : null);
            const fl = bar(v.actualValuePressureTyreFLH), fr = bar(v.actualValuePressureTyreFRH);
            const rl = bar(v.actualValuePressureTyreRLH), rr = bar(v.actualValuePressureTyreRRH);
            if (fl !== null) state.tpms.fl = fl;
            if (fr !== null) state.tpms.fr = fr;
            if (rl !== null) state.tpms.rl = rl;
            if (rr !== null) state.tpms.rr = rr;
        },
    });
    watch('de.bmw.infrastructure.EnvironmentalInformation', {
        ExteriorTemperature: (v) => {
            if (v && typeof v.temperatureExterior === 'number' && v.temperatureExterior < 250) {
                state.outsideC = v.temperatureExterior * 0.5 - 40;
            } else {
                const n = pickNum(v, ['exteriorTemperature', 'temperature', 'value']);
                if (n !== null && n > -60 && n < 80) state.outsideC = n;
            }
        },
    });
    watch('de.bmw.infotainment.hmi.hmimediastate.HmiMediaState', {
        playerMetadata: (v) => {
            if (!v || typeof v !== 'object') return;
            const t = R.safeText(v.firstLineText || v.title || '');
            const a = R.safeText(v.secondLineText || v.artist || '');
            if (t) state.media.title = t;
            if (a) state.media.artist = a;
        },
        trackProgress: (v) => {
            if (!v || typeof v !== 'object') return;
            const e = Number(v.elapsed), tot = Number(v.total);
            if (isFinite(e) && e >= 0) state.media.position = e;
            if (isFinite(tot) && tot > 0) state.media.duration = tot;
        },
    }, 'HMI_CID');

    log.info('kombicluster ' + VERSION + ' booted (read-only SOME/IP)');
    cr.connect();
    const timer = setInterval(tick, 120);
    if (timer.unref) timer.unref();
    // The needles glide: nothing is drawn or sent while the values stand still
    const needles = setInterval(() => { if (rt.oem) { try { oem.update(state, Date.now()); } catch (e) { teardown('draw'); rt.retryAt = Date.now() + 10000; requestAutoLogs('draw: ' + (e && e.message || e)); } } }, OEM.FRAME_MS);
    if (needles.unref) needles.unref();

    const shutdown = () => { clearInterval(timer); clearInterval(needles); teardown('shutdown'); cr.close(); };
    process.once('exit', shutdown);
    if (!ctx.isSimulator) {
        process.once('SIGTERM', () => { shutdown(); process.exit(0); });
        process.once('SIGINT', () => { shutdown(); process.exit(0); });
    }

    return { VERSION, state, rt, cr, logBuf, calStore, calUi, readFlags, tick, teardown, shouldRun, currentLang, sendLogsNow, settings };
}

mgu.run({
    background: background,
    async start(ctx) {
        const bg = ctx.background || await background(ctx);
        const settings = ctx.settings;
        let hitZones = [];
        let page = 'home', coarse = true;
        const again = () => { bg.tick(); render(); };

        const actions = {
            go: (p) => { page = p; bg.calUi.active = p === 'adjust'; again(); },
            set: (key, value) => { settings.set(key, value); again(); },
            widget: (id) => {
                if (id) settings.set('rightWidget', id);
                settings.set('showConsumption', id ? 'on' : 'off');
                again();
            },
            pick: (t) => { bg.calUi.target = t; again(); },
            step: (c) => { coarse = c; render(); },
            nudge: (t, field, delta) => { bg.calUi.target = t; bg.calStore.nudge(t, field, delta); again(); },
            resetEl: (t) => { bg.calStore.resetTarget(t); again(); },
            resetAll: () => { bg.calStore.applyAuto('auto', bg.cr.caps, bg.readFlags().dialStyle, bg.state.driveMode); again(); },
            sendLogs: () => { bg.sendLogsNow(() => render()); render(); },
        };

        if (typeof ctx.onTap === 'function') {
            ctx.onTap((x, y) => {
                for (let i = 0; i < hitZones.length; i++) {
                    const z = hitZones[i];
                    if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
                        z.act();
                        return;
                    }
                }
            });
        }

        function render() {
            const cv = ctx.canvas(SCREEN.W, SCREEN.H);
            hitZones = [];
            const f = bg.readFlags();
            if (page === 'adjust') { // the frame on the cluster must be around what the page moves
                const tg = SCREEN.adjustTargets(f);
                if (!tg.some((t) => t[0] === bg.calUi.target)) bg.calUi.target = tg[0][0];
            }
            const lang = bg.currentLang();
            const fresh = bg.rt.logNotice && Date.now() - bg.rt.logNoticeAt < (bg.rt.logNoticeErr ? 60000 : 20000);
            const text = bg.rt.logNotice === 'NO_LIVE' ? SCREEN.UI_STR[lang].noLive : bg.rt.logNotice;
            SCREEN.drawPage(cv, {
                page: page, lang: lang, flags: f, version: VERSION,
                themes: THEME_IDS.map((id) => [id, R.themeOf(id).label]), accent: R.themeOf(f.theme).accent,
                active: bg.rt.active, why: bg.shouldRun().why, speed: bg.state.speed,
                cal: bg.calStore.get(), target: bg.calUi.target, coarse: coarse,
                logSending: bg.rt.logSending, notice: fresh ? { text: text, err: bg.rt.logNoticeErr } : null,
            }, actions, (x, y, w, h, key, act) => {
                hitZones.push({ x: x, y: y, w: w, h: h, key: key, act: act });
                if (typeof cv.target === 'function') cv.target(x, y, w, h, act, key, 12);
            });
            return ctx.ui.image('MAIN_GFX', cv);
        }

        ctx.loop('MAIN', 2, render);
    },
});

module.exports = { background, VERSION };
