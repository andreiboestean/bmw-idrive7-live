'use strict';
/**
 * X5 Radar (ab_x5radar v0.3.0) — Speed camera alerts for Moldova, Romania, Bulgaria & Greece on BMW HU_MGU (iDrive 7).
 *
 *   - 100% read-only on vehicle signals (Positioning, Vehicle2 speed, VehicleCondition).
 *   - Zero native audio binaries / PulseAudio; zero HDD writes.
 *   - Curved trajectory prediction, fixed-over-mobile priority, stale GPS guard (> 10 s).
 *   - Outer pulsing red ring on HUD/KOMBI (+20 km/h), KOMBI dark backing, separate "+XX" badge, model display.
 *   - Atomic DB sync with rollback protection + persistent camera Mute button synced to X5 Live.
 */

const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { withAlpha } = require('./kit/canvas');
const { CameraDetector, GPS_STALE_MS, GPS_PARKED_STALE_MS } = require('./detector');
const { RadarSync } = require('./sync');
const { RadarOverlay, camTypeLabel, pulseOpacity, hudRect, panelRect } = require('./overlay');
const { RadarChime } = require('./chime');
const { createPosStore, createPosSheet } = require('./pos_store');
const { LangManager, STR } = require('./lang');
const MASTER = require('./master');
const BUNDLED_SEED = require('./cameras_seed');
let MD_LIMITS = null;
try { MD_LIMITS = require('./md_limits'); } catch (e) { /* optional */ }

const W = 1600;
const POS = 'de.bmw.infotainment.navigation.positioning.Positioning';
const VEHICLE2 = 'de.bmw.infotainment.vehicle.Vehicle2';
const COND = 'de.bmw.infrastructure.VehicleCondition';
const SPEED = { factor: 0.015625, invalid: 65535 };
const SYNC_INTERVAL_MS = 6 * 3600 * 1000;

let VERSION = '0.3.11';
try { VERSION = require('./kit/app-spec.json').version || VERSION; } catch (e) { /* */ }

function deep(v, key, d) {
    if (!v || typeof v !== 'object' || (d || 0) > 6) return undefined;
    if (key in v) return v[key];
    for (const k of Object.keys(v)) {
        const r = deep(v[k], key, (d || 0) + 1);
        if (r !== undefined) return r;
    }
    return undefined;
}

function fmtDist(m) {
    if (!G.isNum(m)) return '-';
    return m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
}

function drawMainScreen(cv, t, st, detector, sync, overlay, settings, now, langCode) {
    const lc = langCode || 'ro';
    const L = STR[lc] || STR.ro;
    cv.clear(t.bg);

    const mf = MASTER.flags(settings);
    const svcOff = settings.get('service') === 'off';
    const maxGpsAge = st.speed > 3 ? GPS_STALE_MS : GPS_PARKED_STALE_MS;
    const hasGps = st.lat !== null && now - st.gpsAt <= maxGpsAge;
    const isTest = now < st.testUntil;
    const dots = '.'.repeat((Math.floor(now / 400) % 3) + 1);

    const badges = [
        !mf.power && { text: 'STOPPED' },
        mf.power && !mf.hud && { text: 'HUD OFF' },
        mf.power && !mf.kombi && { text: 'KOMBI OFF' },
        isTest && { text: 'TEST HUD/BORD' },
        svcOff && !isTest && { text: L.radar_off },
        !svcOff && !isTest && !hasGps && { text: 'NO GPS' },
        sync.busy && { text: L.updating_db + dots },
    ];
    G.frame(cv, t, ['X5 Radar'], 0, badges);

    const y = G.TOP + 12;
    const bot = G.pageBottom(cv);
    const h = bot - y;
    const leftW = 920;
    const rightX = 16 + leftW + 16;
    const rightW = W - 16 - rightX;

    G.panel(cv, t, 16, y, leftW, h, st.active ? L.radar_alert : L.radar_active);

    if (svcOff && !isTest) {
        cv.text(L.radar_off, 44, y + 158, 52, t.warn, { font: 'bold', literal: true });
        cv.text(L.radar_off_sub, 44, y + 216, 26, t.dim, { literal: true });
    } else if (st.active) {
        const a = st.active;
        const over = !!a.overspeed;
        const severe = !!(a.severeOver || (a.overBy != null && a.overBy >= 20));
        const cx = 148, cy = y + 205, r = 90;
        if (severe) {
            const pa = pulseOpacity(now);
            if (pa > 0.05) cv.arc(cx, cy, r + 5, r + 16, 0, 360, withAlpha('#FF2D20', Math.min(0.95, pa)));
        } else if (over && Math.floor(now / 350) % 2 === 0) {
            cv.arc(cx, cy, r + 4, r + 12, 0, 360, withAlpha('#FF3030', 0.85));
        }
        cv.circle(cx, cy, r, '#E62B2B');
        cv.circle(cx, cy, 68, '#FFFFFF');
        const limTxt = a.limit !== null && a.limit !== undefined ? String(a.limit) : '!';
        const lf = limTxt.length >= 3 ? 60 : 74;
        cv.text(limTxt, cx, Math.round(cy + lf * 0.35), lf, '#0B0F17', { font: 'bold', align: 'center', literal: true });

        cv.text(fmtDist(a.dist), 278, y + 166, 84, over ? '#FF453A' : t.text, { font: 'num', literal: true });

        // Separate high-contrast red "+XX km/h" tile on the right of the alert card
        if (over && a.overBy > 0) {
            const pillW = 190, pillH = 62, px = 16 + leftW - pillW - 28, py = y + 112;
            cv.roundRect(px, py, pillW, pillH, 14, '#FF2D20');
            cv.text('+' + a.overBy + ' km/h', px + Math.round(pillW / 2), py + 43, 32, '#FFFFFF', { font: 'bold', align: 'center', literal: true });
        }

        const typeTxt = camTypeLabel(a.cam && a.cam.shortT, lc);
        const modTxt = a.cam && a.cam.model ? String(a.cam.model) : null;
        cv.text(typeTxt, 278, y + 228, 34, over ? '#FFBF3C' : t.accent, { font: 'bold', literal: true });
        if (modTxt) {
            cv.text(modTxt + '   ·   ' + (over ? L.slow_down : L.cur_speed + ': ' + Math.round(st.speed) + ' km/h'),
                278, y + 272, 24, over ? '#FF5A52' : t.dim, { literal: true });
        } else {
            cv.text(over ? L.slow_down + '  (+' + a.overBy + ' km/h)' : L.cur_speed + ': ' + Math.round(st.speed) + ' km/h',
                278, y + 274, 26, over ? '#FF5A52' : t.dim, { literal: true });
        }

        const pct = Math.max(0.05, Math.min(1, 1 - a.dist / (a.maxDist || 500)));
        const bw = leftW - 310;
        cv.roundRect(278, y + 312, bw, 14, 7, [255, 255, 255, 34]);
        cv.roundRect(278, y + 312, Math.max(14, Math.round(bw * pct)), 14, 7, over ? '#FF3B30' : t.accent);
    } else if (!hasGps) {
        // Explicit stale/missing GPS state so driver never trusts an outdated card
        cv.roundRect(44, y + 108, leftW - 88, 150, 16, [255, 159, 10, 26]);
        cv.strokeRoundRect(44, y + 108, leftW - 88, 150, 16, 1.5, [255, 159, 10, 130]);
        cv.text(L.no_gps_title, 72, y + 172, 46, t.warn, { font: 'bold', literal: true });
        cv.text(L.no_gps_sub, 72, y + 222, 24, t.dim, { literal: true });
        cv.text(L.cur_speed + ': ' + Math.round(st.speed) + ' km/h', 44, y + 306, 26, t.text, { literal: true });
    } else {
        cv.text(L.drum_liber, 44, y + 150, 52, t.accent2 || t.accent, { font: 'bold', literal: true });
        cv.text(Math.round(st.speed) + ' km/h' + (st.heading !== null ? '   ·   ' + L.dir_lbl + ' ' + Math.round(st.heading) + '°' : ''),
            44, y + 208, 30, t.text, { literal: true });
        if (st.nearby.length) {
            cv.text(L.nearest_cams, 44, y + 266, 22, t.dim, { literal: true });
            for (let i = 0; i < Math.min(3, st.nearby.length); i++) {
                const nb = st.nearby[i];
                const line = fmtDist(nb.dist) + '  ·  ' + camTypeLabel(nb.cam.shortT, lc) + (nb.cam.lim ? '  (' + nb.cam.lim + ' km/h)' : '');
                cv.text(line, 44, y + 306 + i * 32, 24, t.text, { literal: true });
            }
        } else {
            cv.text(L.no_cam_near, 44, y + 275, 24, t.dim, { literal: true });
        }
    }

    G.panel(cv, t, rightX, y, rightW, h, L.radar_sys);
    const hudOn = mf.hud && settings.get('hud') !== 'off';
    const cluOn = mf.kombi && settings.get('cluster') !== 'off';
    const activeCount = Math.max(0, detector.cameras.length - sync.mutedIds.length);
    cv.text(String(activeCount), rightX + 24, y + 135, 62, t.text, { font: 'num', literal: true });
    cv.text(L.cams_unit, rightX + 205, y + 128, 23, t.dim, { literal: true });
    cv.text(L.hud_on + ': ' + (hudOn ? 'ON' : 'OFF') + '   ·   ' + L.board_on + ': ' + (cluOn ? 'ON' : 'OFF'),
        rightX + 24, y + 188, 26, (!svcOff && (hudOn || cluOn)) ? (t.accent2 || t.accent) : t.warn, { font: 'bold', literal: true });
    cv.text(L.warn_lbl + ': ' + (settings.get('warnDist') === 'auto' ? 'Auto' : settings.get('warnDist') + ' m') +
        '  ·  ' + L.over_lbl + ': +' + settings.get('overspeed') + ' km/h',
        rightX + 24, y + 230, 22, t.dim, { literal: true });

    const dbDate = sync.updatedAt ? String(sync.updatedAt).slice(0, 10) : null;
    cv.text(L.src_lbl + ': ' + (sync.source === 'synced' ? L.src_live : L.src_seed) + (dbDate ? ' (' + dbDate + ')' : ''),
        rightX + 24, y + 268, 22, t.dim, { literal: true });

    if (sync.busy) {
        cv.text(L.updating_db + dots, rightX + 24, y + 304, 22, t.accent, { font: 'bold', literal: true });
    } else {
        const mutedInfo = sync.mutedIds.length > 0 ? '  ·  ' + L.muted_lbl + ': ' + sync.mutedIds.length : '';
        cv.text('ClusterRender: ' + (overlay.connected ? L.cr_ok : L.cr_wait) + mutedInfo,
            rightX + 24, y + 304, 22, overlay.connected ? (t.accent2 || t.accent) : t.warn, { literal: true });
    }

    if (st.notice && now - st.notice.at < 15000) {
        cv.text(st.notice.text, rightX + 24, y + 356, 22, st.notice.err ? t.warn : t.accent, { literal: true });
    }
}

const POS_TARGETS = [
    { key: 'kombi', label: 'KOMBI Radar', screen: 'KOMBI 1920x720', w: 1920, h: 720, step: 4, bw: 228, bh: 92 },
    { key: 'hud', label: 'HUD Radar', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: 211, bh: 66 },
    { key: 'limitKombi', label: 'KOMBI Speed Limit', screen: 'KOMBI 1920x720', w: 1920, h: 720, step: 4, bw: 76, bh: 92 },
    { key: 'limitHud', label: 'HUD Speed Limit', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: 90, bh: 66 },
];

function drawPosScreen(cv, t, posStore, targetIdx) {
    const tgt = POS_TARGETS[targetIdx % POS_TARGETS.length];
    const xy = posStore.get(tgt.key) || { x: 0, y: 0 };
    cv.clear(t.bg);
    G.frame(cv, t, ['X5 Radar  ·  Position HUD / KOMBI'], 0, [{ text: tgt.label }]);

    const y = G.TOP + 12;
    const h = G.pageBottom(cv) - y;
    const leftW = 940;
    const rightX = 16 + leftW + 16;
    const rightW = W - 16 - rightX;

    G.panel(cv, t, 16, y, leftW, h, tgt.screen);
    const pad = 28;
    const maxW = leftW - pad * 2;
    const maxH = h - 76;
    const scale = Math.min(maxW / tgt.w, maxH / tgt.h);
    const sw = Math.round(tgt.w * scale);
    const sh = Math.round(tgt.h * scale);
    const sx = 16 + Math.round((leftW - sw) / 2);
    const sy = y + 54 + Math.round((maxH - sh) / 2);

    cv.roundRect(sx, sy, sw, sh, 10, [18, 24, 34, 240]);
    cv.strokeRoundRect(sx, sy, sw, sh, 10, 2, [255, 255, 255, 65]);
    if (tgt.w === 800) {
        // Visible BMW HUD glass hint
        const gx = sx + Math.round(120 * scale), gy = sy + Math.round(120 * scale);
        const gw = Math.round(560 * scale), gh = Math.round(240 * scale);
        cv.strokeRoundRect(gx, gy, gw, gh, 6, 1.5, [102, 178, 255, 110]);
    }
    const bx = sx + Math.round(xy.x * scale);
    const by = sy + Math.round(xy.y * scale);
    const bw = Math.max(14, Math.round(tgt.bw * scale));
    const bh = Math.max(10, Math.round(tgt.bh * scale));
    cv.roundRect(bx, by, bw, bh, 6, t.accent);

    G.panel(cv, t, rightX, y, rightW, h, 'LIVE ADJUST');
    cv.text(tgt.label, rightX + 24, y + 104, 36, t.text, { font: 'bold', literal: true });
    cv.text('X: ' + xy.x + ' px   ·   Y: ' + xy.y + ' px', rightX + 24, y + 164, 32, t.accent, { font: 'num', literal: true });
    cv.text('Step: ' + tgt.step + ' px / press', rightX + 24, y + 216, 24, t.dim, { literal: true });
    cv.text('Live preview active on HUD & KOMBI', rightX + 24, y + 276, 22, t.accent2 || t.accent, { literal: true });
    cv.text('Press BACK to save & return', rightX + 24, y + 320, 22, t.dim, { literal: true });
}

async function background(bg) {
    const { log, settings, signals } = bg;
    const sync = new RadarSync(bg.dataDir, BUNDLED_SEED, log);
    const detector = new CameraDetector(sync.loadLocal());
    detector.setMuted(sync.mutedIds);
    if (MD_LIMITS) detector.loadMdLimits(MD_LIMITS);
    const overlay = new RadarOverlay('ab_x5radar', log);
    const lang = new LangManager(bg);
    overlay.connect();

    const posDefaults = {
        kombi: { x: 650, y: 552 },
        hud: hudRect(settings.get('hudPos') || 'bottom_right', Number(settings.get('hudScale')) || 85),
        limitKombi: { x: 650, y: 552 },
        limitHud: hudRect(settings.get('limitHudPos') && settings.get('limitHudPos') !== 'same' ? settings.get('limitHudPos') : (settings.get('hudPos') || 'bottom_right'), Number(settings.get('hudScale')) || 85),
    };
    const posBounds = {
        kombi: { maxX: 1920 - 310, maxY: 720 - 92 },
        hud: { maxX: 800 - 160, maxY: 480 - 50 },
        limitKombi: { maxX: 1920 - 310, maxY: 720 - 92 },
        limitHud: { maxX: 800 - 160, maxY: 480 - 50 },
    };
    const posStore = createPosStore(bg.dataDir, posDefaults, posBounds);

    const st = {
        lat: null,
        lon: null,
        heading: null,
        speed: 0,
        gpsAt: 0,
        active: null,
        nearby: [],
        sector: null,
        roadLimit: null,
        testUntil: 0,
        posSheetAt: 0,
        posTargetIdx: 0,
        notice: null,
        carSleeping: false,
        lastSyncTry: 0,
    };

    log.info('x5radar ' + VERSION + ' started (' + detector.cameras.length + ' cameras, muted=' + sync.mutedIds.length + ', source=' + sync.source + ')');
    const chime = new RadarChime({
        onError: (e) => log.warn('chime: ' + ((e && e.message) || e)),
    });

    const setNotice = (text, err) => {
        st.notice = { at: Date.now(), text: text, err: !!err };
    };

    const doSync = (manual) => {
        st.lastSyncTry = Date.now();
        const L = STR[lang.current()] || STR.ro;
        if (manual) setNotice(L.updating_db + '...', false);
        sync.sync((err, res) => {
            if (err) {
                if (manual) setNotice('Sync failed: ' + err.message, true);
                return;
            }
            if (res && !res.unchanged && Array.isArray(res.cameras)) {
                detector.load(res.cameras);
                detector.setMuted(sync.mutedIds);
                setNotice('OK: ' + res.cameras.length + ' ' + L.cams_unit, false);
            } else if (manual) {
                setNotice('OK (' + detector.cameras.length + ')', false);
            }
        });
    };

    const tBoot = setTimeout(() => { try { if (MASTER.isOn(settings, 'power')) doSync(false); } catch (e) { /* */ } }, 15000);
    if (tBoot.unref) tBoot.unref();

    const w = (iface, fields, inst, opts) => {
        if (!signals || !signals.watch) return;
        try {
            Promise.resolve(signals.watch(iface, inst || '1', fields, log, opts))
                .catch((e) => log.warn('watch ' + iface + ': ' + (e && e.message || e)));
        } catch (e) {
            log.warn('watch ' + iface + ': ' + e.message);
        }
    };

    w(POS, {
        currentLocation: (v) => {
            const ok = deep(v, 'coordinatesValid');
            if (ok === false) {
                st.gpsAt = 0;
                return;
            }
            const lat = deep(v, 'latitude');
            const lon = deep(v, 'longitude');
            const hdg = deep(v, 'heading');
            if (G.isNum(lat) && G.isNum(lon) && (lat !== 0 || lon !== 0) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
                st.lat = lat;
                st.lon = lon;
                st.gpsAt = Date.now();
                const hv = G.isNum(hdg) ? hdg : hdg && G.isNum(hdg.value) ? hdg.value : null;
                if (G.isNum(hv) && hv >= 0 && hv <= 360) st.heading = hv % 360;
            }
        },
    }, 'Main_Instance', { pollMs: 5000 });

    w(VEHICLE2, {
        statusCarSpeed2: (v) => {
            const r = v && v.speedVehicleCentreOfGravity;
            if (G.isNum(r) && r !== SPEED.invalid) {
                st.speed = r * SPEED.factor;
            }
        },
    });

    const COND_NUM = { PARKEN_BN_NIO: 1, PARKEN_BN_IO: 2, STANDFUNKTIONEN_KUNDE_NICHT_IM_FZG: 3, WOHNEN: 5,
        PRUEFEN_ANALYSE_DIAGNOSE: 7, FAHRBEREITSCHAFT_HERSTELLEN: 8, FAHREN: 10, FAHRBEREITSCHAFT_BEENDEN: 12 };
    w(COND, {
        VehicleCondition: (v) => {
            const rawCond = deep(v, 'statusConditionVehicle');
            const n = typeof rawCond === 'number' ? rawCond : COND_NUM[String(rawCond || '')];
            if (n === 8 || n === 10) {
                st.carSleeping = false;
            } else if (n === 1 || n === 2 || n === 3 || n === 12) {
                st.carSleeping = true;
                overlay.clear();
            } else if (n === 5 || n === 7) {
                st.carSleeping = false;
            }
        },
    });

    const timer = setInterval(() => {
        try {
            const now = Date.now();
            const mf = MASTER.flags(settings);
            if (!mf.power) {
                st.active = null; st.sector = null; st.roadLimit = null; st.testUntil = 0; st.posSheetAt = 0;
                overlay.clear(); chime.clear();
                return;
            }
            const ovOpts = {
                hud: mf.hud && settings.get('hud') !== 'off',
                hudPos: settings.get('hudPos') || 'bottom_right',
                hudScale: Number(settings.get('hudScale')) || 85,
                cluster: mf.kombi && settings.get('cluster') !== 'off',
                clusterPos: settings.get('clusterPos') || 'next_native',
                limitHudPos: settings.get('limitHudPos') || 'same',
                limitClusterPos: settings.get('limitClusterPos') || 'same',
                hudXY: posStore.get('hud'),
                clusterXY: posStore.get('kombi'),
                limitHudXY: posStore.get('limitHud'),
                limitClusterXY: posStore.get('limitKombi'),
                lang: lang.current(),
            };

            if (st.posSheetAt && now - st.posSheetAt < 45000) {
                const tgt = POS_TARGETS[st.posTargetIdx % POS_TARGETS.length];
                const isLim = tgt.key === 'limitHud' || tgt.key === 'limitKombi';
                const preview = isLim
                    ? { roadLimitOnly: true, limit: 50, overBy: 0, overspeed: false, severeOver: false }
                    : {
                        cam: { id: 'pos-preview', shortT: 'RADAR FIX', model: null, t: 'Camera viteza', fam: 'f', rear: false },
                        dist: 240, maxDist: 500, limit: 60, speed: 74, overBy: 14, overspeed: true, severeOver: false, rearHold: false,
                    };
                overlay.update(preview, ovOpts);
                return;
            }
            if (st.posSheetAt) st.posSheetAt = 0;

            if (now < st.testUntil) {
                const rem = Math.max(40, Math.round(((st.testUntil - now) / 10000) * 450));
                const over = rem < 280;
                const overBy = rem < 150 ? 24 : 14;
                const testAlert = {
                    cam: { id: 'test-cam', shortT: 'RADAR FIX', model: 'TEST DEMO', t: 'Camera viteza (TEST)', fam: 'f', rear: false },
                    dist: rem,
                    maxDist: 500,
                    limit: 60,
                    speed: 60 + overBy,
                    overBy: over ? overBy : 0,
                    overspeed: over,
                    severeOver: over && overBy >= 20,
                    rearHold: false,
                };
                st.active = testAlert;
                overlay.update(testAlert, ovOpts);
                return;
            }

            if (settings.get('service') === 'off') {
                st.active = null;
                st.sector = null;
                st.roadLimit = null;
                overlay.clear();
                chime.clear();
                return;
            }

            const maxAgeMs = st.speed > 3 ? GPS_STALE_MS : GPS_PARKED_STALE_MS;
            const gpsAgeMs = st.lat !== null && st.lon !== null ? (now - st.gpsAt) : Infinity;
            if (gpsAgeMs <= maxAgeMs) {
                const margin = Number(settings.get('overspeed'));
                const mdMode = settings.get('mdLimits') || 'hud_only';
                const showMdLimits = mdMode !== 'off';
                const res = detector.evaluate(
                    { lat: st.lat, lon: st.lon, headingDeg: st.heading, speedKmh: st.speed, gpsAgeMs: gpsAgeMs },
                    {
                        warnDist: settings.get('warnDist') || 'auto',
                        overspeedMargin: margin,
                        includeMobile: settings.get('mobile') !== 'off',
                        includeRedlight: settings.get('redlight') !== 'off',
                        onlyOverspeed: settings.get('onlyOverspeed') === 'on',
                        mdLimits: mdMode,
                        nowMs: now,
                    }
                );
                st.nearby = res.nearby;
                if (st.carSleeping && st.speed <= 3) {
                    st.active = null;
                    st.sector = null;
                    st.roadLimit = null;
                    overlay.clear();
                    chime.clear();
                } else {
                    st.active = res.active;
                    st.sector = res.sector;
                    st.roadLimit = res.roadLimit;
                    let ovPayload = res.active;
                    if (!ovPayload && res.sector) {
                        ovPayload = {
                            isSector: true,
                            limit: res.sector.limit,
                            avgKmh: res.sector.avgKmh,
                            distM: res.sector.distM,
                            overBy: res.sector.overBy,
                            overspeed: res.sector.overspeed,
                            severeOver: res.sector.severeOver,
                        };
                    } else if (!ovPayload && showMdLimits && res.roadLimit) {
                        const overBy = Math.round(st.speed - res.roadLimit);
                        const overLim = st.speed >= res.roadLimit + (isFinite(margin) ? margin : 10);
                        ovPayload = { roadLimitOnly: true, hudOnly: mdMode === 'hud_only', limit: res.roadLimit, overBy: overBy, overspeed: overLim, severeOver: overBy >= 20 };
                    }
                    overlay.update(ovPayload, ovOpts);
                    chime.evaluate(settings.get('sound') || 'off', ovPayload, now);
                }
            } else {
                st.active = null;
                st.sector = null;
                st.roadLimit = null;
                overlay.clear();
                chime.clear();
            }

            if (now - st.lastSyncTry >= SYNC_INTERVAL_MS) {
                doSync(false);
            }
        } catch (e) {
            log.warn('x5radar tick: ' + e.message);
        }
    }, 250);
    if (timer.unref) timer.unref();

    return { st, detector, sync, overlay, chime, posStore, doSync, setNotice, lang };
}

mgu.run({
    background,
    async start(ctx) {
        const { st, detector, sync, overlay, chime, posStore, doSync, setNotice, lang } = ctx.background || await background(ctx);

        const openPos = () => createPosSheet({
            title: 'X5 Radar  ·  Position HUD / KOMBI',
            targets: POS_TARGETS,
            posStore,
            getIdx: () => st.posTargetIdx,
            setIdx: (i) => { st.posTargetIdx = i; },
            onActive: () => { st.posSheetAt = Date.now(); },
            onDone: () => { st.posSheetAt = 0; overlay.clear(); },
        });
        // 0.3.13: master switches, one click each (labels show the live state, e.g. "HUD: OFF")
        const powerOn = () => MASTER.isOn(ctx.settings, 'power');
        let lastMasterLabels = '';
        const refreshMasterLabels = () => {
            const lc = lang.current();
            const lp = MASTER.label(ctx.settings, 'power', lc), lh = MASTER.label(ctx.settings, 'hud', lc), lk = MASTER.label(ctx.settings, 'kombi', lc);
            const key = lp + '|' + lh + '|' + lk;
            if (key === lastMasterLabels) return;
            lastMasterLabels = key;
            if (typeof ctx.ui.text !== 'function') return;
            ctx.ui.text('BTN_POWER', lp);
            ctx.ui.text('BTN_HUD', lh);
            ctx.ui.text('BTN_KOMBI', lk);
        };
        const onMaster = (which) => () => {
            const on = MASTER.toggle(ctx.settings, which);
            if (which === 'power' && !on) { st.testUntil = 0; overlay.clear(); chime.clear(); }
            refreshMasterLabels();
        };
        ctx.ui.onClick('BTN_POWER', onMaster('power'));
        ctx.ui.onClick('BTN_HUD', onMaster('hud'));
        ctx.ui.onClick('BTN_KOMBI', onMaster('kombi'));

        ctx.ui.onClick('BTN_POS', () => {
            if (!powerOn()) return;
            if (typeof ctx.sheet === 'function' && !ctx.sheet(openPos())) {
                st.posSheetAt = 0;
            }
        });
        if (typeof ctx.settingsRow === 'function') {
            ctx.settingsRow({ label: 'Position HUD / KOMBI', value: 'Arrows (live)', open: openPos });
        }

        ctx.ui.onClick('BTN_TEST', () => {
            if (!powerOn()) return;
            if (Date.now() < st.testUntil) {
                st.testUntil = 0;
                setNotice('Test stopped', false);
            } else {
                st.testUntil = Date.now() + 10000;
                chime.triggerTest(ctx.settings.get('sound') || 'off', Date.now());
                setNotice('Testing HUD & Cluster (10 s)...', false);
            }
        });

        ctx.ui.onClick('BTN_SYNC', () => { if (powerOn()) doSync(true); });

        ctx.ui.onClick('BTN_MUTE', () => {
            const L = STR[lang.current()] || STR.ro;
            let target = st.active && st.active.cam && st.active.cam.id !== 'test-cam' ? st.active.cam : null;
            if (!target && st.nearby && st.nearby.length && st.nearby[0].dist <= 300) {
                target = st.nearby[0].cam;
            }
            if (!target) {
                setNotice(L.mute_none, true);
                return;
            }
            detector.muteId(target.id);
            st.active = null;
            overlay.clear();
            sync.muteCamera(target.id, () => {
                setNotice(L.mute_ok + ' (' + target.id + ')', false);
            });
        });

        ctx.ui.onClick('BTN_ADD', () => {
            if (!powerOn()) return;
            const maxAddAge = st.speed > 3 ? GPS_STALE_MS : GPS_PARKED_STALE_MS;
            if (st.lat === null || st.lon === null || Date.now() - st.gpsAt > maxAddAge) {
                const L = STR[lang.current()] || STR.ro;
                setNotice(L.no_gps_title, true);
                return;
            }
            const lim = st.speed >= 75 ? 90 : st.speed >= 55 ? 70 : 50;
            const newCam = {
                id: 'local-' + Date.now(),
                lat: Math.round(st.lat * 1e5) / 1e5,
                lon: Math.round(st.lon * 1e5) / 1e5,
                lim: lim,
                fam: 'f',
                t: 'Camera viteza',
                hdg: st.heading !== null ? Math.round(st.heading) : null,
                dt: st.heading !== null ? 1 : 0,
                rear: 0,
                reg: 'CUSTOM',
            };
            const list = detector.cameras.slice();
            list.unshift(newCam);
            detector.load(list);
            setNotice('Saved (' + lim + ' km/h), syncing...', false);
            sync.addCamera(
                { lat: newCam.lat, lon: newCam.lon, limit: lim, heading: newCam.hdg, type: 'Cameră viteză' },
                (err) => {
                    if (err) setNotice('Saved locally (offline)', false);
                    else setNotice('Synced to X5 Live!', false);
                }
            );
        });

        ctx.loop('MAIN', 4, () => {
            const t = ctx.theme();
            refreshMasterLabels();
            const cv = ctx.canvas(W, 520);
            drawMainScreen(cv, t, st, detector, sync, overlay, ctx.settings, Date.now(), lang.current());
            return ctx.ui.image('MAIN_GFX', cv);
        });
    },
});

module.exports = { drawMainScreen };
