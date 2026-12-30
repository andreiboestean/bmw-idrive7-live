'use strict';
/**
 * BMW Live (ab_x5live) - the base app: telemetry, alerts, radar, Briefing and Vami in one process (the X5 Sim design, 0.4.7; media probe, 0.4.8; price charts, 0.4.10; music card from HmiMediaState, 0.4.11; trip costs at the portal's tank / battery prices, 0.4.12).
 *
 * BMW Live - trimite „ultima stare” a mașinii spre portalul de acasă (contract: remote-access/last-state/CONTRACT.md).
 *
 *   - rulează în fundal de la pornirea head unit-ului (app.json "autostart"), fără să fie deschisă
 *   - citește doar semnale (viteză, turație, rezervor / autonomie / kilometraj); nu scrie nimic în mașină
 *   - stări: "start" (prima stare după trezire), "drive" (la fiecare N minute cât merge), "park" (după ce a stat
 *     pe loc N secunde după un drum: ultima stare înainte de somn)
 *   - fără internet: stările stau în coadă (sender.js) și pleacă la următoarea conectare
 *   - ecranul arată doar starea trimiterii
 *   - Demo (setarea "demo", implicit Never): Auto = doar dacă n-a venit nimic de la mașină de la pornire; Always = mereu;
 *     stările demo poartă "demo": true
 *
 * 0.2: bateria HV (procent, autonomie electrică, încărcare, tensiune, temperatură), uși / geamuri / trapă / cod încuietori,
 * service (CBS), poziția GPS, anvelope, 12 V, temperatura de afară. Toate doar citite ("rs").
 * 0.2 (b): călătoria completă la parcare (km, km electrici, % baterie și litri la început / sfârșit, de unde / până unde),
 * sesiunea de încărcare ("charge": start, la 15 min, sfârșit), alerte (geam / ușă deschisă, presiune, 12 V, service),
 * raport de sănătate al aplicației (memorie, coadă, semnale lipsă) și locația implicit doar la parcare.
 * 0.2 (c): „park” imediat la punerea în P; apoi, 15 minute după parcare (cât head unit-ul e treaz), o stare „park”
 * actualizată ("parkUpdate": n, fără trip) la fiecare schimbare la uși / geamuri / trapă / încuietori: ultima arată
 * cum a rămas mașina după ce ai coborât și ai încuiat.
 * 0.2.2: trimitere imediată (0 ms debounce) la încuiere (lockCode 4), primul „drive” imediat la plecare (+ interval 2 min),
 * ring-buffer loguri în RAM + expediere spre /api/car/logs (buton Send logs, auto la erori, digest zilnic, cerere wantLogs).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mgu = require('./kit/mgu');
const G = require('./kit/gauges');
const { Sender } = require('./sender');
const { startLogRelay } = require('./log_relay');
const { InfoClient } = require('./info_client');
const { LiveHudAlerts, checkTpmsSmart, checkB58Cold, checkCold12v, decodeWheelHeat, pillHudRect, pillPanelRect, wheelHudRect, WHEEL_W, WHEEL_H } = require('./hud_alerts');
const { createPosStore, createPosSheet } = require('./pos_store');
const SPLIT_UI = require('./split_ui');
const { createNetStatus, wifiSummary } = require('./net_status');
const { createNetSheet } = require('./net_sheet');
const { LangManager, STR, translateWeatherLabel } = require('./lang');
const { CameraDetector, GPS_STALE_MS, GPS_PARKED_STALE_MS } = require('./detector');
const { RadarSync } = require('./sync');
const { RadarOverlay, camTypeLabel, hudRect, panelRect } = require('./overlay');
const { RadarChime } = require('./chime');
const MASTER = require('./master');
const NAV_SETTINGS = require('./navigation_settings');
const KOMBI_TEST = require('./kombi_test');
const { createSettingsHub, INK: SETTINGS_INK } = require('./settings_sheet');
const LOOK = require('./look');
const NET_SHEET = require('./net_sheet');
const MEDIA = require('./media');
const MEDIA_PROBE = require('./media_probe');
const MEDIA_CTL = require('./media_ctl');
const TOUCHPAD = require('./touchpad');
const RANGE_LEARN = require('./range_learn');
const DAY_TOTAL = require('./day_total');
const COVER_PIXMAP = require('./cover_pixmap');
const { createPriceSheet } = require('./price_chart');
const BUNDLED_SEED = require('./cameras_seed');
let MD_LIMITS = null;
try { MD_LIMITS = require('./md_limits'); } catch (e) { /* optional */ }

const W = 1600;
const VEHICLE = 'de.bmw.infotainment.vehicle.Vehicle';
const VEHICLE2 = 'de.bmw.infotainment.vehicle.Vehicle2', CDS = 'de.bmw.infotainment.vehicle.CDS', KOMBI = 'de.bmw.infotainment.KombiIF';
const EFF2 = 'de.bmw.infotainment.drivingexcitement.Efficiencytainment2', LSC = 'de.bmw.infotainment.lsc.LSCDataSink';
const DOORS = 'de.bmw.body.DoorsWindowsRoofMirrors', KOMBI2 = 'de.bmw.infotainment.KombiInterface_2';
const ENV = 'de.bmw.infrastructure.EnvironmentalInformation', TPMS = 'de.bmw.infotainment.vehicle.TPMS';
const POS = 'de.bmw.infotainment.navigation.positioning.Positioning';
const HMS = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
const WHEEL = 'de.bmw.body.steeringwheelcomfort.SteeringWheelClimate';

/** Câmpul `key` oriunde în v (semnalele vin uneori împachetate în liste / structuri). */
function deep(v, key, d) {
    if (!v || typeof v !== 'object' || (d || 0) > 6) return undefined;
    if (key in v) return v[key];
    for (const k of Object.keys(v)) { const r = deep(v[k], key, (d || 0) + 1); if (r !== undefined) return r; }
    return undefined;
}
/** Un enum vine ca număr sau ca nume: numărul lui. */
const enumNo = (x, items) => (typeof x === 'number' ? x : items && x != null && items[String(x)] !== undefined ? items[String(x)] : null);
const DOOR_OPEN = (x) => { const n = typeof x === 'number' ? x : /_OFFEN$/.test(String(x)) ? 1 : /GESCHLOSSEN$/.test(String(x)) ? 0 : null; return n === 1 ? true : n === 0 ? false : null; };
const WIN = { FENSTER_GESCHLOSSEN: 0, ZWISCHENSTELLUNG: 1, FENSTER_OFFEN: 2, SIGNAL_UNGUELTIG: 3 };
const CHARGE = { KEIN_LADEN: 0, INITIALISIERUNG: 1, LADEN_AKTIV: 2, LADEPAUSE: 3, LADEN_BEENDET: 4, LADEFEHLER: 5, SIGNAL_UNGUELTIG: 15 };
const CHARGE_NAME = ['none', 'starting', 'charging', 'paused', 'finished', 'error'];
const CBS_COLOUR = { DEFAULT: 0, RED: 1, YELLOW: 2, GREEN: 3, ORANGE: 4 };
const CBS_NAMES = { 0x01: 'Engine oil', 0x02: 'Front brakes', 0x03: 'Brake fluid', 0x06: 'Rear brakes', 0x11: 'Vehicle check',
    0x20: 'Statutory vehicle inspection', 0x21: 'Exhaust emissions test', 0x64: 'Vehicle check' };
const text = (s) => String(s == null ? '' : s).replace(/[\x00-\x1f\x7f]/g, '').trim();
/** Presiunea unei anvelope în bar: 0,1 × raw în unitatea mașinii (bar / psi / kPa se deosebesc după mărime). */
const tyreBar = (raw) => {
    if (!G.isNum(raw) || raw >= 65532) return null;
    const v = raw * 0.1;
    if (v >= 0.5 && v <= 6) return Math.round(v * 100) / 100;
    if (v > 6 && v < 60) return Math.round(v / 14.5038 * 100) / 100;
    if (v >= 60 && v <= 600) return Math.round(v) / 100;
    return null;
};
const r1 = (x) => (G.isNum(x) ? Math.round(x * 10) / 10 : null);
const SPEED = { factor: 0.015625, invalid: 65535 }, RPM = { factor: 0.25, invalid: 65535 }, TEMP = { offset: -48, invalid: 255 };
const MOVING_KMH = 3;
const HV_NET_KWH = 22;              // capacitatea utilă aproximativă a bateriei HV (xDrive45e): doar pentru kWh estimați
const CHARGE_EVERY_MS = 15 * 60000; // cât se încarcă: o stare la 15 minute
const CHARGE_STOP_MS = 3 * 60000;   // încărcarea e „oprită” doar dacă stă oprită 3 minute
const LOCKED = { 1: false, 4: true };  // statusCentralLockingSystem pe mașina asta: 1 descuiat, 4 încuiat (văzut 2026-11-25)
const PARK_WATCH_MS = 15 * 60000;   // după parcare: cât urmărim ușile / geamurile / încuietorile
const PARK_SETTLE_MS = 2000;        // o schimbare trebuie să stea 2 s (mai multe uși deodată = o singură stare)
const PARK_MAX_UPDATES = 20;
const LOG_RING_MAX = 1000;
const AUTO_ERR_LOG_COOLDOWN_MS = 30 * 60000;
const DAILY_LOG_INTERVAL_MS = 24 * 3600000;
const STAGE = { INITIALISIERUNG: 0, P: 1, PARKEN: 1, R: 2, RUECKWAERTS: 2, N: 3, NEUTRAL: 3, D: 4, FAHREN: 4 };
/** P / R / N / D from DataPowerTrain2.statusGearSelectionDrive (N=1, R=2, P=3, NP=4, _1.._10=5..14). */
function stageFromSelection(v) {
    const x = deep(v, 'statusGearSelectionDrive');
    const n = typeof x === 'number' ? x : ({ N: 1, R: 2, P: 3, NP: 4 }[x] || (/^_\d+$/.test(String(x)) ? 4 + Number(String(x).slice(1)) : 0));
    if (n === 3) return 1;
    if (n === 2) return 2;
    if (n === 1) return 3;
    if (n >= 5 && n <= 14) return 4;
    return 0;
}
const canUpload = require('./log_policy');
let VERSION = '0.4.43';
try { VERSION = require('./kit/app-spec.json').version || VERSION; } catch (e) { /* */ }

/** Ce merită arătat pe telefon (coduri; portalul hotărăște ce notifică). */
function alertsOf(c) {
    const a = [], open = (o) => Object.keys(o).some((k) => o[k] === true);
    if (open(c.doors)) a.push('door_open');
    if (c.trunk === true) a.push('trunk_open');
    if (c.hood === true) a.push('hood_open');
    if (open(c.windows)) a.push('window_open');
    if (c.sunroof === true) a.push('sunroof_open');
    if (c.tyres) {
        const v = ['fl', 'fr', 'rl', 'rr'].map((k) => c.tyres[k]).filter(G.isNum);
        if (v.some((x) => x < 2.0)) a.push('tyre_low');
        else if (v.length > 1 && Math.max.apply(null, v) - Math.min.apply(null, v) > 0.4) a.push('tyre_uneven');
    }
    if (G.isNum(c.b12) && c.b12 < 50) a.push('battery12_low');
    if (c.service && c.service.some((e) => e.status === 'due')) a.push('service_due');
    if (c.charge === 5) a.push('charge_error');
    return a;
}

const uuid = () => {
    const b = crypto.randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = b.toString('hex');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
};
const num = (v, max) => (G.isNum(v) && v >= 0 && (max == null || v < max) ? v : null);

/** Ce știm acum despre mașină, din semnale (sau din drumul demo). */
class CarState {
    constructor() {
        this.speed = null; this.rpm = null; this.fuel = null; this.range = null; this.odo = null;
        // 0.2: bateria HV, uși / geamuri / încuietori, service, GPS, anvelope, temperatura de afară
        this.soc = null; this.rangeEl = null; this.charge = null; this.chargeKw = null; this.chargePowerRaw = null; this.hvV = null; this.hvTemp = null;
        this.b12 = null; this.outside = null;
        this.oilC = null; this.coolantC = null; this.wheelHeat = null;
        this.dayNight = null; this.dayNightAt = 0;
        this.lockCode = null; this.doors = {}; this.trunk = null; this.hood = null; this.windows = {}; this.sunroof = null;
        this.service = null; this.pos = null; this.tyres = null;
        this.lastReal = 0; this.demo = false;
    }
    real() { this.lastReal = Date.now(); this.demo = false; }
    snapshot(event, trip) {
        const open = (o) => Object.keys(o).filter((k) => o[k] === true);
        const known = (o) => Object.keys(o).some((k) => o[k] !== null && o[k] !== undefined);
        const hasLocks = this.lockCode !== null || known(this.doors) || known(this.windows) || this.trunk !== null || this.hood !== null;
        return {
            v: 1, id: uuid(), at: new Date().toISOString(), event, demo: this.demo || undefined,
            odometerKm: this.odo,
            battery: { socPct: this.soc, rangeElectricKm: this.rangeEl, rangeTotalKm: this.range,
                charging: this.charge === null ? null : this.charge === 2,
                chargeState: this.charge === null ? null : CHARGE_NAME[this.charge] || null,
                chargePowerKw: this.chargeKw, chargePowerRaw: this.chargePowerRaw, voltageV: this.hvV, tempC: this.hvTemp, charge12Pct: this.b12 },
            fuel: { litres: this.fuel, rangeKm: this.range },
            position: this.pos,
            // locked: din lockCode (LOCKED); un cod încă nevăzut = null
            locks: hasLocks ? { locked: LOCKED[this.lockCode] === undefined ? null : LOCKED[this.lockCode], lockCode: this.lockCode, doorsOpen: open(this.doors), windowsOpen: open(this.windows),
                trunkOpen: this.trunk, hoodOpen: this.hood, sunroofOpen: this.sunroof } : null,
            service: this.service, faults: null,
            outsideC: this.outside, tyresBar: this.tyres,
            trip: trip || null,
            alerts: alertsOf(this),
        };
    }
}

/** Drum simulat: 4 min de mers, apoi parcare; kilometrajul și rezervorul se schimbă. */
function demoTick(s, t) {
    const cyc = (t / 1000) % 360;
    s.demo = true;
    s.speed = cyc < 240 ? 45 + 25 * Math.sin(cyc / 20) : 0;
    s.rpm = s.speed > 0 ? 1400 + s.speed * 18 : 0;
    s.odo = (s.odo || 84213) + (s.speed / 3600) * 0.5;
    s.fuel = Math.max(5, (s.fuel || 42) - s.speed / 3600 * 0.5 * 0.09);
    s.range = Math.round(s.fuel * 11.5);
    s.soc = Math.max(10, (s.soc || 72) - s.speed / 3600 * 0.5 * 0.4); s.rangeEl = Math.round(s.soc * 0.45);
}

async function background(bg) {
    const { settings, signals } = bg;
    const rawLog = bg.log;
    const logRing = [];
    let sender = null;
    const scrub = (s) => {
        let out = String(s == null ? '' : s);
        if (sender && sender.cfg && sender.cfg.token && sender.cfg.token.length >= 6) {
            out = out.split(sender.cfg.token).join('[REDACTED]');
        }
        return out;
    };
    const pushLog = (lvl, m) => {
        logRing.push('[' + new Date().toISOString() + '] [' + lvl + '] ' + scrub(m));
        if (logRing.length > LOG_RING_MAX) logRing.shift();
    };
    const log = {
        info: (m) => { pushLog('INFO', m); if (rawLog && rawLog.info) rawLog.info(m); },
        warn: (m) => { pushLog('WARN', m); if (rawLog && rawLog.warn) rawLog.warn(m); },
        error: (m) => { pushLog('ERROR', m); if (rawLog && rawLog.error) rawLog.error(m); },
        debug: (m) => { pushLog('DEBUG', m); if (rawLog && rawLog.debug) rawLog.debug(m); },
    };
    const car = new CarState();
    sender = new Sender(bg.dataDir, log);
    const infoClient = new InfoClient(bg.dataDir, log);
    const hudAlerts = new LiveHudAlerts('ab_x5live', log);
    const lang = new LangManager(bg);
    hudAlerts.connect();

    // Unified Radar Engine (runs in its own 250ms isolated try/catch loop, sharing SOME/IP signals)
    const radarSync = new RadarSync(bg.dataDir, BUNDLED_SEED, log);
    const detector = new CameraDetector(radarSync.loadLocal());
    detector.setMuted(radarSync.mutedIds);
    if (MD_LIMITS) detector.loadMdLimits(MD_LIMITS);
    const radarOverlay = new RadarOverlay('ab_x5live', log);
    radarOverlay.connect();
    const radarChime = new RadarChime({
        onError: (e) => log.warn('chime: ' + ((e && e.message) || e)),
    });
    const radarSt = {
        lat: null, lon: null, heading: null, gpsAt: 0, speed: 0,
        carSleeping: false, active: null, sector: null, roadLimit: null,
        nearby: [], testUntil: 0, testSpanMs: 10000, notice: null, lastSyncTry: 0,
    };
    // Which switches a restart brought back, and whether each change reached the disk.
    log.info('x5map ' + MASTER.report(settings, bg.dataDir));
    if (typeof settings.onChange === 'function') settings.onChange((k) => {
        if (Object.keys(MASTER.KEYS).some((n) => MASTER.KEYS[n] === k)) log.info('x5map ' + MASTER.report(settings, bg.dataDir));
    });
    let kombiUiRefresh = null;
    const kombiTest = KOMBI_TEST.create({
        getCr: () => radarOverlay.cr,
        getCar: () => car,
        settings,
        powerOn: () => MASTER.isOn(settings, 'power'),
        kombiOn: () => MASTER.isOn(settings, 'kombi'),
        log,
        onCameraStart: (until) => { radarSt.testSpanMs = KOMBI_TEST.DURATION_MS; radarSt.testUntil = until; },
        onCameraStop: () => { radarSt.testUntil = 0; radarSt.testSpanMs = 10000; radarSt.active = null; radarOverlay.clear(); },
        onChange: () => { if (typeof kombiUiRefresh === 'function') kombiUiRefresh(); },
    });
    kombiTest.setRefresh = (fn) => { kombiUiRefresh = fn; };
    radarOverlay.onDisconnect = () => { kombiTest.stop('disconnect'); };
    radarOverlay.onRefused = (op, ref) => { kombiTest.onRefused(op, ref); };
    radarOverlay.onLayerState = (ref, state, reason) => {
        if (kombiTest.ownsLayer(ref)) log.info('x5map turn ' + state + (reason ? ' ' + reason : ''));
    };
    const setRadarNotice = (text, err) => { radarSt.notice = { text, err: !!err, at: Date.now() }; };
    const doRadarSync = (force) => {
        radarSt.lastSyncTry = Date.now();
        radarSync.sync((err, res) => {
            if (err) return force && setRadarNotice('Sync failed: ' + err.message, true);
            if (res && !res.unchanged && Array.isArray(res.cameras)) {
                detector.load(res.cameras);
                detector.setMuted(radarSync.mutedIds);
                if (force) setRadarNotice('Synced ' + res.cameras.length + ' cameras', false);
            } else if (force) {
                setRadarNotice('Up to date (' + detector.cameras.length + ')', false);
            }
        });
    };
    let cold12vShownAt = 0;
    log.info('x5live ' + VERSION + ' started (queue=' + sender.status().waiting + ')');
    // ce semnale au venit măcar o dată (pentru raportul de sănătate) și câte avertismente au fost
    const got = {}, expected = [];
    let warns = 0;
    const warn = (m) => { warns++; log.warn(m); };
    const w = (iface, h0, inst, opts) => {
        const h = {};
        Object.keys(h0).forEach((f) => { const name = iface.split('.').pop() + '.' + f; expected.push(name);
            h[f] = (v) => { got[name] = true; return h0[f](v); }; });
        return w0(iface, h, inst, opts);
    };
    const w0 = (iface, h, inst, opts) => (signals && signals.watch
        ? Promise.resolve(signals.watch(iface, inst || '1', h, log, opts))
            .then((s) => { if (s && s.error) warn('x5live ' + iface + ': ' + s.error); })
            .catch((e) => warn('x5live ' + iface + ': ' + (e && e.message || e)))
        : null);
    // prima valoare brută a fiecărui semnal nou, o dată, în log (pentru calibrare)
    const seen = {};
    const raw = (name, v) => { if (!seen[name]) { seen[name] = true; try { log.info('x5live raw ' + name + ': ' + JSON.stringify(v).slice(0, 300)); } catch (e) { /* */ } } };
    w(VEHICLE2, { statusCarSpeed2: (v) => { const r = v && v.speedVehicleCentreOfGravity; if (G.isNum(r) && r !== SPEED.invalid) { car.speed = r * SPEED.factor; car.previewSpeedAt = Date.now(); radarSt.speed = car.speed; car.real(); } } });
    w(CDS, {
        statusEngineSpeed2: (v) => { const r = v && v.actualValueRPMEngineCrankshaft; if (G.isNum(r) && r !== RPM.invalid) { car.rpm = r * RPM.factor; car.real(); } },
        statusEngineTemperature: (v) => {
            if (!v) return;
            const o = v.temperatureEngineOilDrive;
            if (G.isNum(o) && o !== TEMP.invalid) car.oilC = o + TEMP.offset;
            const c = v.temperatureEngineDrive;
            if (G.isNum(c) && c !== TEMP.invalid) car.coolantC = c + TEMP.offset;
        },
    });
    w(KOMBI, {
        statusRangeTankStatus: (v) => {
            if (!v) return;
            car.fuel = num(v.fluidLevelFuelTank, 255); car.range = num(v.range, 4095); car.odo = num(v.mileageKilometre, 16777215);
            car.real();
        },
        displayRangeElectricVehicle: (v) => { raw('rangeEl', v); car.rangeEl = num(deep(v, 'displayRangeElectricVehicle'), 1023); },
    });

    let onCharge = () => {};                    // setat mai jos (sesiunea de încărcare)
    /* ---- 0.2: toate doar citite ("rs"); un semnal pe care mașina nu-l are doar lipsește din stare ---- */
    w(EFF2, {
        statusChargeOfBatteryHybrid: (v) => { raw('soc', v); const x = deep(v, 'displayChargingConditionHighVoltageStorage'); car.soc = G.isNum(x) && x <= 200 ? x * 0.5 : null; },   // SOC: pas 0,5 % (mașina: 105 = 52,5 %)
        statusBatteryTemperature: (v) => { raw('hvTemp', v); const x = deep(v, 'actualValueTemperatureHighVoltageStorage'); car.hvTemp = G.isNum(x) && x !== 255 && x - 50 > -30 && x - 50 < 70 ? x - 50 : null; },
    }, '1', { pollMs: 60000 });
    w(LSC, {
        statusCharging: (v) => {
            raw('charging', v);
            const n = enumNo(deep(v, 'statusCharging'), CHARGE); car.charge = n !== null && n <= 5 ? n : null;
            const p = deep(v, 'forecastPowerCharging'); car.chargePowerRaw = G.isNum(p) && p < 65535 ? p : null;
            car.chargeKw = null;   // unitatea lui forecastPowerCharging încă necunoscută (126 la încărcare AC): doar valoarea brută, de calibrat
            onCharge();
        },
        statusHighVoltageStorage: (v) => { raw('hvV', v); const x = deep(v, 'actualValueVoltageHighVoltageStorage'); const vv = G.isNum(x) ? (x > 1500 ? x / 10 : x) : null; car.hvV = vv > 150 && vv < 500 ? r1(vv) : null; },
        positionWindowRegulatorDRD: (v) => { raw('winDRD', v); const n = enumNo(deep(v, 'statusPositionWindowRegulatorDRD'), WIN); car.windows.driverFront = n === null || n === 3 ? null : n > 0; },
        positionWindowRegulatorPSD: (v) => { const n = enumNo(deep(v, 'statusPositionWindowRegulatorPSD'), WIN); car.windows.passengerFront = n === null || n === 3 ? null : n > 0; },
        positionWindowRegulatorDRDR: (v) => { const n = enumNo(deep(v, 'statusPositionWindowRegulatorDRDR'), WIN); car.windows.driverRear = n === null || n === 3 ? null : n > 0; },
        positionWindowRegulatorPSDR: (v) => { const n = enumNo(deep(v, 'statusPositionWindowRegulatorPSDR'), WIN); car.windows.passengerRear = n === null || n === 3 ? null : n > 0; },
        positionSHD: (v) => { raw('sunroof', v); const s = deep(v, 'statusPositionSHD'); const n = typeof s === 'number' ? s : /NICHT_GEOEFFNET/.test(String(s)) ? 0 : /OFFEN/.test(String(s)) ? 2 : null; car.sunroof = n === null || n === 3 ? null : n > 0; },
    }, '1');   // LSC: doar notificări (fără citire la cerere); vin când se schimbă
    w(DOORS, {
        CentralLockingSystemAndPanelStatus: (v) => {
            raw('locks', v);
            const prevLock = car.lockCode;
            const prevTrunk = car.trunk;
            const prevHood = car.hood;
            const prevDoorsOpen = Object.keys(car.doors).some((k) => car.doors[k] === true);
            const c = deep(v, 'statusCentralLockingSystem'); car.lockCode = G.isNum(c) && c !== 15 ? c : null;
            car.doors = { driverFront: DOOR_OPEN(deep(v, 'statusDoorSwitchDRD')), passengerFront: DOOR_OPEN(deep(v, 'statusDoorSwitchPSD')),
                driverRear: DOOR_OPEN(deep(v, 'statusDoorSwitchDRDR')), passengerRear: DOOR_OPEN(deep(v, 'statusDoorSwitchPSDR')) };
            car.trunk = DOOR_OPEN(deep(v, 'statusContactBootLid'));
            const h = deep(v, 'statusContactBonnet'); car.hood = typeof h === 'number' ? (h === 1 ? true : h === 0 ? false : null) : /OFFEN/.test(String(h)) ? true : /GESCHLOSSEN/.test(String(h)) ? false : null;
            if (car.previewPark === true && car.doors.driverFront === true && st.started && st.trip && st.lastEvent !== 'park') {
                st.moving = false; st.stillSince = 0;
                log.info('x5live: P + driver door open');
                record('park', { reason: 'P+door' });
            }
            const doorsNowClosed = prevDoorsOpen && !Object.keys(car.doors).some((k) => car.doors[k] === true);
            const trunkClosed = prevTrunk === true && car.trunk === false;
            const hoodClosed = prevHood === true && car.hood === false;
            const justLocked = car.lockCode === 4 && prevLock !== 4;
            // 0.2.3/0.2.4: trimite imediat (0 ms debounce + forceFlush) la încuiere SAU la închiderea ușilor/portbagajului/capotei,
            // indiferent de lockCode, ca snapshot-ul doorsOpen:[] să plece cât ești încă lângă mașină înainte de sleep/pierdere hotspot
            if ((justLocked || trunkClosed || hoodClosed || doorsNowClosed) && st.started && !st.moving) {
                st.parkSig = bodySig();
                st.parkChangeAt = 0;
                if (!st.parkAt) st.parkAt = Date.now();
                st.parkUpdates = (st.parkUpdates || 0) + 1;
                const why = justLocked ? 'locked (code 4)' : trunkClosed ? 'trunk closed' : hoodClosed ? 'hood closed' : 'all doors closed';
                log.info('x5live: ' + why + ' -> immediate parkUpdate ' + st.parkUpdates);
                record('park', { parkUpdate: st.parkUpdates, forceFlush: true });
            }
        },
    });
    w(KOMBI2, {
        cbsDataServiceList: (v) => {
            raw('service', v);
            const arr = Array.isArray(v) ? v : (v && (v.cbsDataServiceList || v.value)) || [];
            const list = arr.map((e) => {
                const id = deep(e, 'cBSIdentifier'), col = enumNo(deep(e, 'cBSColor'), CBS_COLOUR);
                return { id, name: text(deep(e, 'cBSServcieName') || deep(e, 'cBSServiceName')) || CBS_NAMES[id] || ('Service ' + id),
                    due: text(deep(e, 'cBSServiceWay')) || null, dueDate: text(deep(e, 'cBSServiceDate')) || null,
                    status: col === 1 ? 'due' : col === 2 || col === 4 ? 'soon' : col === 3 ? 'ok' : null };
            }).filter((e) => e.id !== undefined && e.id !== null);
            car.service = list.length ? list.slice(0, 12) : null;
        },
    }, '1', { pollMs: 300000 });
    w(CDS, { statusBattery2: (v) => { const c = deep(v, 'conditionBatteryChargingCondition'); car.b12 = G.isNum(c) && c >= 0 && c <= 100 ? c : null; } });
    w(ENV, { ExteriorTemperature: (v) => { const t = deep(v, 'temperatureExterior'); car.outside = G.isNum(t) && t !== 255 ? t * 0.5 - 40 : null; } }, '1', { pollMs: 300000 });
    w(TPMS, {
        statusTyrePressure: (v) => {
            raw('tyres', v);
            const t = { fl: tyreBar(deep(v, 'actualValuePressureTyreFLH')), fr: tyreBar(deep(v, 'actualValuePressureTyreFRH')),
                rl: tyreBar(deep(v, 'actualValuePressureTyreRLH')), rr: tyreBar(deep(v, 'actualValuePressureTyreRRH')) };
            car.tyres = Object.keys(t).some((k) => t[k] !== null) ? t : null;
        },
    }, '1', { pollMs: 300000 });
    let onPosSample = null;
    w(POS, {
        currentLocation: (v) => {
            raw('position', v);
            const ok = deep(v, 'coordinatesValid'), lat = deep(v, 'latitude'), lon = deep(v, 'longitude');
            if (ok === false) { radarSt.gpsAt = 0; return; }
            if (!G.isNum(lat) || !G.isNum(lon) || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
            const hd = deep(v, 'heading'), h = G.isNum(hd) ? hd : hd && G.isNum(hd.value) ? hd.value : null;
            car.pos = { lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, headingDeg: G.isNum(h) ? Math.round(h) : null };
            radarSt.lat = lat; radarSt.lon = lon; radarSt.gpsAt = Date.now();
            if (G.isNum(h) && h >= 0 && h <= 360) radarSt.heading = h % 360;
            if (onPosSample) onPosSample();
        },
    }, 'Main_Instance', { pollMs: 3000 });

    /* 0.4.11: muzica din mașină, doar citită - HmiMediaState (instanța HMI_CID): playerMetadata, trackProgress, coverArt.
     * Forma valorilor nu e încă știută: primele 3 forme diferite ale fiecărui câmp (nume de membri, tipuri, lungimi,
     * fără octeții copertei) și ce s-a înțeles din ele intră în log, pentru calibrare. Nimic nu e apelat pe vehicul. */
    const mediaShapes = {};
    const mediaField = (f) => (v) => {
        const got = MEDIA.fromCar(f, v);
        const shapes = mediaShapes[f] || (mediaShapes[f] = []);
        if (shapes.length < 3) {
            let shape = '';
            try { shape = MEDIA.describe(v); } catch (e) { shape = '? ' + (e && e.message); }
            if (shapes.indexOf(shape) < 0) {
                shapes.push(shape);
                let dec = '';
                try { dec = JSON.stringify(got); } catch (e) { /* */ }
                log.info('x5live media ' + f + ' #' + shapes.length + ': ' + shape.slice(0, 900) + ' => ' + String(dec).slice(0, 300));
            }
        }
    };
    w(HMS, { playerMetadata: mediaField('playerMetadata'), trackProgress: mediaField('trackProgress'), coverArt: mediaField('coverArt') },
        'HMI_CID');

    /* 0.4.18: CarPlay's cover (also on the KOMBI) - MediaPlayer / CarPlayMedia / currentItemMetadata, read only.
     * Its first 3 shapes go to the log like the fields above; a picture file it names (png) is read, at most 2 MB. */
    const mediaActive = MEDIA_CTL.createActiveTracker();
    let cpPathRead = '';
    const cpMeta = mediaField('cpMetadata');
    w('de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer', {
        currentItemMetadata: (v) => {
            mediaActive.saw('CarPlayMedia', v);
            cpMeta(v);
            const p = MEDIA.coverPathOf(v);
            if (!p || p === cpPathRead) return;
            cpPathRead = p;
            fs.stat(p, (err, stt) => {
                if (err || !stt.isFile() || stt.size > 2 * 1024 * 1024) { log.info('x5live media carplay cover ' + p + ': ' + (err ? err.code : 'size ' + (stt && stt.size))); return; }
                fs.readFile(p, (e2, buf) => {
                    if (e2) return;
                    const got = MEDIA.coverFromFile(buf);
                    log.info('x5live media carplay cover ' + p + ' (' + buf.length + ' B, ' + buf.slice(0, 4).toString('hex') + ') => ' + (got || 'not png/rgba'));
                });
            });
        },
    }, 'CarPlayMedia');

    /* 0.4.19: butoanele media (Prev / Play-Pause / Next) - media_ctl.js: player-ul sursei active, argumentele din
     * schema metodei, proxy-uri prin kit cu timeout, totul în log. */
    const MP_EXTRA = ['ExternalDeviceBtA', 'ExternalDeviceBtB', 'ExternalDeviceUsbFrontA'];
    MP_EXTRA.forEach((inst) => w0(MEDIA_CTL.MP, { currentItemMetadata: (v) => mediaActive.saw(inst, v) }, inst));
    /* 0.4.25: the controller's top touchpad (RideTube Mode 3 protocol: FrontCCU.ccsControlTouchCCU active while
     * BMW Live shows + ControllerElements.ZBETouchFrontSide read). Screen start() attaches pointer & scroll hooks. */
    const touchpad = TOUCHPAD.createTouchpad({ signals: signals, log: log });
    w0(TOUCHPAD.IFACE, touchpad.handlers, '1');
    const mediaCtl = MEDIA_CTL.createMediaCtl({ signals: signals, log: log, activeInstance: () => mediaActive.active(),
        isPlaying: () => { const c = MEDIA.current(); return !!(c && c.playing); } });
    MEDIA.setController((cmd) => { mediaCtl.run(cmd); });

    /** Uși / geamuri / trapă / încuietori, ca text: se schimbă = mașina arată altfel decât la ultima stare. */
    const bodySig = () => JSON.stringify([car.lockCode, car.doors, car.trunk, car.hood, car.windows, car.sunroof]);
    const st = { parkAt: 0, parkSig: null, parkChangeAt: 0, parkUpdates: 0, started: false, moving: false, driveSentForTrip: false, stillSince: 0, lastDrive: 0, trip: null, lastTrip: null, chg: null, lastEvent: null, lastEventAt: 0, logNotice: null, posSheetAt: 0, posTargetIdx: 0 };
    const posDefaults = {
        kombi: pillPanelRect(settings.get('clusterAlertPos') || 'center_low'),
        hud: pillHudRect(settings.get('hudAlertPos') || 'top_right'),
        wheelHud: wheelHudRect(),
        radarHud: hudRect('bottom_right', 85),
        radarKombi: panelRect('next_native'),
        limitHud: hudRect('bottom_right', 85),
        limitKombi: panelRect('next_native'),
    };
    const posBounds = {
        kombi: { maxX: 1920 - 310, maxY: 720 - 92 },
        hud: { maxX: 800 - 211, maxY: 480 - 66 },
        wheelHud: { maxX: 800 - WHEEL_W, maxY: 480 - WHEEL_H },
        radarHud: { maxX: 800 - 160, maxY: 480 - 50 },
        radarKombi: { maxX: 1920 - 180, maxY: 720 - 70 },
        limitHud: { maxX: 800 - 58, maxY: 480 - 58 },
        limitKombi: { maxX: 1920 - 58, maxY: 720 - 58 },
    };
    const posStore = createPosStore(bg.dataDir, posDefaults, posBounds);
    // 0.4.22: full tank / full battery km for the range bar, learned once a minute from the car's own readings
    const rangeLearn = RANGE_LEARN.createRangeLearn({ dataDir: bg.dataDir });
    const learnTimer = setInterval(() => { try { rangeLearn.update(car); } catch (e) { /* */ } }, 60000);
    if (learnTimer && typeof learnTimer.unref === 'function') learnTimer.unref();
    const posNow = () => (car.pos ? { lat: car.pos.lat, lon: car.pos.lon } : null);
    const angleDiff = (a, b) => {
        const d = Math.abs((a % 360) - (b % 360)) % 360;
        return d > 180 ? 360 - d : d;
    };
    const pushTripPoint = (t, p) => {
        if (!t || !p || !G.isNum(p.lat) || !G.isNum(p.lon)) return;
        if (!t.path) t.path = [];
        if (t.path.length > 0) {
            const last = t.path[t.path.length - 1];
            const dx = (p.lon - last[1]) * 111.32 * Math.cos(last[0] * Math.PI / 180);
            const dy = (p.lat - last[0]) * 111.32;
            const distKm = Math.sqrt(dx * dx + dy * dy);
            const turned = distKm >= 0.015 && G.isNum(p.headingDeg) && G.isNum(t.lastHeading) && angleDiff(p.headingDeg, t.lastHeading) >= 20;
            if (!turned && distKm < (t.minStepKm || 0.035)) return;
        }
        t.path.push([p.lat, p.lon]);
        if (G.isNum(p.headingDeg)) t.lastHeading = p.headingDeg;
        if (t.path.length > 240) {
            t.path = t.path.filter((pt, idx) => idx === 0 || idx === t.path.length - 1 || idx % 2 === 1);
            t.minStepKm = (t.minStepKm || 0.035) * 1.8;
        }
    };
    onPosSample = () => { if (st.moving && st.trip) pushTripPoint(st.trip, car.pos); };
    const newTrip = () => {
        const p0 = posNow();
        return { km: 0, ms: 0, elKm: 0, elKnown: false, maxKmh: 0, startAt: new Date().toISOString(),
            odo0: car.odo, soc0: car.soc, fuel0: car.fuel, from: p0,
            path: p0 ? [[p0.lat, p0.lon]] : [], minStepKm: 0.035,
            lastHeading: car.pos && G.isNum(car.pos.headingDeg) ? car.pos.headingDeg : null };
    };
    /** Călătoria, pentru stare (și pentru ecran). */
    const tripOut = (t) => {
        if (!t) return null;
        const d = (a, b) => (G.isNum(a) && G.isNum(b) ? r1(a - b) : null);
        const odoKm = d(car.odo, t.odo0);
        const speedKm = r1(t.km);
        // 0.3.0: folosim integrarea precisă viteză×timp (pas 0.1 km) când e consistentă cu odometrul (±1.5 km / 12%),
        // ca drumul tur-retur să arate aceeași distanță (ex. 7.5 km vs 7.5 km, nu 8.0 vs 7.0 din pasul întreg al odometrului)
        const km = (speedKm !== null && speedKm > 0 && (odoKm === null || Math.abs(speedKm - odoKm) <= Math.max(1.5, Math.abs(odoKm) * 0.12)))
            ? speedKm
            : (odoKm !== null && odoKm >= 0 && odoKm < 2000 ? odoKm : speedKm);
        const fuelUsed = d(t.fuel0, car.fuel), socUsed = d(t.soc0, car.soc);
        const pEnd = posNow();
        let pathOut = t.path && t.path.length ? t.path.slice() : null;
        if (pathOut && pEnd) {
            const last = pathOut[pathOut.length - 1];
            if (Math.abs(last[0] - pEnd.lat) > 0.0002 || Math.abs(last[1] - pEnd.lon) > 0.0002) pathOut.push([pEnd.lat, pEnd.lon]);
        }
        return { km, minutes: Math.round(t.ms / 60000), startAt: t.startAt,
            electricKm: t.elKnown && t.km > 0 ? r1((km || t.km) * Math.min(1, t.elKm / t.km)) : null,
            avgKmh: t.ms > 60000 ? Math.round((km || t.km) / (t.ms / 3600000)) : null, maxKmh: Math.round(t.maxKmh),
            socStartPct: t.soc0, socEndPct: car.soc, kwh: socUsed !== null && socUsed > 0 ? r1(socUsed / 100 * HV_NET_KWH) : null,
            fuelStartL: t.fuel0, fuelEndL: car.fuel, fuelL: fuelUsed !== null && fuelUsed > 0 ? fuelUsed : null,
            from: t.from, to: pEnd, path: pathOut && pathOut.length >= 2 ? pathOut : null };
    };
    /** Sesiunea de încărcare, pentru stare. */
    const chargeOut = (c, phase, result) => (c ? { phase, result: result || null, startAt: c.startAt, minutes: Math.round((Date.now() - c.t0) / 60000),
        socStartPct: c.soc0, socPct: car.soc, powerKw: car.chargeKw, maxKw: c.maxKw || null,
        kwhEst: G.isNum(c.soc0) && G.isNum(car.soc) && car.soc > c.soc0 ? r1((car.soc - c.soc0) / 100 * HV_NET_KWH) : null } : null);
    /** Totalul zilei (curse încheiate azi), pentru cardul Energie; 0.4.26: păstrat în dataDir peste repornirile aplicației. */
    const dayTotal = DAY_TOTAL.createDayTotal({ dataDir: bg.dataDir });
    const dayOf = dayTotal.get;
    const addDay = dayTotal.add;
    const sinceStart = { km: 0, fuelL: 0, kwh: 0, trips: 0 };
    const addSinceStart = (tr) => {
        if (!tr) return;
        if (G.isNum(tr.km) && tr.km > 0) sinceStart.km = r1(sinceStart.km + tr.km);
        if (G.isNum(tr.fuelL) && tr.fuelL > 0) sinceStart.fuelL = r1(sinceStart.fuelL + tr.fuelL);
        if (G.isNum(tr.kwh) && tr.kwh > 0) sinceStart.kwh = r1(sinceStart.kwh + tr.kwh);
        sinceStart.trips++;
    };
    const t0 = Date.now();
    // Comutatoarele din Settings: „Sending” Off = nu se mai înregistrează și nu pleacă nimic (coada rămâne pe loc);
    // „Send location” Off = poziția nu intră în stări.
    const sendingOn = () => MASTER.isOn(settings, 'power') && settings.get('sending') !== 'off';
    const record = (event, extra) => {
        if (!sendingOn()) return;
        const upd = extra && extra.parkUpdate;
        const trip = !upd && (event === 'drive' || event === 'park') ? tripOut(st.trip) : null;
        const s = car.snapshot(event, trip);
        if (extra && extra.charge) s.charge = extra.charge;
        if (extra && extra.reason) s.reason = extra.reason;
        if (upd) s.parkUpdate = upd;
        // „Send location”: Off = deloc; At park only (implicit) = nu și în stările de mers (path pleacă o singură dată la park)
        const loc = settings.get('location');
        if (loc === 'off' || (loc !== 'on' && event === 'drive')) {
            s.position = null;
            if (s.trip) { s.trip.from = null; s.trip.to = null; s.trip.path = null; }
        } else if (event === 'drive' && s.trip) {
            s.trip.path = null;
        }
        // lista de service se schimbă rar: doar la pornire și parcare (stările de mers rămân mici în coadă, ~0,6 KB)
        if (event === 'drive' || upd) delete s.service;
        if (event !== 'drive' && !upd) s.health = { app: VERSION, upMin: Math.round(process.uptime() / 60), rssMb: Math.round(process.memoryUsage().rss / 1048576),
            queue: sender.status().waiting, sendFails: sender.fails || 0, warnings: warns,
            missing: expected.filter((n) => !got[n]).slice(0, 30) };
        if (event === 'park') {
            if (trip) { st.lastTrip = trip; addDay(trip); addSinceStart(trip); }
            st.trip = null;
            st.driveSentForTrip = false;
            if (!upd) { st.parkAt = Date.now(); st.parkSig = bodySig(); st.parkChangeAt = 0; st.parkUpdates = 0; }
        }
        sender.push(s);
        st.lastEvent = event; st.lastEventAt = Date.now();
        log.info('x5live: ' + event + (upd ? '#' + upd : '') + (car.demo ? ' (demo)' : ''));
        sender.flush(Boolean(extra && extra.forceFlush));
    };

    /* ---- 0.2.2: Expediere loguri din ring-buffer (manual, wantLogs, auto_error, auto_daily) ---- */
    const dailyLogFile = path.join(bg.dataDir, 'last-log-daily.txt');
    let lastDailyLogAt = 0;
    try { lastDailyLogAt = Number(fs.readFileSync(dailyLogFile, 'utf8').trim()) || 0; } catch (e) { /* */ }
    let lastAutoErrLogAt = 0, lastAutoErrWarns = 0;

    /* Media probe (read-only): what the unit's SOME/IP interface database offers for "now playing", read once
     * 60 s after start. Its lines lead every log upload, and are sent once per app version on their own
     * (trigger media_probe) as soon as a state upload goes through. */
    const probeSentFile = path.join(bg.dataDir, 'media-probe-sent.txt');
    let probeLines = null, probeSent = false;
    try { probeSent = fs.readFileSync(probeSentFile, 'utf8').trim() === VERSION; } catch (e) { /* */ }
    setTimeout(() => {
        MEDIA_PROBE.run((lines) => {
            // 0.4.11: only the music interface the app now reads, then the field types the installer generated for it
            probeLines = lines.filter((l) => l.indexOf('probe:') === 0);
            const at = lines.findIndex((l) => l.indexOf('if ' + HMS + ' ') === 0);
            if (at >= 0) { probeLines.push(lines[at]); for (let i = at + 1; i < lines.length && lines[i].indexOf('  ') === 0; i++) probeLines.push(lines[i]); }
            // 0.4.18: the controller / touchpad interfaces, one line each (which one carries the touchpad)
            probeLines = probeLines.concat(lines.filter((l) => l.indexOf('in ') === 0));
            let cfg = null;
            try { cfg = signals && signals.loadConfig ? signals.loadConfig(HMS) : null; } catch (e) { probeLines.push('probe: config ' + HMS + ' missing (' + (e && e.message) + ')'); }
            // 0.4.19: the button methods' schemas first (the HmiMediaState config is long and gets cut)
            probeLines = probeLines.concat(mediaCtl.describe());
            if (cfg) probeLines = probeLines.concat(MEDIA_PROBE.describeConfig(HMS, cfg, 40));
            log.info('x5live: media probe ready (' + probeLines.length + ' lines)');
        });
    }, 60000);

    const sendLogs = (trigger, reason, maxLines, cb) => {
        if (!sendingOn() || !canUpload(settings, trigger)) {
            st.logNotice = { at: Date.now(), err: true, text: 'Sending is OFF' };
            return cb && cb(new Error('sending off'));
        }
        if (sender.logBusy) return cb && cb(new Error('busy'));
        const limit = Math.max(50, Math.min(LOG_RING_MAX, Number(maxLines) || 500));
        const navigation = reason === 'Navigation diagnostics';
        const lines = navigation ? NAV_SETTINGS.navigationLines(logRing,limit) : (probeLines || []).concat(logRing.slice(-limit));
        if (navigation && !lines.length) return cb && cb(new Error('empty'));
        const payload = {
            v: 1, id: uuid(), at: new Date().toISOString(), app: VERSION,
            trigger: trigger || 'manual', reason: reason || null,
            stats: {
                lines: lines.length, warnings: warns, sendFails: sender.fails || 0,
                upMin: Math.round(process.uptime() / 60),
                rssMb: Math.round(process.memoryUsage().rss / 1048576),
            },
            lines,
        };
        if (trigger === 'manual') st.logNotice = { at: Date.now(), err: false, text: 'Sending logs...' };
        sender.postLogs(payload, (err, code) => {
            if (!err && code === 200) {
                log.info('x5live: logs sent (' + trigger + ', ' + lines.length + ' lines)');
                if (trigger === 'manual' || trigger === 'remote_request') {
                    st.logNotice = { at: Date.now(), err: false, text: 'Logs sent (' + lines.length + ' lines)' };
                }
                if (trigger === 'auto_daily') {
                    lastDailyLogAt = Date.now();
                    try { fs.writeFileSync(dailyLogFile, String(lastDailyLogAt)); } catch (e) { /* */ }
                }
            } else {
                const msg = err ? err.message : 'HTTP ' + code;
                if (trigger === 'manual') st.logNotice = { at: Date.now(), err: true, text: 'Logs failed: ' + msg };
            }
            if (cb) cb(err, code);
        });
    };

    // KombiCluster has no portal configuration of its own: its logs come in on loopback and leave through this sender
    startLogRelay({ sender: sender, allowed: (trigger) => sendingOn() && canUpload(settings, trigger), log: log });

    sender.onWantLogs = (maxLines) => {
        log.info('x5live: portal requested logs (' + maxLines + ' lines)');
        sendLogs('remote_request', 'requested from BMW Live', maxLines);
    };
    sender.onFlushed = (batch, prevFails, prevHttpErrors) => {
        const now = Date.now();
        if (!canUpload(settings, 'auto')) return;
        if (probeLines && !probeSent) {
            probeSent = true;
            sendLogs('media_probe', 'SOME/IP media interfaces', 50, (err, code) => {
                if (!err && code === 200) {
                    try { fs.writeFileSync(probeSentFile, VERSION); } catch (e) { /* */ }
                } else probeSent = false;
            });
            return;
        }
        const realProblem = warns > lastAutoErrWarns || (prevHttpErrors || 0) > 0 || prevFails >= 10;
        if (realProblem && now - lastAutoErrLogAt >= AUTO_ERR_LOG_COOLDOWN_MS) {
            lastAutoErrLogAt = now;
            lastAutoErrWarns = warns;
            const parts = ['warns=' + warns];
            if (prevHttpErrors) parts.push('httpErr=' + prevHttpErrors);
            if (prevFails >= 10) parts.push('fails=' + prevFails);
            sendLogs('auto_error', parts.join(', '), 500);
            return;
        }
        const hasParkOrCharge = Array.isArray(batch) && batch.some((x) => x && (x.event === 'park' || x.event === 'charge'));
        if (hasParkOrCharge && now - lastDailyLogAt >= DAILY_LOG_INTERVAL_MS) {
            sendLogs('auto_daily', 'daily digest', 400);
        }
    };

    /* Oprirea mașinii (starea BMW a vehiculului): „park” imediat, nu abia după parkAfter secunde pe loc. Fără asta, o
     * mașină oprită repede (head unit-ul adoarme în câteva secunde) rămânea în portal „în deplasare” până la drumul
     * următor. 10 = FAHREN / 8 = pornește; 12 = se oprește, <= 7 = contact fără drum / locuit / parcat. */
    const COND = { PARKEN_BN_NIO: 1, PARKEN_BN_IO: 2, STANDFUNKTIONEN_KUNDE_NICHT_IM_FZG: 3, WOHNEN: 5,
        PRUEFEN_ANALYSE_DIAGNOSE: 7, FAHRBEREITSCHAFT_HERSTELLEN: 8, FAHREN: 10, FAHRBEREITSCHAFT_BEENDEN: 12 };
    let wasReady = false;
    w('de.bmw.infrastructure.VehicleCondition', {
        VehicleCondition: (v) => {
            const x = deep(v, 'statusConditionVehicle'), n = typeof x === 'number' ? x : COND[x];
            if (!(n >= 1 && n <= 12)) return;
            raw('condition', v);
            if (n === 8 || n === 10) { wasReady = true; return; }
            if (wasReady && st.started && st.lastEvent !== 'park') {
                wasReady = false; st.moving = false; st.stillSince = 0;
                log.info('x5live: car switched off (state ' + x + ')');
                record('park', { reason: 'off' });
            }
        },
    });

    /* Pus în P după un drum: trece cardul pe Energie; drumul se încheie când e P + ușa șoferului deschisă (sau la oprire / parkAfter). */
    const applyStage = (n) => {
        if (n === 1) car.previewPark = true;
        else if (n >= 2 && n <= 4) { car.previewPark = false; st.parkedP = false; }
        if (n !== 1) return;
        if (st.drove) st.parkedP = true;   // 0.4.23: P after a drive - the music card gives way to the energy card
        if (car.doors && car.doors.driverFront === true && st.started && st.trip && st.lastEvent !== 'park') {
            st.moving = false; st.stillSince = 0;
            log.info('x5live: put in P + door open');
            record('park', { reason: 'P+door' });
        }
    };
    w('de.bmw.infrastructure.VehicleInformation', {
        DataPowerTrain2: (v) => { raw('powertrain2', v); applyStage(stageFromSelection(v)); },
    });
    w0('de.bmw.infrastructure.VehicleInformation', {
        statusGearboxDrive: (v) => { raw('stage', v); const x = deep(v, 'statusActualStageDrive'); applyStage(typeof x === 'number' ? x : STAGE[x]); },
    });
    w0(WHEEL, {
        heatingState: (v) => {
            raw('wheelHeat', v);
            const on = decodeWheelHeat(v);
            if (on !== null) {
                if (car.wheelHeat !== on) log.info('x5live wheelHeat: ' + (on ? 'on' : 'off'));
                car.wheelHeat = on;
                car.real();
            }
        },
    }, '1', { pollMs: 15000 });
    // 0.4.43: OEM day/night light sensor (100% read-only SOME/IP, TAG = light, NACHT = dark)
    w0(VEHICLE, {
        statusDayNightChangeOver: (v) => {
            raw('dayNight', v);
            const mode = LOOK.decodeDayNight(v);
            if (mode !== null) {
                if (car.dayNight !== mode) {
                    car.dayNight = mode;
                    car.dayNightAt = Date.now();
                    log.info('x5live dayNight: ' + mode);
                }
                car.real();
            }
        },
    }, '1', { pollMs: 30000 });

    let lastTick = Date.now();
    setInterval(() => {
        const now = Date.now(), dt = now - lastTick; lastTick = now;
        const demo = settings.get('demo');
        // Auto: doar dacă de la pornire n-a venit NICIODATĂ nimic de la mașină (deci nu în mașină, doar în emulator)
        if (demo === 'on' || (demo === 'auto' && !car.lastReal && now - t0 > 10000)) demoTick(car, now);
        else if (car.demo) { car.demo = false; car.speed = 0; car.rpm = 0; }
        if (!car.demo && !car.lastReal) return;                         // încă nimic de la mașină
        if (!st.started) { st.started = true; st.trip = null; record('start'); }

        const moving = G.isNum(car.speed) && car.speed > MOVING_KMH;
        if (moving) {
            st.drove = true;
            if (!st.moving) { st.moving = true; if (!st.trip) { st.trip = newTrip(); st.driveSentForTrip = false; } st.lastDrive = now; st.parkAt = 0; }
            st.stillSince = 0;
            if (!st.trip.from && car.pos) st.trip.from = posNow();
            if (st.trip.odo0 == null && G.isNum(car.odo)) st.trip.odo0 = car.odo;
            if (st.trip.soc0 == null && G.isNum(car.soc)) st.trip.soc0 = car.soc;
            if (st.trip.fuel0 == null && G.isNum(car.fuel)) st.trip.fuel0 = car.fuel;
            pushTripPoint(st.trip, car.pos);
            const dk = car.speed * Math.min(dt, 5000) / 3600000;
            st.trip.km += dk; st.trip.ms += dt; st.trip.maxKmh = Math.max(st.trip.maxKmh, car.speed);
            // electric: se mișcă și motorul termic stă (turația 0)
            if (G.isNum(car.rpm)) { st.trip.elKnown = true; if (car.rpm < 100) st.trip.elKm += dk; }
            // 0.2.2: trimite primul „drive” imediat ce a început deplasarea reală (>=50m sau >=5s), nu abia după interval
            if (!st.driveSentForTrip && (st.trip.km >= 0.05 || st.trip.ms >= 5000)) {
                st.driveSentForTrip = true; st.lastDrive = now; record('drive');
            } else if (now - st.lastDrive >= settings.get('interval') * 60000) {
                st.lastDrive = now; record('drive');
            }
        } else if (st.moving) {
            if (!st.stillSince) st.stillSince = now;
            // Nu încheia călătoria la semafor cât timp cutia e în D/R/N (previewPark === false)
            if (car.previewPark !== false && now - st.stillSince >= settings.get('parkAfter') * 1000) { st.moving = false; record('park'); }
        }
        // după parcare: o stare nouă când uși / geamuri / încuietori s-au schimbat și au stat așa PARK_SETTLE_MS
        if (st.parkAt && !st.moving) {
            if (now - st.parkAt > PARK_WATCH_MS || st.parkUpdates >= PARK_MAX_UPDATES) st.parkAt = 0;
            else {
                const sig = bodySig();
                if (sig !== st.parkSig) { st.parkSig = sig; st.parkChangeAt = now; }
                else if (st.parkChangeAt && now - st.parkChangeAt >= PARK_SETTLE_MS) {
                    st.parkChangeAt = 0; st.parkUpdates++;
                    record('park', { parkUpdate: st.parkUpdates });
                }
            }
        }
        if (st.chg && st.chg.stopAt && now - st.chg.stopAt >= CHARGE_STOP_MS) endCharge(0);
        if (st.chg && car.charge === 2 && now - st.chg.lastRec >= CHARGE_EVERY_MS) { st.chg.lastRec = now; record('charge', { charge: chargeOut(st.chg, 'progress') }); }
        if (sendingOn()) sender.flush(false);

        // 0.3.0 / 0.4.40: HUD/KOMBI mini-alerte on-demand (TPMS relativ -0.25 bar, B58 rece <75C, 12V la frig) + volan incalzit pe HUD
        try {
            let activeHud = null;
            let showWheelHud = false;
            const mf = MASTER.flags(settings);
            if (!mf.power || (!mf.hud && !mf.kombi)) {
                if (st.posSheetAt) st.posSheetAt = 0;
                hudAlerts.clear();
                return;
            }
            if (st.posSheetAt && now - st.posSheetAt < 45000) {
                const posTgt = LIVE_POS_TARGETS[st.posTargetIdx % LIVE_POS_TARGETS.length];
                if (posTgt.key === 'wheelHud') showWheelHud = true;
                else if (posTgt.key === 'hud' || posTgt.key === 'kombi') activeHud = { kind: 'b58', tempC: 42 };
            } else {
                if (st.posSheetAt) st.posSheetAt = 0;
                if (settings.get('hudTpms') !== 'off') {
                    activeHud = checkTpmsSmart(car.tyres, 0.25);
                    if (!activeHud) {
                        const c12 = checkCold12v(car.b12, car.outside);
                        if (c12) {
                            if (!cold12vShownAt) cold12vShownAt = now;
                            if (now - cold12vShownAt < 20000) activeHud = c12;
                        }
                    }
                }
                if (!activeHud && settings.get('hudB58') !== 'off') {
                    activeHud = checkB58Cold(car.rpm, car.oilC, car.coolantC, 75);
                }
                showWheelHud = settings.get('hudWheel') !== 'off' && car.wheelHeat === true;
            }
            hudAlerts.update(activeHud, lang.current(), {
                hud: mf.hud,
                hudPos: settings.get('hudAlertPos') || 'top_right',
                clusterPos: mf.kombi ? (settings.get('clusterAlertPos') || 'center_low') : 'off',
                hudXY: posStore.get('hud'),
                clusterXY: posStore.get('kombi'),
            });
            hudAlerts.updateWheel(showWheelHud, {
                hud: mf.hud,
                hudXY: posStore.get('wheelHud'),
            });
        } catch (e) { /* */ }
    }, 1000);

    /* Încărcarea: „charge” la început, la 15 minute și la sfârșit (terminată / eroare / scoasă din priză). Dacă head unit-ul
     * adoarme în timpul încărcării, sfârșitul nu mai pleacă; portalul vede rezultatul în starea următoare (procentul). */
    onCharge = () => {
        const n = car.charge, now = Date.now();
        if (n === 2 || n === 1) {
            if (!st.chg) {
                st.chg = { t0: now, startAt: new Date().toISOString(), soc0: car.soc, maxKw: 0, lastRec: now, activeSent: n === 2 };
                record('charge', { charge: chargeOut(st.chg, 'start'), forceFlush: true });
            } else if (n === 2 && !st.chg.activeSent) {
                // 0.4.15: trimite imediat și când trece din INITIALISIERUNG (1) în LADEN_AKTIV (2), cât telefonul mai e lângă mașină
                st.chg.activeSent = true;
                st.chg.lastRec = now;
                if (st.chg.soc0 === null && G.isNum(car.soc)) st.chg.soc0 = car.soc;
                record('charge', { charge: chargeOut(st.chg, 'progress'), forceFlush: true });
            }
            if (G.isNum(car.chargeKw)) st.chg.maxKw = Math.max(st.chg.maxKw, car.chargeKw);
            st.chg.stopAt = 0;
        } else if (st.chg && (n === 0 || n === 4 || n === 5)) {
            // la încuiere / descuiere mașina oprește încărcarea câteva secunde: „oprită” abia după CHARGE_STOP_MS
            if (n === 4 || n === 5) endCharge(n);
            else if (!st.chg.stopAt) st.chg.stopAt = now;
        }
    };
    const endCharge = (n) => {
        const c = st.chg; st.chg = null;
        const result = n === 4 ? 'finished' : n === 5 ? 'error' : 'stopped';
        record('charge', { charge: chargeOut(c, 'end', result), forceFlush: true });
        st.lastCharge = { at: Date.now(), soc0: c.soc0, soc: car.soc, result };
    };

    let lastKombiRem = -1;
    // 250 ms isolated Radar loop
    const radarTimer = setInterval(() => {
        try {
            const now = Date.now();
            const mf = MASTER.flags(settings);
            if (!mf.power) {
                kombiTest.stop('power');
                radarSt.active = null; radarSt.sector = null; radarSt.roadLimit = null; radarSt.testUntil = 0;
                radarOverlay.clear(); radarChime.clear();
                return;
            }
            if (!mf.kombi) kombiTest.stop('kombi');
            kombiTest.tick(now);
            const ktSt = kombiTest.status(now);
            const remNow = ktSt ? ktSt.remainingS : -1;
            if (remNow !== lastKombiRem) {
                lastKombiRem = remNow;
                if (typeof kombiUiRefresh === 'function') kombiUiRefresh();
            }
            const ovOpts = {
                hud: mf.hud && settings.get('hud') !== 'off',
                hudPos: 'bottom_right',
                hudScale: 85,
                cluster: mf.kombi && settings.get('cluster') !== 'off',
                clusterPos: 'next_native',
                limitHudPos: 'same',
                limitClusterPos: 'same',
                hudXY: posStore.get('radarHud'),
                clusterXY: posStore.get('radarKombi'),
                limitHudXY: posStore.get('limitHud'),
                limitClusterXY: posStore.get('limitKombi'),
                lang: lang.current(),
            };
            if (st.posSheetAt && now - st.posSheetAt < 45000) {
                const tgt = LIVE_POS_TARGETS[st.posTargetIdx % LIVE_POS_TARGETS.length];
                if (tgt.key === 'limitHud' || tgt.key === 'limitKombi') {
                    radarOverlay.update({ roadLimitOnly: true, limit: 50, overBy: 0, overspeed: false, severeOver: false }, ovOpts);
                } else if (tgt.key === 'radarHud' || tgt.key === 'radarKombi') {
                    radarOverlay.update({
                        cam: { id: 'pos-preview', shortT: 'RADAR FIX', model: null, t: 'Camera viteza', fam: 'f', rear: false },
                        dist: 240, maxDist: 500, limit: 60, speed: 74, overBy: 14, overspeed: true, severeOver: false, rearHold: false,
                    }, ovOpts);
                } else {
                    radarOverlay.clear();
                }
                return;
            }
            if (now < radarSt.testUntil) {
                const span = radarSt.testSpanMs || 10000;
                const rem = Math.max(40, Math.round(((radarSt.testUntil - now) / span) * 450));
                const over = rem < 280;
                const overBy = rem < 150 ? 24 : 14;
                const testAlert = {
                    cam: { id: 'test-cam', shortT: 'RADAR FIX', model: 'TEST DEMO', t: 'Camera viteza (TEST)', fam: 'f', rear: false },
                    dist: rem, maxDist: 500, limit: 60, speed: 60 + overBy, overBy: over ? overBy : 0,
                    overspeed: over, severeOver: over && overBy >= 20, rearHold: false,
                };
                radarSt.active = testAlert;
                radarOverlay.update(testAlert, ovOpts);
                return;
            }
            if (settings.get('radarService') === 'off') {
                radarSt.active = null; radarSt.sector = null; radarSt.roadLimit = null;
                radarOverlay.clear(); radarChime.clear();
                return;
            }
            const maxAgeMs = radarSt.speed > 3 ? GPS_STALE_MS : GPS_PARKED_STALE_MS;
            const gpsAgeMs = radarSt.lat !== null && radarSt.lon !== null ? (now - radarSt.gpsAt) : Infinity;
            if (gpsAgeMs <= maxAgeMs) {
                const margin = Number(settings.get('overspeed'));
                const mdMode = settings.get('mdLimits') || 'hud_only';
                const res = detector.evaluate(
                    { lat: radarSt.lat, lon: radarSt.lon, headingDeg: radarSt.heading, speedKmh: radarSt.speed, gpsAgeMs },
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
                radarSt.nearby = res.nearby;
                radarSt.active = res.active;
                radarSt.sector = res.sector;
                radarSt.roadLimit = res.roadLimit;
                let ovPayload = res.active;
                if (!ovPayload && res.sector) {
                    ovPayload = { isSector: true, limit: res.sector.limit, avgKmh: res.sector.avgKmh, distM: res.sector.distM, overBy: res.sector.overBy, overspeed: res.sector.overspeed, severeOver: res.sector.severeOver };
                } else if (!ovPayload && mdMode !== 'off' && res.roadLimit) {
                    const overBy = Math.round(radarSt.speed - res.roadLimit);
                    const overLim = radarSt.speed >= res.roadLimit + (isFinite(margin) ? margin : 10);
                    ovPayload = { roadLimitOnly: true, hudOnly: mdMode === 'hud_only', limit: res.roadLimit, overBy, overspeed: overLim, severeOver: overBy >= 20 };
                }
                radarOverlay.update(ovPayload, ovOpts);
                radarChime.evaluate(settings.get('sound') || 'off', ovPayload, now);
            } else {
                radarSt.active = null; radarSt.sector = null; radarSt.roadLimit = null;
                radarOverlay.clear(); radarChime.clear();
            }
            if (now - radarSt.lastSyncTry >= 6 * 3600 * 1000) doRadarSync(false);
        } catch (e) { log.warn('radar tick: ' + e.message); }
    }, 250);
    if (radarTimer.unref) radarTimer.unref();

    return { log, rangeLearn, car, sender, st, tripOut, chargeOut, dayOf, sinceStart, record, sendLogs, infoClient, hudAlerts, posStore, lang, detector, radarSync, radarOverlay, radarSt, doRadarSync, setRadarNotice, touchpad, kombiTest };
}

/** The three cards of BRIEFING, and where a tap opens a price chart (fx: the BNM card; petrol / power: the ANRE card's halves). */
function briefingLayout(cv) {
    const y = SPLIT_UI.pageTop(), bot = SPLIT_UI.pageBottom(cv), h = bot - y, gap = 16;
    const w1 = 500, w2 = 520, w3 = W - 32 - w1 - w2 - gap * 2;
    const x1 = 16, x2 = x1 + w1 + gap, x3 = x2 + w2 + gap;
    return {
        y: y, h: h, w1: w1, w2: w2, w3: w3, x1: x1, x2: x2, x3: x3,
        charts: [
            { kind: 'fx', x: x2, y: y, w: w2, h: h },
            { kind: 'petrol', x: x3, y: y, w: w3, h: 244 },
            { kind: 'power', x: x3, y: y + 244, w: w3, h: h - 244 },
        ],
    };
}

function briefingHit(layout, x, y) {
    const c = layout.charts;
    for (let i = 0; i < c.length; i++) if (x >= c[i].x && x < c[i].x + c[i].w && y >= c[i].y && y < c[i].y + c[i].h) return c[i].kind;
    return null;
}

function drawBriefingTab(cv, t, infoClient, langCode) {
    const lc = langCode || 'ro';
    const L = STR[lc] || STR.ro;
    const info = infoClient.data;
    const badge = info && info.bnm && info.bnm.date ? info.bnm.date : (infoClient.busy ? '...' : badgeText('OFFLINE', lc));
    SPLIT_UI.clearPage(cv, SPLIT_UI.SPLIT.bgOled);
    SPLIT_UI.drawGrid(cv, W, 520);
    SPLIT_UI.drawPageHeader(cv, 2, [{ text: badge }], lc);
    const BL = briefingLayout(cv);
    const y = BL.y, h = BL.h, w1 = BL.w1, w2 = BL.w2, w3 = BL.w3, x1 = BL.x1, x2 = BL.x2, x3 = BL.x3;
    const chartHint = (L.chart || 'Chart') + ' >';

    SPLIT_UI.drawSplitCard(cv, x1, y, w1, h, null, null, L.meteo_title);
    const wx = info && info.weather;
    if (wx && G.isNum(wx.tempC)) {
        const sign = wx.tempC > 0 ? '+' : '';
        cv.text(sign + wx.tempC.toFixed(1) + '°C', x1 + 26, y + 148, 78, t.text, { font: 'num', literal: true });
        cv.text(translateWeatherLabel(wx.label, lc) + (G.isNum(wx.windKmh) ? ' · ' + L.wind + ' ' + wx.windKmh + ' km/h' : ''), x1 + 26, y + 206, 24, t.dim, { literal: true });
        if (G.isNum(wx.minC) && G.isNum(wx.maxC)) {
            cv.text('Min ' + wx.minC + '°C   ·   Max ' + wx.maxC + '°C', x1 + 26, y + 256, 25, t.text, { literal: true });
        }
        if (G.isNum(wx.precipPct)) {
            cv.text(L.precip + ': ' + wx.precipPct + '%', x1 + 26, y + 298, 24, t.dim, { literal: true });
        }
        const ice = !!wx.iceRisk;
        cv.roundRect(x1 + 26, y + 332, w1 - 52, 54, 12, ice ? [255, 159, 10, 44] : [48, 209, 88, 38]);
        cv.strokeRoundRect(x1 + 26, y + 332, w1 - 52, 54, 12, 1.5, ice ? [255, 159, 10, 165] : [48, 209, 88, 140]);
        cv.text(ice ? L.ice_warn : L.road_ok, x1 + 42, y + 367, 20, ice ? '#FF9F0A' : '#30D158', { font: 'bold', literal: true });
    } else {
        cv.text(infoClient.busy ? L.loading_wx : L.no_wx, x1 + 26, y + 150, 26, t.dim, { literal: true });
        if (infoClient.lastError) cv.text(infoClient.lastError, x1 + 26, y + 195, 22, t.warn, { literal: true });
    }

    SPLIT_UI.drawSplitCard(cv, x2, y, w2, h, null, null, L.bnm_title);
    const bnm = info && info.bnm;
    const rows = [
        ['EUR', bnm && G.isNum(bnm.eur) ? bnm.eur.toFixed(2) : '--', SPLIT_UI.SPLIT.textSecondary],
        ['USD', bnm && G.isNum(bnm.usd) ? bnm.usd.toFixed(2) : '--', SPLIT_UI.SPLIT.textSecondary],
        ['RON', bnm && G.isNum(bnm.ron) ? bnm.ron.toFixed(2) : '--', SPLIT_UI.SPLIT.textSecondary],
    ];
    for (let i = 0; i < rows.length; i++) {
        const ry = y + 96 + i * 96;
        if (i) cv.fillRect(x2 + 24, ry, w2 - 48, 1, SPLIT_UI.SPLIT.cardBorder);
        cv.text(rows[i][0], x2 + 44, ry + 52, 34, rows[i][2], { font: 'bold', literal: true });
        cv.text(rows[i][1], x2 + 210, ry + 54, 46, t.text, { font: 'num', literal: true });
        cv.text(unitText('MDL', lc), x2 + 370, ry + 52, 24, t.dim, { literal: true });
    }
    cv.text(chartHint, x2 + w2 - 24, y + h - 18, 19, t.dim, { align: 'right', literal: true });

    SPLIT_UI.drawSplitCard(cv, x3, y, w3, h, null, null, L.anre_title);
    const fuel = info && info.fuel;
    cv.text(L.petrol95, x3 + 26, y + 108, 24, t.dim, { literal: true });
    cv.text(chartHint, x3 + w3 - 24, y + 108, 19, t.dim, { align: 'right', literal: true });
    cv.text(fuel && G.isNum(fuel.petrol95) ? fuel.petrol95.toFixed(2) : '--', x3 + 26, y + 178, 64, t.text, { font: 'num', literal: true });
    cv.text(unitText('MDL', lc) + ' / ' + unitText('L', lc), x3 + 220, y + 172, 24, t.dim, { literal: true });
    if (fuel && fuel.date) cv.text('ANRE ' + fuel.date, x3 + 26, y + 216, 21, t.dim, { literal: true });
    cv.fillRect(x3 + 26, y + 244, w3 - 52, 1, [255, 255, 255, 28]);
    cv.text(L.home_elec, x3 + 26, y + 286, 24, t.dim, { literal: true });
    cv.text(fuel && G.isNum(fuel.powerKwh) ? fuel.powerKwh.toFixed(2) : '--', x3 + 26, y + 346, 52, '#30D158', { font: 'num', literal: true });
    cv.text(unitText('MDL', lc) + ' / ' + unitText('kWh', lc), x3 + 190, y + 342, 22, t.dim, { literal: true });
    cv.text(infoClient.fetchedAt ? L.updated + ' ' + ago(infoClient.fetchedAt, lc) : L.press_refresh, x3 + 26, y + 388, 20, t.dim, { literal: true });
}

function drawVamiTab(cv, t, infoClient, langCode) {
    const lc = langCode || 'ro';
    const L = STR[lc] || STR.ro;
    const info = infoClient.data;
    const b = info && info.borders;
    SPLIT_UI.clearPage(cv, SPLIT_UI.SPLIT.bgOled);
    SPLIT_UI.drawGrid(cv, W, 520);
    SPLIT_UI.drawPageHeader(cv, 3, [{ text: infoClient.busy ? '...' : 'RO + MD + WAZE' }], lc);
    const y = SPLIT_UI.pageTop(), bot = SPLIT_UI.pageBottom(cv), h = bot - y, gap = 16;
    const w1 = 910, w2 = W - 32 - w1 - gap;
    const x1 = 16, x2 = x1 + w1 + gap;
    const badgeCol = (m) => (m === null || m === undefined) ? ['#8FA0B8', [255, 255, 255, 16]]
        : m < 30 ? ['#30D158', [48, 209, 88, 38]]
        : m < 60 ? ['#FF9F0A', [255, 159, 10, 42]] : ['#FF453A', [255, 69, 58, 46]];

    SPLIT_UI.drawSplitCard(cv, x1, y, w1, h, null, null, L.vami_title);
    cv.text(L.crossing, x1 + 24, y + 86, 20, t.dim, { literal: true });
    cv.text(L.to_ro, x1 + 545, y + 86, 20, t.dim, { literal: true });
    cv.text(L.to_md, x1 + 725, y + 86, 20, t.dim, { literal: true });

    const list = (b && Array.isArray(b.mdRo) ? b.mdRo : []).slice(0, 5);
    if (!list.length) {
        cv.text(infoClient.busy ? L.loading_vami : L.press_vami, x1 + 26, y + 160, 26, t.dim, { literal: true });
    } else {
        for (let i = 0; i < list.length; i++) {
            const it = list[i];
            const ry = y + 102 + i * 60;
            if (i) cv.fillRect(x1 + 24, ry, w1 - 48, 1, SPLIT_UI.SPLIT.cardBorder);
            cv.text(it.name, x1 + 36, ry + 34, 25, t.text, { font: 'bold', literal: true });
            const bc1 = badgeCol(it.toRoMin);
            cv.roundRect(x1 + 530, ry + 8, 140, 34, 8, bc1[1]);
            cv.text(it.toRoMin !== null && it.toRoMin !== undefined ? it.toRoMin + ' ' + unitText('min', lc) : '--', x1 + 600, ry + 32, 23, bc1[0], { font: 'bold', align: 'center', literal: true });
            const bc2 = badgeCol(it.toMdMin);
            cv.roundRect(x1 + 710, ry + 8, 140, 34, 8, bc2[1]);
            cv.text(it.toMdMin !== null && it.toMdMin !== undefined ? it.toMdMin + ' ' + unitText('min', lc) : '--', x1 + 780, ry + 32, 23, bc2[0], { font: 'bold', align: 'center', literal: true });
        }
    }

    SPLIT_UI.drawSplitCard(cv, x2, y, w2, h, null, null, L.vami_rec);
    const INK = SPLIT_UI.INK;
    const best = (label, it, ry) => {
        cv.text(label, x2 + 24, ry, 20, INK.ink2, { literal: true });
        cv.text(it.name, x2 + 24, ry + 36, 32, INK.ink, { font: 'bold', literal: true });
        cv.text(it.min + ' ' + unitText('min', lc), x2 + w2 - 24, ry + 36, 32, INK.green, { font: 'bold', align: 'right', literal: true });
    };
    if (b && b.bestToRo) best(L.best_ro, b.bestToRo, y + 100);
    if (b && b.bestToMd) best(L.best_md, b.bestToMd, y + 186);
    cv.fillRect(x2 + 24, y + 250, w2 - 48, 1, INK.hair);
    cv.text(L.schengen_h, x2 + 24, y + 292, 24, INK.ink, { font: 'bold', literal: true });
    cv.text(L.schengen_s, x2 + 24, y + 324, 20, INK.ink2, { literal: true });
    cv.text(infoClient.fetchedAt ? L.updated + ' ' + ago(infoClient.fetchedAt, lc) : (infoClient.lastError || unitText('On-demand', lc)), x2 + 24, y + h - 20, 20, INK.ink3, { literal: true });
}

const BADGE = {
    ru: { ONLINE: 'ОНЛАЙН', OFFLINE: 'ОФЛАЙН', DEMO: 'ДЕМО', CHARGING: 'ЗАРЯДКА', STOPPED: 'ОСТАНОВЛЕНО', OFF: 'ВЫКЛ', WAIT: 'ЖДУ',
        'HUD OFF': 'HUD ВЫКЛ', 'KOMBI OFF': 'ПРИБОРЫ ВЫКЛ', 'km/h': 'км/ч' },
    ro: { ONLINE: 'ONLINE', OFFLINE: 'OFFLINE', DEMO: 'DEMO', CHARGING: 'INCARCARE', STOPPED: 'OPRIT', OFF: 'OPRIT', WAIT: 'ASTEPT',
        'HUD OFF': 'HUD OPRIT', 'KOMBI OFF': 'BORD OPRIT', 'km/h': 'km/h' },
};
const UNIT = {
    ru: { MDL: 'лей', L: 'л', kWh: 'кВт·ч', min: 'мин', 'On-demand': 'по запросу' },
    ro: { 'On-demand': 'la cerere' },
};
/** A unit (or short word) in the app's language (en / unknown: as written). */
function unitText(k, lc) { const d = UNIT[lc]; return d && d[k] ? d[k] : k; }
/** A header badge in the app's language (en: as written). */
function badgeText(k, lc) { const d = BADGE[lc]; return d && d[k] ? d[k] : k; }
const AGO_U = { ro: ['s', 'min', 'h'], en: ['s', 'min', 'h'], ru: ['с', 'мин', 'ч'] };
/** How long ago, short, in the app's language (0.4.19: ru units too). */
function ago(ms, lc) {
    if (!ms) return '-';
    const u = AGO_U[lc] || AGO_U.ro;
    const s = Math.round((Date.now() - ms) / 1000);
    return s < 60 ? s + ' ' + u[0] : s < 3600 ? Math.round(s / 60) + ' ' + u[1] : Math.round(s / 3600) + ' ' + u[2];
}

const LIVE_POS_TARGETS = [
    { key: 'kombi', label: 'KOMBI Pill (B58 / TPMS / 12V)', screen: 'KOMBI 1920x720', w: 1920, h: 720, step: 4, bw: 310, bh: 92 },
    { key: 'hud', label: 'HUD Pill (B58 / TPMS / 12V)', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: 211, bh: 66 },
    { key: 'wheelHud', label: 'HUD Wheel heat', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: WHEEL_W, bh: WHEEL_H },
    { key: 'radarHud', label: 'HUD Radar', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: 211, bh: 66 },
    { key: 'radarKombi', label: 'KOMBI Radar', screen: 'KOMBI 1920x720', w: 1920, h: 720, step: 4, bw: 228, bh: 92 },
    { key: 'limitHud', label: 'Speed limit HUD', screen: 'HUD 800x480', w: 800, h: 480, step: 2, bw: 58, bh: 58 },
    { key: 'limitKombi', label: 'Speed limit KOMBI', screen: 'KOMBI 1920x720', w: 1920, h: 720, step: 4, bw: 58, bh: 58 },
];

function drawLivePosScreen(cv, t, posStore, targetIdx) {
    const tgt = LIVE_POS_TARGETS[targetIdx % LIVE_POS_TARGETS.length];
    const xy = posStore.get(tgt.key) || { x: 0, y: 0 };
    SPLIT_UI.clearPage(cv, t.bg);
    G.frame(cv, t, ['BMW Live  ·  Position HUD / KOMBI'], 0, [{ text: tgt.label }]);

    const y = G.TOP + 12, h = G.pageBottom(cv) - y, leftW = 940, rightX = 16 + leftW + 16, rightW = W - 16 - rightX;
    G.panel(cv, t, 16, y, leftW, h, tgt.screen);
    const pad = 28, maxW = leftW - pad * 2, maxH = h - 76;
    const scale = Math.min(maxW / tgt.w, maxH / tgt.h);
    const sw = Math.round(tgt.w * scale), sh = Math.round(tgt.h * scale);
    const sx = 16 + Math.round((leftW - sw) / 2), sy = y + 54 + Math.round((maxH - sh) / 2);

    cv.roundRect(sx, sy, sw, sh, 10, [18, 24, 34, 240]);
    cv.strokeRoundRect(sx, sy, sw, sh, 10, 2, [255, 255, 255, 65]);
    if (tgt.w === 800) {
        cv.strokeRoundRect(sx + Math.round(120 * scale), sy + Math.round(120 * scale), Math.round(560 * scale), Math.round(240 * scale), 6, 1.5, [102, 178, 255, 110]);
    }
    cv.roundRect(sx + Math.round(xy.x * scale), sy + Math.round(xy.y * scale), Math.max(14, Math.round(tgt.bw * scale)), Math.max(10, Math.round(tgt.bh * scale)), 6, t.accent);

    G.panel(cv, t, rightX, y, rightW, h, 'LIVE ADJUST');
    cv.text(tgt.label, rightX + 24, y + 104, 32, t.text, { font: 'bold', literal: true });
    cv.text('X: ' + xy.x + ' px   ·   Y: ' + xy.y + ' px', rightX + 24, y + 164, 32, t.accent, { font: 'num', literal: true });
    cv.text('Step: ' + tgt.step + ' px / press', rightX + 24, y + 216, 24, t.dim, { literal: true });
    cv.text('Live preview active on HUD & KOMBI', rightX + 24, y + 276, 22, t.accent2 || t.accent, { literal: true });
    cv.text('Press BACK to save & return', rightX + 24, y + 320, 22, t.dim, { literal: true });
}

mgu.run({
    background,
    async start(ctx) {
        const { log, rangeLearn, car, sender, st, tripOut, chargeOut, dayOf, sinceStart, record, sendLogs, infoClient, hudAlerts, posStore, lang, detector, radarSync, radarOverlay, radarSt, doRadarSync, setRadarNotice, touchpad, kombiTest } = ctx.background || await background(ctx);
        const netStatus = createNetStatus({ lang: () => lang.current() });
        // 0.4.22: the album cover as a real picture (mgu-render pixmap); mosaic where the renderer can't
        const coverPix = COVER_PIXMAP.createCoverPixmap({ gpu: () => (ctx.display && ctx.display.gpu) || null, log: log });
        let activeTab = 0; // 0 = Live, 1 = Radar, 2 = Briefing, 3 = Vami
        let liveCard = 'media';
        // 0.4.6: the card follows the situation (driving: music; charging or parked: energy);
        // a card the driver picks stays until the situation changes again
        let autoSeen = null;
        const autoCard = () => SPLIT_UI.autoCardFor({ charging: car.charge === 2 || (st.chg && car.charge === 1), moving: st.moving, parked: !!st.parkedP, playing: !!(MEDIA.current() && MEDIA.current().playing) });
        const followSituation = () => {
            if (ctx.settings.get('autoCard') === 'off') { autoSeen = null; return; }
            const a = autoCard();
            if (a !== autoSeen) { autoSeen = a; liveCard = a; if (a === 'energy') infoClient.fetchIfStale(false); }
        };
        let hvDetail = false;
        let showLastTrip = false;
        let engineCoolant = false;
        // 0.4.23: a tap whose effect is not on the page (sent, logs) says so in the status line for 3 s
        let flash = null;
        const flashMsg = (key) => {
            flash = { key: key, at: Date.now() };
            const t = setTimeout(() => { if (powerOn()) renderMain(); }, 3100);
            if (t.unref) t.unref();
        };
        let tpmsPsi = false;

        const openPos = () => createPosSheet({
            title: 'BMW Live  ·  Position HUD / KOMBI',
            targets: LIVE_POS_TARGETS,
            posStore,
            getIdx: () => st.posTargetIdx,
            setIdx: (i) => { st.posTargetIdx = i; },
            onActive: () => { st.posSheetAt = Date.now(); },
            onDone: () => {
                st.posSheetAt = 0;
                radarOverlay.clear();
                if (car.wheelHeat !== true || ctx.settings.get('hudWheel') === 'off') hudAlerts.dropWheel();
            },
        });
        const showSheet = (sh) => { if (typeof ctx.sheet === 'function') ctx.sheet(sh); };
        // 0.4.19: day / night look over the page palettes (look.js); 0.4.44: uiStyle ('classic' | 'bmw_pad')
        const look = LOOK.createLook([SPLIT_UI.INK, SETTINGS_INK, NET_SHEET.INK], () => SPLIT_UI.refreshPalette());
        let lookAt = 0;
        let padRevealAt = 0;
        let padBurst = null;
        const triggerPadReveal = () => {
            if (ctx.settings.get('uiStyle') !== 'bmw_pad') return;
            padRevealAt = Date.now();
            if (padBurst) { clearTimeout(padBurst); padBurst = null; }
            let step = 0;
            const tick = () => {
                step++;
                if (step > 6 || !powerOn()) { padBurst = null; return; }
                renderMain();
                padBurst = setTimeout(tick, 90);
            };
            padBurst = setTimeout(tick, 90);
        };
        if (typeof ctx.settings.onChange === 'function') ctx.settings.onChange((k) => {
            if (k === 'look' || k === 'theme' || k === 'uiStyle') {
                lookAt = 0;
                const stStyle = ctx.settings.get('uiStyle') === 'bmw_pad' ? 'bmw_pad' : 'classic';
                if (k === 'look') look.apply(LOOK.modeFor(ctx.settings.get('look') || 'sun', car.pos, Date.now(), car.dayNight), ctx.settings.get('theme'), stStyle);
                if (k === 'theme') look.setTheme(ctx.settings.get('theme'));
                if (k === 'uiStyle') {
                    look.setStyle(stStyle);
                    log.info('x5live uiStyle: ' + stStyle);
                    triggerPadReveal();
                }
            }
        });
        // 0.4.19: the network card (net_sheet.js), in the app's language
        const openNetCard = (flushNow) => {
            if (typeof ctx.sheet !== 'function') return false;
            const sh = createNetSheet({
                lang: () => lang.current(),
                head: () => netStatus.state(sender.status()),
                summary: () => wifiSummary(netStatus.raw(), netStatus.state(sender.status()), lang.current()),
                send: flushNow,
            });
            const ok = ctx.sheet(sh) !== false;
            // 0.4.23: the kit shows a sheet only full screen with touch (Display.own()); say which way the tap went
            const d = ctx.display, pl = d && d.place;
            log.info('x5live portal card: ' + (ok ? 'opened' : 'not possible (full ' + !!(pl && pl.full) + ', touch ' + !!(d && d.gpu && d.gpu.touch) + ', active ' + !!(d && typeof d.active === 'function' && d.active()) + ') - sending now'));
            return ok;
        };
        // 0.4.19: the kit adds a "Settings" tab in English; named in the app's language (Setari / Настройки)
        const SETTINGS_TAB = { ro: 'Setari', ru: 'Настройки', en: 'Settings' };
        if (ctx.display && typeof ctx.display._tabList === 'function') {
            const kitTabs = ctx.display._tabList.bind(ctx.display);
            ctx.display._tabList = () => {
                const tl = kitTabs();
                if (tl && tl.settings >= 0 && tl.tabs) tl.tabs[tl.settings] = SETTINGS_TAB[lang.current()] || SETTINGS_TAB.en;
                return tl;
            };
        }
        const refreshNavSheet = () => {
            const d = ctx.display;
            if (d && d.sheet && typeof d.sheet.section === 'function' && d.sheet.section() === 'nav' &&
                typeof d._paintSheet === 'function') d._paintSheet();
        };
        if (kombiTest && typeof kombiTest.setRefresh === 'function') kombiTest.setRefresh(refreshNavSheet);
        if (ctx.app && typeof ctx.app.on === 'function') {
            ctx.app.on('shutdown', () => {
                if (kombiTest) kombiTest.stop('shutdown');
                hudAlerts.clear();
            });
        }
        // One settings screen, by topic; every entry point opens it (on the topic that fits the page).
        const openSettings = (start) => createSettingsHub({
            settings: ctx.settings,
            lang: () => lang.current(),
            start: start || 'master',
            kombiTestStatus: () => (kombiTest ? kombiTest.status(Date.now()) : null),
            kombiTestWhy: (kind) => (kombiTest ? kombiTest.canStart(kind, Date.now()) : 'renderer'),
            startKombiTest: (kind) => (kombiTest ? kombiTest.start(kind, Date.now()) : { ok: false, reason: 'renderer' }),
            stopKombiTest: (reason) => (kombiTest ? kombiTest.stop(reason) : false),
            navigationInfo: () => {
                if (ctx.isSimulator) return 'sim';
                const cr = radarOverlay.cr;
                if (!cr || !cr.ready || !cr.mapFeatures) return '';
                const f = cr.mapFeatures;
                return [cr.backend, 'Host ' + Number(f.layers), 'Layout ' + Number(f.layout),
                    'Cutout ' + Number(f.cutout)].join('   ');
            },
            sendNavigation: (done) => {
                if (!powerOn() || !canUpload(ctx.settings, 'manual')) return done('disabled');
                if (ctx.isSimulator) return done('sim');
                if (sender.logBusy) return done('busy');
                sender.reloadConfig();
                sendLogs('manual', 'Navigation diagnostics', ctx.settings.get('navLines') || 100,
                    (err,code) => done(err && err.message === 'empty' ? 'empty' : !err && code === 200 ? 'sent' : 'failed'));
            },
            refreshNavigation: refreshNavSheet,
            openPos: () => showSheet(openPos()),
        });
        const openRadarSettings = () => openSettings('radar');
        // 0.4.18: one settings screen only. Every app.json setting is "hidden", so the kit builds no flat list of
        // its own (and leaves BTN_SETTINGS alone); Settings opens the hub by topic, the one seen in the car.
        ctx.ui.onClick('BTN_SETTINGS', () => showSheet(openSettings(activeTab === 1 ? 'radar' : 'master')));

        const selectTab = (nextTab) => {
            if (typeof nextTab !== 'number' || nextTab < 0 || nextTab > 3) return;
            activeTab = nextTab;
            if (activeTab === 0) triggerPadReveal();
            if (activeTab === 2 || activeTab === 3) {
                infoClient.fetchIfStale(false);
            }
            return renderMain();
        };

        if (typeof ctx.onTab === 'function') {
            ctx.onTab((i) => selectTab(i));
        }

        // 0.4.2: master switches, one click each (labels show the live state, e.g. "HUD: OFF")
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
            if (!on && (which === 'power' || which === 'kombi') && kombiTest) kombiTest.stop(which);
            if (which === 'power' && !on) {
                radarOverlay.clear();
                hudAlerts.clear();
            } else if (which === 'hud' && !on) {
                hudAlerts.dropWheel();
            }
            refreshMasterLabels();
            return renderMain();
        };
        ctx.ui.onClick('BTN_POWER', onMaster('power'));
        ctx.ui.onClick('BTN_HUD', onMaster('hud'));
        ctx.ui.onClick('BTN_KOMBI', onMaster('kombi'));

        ctx.ui.onClick('BTN_TAB', () => selectTab((activeTab + 1) % 4));
        const muteCamera = () => {
            const target = radarSt.active ? radarSt.active.cam : (radarSt.nearby && radarSt.nearby[0] ? radarSt.nearby[0].cam : null);
            if (!target || !target.id) return setRadarNotice('No active/nearby camera', true);
            radarSync.muteCamera(target.id);
            detector.setMuted(radarSync.mutedIds);
            setRadarNotice('Camera muted', false);
        };
        ctx.ui.onClick('BTN_MUTE', muteCamera);
        // 0.4.14: where the kit draws the bar itself, only the three master switches stay on it (7 buttons at the
        // HMI's widths ran past the screen's right edge, left-heavy and cut). The others have a place on the page:
        // tabs = the header's tabs, Send = tap on the Portal tile, Logs = tap on the status line,
        // Mute = tap twice on the camera on the Radar page. The HMI's own bar (other renderers) keeps all of them.
        if (typeof ctx.hideButton === 'function') ['BTN_SEND', 'BTN_TAB', 'BTN_MUTE', 'BTN_LOGS'].forEach((id) => ctx.hideButton(id));
        ctx.ui.onClick('BTN_SEND', () => {
            if (!powerOn()) return renderMain();
            if (activeTab === 1) { doRadarSync(true); return; }
            if (activeTab === 2 || activeTab === 3) {
                infoClient.fetchIfStale(true);
                return;
            }
            if (ctx.settings.get('sending') === 'off') return;
            sender.reloadConfig();
            if (!sender.status().waiting) {
                if (st.moving) record('drive', { forceFlush: true });
                else record('park', { parkUpdate: (st.parkUpdates || 0) + 1, forceFlush: true });
            } else {
                sender.flush(true);
            }
        });
        const requestLogs = (reason) => {
            if (!powerOn() || !canUpload(ctx.settings, 'manual')) return flashMsg('logsOff');
            sender.reloadConfig();
            flashMsg('logsPending');
            sendLogs('manual', reason, 800, (err, code) => {
                flashMsg(!err && code === 200 ? 'logsSent' : 'logsFailed');
                if (powerOn()) renderMain();
            });
        };
        ctx.ui.onClick('BTN_LOGS', () => requestLogs('iDrive button'));
        // Taps on the page: the kit delivers them as app drawing px (ctx.onTap). The header's tabs are
        // claimed by the kit itself (ctx.onTab), so they never arrive here.
        st.tap = SPLIT_UI.liveLayout({ w: W, extra: 0 });
        const handleLiveTap = (x, y) => {
            const L = st.tap || SPLIT_UI.liveLayout({ w: W, extra: 0 });
            const hit = SPLIT_UI.liveHit(L, x, y, liveCard);
            log.info('x5live tap ' + Math.round(x) + ',' + Math.round(y) + ' -> ' + (hit || '-'));
            return liveAction(hit);
        };
        // 0.4.19: one action per zone, from a tap (handleLiveTap) or a kit target (controller / touchpad / touch)
        const liveAction = (hit) => {
            if (hit && hit.indexOf('card:') === 0) {
                liveCard = hit.slice(5);
                if (liveCard === 'energy') infoClient.fetchIfStale(false);
                return renderMain();
            }
            if (hit && hit.indexOf('media:') === 0) { MEDIA.control(hit.slice(6)); return renderMain(); }
            if (hit === 'stack') return;
            if (hit === 'hero') { hvDetail = !hvDetail; return renderMain(); }
            if (hit === 'trip') { showLastTrip = !showLastTrip; return renderMain(); }
            if (hit === 'tyres') { tpmsPsi = !tpmsPsi; return renderMain(); }
            if (hit === 'engine') { engineCoolant = !engineCoolant; return renderMain(); }
            if (hit === 'limit') { return selectTab(1); }
            if (hit === 'portal') {
                const flushNow = () => { if (ctx.settings.get('sending') !== 'off') { sender.reloadConfig(); sender.flush(true); } };
                // 0.4.19: the network card (read only: Wi-Fi, saved networks in range, why offline); its button sends now
                if (openNetCard(flushNow)) return;
                flushNow();
                flashMsg('sentPortal');
                return renderMain();
            }
            if (hit === 'status') {
                requestLogs('Status line tap');
                return renderMain();
            }
        };
        // RADAR page: the side rows are switches and doors to the radar settings
        let muteArmedAt = 0;
        const MUTE_ASK = { ro: 'Atinge din nou camera ca s-o ignori', ru: 'Коснитесь камеры ещё раз, чтобы скрыть её', en: 'Tap the camera again to mute it' };
        const handleRadarTap = (x, y) => {
            const hit = SPLIT_UI.radarHit(SPLIT_UI.radarLayout({ w: W, extra: 0 }), x, y);
            const flip = (key, master) => {
                if (!MASTER.isOn(ctx.settings, master)) { MASTER.toggle(ctx.settings, master); ctx.settings.set(key, 'on'); }
                else ctx.settings.set(key, ctx.settings.get(key) === 'off' ? 'on' : 'off');
            };
            if (hit === 'hud') { flip('hud', 'hud'); return renderMain(); }
            if (hit === 'kombi') { flip('cluster', 'kombi'); return renderMain(); }
            if (hit === 'settings') return showSheet(openRadarSettings());
            if (hit === 'pos') return showSheet(openPos());
            // the camera (left part): a first tap asks, a second one within 5 s mutes it (was the Mute bar button)
            if (hit === 'camera' && (radarSt.active || (radarSt.nearby && radarSt.nearby.length))) {
                const now = Date.now();
                if (muteArmedAt && now - muteArmedAt < 5000) { muteArmedAt = 0; muteCamera(); }
                else { muteArmedAt = now; setRadarNotice(MUTE_ASK[lang.current()] || MUTE_ASK.en, false); }
                return renderMain();
            }
        };
        // BRIEFING: a tap on a price opens its chart (fetched now, ~1 KB; the sheet closes itself after a minute)
        const openPriceChart = (kind) => {
            const sh = createPriceSheet({
                kind: kind,
                lang: () => lang.current(),
                fetch: (k, cb) => infoClient.fetchHistory(k, cb),
                close: () => { if (ctx.display && ctx.display.sheet === sh && typeof ctx.display.closeSheet === 'function') ctx.display.closeSheet(); },
            });
            showSheet(sh);
        };
        const handleBriefingTap = (x, y) => {
            const kind = briefingHit(briefingLayout({ w: W, h: 520, extra: 0 }), x, y);
            if (kind) openPriceChart(kind);
        };
        const tapAt = (x, y) => {
            if (!powerOn()) return;
            if (activeTab === 0) return handleLiveTap(x, y);
            if (activeTab === 1) return handleRadarTap(x, y);
            if (activeTab === 2) return handleBriefingTap(x, y);
        };
        if (typeof ctx.onTap === 'function') ctx.onTap(tapAt);
        // 0.4.25: iDrive top touchpad (RideTube Mode 3 protocol): pointer dot, tap-to-click, 2-finger scroll
        const pointer = TOUCHPAD.attachPointer({
            ctx: ctx,
            touchpad: touchpad,
            powerOn: powerOn,
            tapAt: tapAt,
            selectTab: selectTab,
            getTab: () => activeTab,
            renderMain: () => renderMain(),
            log: log,
        });
        const show = (cv) => {
            pointer.drawFallback(cv);
            return ctx.ui.image('MAIN_GFX', cv);
        };
        const ALERT_TEXT = { door_open: 'A door is open', trunk_open: 'Tailgate open', hood_open: 'Bonnet open', window_open: 'A window is open',
            sunroof_open: 'Sunroof open', tyre_low: 'Low tyre pressure', tyre_uneven: 'Tyre pressures differ', battery12_low: '12 V battery low',
            service_due: 'Service due', charge_error: 'Charging error' };

        // ecranul arată date care se schimbă rar: 2 cadre pe secundă ajung (0.1 desena 10 și ținea ~5% procesor)
        const renderMain = () => {
            // 0.4.43: day / night look (OEM light sensor first, then sun 0 deg fallback), 0.4.44: uiStyle
            const nowMs = Date.now();
            const uiStyle = ctx.settings.get('uiStyle') === 'bmw_pad' ? 'bmw_pad' : 'classic';
            const animPhase = uiStyle === 'bmw_pad' ? (nowMs % 4000) / 4000 : 0;
            const padReveal = uiStyle === 'bmw_pad' && padRevealAt ? Math.min(1, 0.25 + 0.75 * Math.min(1, (nowMs - padRevealAt) / 520)) : 1;
            if (nowMs - lookAt > 30000 || (car.dayNightAt && car.dayNightAt > lookAt)) {
                lookAt = nowMs;
                const wantedLook = LOOK.modeFor(ctx.settings.get('look') || 'sun', car.pos, lookAt, car.dayNight);
                if (look.apply(wantedLook, ctx.settings.get('theme'), uiStyle)) {
                    log.info('x5live look: ' + look.mode() + ' style=' + look.style() + (car.dayNight && (ctx.settings.get('look') || 'sun') === 'sun' ? ' (car)' : ' (sun)'));
                }
            }
            const kt = ctx.theme(), s = sender.status();
            const lightPal = uiStyle === 'bmw_pad' ? LOOK.PAD_LIGHT : LOOK.LIGHT;
            const t = look.mode() === 'light'
                ? Object.assign({}, kt, { bg: lightPal.bg, text: lightPal.ink, dim: lightPal.ink2, panelTop: lightPal.surface, panelBottom: lightPal.surface, panelEdge: lightPal.raised, track: lightPal.raised, tick: lightPal.ink3, marker: lightPal.ink })
                : (uiStyle === 'bmw_pad'
                    ? Object.assign({}, kt, { bg: LOOK.PAD_DARK.bg, text: LOOK.PAD_DARK.ink, dim: LOOK.PAD_DARK.ink2, panelTop: LOOK.PAD_DARK.surface, panelBottom: LOOK.PAD_DARK.surface, panelEdge: LOOK.PAD_DARK.raised, track: LOOK.PAD_DARK.raised })
                    : kt);
            const lc = lang.current(), L = STR[lc] || STR.ro;
            refreshMasterLabels();
            const mf = MASTER.flags(ctx.settings);
            const cv = SPLIT_UI.clearPage(ctx.canvas(W, 520), SPLIT_UI.SPLIT.bgOled);
            st.tap = SPLIT_UI.liveLayout(cv);
            const ok = s.lastOk && !s.lastError, off = ctx.settings.get('sending') === 'off';
            const net = netStatus.state(s);
            const charging = car.charge === 2 || (st.chg && car.charge === 1);
            const b58Cold = checkB58Cold(car.rpm, car.oilC, car.coolantC, 75);
            // 0.4.22: most important first; the header shows only the first, so "BMW Live" always fits (the rest is on the page)
            const badges = [
                !mf.power && { text: badgeText('STOPPED', lc), border: SPLIT_UI.SPLIT.accents.crimson },
                net.online === false && { text: badgeText('OFFLINE', lc), border: SPLIT_UI.SPLIT.accents.crimson },
                mf.power && off && { text: badgeText('OFF', lc), border: SPLIT_UI.SPLIT.accents.crimson },
                charging && { text: badgeText('CHARGING', lc), border: SPLIT_UI.SPLIT.accents.cyan },
                car.demo && { text: badgeText('DEMO', lc), border: SPLIT_UI.SPLIT.accents.amber },
                b58Cold && { text: 'B58 ' + b58Cold.tempC + '°C', border: SPLIT_UI.SPLIT.accents.amber },
                mf.power && !mf.kombi && { text: badgeText('KOMBI OFF', lc), border: SPLIT_UI.SPLIT.accents.amber },
                mf.power && !mf.hud && { text: badgeText('HUD OFF', lc), border: SPLIT_UI.SPLIT.accents.amber },
                radarSt.roadLimit && { text: radarSt.roadLimit + ' ' + badgeText('km/h', lc), border: SPLIT_UI.SPLIT.accents.cyan },
                net.online === true && { text: badgeText('ONLINE', lc), border: SPLIT_UI.SPLIT.accents.cyan },
            ];
            if (activeTab === 1) {
                SPLIT_UI.renderSplitRadar(cv, W, 520, {
                    uiStyle,
                    animPhase,
                    badges,
                    active: radarSt.active ? {
                        limit: radarSt.active.limit || 50,
                        dist: radarSt.active.dist,
                        overspeed: !!radarSt.active.overspeed,
                        typeLabel: camTypeLabel(radarSt.active.cam && radarSt.active.cam.shortT, lc),
                    } : null,
                    lc,
                    nearby: (radarSt.nearby || []).map((nb) => ({
                        id: nb.cam && nb.cam.id,
                        dist: nb.dist,
                        limit: nb.cam && (nb.cam.limit || nb.cam.lim),
                        label: camTypeLabel(nb.cam && nb.cam.shortT, lc),
                    })),
                    clearLabel: L.drum_liber || 'ALL CLEAR',
                    camCount: detector.cameras.length,
                    hudOn: ctx.settings.get('hud') !== 'off',
                    kombiOn: ctx.settings.get('cluster') !== 'off',
                    hudMaster: mf.hud,
                    kombiMaster: mf.kombi,
                    roadLimit: radarSt.roadLimit,
                    notice: (radarSt.notice && Date.now() - radarSt.notice.at < 15000) ? radarSt.notice : null,
                });
                // 0.4.19: the RADAR page's switches and doors (and the camera, when there is one) as kit targets:
                // the iDrive knob / touchpad reach them, a tap runs them; same actions as handleRadarTap
                if (typeof cv.target === 'function') {
                    const R = SPLIT_UI.radarLayout(cv);
                    R.rows.forEach((z) => { if (z.key !== 'count') cv.target(z.x, z.y, z.w, z.h, () => handleRadarTap(z.x + z.w / 2, z.y + z.h / 2), 'radar:' + z.key, 12); });
                    if (radarSt.active || (radarSt.nearby && radarSt.nearby.length)) {
                        const cw = R.sideX - 48 - 24;
                        cv.target(24, R.y + 8, cw, R.bot - R.y - 16, () => handleRadarTap(24 + cw / 2, (R.y + R.bot) / 2), 'radar:camera', 14);
                    }
                }
                return show(cv);
            }
            if (activeTab === 2) {
                drawBriefingTab(cv, t, infoClient, lc);
                // 0.4.19: each price block opens its chart, from the knob / touchpad too
                if (typeof cv.target === 'function') {
                    briefingLayout(cv).charts.forEach((c) => cv.target(c.x, c.y, c.w, c.h, () => openPriceChart(c.kind), 'chart:' + c.kind, 14));
                }
                return show(cv);
            }
            if (activeTab === 3) {
                drawVamiTab(cv, t, infoClient, lc);
                return show(cv);
            }
            const n = (x, d) => (G.isNum(x) ? (d ? r1(x) : Math.round(x)) : null);
            followSituation();
            const curTrip = st.trip ? tripOut(st.trip) : null;
            const tr = showLastTrip ? st.lastTrip : (curTrip || st.lastTrip);
            const isLastTripTile = showLastTrip || (!curTrip && !!st.lastTrip);
            const elPct = tr && G.isNum(tr.electricKm) && tr.km ? Math.round(tr.electricKm / tr.km * 100) : null;
            const al = alertsOf(car);
            const tpmsSmart = checkTpmsSmart(car.tyres, 0.25);
            const tpmsLbl = tpmsSmart ? (L['tpms_' + tpmsSmart.wheel] || tpmsSmart.label) : '';
            const statusText = tpmsSmart ? (tpmsLbl + ' ' + tpmsSmart.bar.toFixed(2) + ' bar')
                : al.length ? al.slice(0, 2).map((a) => L[a] || ALERT_TEXT[a] || a).join(' · ')
                : b58Cold ? (L.b58_status + ' (' + b58Cold.tempC + '°C)')
                : L.all_good;
            SPLIT_UI.renderSplitLive(cv, W, 520, {
                uiStyle,
                animPhase,
                padReveal,
                badges,
                lc,
                charging: !!charging,
                sendingOff: off,
                radarDist: radarSt.active ? radarSt.active.dist : null,
                modeLabel: charging ? 'CHARGING' : (car.rpm && car.rpm > 100 ? 'HYBRID / B58' : 'eDRIVE'),
                soc: n(car.soc),
                hvV: n(car.hvV, 1),
                hvTemp: n(car.hvTemp),
                rangeEl: n(car.rangeEl),
                fuelL: n(car.fuel, 1),
                full: rangeLearn ? rangeLearn.full() : null,
                range: n(car.range),
                odo: G.isNum(car.odo) ? Math.floor(car.odo) : null,
                b12: n(car.b12, 1),
                oilC: n(car.oilC),
                b58Cold: !!b58Cold,
                tpms: car.tyres || {},
                tpmsAlert: !!tpmsSmart,
                tpmsWheel: tpmsSmart ? tpmsSmart.wheel : null,
                tripKm: tr && G.isNum(tr.km) ? tr.km : 0,
                tripMins: tr ? tr.minutes : 0,
                tripElPct: elPct,
                radarActive: !!radarSt.active,
                roadLimit: radarSt.roadLimit,
                camCount: detector.cameras.length,
                lat: radarSt.lat,
                lon: radarSt.lon,
                heading: radarSt.heading,
                card: liveCard,
                media: MEDIA.current(),
                coverPixmap: (rec, cover, x, y, w, h, r) => ctx.settings.get('coverPix') !== 'off' && coverPix.draw(rec, cover, x, y, w, h, r),   // rule: risky feature has a switch
                onPress: (key) => { if (powerOn()) { log.info('x5live press ' + key); liveAction(key); } },
                energy: (() => {
                    const fuel = infoClient.data && infoClient.data.fuel;
                    // 0.4.12: the portal's prices (tank average, next kWh, charging place); ANRE until it answers
                    const costs = infoClient.data && infoClient.data.costs;
                    const cNum = (k) => (costs && G.isNum(costs[k]) ? costs[k] : null);
                    const cur = curTrip, day = dayOf();
                    const add = (a, b) => (G.isNum(a) ? a : 0) + (G.isNum(b) ? b : 0);
                    const hasSince = sinceStart.trips > 0 || !!cur;
                    return {
                        charging: !!charging, charge: st.chg ? chargeOut(st.chg, 'progress') : null,
                        soc: n(car.soc), hvTemp: n(car.hvTemp),
                        trip: hasSince ? { km: add(sinceStart.km, cur && cur.km), fuelL: add(sinceStart.fuelL, cur && cur.fuelL), kwh: add(sinceStart.kwh, cur && cur.kwh), last: false } : null,
                        day: { km: add(day.km, cur && cur.km), fuelL: add(day.fuelL, cur && cur.fuelL), kwh: add(day.kwh, cur && cur.kwh) },
                        petrol: cNum('fuelMdlPerL') !== null ? cNum('fuelMdlPerL') : fuel && G.isNum(fuel.petrol95) ? fuel.petrol95 : null,
                        power: cNum('kwhMdl') !== null ? cNum('kwhMdl') : fuel && G.isNum(fuel.powerKwh) ? fuel.powerKwh : null,
                        chargePower: cNum('chargeKwhMdl'),
                        fromPortal: cNum('fuelMdlPerL') !== null && cNum('kwhMdl') !== null,
                        priceDate: fuel && fuel.date ? fuel.date : null,
                    };
                })(),
                portalOk: ok && !off,
                netLabel: net.label !== '--' ? net.label : '',
                netOffline: net.online === false,
                portalAgo: s.lastOk ? ago(s.lastOk, lc) + ' ' + L.ago : badgeText(off ? 'OFF' : 'WAIT', lc),
                txKb: Math.round(((s.txBytes || 0) + (s.rxBytes || 0)) / 102.4) / 10,
                queue: s.waiting || 0,
                carStatus: flash && Date.now() - flash.at < 3000 ? (SPLIT_UI.word(lang.current(), flash.key) || statusText) : statusText,
                carWarn: !!(al.length || tpmsSmart),
                hvDetail,
                showLastTrip: isLastTripTile,
                engineCoolant,
                coolantC: n(car.coolantC),
                tpmsPsi,
            });
            return show(cv);
        };
        ctx.loop('MAIN', 2, renderMain);
    },
});

module.exports = { drawBriefingTab, drawVamiTab, briefingLayout, briefingHit, stageFromSelection };
