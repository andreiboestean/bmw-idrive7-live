'use strict';
/**
 * KombiCluster (ab_x5cluster) v0.2.2 - Dedicated fullscreen curved KOMBI cluster app for BMW G05 45e.
 * 100% read-only SOME/IP via kit/mgu.run + kit/signals.watch.
 * Keeps z=1..5 on cluster-render `panel` so BMW Live radar/B58/TPMS alerts at z=6..8 always render on top.
 * Safe default on car: autostart=false, mode='off'.
 */
const fs = require('fs');
const mgu = require('./kit/mgu');
const signals = require('./kit/signals');
const { Canvas } = require('./kit/canvas');
const { ClusterClient } = require('./cluster_client');
const R = require('./cluster_renderer');
const LOG_SENDER = require('./log_sender');
const CAL = require('./cal_store');

const VERSION = '0.4.0';
const DIAL_STYLES = ['oem_poly', 'custom_m'];
const WOC_STATUS_PATH = '/run/waze-on-cluster/status.json';
const MODES = ['off', 'parked', 'drive'];
const THEME_IDS = ['g05_hybrid', 'm_sport', 'electric'];
const WIDGET_IDS = ['bc', 'vitals', 'media'];
const ON_OFF = ['on', 'off'];
const BOTTOM_MODES = ['oem', 'full'];

const UI_STR = {
    ro: {
        mode: 'Mod bord', dialStyle: 'Stil cadrane', dOem: 'OEM POLIGONAL', dCustom: 'CUSTOM M', theme: 'Tema cadrane', dials: 'Indicatoare', speed: 'Viteza digitala',
        cons: 'Consum / Panou', widget: 'Tip panou', alerts: 'Instiintari / Turn',
        map: 'Harta fullscreen', mask: 'Masca curbata', bottom: 'Bara jos BMW',
        sendLogs: 'TRIMITE LOGURI', sending: 'SE TRIMIT LOGURILE...', logsOk: 'Loguri trimise',
        logsErr: 'Eroare loguri', on: 'PORNIT', off: 'OPRIT',
        mOff: 'OPRIT', mPark: 'DOAR P', mDrive: 'ACTIV',
        wBc: 'CONSUM / BC', wVit: 'B58 / TPMS', wMed: 'MEDIA',
        bOem: 'OEM JOS', bFull: 'TEMA', cal: 'CALIBRARE', back: 'INAPOI', guide: 'GHIDAJ', autoOem: 'AUTO G05 OEM', autoM: 'AUTO M-SPORT', autoComp: 'AUTO COMPACT', rstEl: 'RESET ELEMENT', rstAll: 'RESET TOT', tMap: 'HARTA', tSpeed: 'VITEZA', tRight: 'CONSUM/BC', tDials: 'CADRANE', tTurn: 'TURN', tAlert: 'ALERTE', tBot: 'BARA JOS',
        cInsetX: 'INSET X (STANGA / DREAPTA)', cTopY: 'TOP Y (SUS)', cBotY: 'BOTTOM Y (JOS)', cFeather: 'FEATHER (px)', cHoriz: 'ORIZONTAL', cVert: 'VERTICAL', cUp: 'SUS', cDown: 'JOS', cWidth: 'LATIME CARD', cScale: 'SCALA (%)', cCur: 'Cur: ', cHint: 'Modificarea se vede INSTANT pe KOMBI!',
    },
    ru: {
        mode: 'Режим', dialStyle: 'Стиль шкал', dOem: 'OEM ПОЛИГОН', dCustom: 'CUSTOM M', theme: 'Тема шкал', dials: 'Шкалы / Стрелки', speed: 'Цифр. скорость',
        cons: 'Расход / Панель', widget: 'Виджет справа', alerts: 'Уведомления / Turn',
        map: 'Карта на экран', mask: 'Контурная маска', bottom: 'Нижняя полоса',
        sendLogs: 'ОТПРАВИТЬ ЛОГИ', sending: 'ОТПРАВКА ЛОГОВ...', logsOk: 'Логи отправлены',
        logsErr: 'Ошибка логов', on: 'ВКЛ', off: 'ВЫКЛ',
        mOff: 'ВЫКЛ', mPark: 'ТОЛЬКО P', mDrive: 'АКТИВ',
        wBc: 'РАСХОД / BC', wVit: 'B58 / ШИНЫ', wMed: 'МЕДИА',
        bOem: 'ШТАТНАЯ', bFull: 'ТЕМА', cal: 'КАЛИБРОВКА', back: 'НАЗАД', guide: 'КОНТУР', autoOem: 'АВТО G05 OEM', autoM: 'АВТО M-SPORT', autoComp: 'АВТО КОМПАКТ', rstEl: 'СБРОС ЭЛЕМ.', rstAll: 'СБРОС ВСЁ', tMap: 'КАРТА', tSpeed: 'СКОРОСТЬ', tRight: 'РАСХОД/BC', tDials: 'ШКАЛЫ', tTurn: 'ПОВОРОТ', tAlert: 'АЛЕРТЫ', tBot: 'НИЗ',
        cInsetX: 'ОТСТУП X (ЛЕВО / ПРАВО)', cTopY: 'ВЕРХ Y', cBotY: 'НИЗ Y', cFeather: 'МЯГКИЙ КРАЙ (px)', cHoriz: 'ГОРИЗОНТ.', cVert: 'ВЕРТИК.', cUp: 'ВВЕРХ', cDown: 'ВНИЗ', cWidth: 'ШИРИНА КАРТЫ', cScale: 'МАСШТАБ (%)', cCur: 'Тек: ', cHint: 'Изменения видны СРАЗУ на приборке KOMBI!',
    },
    en: {
        mode: 'Output mode', dialStyle: 'Dial style', dOem: 'OEM POLY', dCustom: 'CUSTOM M', theme: 'Dial theme', dials: 'Dials & needles', speed: 'Digital speed',
        cons: 'Consumption / BC', widget: 'Right widget', alerts: 'Alerts & Turn',
        map: 'Fullscreen map', mask: 'Curved mask', bottom: 'Bottom strip',
        sendLogs: 'SEND LOGS', sending: 'SENDING LOGS...', logsOk: 'Logs sent',
        logsErr: 'Log upload failed', on: 'ON', off: 'OFF',
        mOff: 'OFF', mPark: 'PARKED P', mDrive: 'ACTIVE',
        wBc: 'BC / CONS', wVit: 'B58 / TPMS', wMed: 'MEDIA',
        bOem: 'OEM STRIP', bFull: 'THEME', cal: 'CALIBRATE', back: 'BACK', guide: 'GUIDE', autoOem: 'AUTO G05 OEM', autoM: 'AUTO M-SPORT', autoComp: 'AUTO COMPACT', rstEl: 'RESET ITEM', rstAll: 'RESET ALL', tMap: 'MAP', tSpeed: 'SPEED', tRight: 'BC/RIGHT', tDials: 'DIALS', tTurn: 'TURN', tAlert: 'ALERTS', tBot: 'BOTTOM',
        cInsetX: 'INSET X (LEFT / RIGHT)', cTopY: 'TOP Y', cBotY: 'BOTTOM Y', cFeather: 'FEATHER (px)', cHoriz: 'HORIZONTAL', cVert: 'VERTICAL', cUp: 'UP', cDown: 'DOWN', cWidth: 'CARD WIDTH', cScale: 'SCALE (%)', cCur: 'Cur: ', cHint: 'Changes appear INSTANTLY on KOMBI!',
    },
};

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
    const calUi = { active: false, target: 'map', guide: true };

    const state = {
        speed: 0, speedAt: 0, rpm: 0, gear: 'P', driveMode: 'HYBRID',
        soc: null, range: null, rangeEl: null, fuel: null, odo: null,
        oilC: null, coolantC: null, b12: null, outsideC: null, powerPct: null,
        tripKm: 0, lastOdo: null,
        tpms: { fl: null, fr: null, rl: null, rr: null },
        media: { title: '', artist: '', position: 0, duration: 0 },
    };

    const cr = new ClusterClient('ab_x5cluster');
    const rt = {
        active: false, hosted: false, cutoutSet: false,
        contourRef: 0, leftDialRef: 0, rightDialRef: 0, leftOvRef: 0, rightOvRef: 0, bottomRef: 0, alertRef: 0,
        lastDialKey: '', lastOvKey: '', lastRightKey: '', lastBotKey: '', lastAlertKey: '',
        woc: { state: 'none' }, lastWocAt: 0,
        lastStructKey: '',
        capsLine: 'waiting for cluster-render...',
        refusedReason: '',
        logSending: false,
        logNotice: '',
        logNoticeErr: false,
        logNoticeAt: 0,
    };

    const leftDialCv = new Canvas(R.RECT_LEFT_DIAL.w, R.RECT_LEFT_DIAL.h);
    const rightDialCv = new Canvas(R.RECT_RIGHT_DIAL.w, R.RECT_RIGHT_DIAL.h);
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
        return {
            mode: settings.get('mode') || 'off',
            dialStyle: settings.get('dialStyle') || 'oem_poly',
            theme: settings.get('theme') || 'g05_hybrid',
            showDials: (settings.get('showDials') || 'on') !== 'off',
            showSpeed: (settings.get('showSpeed') || 'on') !== 'off',
            showConsumption: (settings.get('showConsumption') || 'on') !== 'off',
            rightWidget: settings.get('rightWidget') || 'bc',
            showAlerts: (settings.get('showAlerts') || 'on') !== 'off',
            mapHost: (settings.get('mapHost') || 'on') !== 'off',
            showMask: (settings.get('showMask') || 'on') !== 'off',
            bottomOem: (settings.get('bottomStrip') || 'oem') !== 'full',
        };
    }

    function shouldRun() {
        const m = settings.get('mode') || 'off';
        if (m === 'off') return { ok: false, why: 'off' };
        if (!cr.hasPanel()) return { ok: false, why: 'no_renderer' };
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
        if (rt.cutoutSet) { for (let ci = 0; ci < 4; ci++) { try { cr.cutout('panel', null, ci); } catch (e) { /* */ } } }
        ['contourRef', 'leftDialRef', 'rightDialRef', 'leftOvRef', 'rightOvRef', 'bottomRef', 'alertRef'].forEach(dropRef);
        rt.active = false; rt.hosted = false; rt.cutoutSet = false;
        rt.lastStructKey = '';
        rt.lastDialKey = ''; rt.lastOvKey = ''; rt.lastRightKey = ''; rt.lastBotKey = ''; rt.lastAlertKey = '';
        log.info('kombicluster: stopped (' + (reason || 'off') + ')');
    }

    function ensureStarted() {
        const f = readFlags();
        const cal = calStore.get();
        const structKey = [
            f.dialStyle, f.bottomOem, f.mapHost, f.showMask, f.showAlerts,
            cal.map.insetX, cal.map.topY, cal.map.botY, cal.map.feather,
            cal.dials.insetX, cal.dials.dy,
            cal.turn.dx, cal.turn.dy, cal.turn.dw,
            cal.bottom.dy,
        ].join('|');

        if (rt.active && rt.lastStructKey !== structKey) {
            teardown('reconfigure');
        }

        if (!rt.active) {
            if (cr.caps.cutout) {
                if (f.dialStyle === 'oem_poly') {
                    const cuts = R.oemCutoutsFor(cal);
                    let any = false;
                    for (let ci = 0; ci < cuts.length; ci++) {
                        if (cr.cutout('panel', cuts[ci], ci)) any = true;
                    }
                    rt.cutoutSet = any;
                } else if (f.bottomOem) {
                    rt.cutoutSet = cr.cutout('panel', R.bottomCutoutFor(cal), 0);
                }
            }
            if (f.showMask) {
                rt.contourRef = cr.effect({
                    target: 'panel', klass: 'overlay', z: 1,
                    x: 0, y: 0, w: 1920, h: 720,
                    fs: R.contourShader(f.bottomOem, f.dialStyle, cal.map),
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
                const hostOpts = Object.assign({ target: 'map' }, R.hostRectFor(cal), {
                    layout: cr.caps.host_layout ? 'ab_x5cluster/full' : 'woc/panel',
                });
                if (f.showAlerts) Object.assign(hostOpts, R.hostCardFor(cal));
                rt.hosted = cr.host('panel', hostOpts);
            }
            rt.active = true;
            rt.lastStructKey = structKey;
            log.info('kombicluster: started theme=' + f.theme + ' dials=' + Number(f.showDials) +
                ' speed=' + Number(f.showSpeed) + ' cons=' + Number(f.showConsumption) +
                ' widget=' + f.rightWidget + ' alerts=' + Number(f.showAlerts) +
                ' hosted=' + Number(rt.hosted) + ' cutout=' + Number(rt.cutoutSet));
        }

        if (!f.showDials || f.dialStyle === 'oem_poly') {
            dropRef('leftDialRef'); dropRef('rightDialRef'); rt.lastDialKey = '';
        } else if (!rt.leftDialRef) {
            rt.leftDialRef = cr.image({
                target: 'panel', klass: 'overlay', z: 2,
                x: R.RECT_LEFT_DIAL.x, y: R.RECT_LEFT_DIAL.y, w: R.RECT_LEFT_DIAL.w, h: R.RECT_LEFT_DIAL.h,
                iw: R.RECT_LEFT_DIAL.w, ih: R.RECT_LEFT_DIAL.h, fps: 15, sampling: 'bilinear',
            });
            rt.rightDialRef = cr.image({
                target: 'panel', klass: 'overlay', z: 2,
                x: R.RECT_RIGHT_DIAL.x, y: R.RECT_RIGHT_DIAL.y, w: R.RECT_RIGHT_DIAL.w, h: R.RECT_RIGHT_DIAL.h,
                iw: R.RECT_RIGHT_DIAL.w, ih: R.RECT_RIGHT_DIAL.h, fps: 15, sampling: 'bilinear',
            });
            rt.lastDialKey = '';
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

        const guideOn = !!(calUi.active && calUi.guide);
        if (rt.leftDialRef || rt.rightDialRef) {
            const ld = CAL.applyRect(R.RECT_LEFT_DIAL, cal.dials.insetX, cal.dials.dy, 100, 1920, 720);
            const rd = CAL.applyRect(R.RECT_RIGHT_DIAL, -cal.dials.insetX, cal.dials.dy, 100, 1920, 720);
            const dialKey = [f.theme, Math.round(state.speed || 0), Math.round((state.rpm || 0) / 50), state.soc, Math.round(state.fuel || 0), ld.x, ld.y, guideOn && calUi.target === 'dials'].join('|');
            if (dialKey !== rt.lastDialKey) {
                rt.lastDialKey = dialKey;
                if (rt.leftDialRef) {
                    cr.set(rt.leftDialRef, { x: ld.x, y: ld.y, w: ld.w, h: ld.h });
                    R.drawLeftDial(leftDialCv, state, f.theme);
                    if (guideOn && calUi.target === 'dials') R.drawCalFrame(leftDialCv, 'DIALS L');
                    cr.pixels(rt.leftDialRef, asBuffer(leftDialCv.d));
                }
                if (rt.rightDialRef) {
                    cr.set(rt.rightDialRef, { x: rd.x, y: rd.y, w: rd.w, h: rd.h });
                    R.drawRightDial(rightDialCv, state, f.theme);
                    if (guideOn && calUi.target === 'dials') R.drawCalFrame(rightDialCv, 'DIALS R');
                    cr.pixels(rt.rightDialRef, asBuffer(rightDialCv.d));
                }
            }
        }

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
            const rr = CAL.applyRect(R.RECT_RIGHT_OV, cal.right.dx, cal.right.dy, cal.right.scale, 1920, 720);
            const rk = [f.theme, lc, f.rightWidget, state.range, state.rangeEl, state.fuel, state.tripKm.toFixed(1), state.odo,
                state.oilC, state.coolantC, state.soc, state.b12,
                state.tpms.fl, state.tpms.fr, state.tpms.rl, state.tpms.rr,
                state.media.title, state.media.artist, Math.floor((state.media.position || 0) / 2),
                rr.x, rr.y, rr.w, rr.h, guideOn && calUi.target === 'right'].join('|');
            if (rk !== rt.lastRightKey) {
                rt.lastRightKey = rk;
                cr.set(rt.rightOvRef, { x: rr.x, y: rr.y, w: rr.w, h: rr.h });
                R.drawRightOverlay(rightOvCv, state, f.theme, f.rightWidget, lc);
                if (guideOn && calUi.target === 'right') R.drawCalFrame(rightOvCv, 'BC / RIGHT');
                cr.pixels(rt.rightOvRef, asBuffer(rightOvCv.d));
            }
        }

        if (rt.alertRef) {
            const ar = CAL.applyRect(R.RECT_ALERT, cal.alert.dx, cal.alert.dy, 100, 1920, 720);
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

    function sendLogsNow(onDone) {
        if (rt.logSending) return false;
        const f = readFlags();
        log.info('kombicluster snapshot: v=' + VERSION + ' backend=' + cr.backend + ' targets=' + cr.targets +
            ' caps=' + rt.capsLine + ' woc=' + (rt.woc.state || 'none') +
            ' mode=' + f.mode + ' active=' + Number(rt.active) + ' hosted=' + Number(rt.hosted) +
            ' dials=' + Number(f.showDials) + ' speed=' + Number(f.showSpeed) +
            ' cons=' + Number(f.showConsumption) + ' widget=' + f.rightWidget +
            ' alerts=' + Number(f.showAlerts) + ' mask=' + Number(f.showMask) +
            ' bottom=' + (f.bottomOem ? 'oem' : 'full') + ' gear=' + state.gear + ' spd=' + Math.round(state.speed || 0) + ' cal=' + calStore.summary());
        const lines = logBuf.lines();
        rt.logSending = true;
        rt.logNotice = '';
        rt.logNoticeErr = false;
        const rssMb = typeof process.memoryUsage === 'function' ? Math.round(process.memoryUsage().rss / (1024 * 1024)) : null;
        const payload = {
            at: new Date().toISOString(),
            app: 'KombiCluster ' + VERSION,
            trigger: 'manual',
            reason: 'KombiCluster diagnostics',
            stats: { upMin: Math.floor((Date.now() - startedAt) / 60000), rssMb: rssMb },
            lines: lines,
        };
        LOG_SENDER.postLogs(dataDir, payload, (err) => {
            rt.logSending = false;
            rt.logNoticeAt = Date.now();
            if (err) {
                rt.logNoticeErr = true;
                rt.logNotice = err.message || 'upload error';
                log.warn('kombicluster log upload failed: ' + rt.logNotice);
            } else {
                rt.logNoticeErr = false;
                rt.logNotice = lines.length + ' lines';
                log.info('kombicluster logs uploaded (' + lines.length + ' lines)');
            }
            if (onDone) onDone(err);
        });
        return true;
    }

    function tick() {
        try { _tickInner(); } catch (e) { log.error('kombicluster tick err: ' + (e && e.message || e)); }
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
        if (op === 'layer' && ref === rt.contourRef) teardown('contour_refused');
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
                if (rpm >= 0 && rpm < 12000) state.rpm = rpm;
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
    watch('de.bmw.infrastructure.VehicleInformation', {
        DataPowerTrain2: (v) => { const g = gearFromPowerTrain(v); if (g) state.gear = g; },
        statusGearboxDrive: (v) => { const g = gearFromPowerTrain(v); if (g) state.gear = g; },
    });
    watch('de.bmw.infotainment.drivingexcitement.FES', {
        statusFESVehicleDynamicSwitchHMI: (v) => {
            const s = String((v && (v.driveMode || v.mode || v.statusFESVehicleDynamicSwitchHMI)) || '').toUpperCase();
            if (s.indexOf('SPORT') >= 0) state.driveMode = 'SPORT';
            else if (s.indexOf('ELEC') >= 0) state.driveMode = 'ELECTRIC';
            else if (s.indexOf('ECO') >= 0) state.driveMode = 'ECO PRO';
            else if (s.indexOf('COMF') >= 0) state.driveMode = 'COMFORT';
            else if (s.indexOf('HYB') >= 0) state.driveMode = 'HYBRID';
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

    const shutdown = () => { clearInterval(timer); teardown('shutdown'); cr.close(); };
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

        const cycle = (key, list) => {
            const cur = settings.get(key) || list[0];
            const next = list[(list.indexOf(cur) + 1) % list.length];
            settings.set(key, next);
            bg.tick();
            render();
        };
        const triggerLogs = () => {
            bg.sendLogsNow(() => render());
            render();
        };

        if (ctx.ui && typeof ctx.ui.onClick === 'function') {
            ctx.ui.onClick('BTN_MODE', () => cycle('mode', MODES));
            ctx.ui.onClick('BTN_LOGS', () => triggerLogs());
            ctx.ui.onClick('BTN_THEME', () => cycle('theme', THEME_IDS));
        }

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
            const W = 1600, H = 520;
            const cv = ctx.canvas(W, H);
            cv.clear('#070A12');
            hitZones = [];
            const addZone = (x, y, w, h, key, act, r) => {
                hitZones.push({ x: x, y: y, w: w, h: h, key: key, act: act });
                if (typeof cv.target === 'function') cv.target(x, y, w, h, act, key, r || 12);
            };

            const lc = bg.currentLang();
            const L = UI_STR[lc] || UI_STR.ro;
            const f = bg.readFlags();
            const t = R.themeOf(f.theme);
            const gate = bg.shouldRun();

            const mTxt = f.mode === 'drive' ? L.mDrive : (f.mode === 'parked' ? L.mPark : L.mOff);
            if (ctx.ui && typeof ctx.ui.text === 'function') {
                ctx.ui.text('BTN_MODE', L.mode + ': ' + mTxt);
                ctx.ui.text('BTN_LOGS', bg.rt.logSending ? L.sending : L.sendLogs);
                ctx.ui.text('BTN_THEME', t.label);
            }

            if (bg.calUi.active) {
                const cal = bg.calStore.get();
                const tgt = bg.calUi.target || 'map';
                const btn = (x, y, w, h, lbl, col, active, act, key) => {
                    cv.roundRect(x, y, w, h, 10, active ? '#132B47' : '#0E1420');
                    cv.strokeRoundRect(x, y, w, h, 10, active ? 2 : 1.5, active ? col : [255, 255, 255, 42]);
                    cv.text(lbl, x + w / 2, y + Math.round(h * 0.62), 17, active ? col : '#E2E8F0', { font: 'bold', align: 'center', literal: true });
                    addZone(x, y, w, h, key || lbl, act, 10);
                };
                // Top bar: Title + Back
                cv.text('KombiCluster ' + L.cal + '  (' + cal.preset + ')', 32, 40, 26, '#F8FAFC', { font: 'bold', literal: true });
                btn(1372, 10, 196, 44, L.back, '#F59E0B', true, () => { bg.calUi.active = false; bg.tick(); render(); }, 'cal_back');

                // Target selector tabs (all 7 KOMBI elements!)
                const tDefs = [
                    ['map', L.tMap], ['speed', L.tSpeed], ['right', L.tRight],
                    ['dials', L.tDials], ['turn', L.tTurn], ['alert', L.tAlert], ['bottom', L.tBot],
                ];
                for (let ti = 0; ti < tDefs.length; ti++) {
                    const tx = 32 + ti * 220;
                    btn(tx, 68, 208, 48, tDefs[ti][1], '#38BDF8', tgt === tDefs[ti][0], () => { bg.calUi.target = tDefs[ti][0]; bg.tick(); render(); }, 'cal_t_' + tDefs[ti][0]);
                }

                // Left panel: Automatic calibration presets + Guide + Reset + Send Logs
                cv.roundRect(32, 132, 650, 356, 14, '#0B111E');
                cv.strokeRoundRect(32, 132, 650, 356, 14, 1.5, [255, 255, 255, 34]);
                cv.text('AUTO / PRESETS', 54, 164, 16, '#94A3B8', { font: 'bold', literal: true });
                btn(54, 178, 196, 52, L.autoOem, '#34C759', cal.preset === 'auto_g05_oem', () => { bg.calStore.applyAuto('auto_g05_oem', bg.cr.caps, f.dialStyle, bg.state.driveMode); bg.tick(); render(); }, 'cal_aoem');
                btn(260, 178, 196, 52, L.autoM, '#38BDF8', cal.preset === 'auto_msport', () => { bg.calStore.applyAuto('auto_msport', bg.cr.caps, f.dialStyle, bg.state.driveMode); bg.tick(); render(); }, 'cal_am');
                btn(466, 178, 196, 52, L.autoComp, '#F59E0B', cal.preset === 'auto_compact', () => { bg.calStore.applyAuto('auto_compact', bg.cr.caps, f.dialStyle, bg.state.driveMode); bg.tick(); render(); }, 'cal_acomp');

                btn(54, 246, 196, 50, L.guide + ': ' + (bg.calUi.guide ? L.on : L.off), '#38BDF8', bg.calUi.guide, () => { bg.calUi.guide = !bg.calUi.guide; bg.tick(); render(); }, 'cal_guide');
                btn(260, 246, 196, 50, L.rstEl, '#F59E0B', false, () => { bg.calStore.resetTarget(tgt); bg.tick(); render(); }, 'cal_rstel');
                btn(466, 246, 196, 50, L.rstAll, '#EF4444', false, () => { bg.calStore.resetAll(); bg.tick(); render(); }, 'cal_rstall');

                // Live numeric values of current target
                const curVals = cal[tgt] || {};
                const valLine = Object.keys(curVals).map((k) => k + ': ' + curVals[k]).join('   |   ');
                cv.roundRect(54, 314, 608, 62, 10, '#070B14');
                cv.text(tgt.toUpperCase() + '  ->  ' + valLine, 358, 353, 18, '#38BDF8', { font: 'bold', align: 'center', literal: true });

                // Send calibrated logs straight to portal
                const logCol2 = bg.rt.logSending ? '#F59E0B' : '#34C759';
                btn(54, 396, 608, 64, bg.rt.logSending ? L.sending : (L.sendLogs + '  (cal.json)'), logCol2, true, triggerLogs, 'cal_logs');

                // Right panel: Manual live nudge D-pad + Size / Feather controls
                cv.roundRect(706, 132, 862, 356, 14, '#0B111E');
                cv.strokeRoundRect(706, 132, 862, 356, 14, 1.5, [255, 255, 255, 34]);
                const nudge = (field, delta) => () => { bg.calStore.nudge(tgt, field, delta); bg.tick(); render(); };

                if (tgt === 'map') {
                    cv.text(L.cInsetX, 732, 166, 15, '#94A3B8', { font: 'bold', literal: true });
                    btn(732, 178, 120, 50, '-10', '#38BDF8', false, nudge('insetX', -10), 'cm_ix_m10');
                    btn(862, 178, 100, 50, '-2', '#38BDF8', false, nudge('insetX', -2), 'cm_ix_m2');
                    btn(972, 178, 100, 50, '+2', '#38BDF8', false, nudge('insetX', 2), 'cm_ix_p2');
                    btn(1082, 178, 120, 50, '+10', '#38BDF8', false, nudge('insetX', 10), 'cm_ix_p10');

                    cv.text(L.cTopY, 732, 256, 15, '#94A3B8', { font: 'bold', literal: true });
                    btn(732, 268, 120, 50, '-10', '#38BDF8', false, nudge('topY', -10), 'cm_ty_m10');
                    btn(862, 268, 100, 50, '-2', '#38BDF8', false, nudge('topY', -2), 'cm_ty_m2');
                    btn(972, 268, 100, 50, '+2', '#38BDF8', false, nudge('topY', 2), 'cm_ty_p2');
                    btn(1082, 268, 120, 50, '+10', '#38BDF8', false, nudge('topY', 10), 'cm_ty_p10');

                    cv.text(L.cBotY, 732, 346, 15, '#94A3B8', { font: 'bold', literal: true });
                    btn(732, 358, 120, 50, '-10', '#38BDF8', false, nudge('botY', -10), 'cm_by_m10');
                    btn(862, 358, 100, 50, '-2', '#38BDF8', false, nudge('botY', -2), 'cm_by_m2');
                    btn(972, 358, 100, 50, '+2', '#38BDF8', false, nudge('botY', 2), 'cm_by_p2');
                    btn(1082, 358, 120, 50, '+10', '#38BDF8', false, nudge('botY', 10), 'cm_by_p10');

                    cv.text(L.cFeather, 1240, 166, 15, '#94A3B8', { font: 'bold', literal: true });
                    btn(1240, 178, 140, 62, '-6 px', '#34C759', false, nudge('feather', -6), 'cm_fe_m');
                    btn(1396, 178, 140, 62, '+6 px', '#34C759', false, nudge('feather', 6), 'cm_fe_p');
                    cv.text(L.cCur + cal.map.feather + ' px', 1388, 282, 22, '#34C759', { font: 'bold', align: 'center', literal: true });
                } else {
                    const xField = tgt === 'dials' ? 'insetX' : (tgt === 'bottom' ? null : 'dx');
                    const yField = 'dy';
                    const sField = (tgt === 'speed' || tgt === 'right') ? 'scale' : (tgt === 'turn' ? 'dw' : null);

                    if (xField) {
                        cv.text(L.cHoriz + ' (' + xField + ')', 732, 166, 15, '#94A3B8', { font: 'bold', literal: true });
                        btn(732, 180, 130, 58, '<- 12', '#38BDF8', false, nudge(xField, -12), 'cn_xm12');
                        btn(872, 180, 110, 58, '<- 2', '#38BDF8', false, nudge(xField, -2), 'cn_xm2');
                        btn(992, 180, 110, 58, '+2 ->', '#38BDF8', false, nudge(xField, 2), 'cn_xp2');
                        btn(1112, 180, 130, 58, '+12 ->', '#38BDF8', false, nudge(xField, 12), 'cn_xp12');
                    }
                    cv.text(L.cVert + ' (' + yField + ')', 732, 268, 15, '#94A3B8', { font: 'bold', literal: true });
                    btn(732, 282, 130, 58, L.cUp + ' -12', '#38BDF8', false, nudge(yField, -12), 'cn_ym12');
                    btn(872, 282, 110, 58, L.cUp + ' -2', '#38BDF8', false, nudge(yField, -2), 'cn_ym2');
                    btn(992, 282, 110, 58, L.cDown + ' +2', '#38BDF8', false, nudge(yField, 2), 'cn_yp2');
                    btn(1112, 282, 130, 58, L.cDown + ' +12', '#38BDF8', false, nudge(yField, 12), 'cn_yp12');

                    if (sField) {
                        const sStep = sField === 'dw' ? 20 : 5;
                        const sUnit = sField === 'dw' ? ' px' : '%';
                        cv.text(sField === 'dw' ? L.cWidth : L.cScale, 1280, 166, 15, '#94A3B8', { font: 'bold', literal: true });
                        btn(1280, 180, 125, 62, '-' + sStep + sUnit, '#34C759', false, nudge(sField, -sStep), 'cn_sm');
                        btn(1418, 180, 125, 62, '+' + sStep + sUnit, '#34C759', false, nudge(sField, sStep), 'cn_sp');
                        cv.text(String(curVals[sField]) + sUnit, 1412, 288, 26, '#34C759', { font: 'bold', align: 'center', literal: true });
                    }
                    cv.text(L.cHint, 732, 422, 17, '#94A3B8', { literal: true });
                }
                return ctx.ui.image('MAIN_GFX', cv);
            }

            // Header
            cv.text('KombiCluster  v' + VERSION, 32, 44, 28, '#F8FAFC', { font: 'bold', literal: true });
            const statusCol = bg.rt.active ? '#34C759' : (f.mode === 'off' ? '#94A3B8' : '#F59E0B');
            const statusTxt = bg.rt.active ? 'KOMBI ACTIVE' : (f.mode === 'off' ? L.mOff : ('WAIT: ' + gate.why.toUpperCase()));
            cv.roundRect(1280, 14, 288, 38, 10, [255, 255, 255, 16]);
            cv.strokeRoundRect(1280, 14, 288, 38, 10, 1.5, statusCol);
            cv.text(statusTxt, 1424, 40, 18, statusCol, { font: 'bold', align: 'center', literal: true });

            // Left: Live Schematic KOMBI Preview reflecting EVERY ON/OFF toggle in real time
            const px = 32, py = 72, pw = 760, ph = 292;
            cv.roundRect(px, py, pw, ph, 16, '#0B1222');
            cv.strokeRoundRect(px, py, pw, ph, 16, 2, f.showDials ? t.accent : [255, 255, 255, 40]);

            cv.roundRect(px + 96, py + 18, pw - 192, ph - 66, f.showMask ? 46 : 8, f.mapHost ? '#10254A' : '#080C14');
            cv.text(f.mapHost ? 'FULLSCREEN MAP' : 'MAP OFF', px + pw / 2, py + 148, 20, f.mapHost ? '#7DD3FC' : '#475569', { font: 'bold', align: 'center', literal: true });

            if (f.showAlerts) {
                cv.roundRect(px + pw / 2 - 105, py + 24, 210, 34, 8, [12, 16, 24, 220]);
                cv.strokeRoundRect(px + pw / 2 - 105, py + 24, 210, 34, 8, 1, '#F59E0B');
                cv.text('TURN / ALERTS', px + pw / 2, py + 47, 14, '#F59E0B', { font: 'bold', align: 'center', literal: true });
            }
            if (f.showDials) {
                cv.text(String(t.maxSpeed), px + 50, py + 145, 18, t.ring, { font: 'bold', align: 'center', literal: true });
                cv.text(t.rightMode === 'rpm' ? '7k' : 'EV', px + pw - 50, py + 145, 18, t.ring, { font: 'bold', align: 'center', literal: true });
            }
            if (f.showSpeed) {
                cv.roundRect(px + 116, py + 96, 128, 96, 12, [6, 10, 18, 170]);
                cv.strokeRoundRect(px + 116, py + 96, 128, 96, 12, 1, [255, 255, 255, 45]);
                cv.text(String(Math.round(bg.state.speed || 0)), px + 180, py + 144, 34, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
                cv.text((bg.state.gear || 'P') + ' · ' + (bg.state.driveMode || 'HYBRID'), px + 180, py + 178, 13, t.accent, { font: 'bold', align: 'center', literal: true });
            }
            if (f.showConsumption) {
                cv.roundRect(px + pw - 252, py + 76, 136, 134, 12, [6, 10, 18, 170]);
                cv.strokeRoundRect(px + pw - 252, py + 76, 136, 134, 12, 1, t.accent);
                const wLbl = f.rightWidget === 'bc' ? L.wBc : (f.rightWidget === 'vitals' ? L.wVit : L.wMed);
                cv.text(wLbl, px + pw - 184, py + 148, 15, t.accent, { font: 'bold', align: 'center', literal: true });
            }
            cv.roundRect(px + 24, py + ph - 38, pw - 48, 28, 6, f.bottomOem ? '#141B29' : '#0A0D14');
            cv.text(f.bottomOem ? 'OEM BMW BOTTOM STRIP (1 CUTOUT)' : 'THEME BOTTOM BAR', px + pw / 2, py + ph - 19, 13, '#94A3B8', { font: 'bold', align: 'center', literal: true });

            // Dedicated SEND LOGS + CALIBRARE buttons under preview
            const lx = 32, ly = 382, lw = 260, lh = 64;
            const logCol = bg.rt.logSending ? '#F59E0B' : (bg.rt.logNoticeErr ? '#EF4444' : '#38BDF8');
            cv.roundRect(lx, ly, lw, lh, 12, '#0F1B2D');
            cv.strokeRoundRect(lx, ly, lw, lh, 12, 2, logCol);
            cv.text(bg.rt.logSending ? L.sending : L.sendLogs, lx + lw / 2, ly + 40, 18, logCol, { font: 'bold', align: 'center', literal: true });
            addZone(lx, ly, lw, lh, 'send_logs', triggerLogs, 12);

            const calBx = lx + lw + 16, calBw = 240;
            cv.roundRect(calBx, ly, calBw, lh, 12, '#102238');
            cv.strokeRoundRect(calBx, ly, calBw, lh, 12, 2, '#34C759');
            cv.text(L.cal, calBx + calBw / 2, ly + 40, 18, '#34C759', { font: 'bold', align: 'center', literal: true });
            addZone(calBx, ly, calBw, lh, 'open_cal', () => { bg.calUi.active = true; bg.tick(); render(); }, 12);

            const showNotice = bg.rt.logNotice && (Date.now() - bg.rt.logNoticeAt < 20000);
            const noticeTxt = showNotice
                ? ((bg.rt.logNoticeErr ? L.logsErr + ': ' : L.logsOk + ' (') + bg.rt.logNotice + (bg.rt.logNoticeErr ? '' : ')'))
                : ('Buf: ' + bg.logBuf.size() + ' | woc: ' + (bg.rt.woc.state || 'none'));
            cv.text(noticeTxt, calBx + calBw + 16, ly + 38, 16, showNotice ? (bg.rt.logNoticeErr ? '#EF4444' : '#34C759') : '#94A3B8', { literal: true });

            // Right: 2-column x 5-row grid of 1-tap controls
            const gx = 820, gw = 362, gh = 54, gGapX = 20, gGapY = 10;
            const wTxt = f.rightWidget === 'bc' ? L.wBc : (f.rightWidget === 'vitals' ? L.wVit : L.wMed);
            const dsTxt = f.dialStyle === 'custom_m' ? L.dCustom : L.dOem;
            const cells = [
                { k: 'mode', lbl: L.mode, val: mTxt, on: f.mode !== 'off', act: () => cycle('mode', MODES) },
                { k: 'dialStyle', lbl: L.dialStyle, val: dsTxt, on: true, act: () => cycle('dialStyle', DIAL_STYLES) },
                { k: 'theme', lbl: L.theme, val: t.label, on: true, act: () => cycle('theme', THEME_IDS) },
                { k: 'showDials', lbl: L.dials, val: f.showDials ? L.on : L.off, on: f.showDials, act: () => cycle('showDials', ON_OFF) },
                { k: 'showSpeed', lbl: L.speed, val: f.showSpeed ? L.on : L.off, on: f.showSpeed, act: () => cycle('showSpeed', ON_OFF) },
                { k: 'showConsumption', lbl: L.cons, val: f.showConsumption ? L.on : L.off, on: f.showConsumption, act: () => cycle('showConsumption', ON_OFF) },
                { k: 'rightWidget', lbl: L.widget, val: wTxt, on: f.showConsumption, act: () => cycle('rightWidget', WIDGET_IDS) },
                { k: 'showAlerts', lbl: L.alerts, val: f.showAlerts ? L.on : L.off, on: f.showAlerts, act: () => cycle('showAlerts', ON_OFF) },
                { k: 'mapHost', lbl: L.map, val: f.mapHost ? L.on : L.off, on: f.mapHost, act: () => cycle('mapHost', ON_OFF) },
                { k: 'showMask', lbl: L.mask, val: f.showMask ? L.on : L.off, on: f.showMask, act: () => cycle('showMask', ON_OFF) },
                { k: 'bottomStrip', lbl: L.bottom, val: f.bottomOem ? L.bOem : L.bFull, on: f.bottomOem, act: () => cycle('bottomStrip', BOTTOM_MODES) },
            ];
            for (let i = 0; i < cells.length; i++) {
                const col = i % 2, row = Math.floor(i / 2);
                const cx = gx + col * (gw + gGapX);
                const cy = py + row * (gh + gGapY);
                const c = cells[i];
                const accent = c.on ? '#34C759' : '#64748B';
                cv.roundRect(cx, cy, gw, gh, 12, c.on ? '#111C2D' : '#0E121B');
                cv.strokeRoundRect(cx, cy, gw, gh, 12, 1.5, c.on ? [52, 199, 89, 140] : [255, 255, 255, 28]);
                cv.roundRect(cx + 8, cy + 12, 4, gh - 24, 2, accent);
                cv.text(c.lbl, cx + 22, cy + 34, 16, '#E2E8F0', { literal: true });
                cv.text(c.val, cx + gw - 16, cy + 34, 15, accent, { font: 'bold', align: 'right', literal: true });
                addZone(cx, cy, gw, gh, c.k, c.act, 12);
            }

            cv.text('cluster-render: ' + bg.rt.capsLine +
                (bg.rt.refusedReason ? '  |  refused: ' + bg.rt.refusedReason : ''), 32, 492, 16, '#64748B', { literal: true });

            return ctx.ui.image('MAIN_GFX', cv);
        }

        ctx.loop('MAIN', 2, render);
    },
});

module.exports = { background, VERSION };
