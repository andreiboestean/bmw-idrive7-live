'use strict';
/**
 * look.js - BMW Live's day / night look (0.4.19; OEM sensor + 0 deg sun fix in 0.4.43): a light palette by day,
 * the dark (OLED) one by night.
 *
 * Setting "look": sun (Auto, default) | dark | light. Auto prefers the car's native OEM light sensor signal
 * (de.bmw.infotainment.vehicle.Vehicle.statusDayNightChangeOver: TAG = light, NACHT = dark) so tunnels, garages,
 * dusk and rain follow iDrive/CarPlay immediately. When the car signal has not arrived yet, Auto falls back to
 * NOAA sunrise / sunset at the car's GPS position (horizon 0 deg, not -6 deg civil twilight), and without a GPS
 * fix yet, 07:00-18:00 local time (Europe/Chisinau DST when host TZ is UTC, as on HU_MGU).
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */

const RAD = Math.PI / 180;

/** Light versions of the page colours (same meanings: blue electric, amber petrol, red alerts, green fine). */
// 0.4.29: CarPlay light (high-contrast automotive): cool #E5E5EA grouped background so #FFFFFF cards stand out on the CID LCD
const LIGHT = {
    night: '#E5E5EA', surface: '#FFFFFF', raised: '#D1D1D6', bg: '#E5E5EA',
    ink: '#000000', ink2: '#6C6C70', ink3: '#8E8E93',
    hair: [60, 60, 67, 56], track: [120, 120, 128, 64],
    blue: '#007AFF', amber: '#FF9500', red: '#FF3B30', green: '#34C759', violet: '#AF52DE', focus: '#007AFF',
};

/** 0.4.44: My BMW PAD (Neue Klasse / iPad) architectural palettes — deep obsidian dark & Munich gallery light. */
const PAD_DARK = {
    night: '#070A10', surface: '#111622', raised: '#192133', bg: '#070A10',
    ink: '#F3F6FB', ink2: '#8B96AA', ink3: '#5A6579',
    hair: [255, 255, 255, 32], track: [255, 255, 255, 28],
    blue: '#1C69D4', amber: '#F59E0B', red: '#EF4444', green: '#22C55E', violet: '#38BDF8', focus: '#1C69D4',
};
const PAD_LIGHT = {
    night: '#F2F4F8', surface: '#FFFFFF', raised: '#E5EAF2', bg: '#F2F4F8',
    ink: '#0D121C', ink2: '#5A6577', ink3: '#8A94A6',
    hair: [15, 23, 42, 26], track: [15, 23, 42, 24],
    blue: '#1C69D4', amber: '#D97706', red: '#DC2626', green: '#16A34A', violet: '#0284C7', focus: '#1C69D4',
};

/** Sun elevation threshold for "day" (degrees): horizon (0 deg = true sunset / sunrise, matching headlights). */
const DAY_ELEV = 0;

/** BMW OEM statusDayNightChangeOver enum (de.bmw.infotainment.vehicle.Vehicle, 100% read-only). */
const DAY_NIGHT = { KEINE_AENDERUNG: 0, TAG: 1, NACHT: 2, SIGNAL_UNGUELTIG: 3 };

/** Decode OEM statusDayNightChangeOver -> 'light' (TAG/1), 'dark' (NACHT/2), or null (no change / invalid). */
function decodeDayNight(v) {
    if (v === null || v === undefined) return null;
    const x = typeof v === 'object' ? v.dayNightChangeOver : v;
    const c = typeof x === 'string' ? DAY_NIGHT[x] : (typeof x === 'number' ? x : null);
    if (c === 1) return 'light';
    if (c === 2) return 'dark';
    return null;
}

/** Last Sunday of month0 (0-based: 2 = March, 9 = October) at 01:00 UTC (EU / Europe/Chisinau DST rule). */
function lastSundayUtc(year, month0) {
    const last = new Date(Date.UTC(year, month0 + 1, 0, 1, 0, 0));
    last.setUTCDate(last.getUTCDate() - last.getUTCDay());
    return last.getTime();
}

/** Local hour (0..23) in Europe/Chisinau (EET UTC+2 / EEST UTC+3) without relying on ICU/OS TZ. */
function chisinauHour(ms) {
    const d = new Date(ms);
    const y = d.getUTCFullYear();
    const dst = ms >= lastSundayUtc(y, 2) && ms < lastSundayUtc(y, 9);
    return (d.getUTCHours() + (dst ? 3 : 2)) % 24;
}

/** The sun's elevation (degrees) at lat / lon at time ms (NOAA approximation, good to ~0.5 deg). */
function sunElevation(lat, lon, ms) {
    const d = new Date(ms);
    const jd = ms / 86400000 + 2440587.5;
    const T = (jd - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
    const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * RAD);
    const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos((125.04 - 1934.136 * T) * RAD);
    const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD));
    const y = Math.pow(Math.tan(eps * RAD / 2), 2);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const eqt = 4 / RAD * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD)
        - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
    const minutes = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    let tst = (minutes + eqt + 4 * lon) % 1440;
    if (tst < 0) tst += 1440;
    let ha = tst / 4 - 180;
    if (ha < -180) ha += 360;
    const cosZ = Math.sin(lat * RAD) * Math.sin(decl) + Math.cos(lat * RAD) * Math.cos(decl) * Math.cos(ha * RAD);
    return 90 - Math.acos(Math.max(-1, Math.min(1, cosZ))) / RAD;
}

/** Day at this place and time: sun above horizon (0 deg); without GPS, 07:00-18:00 local (Chisinau when OS TZ is UTC). */
function isDay(pos, ms) {
    if (pos && typeof pos.lat === 'number' && typeof pos.lon === 'number' && !(pos.lat === 0 && pos.lon === 0)) {
        return sunElevation(pos.lat, pos.lon, ms) > DAY_ELEV;
    }
    const d = new Date(ms);
    const h = d.getTimezoneOffset() !== 0 ? d.getHours() : chisinauHour(ms);
    return h >= 7 && h < 18;
}

/** 'light' or 'dark' for setting value v ('sun'|'auto'|'dark'|'light'), preferring OEM carMode when valid. */
function modeFor(v, pos, ms, carMode) {
    if (v === 'dark' || v === 'light') return v;
    if (carMode === 'light' || carMode === 'dark') return carMode;
    return isDay(pos, ms) ? 'light' : 'dark';
}

const THEME_ACCENTS = {
    m_tricolour: { dark: '#71CAFF', light: '#007AFF' },
    m_red: { dark: '#FF453A', light: '#E11D48' },
    ice: { dark: '#F4F7FA', light: '#475569' },
    amber: { dark: '#FF9F0A', light: '#D97706' },
};

function accentFor(theme, mode) {
    const t = THEME_ACCENTS[theme] || THEME_ACCENTS.m_tricolour;
    return mode === 'light' ? t.light : t.dark;
}

/**
 * createLook([palettes]) - palettes: objects to recolour in place (split_ui INK, settings INK, ...). Their current
 * (dark) values are kept, so 'dark' puts them back exactly. apply(mode, theme?, style?) -> true when it changed.
 */
function createLook(palettes, onApply) {
    const dark = palettes.map((p) => Object.assign({}, p));
    let mode = 'dark';
    let theme = 'm_tricolour';
    let style = 'classic';
    const paint = () => {
        const isPad = style === 'bmw_pad';
        const acc = isPad && theme === 'm_tricolour' ? (mode === 'light' ? '#1C69D4' : '#38BDF8') : accentFor(theme, mode);
        const src = isPad ? (mode === 'light' ? PAD_LIGHT : PAD_DARK) : (mode === 'light' ? LIGHT : null);
        palettes.forEach((p, i) => {
            const base = dark[i];
            Object.keys(base).forEach((k) => {
                p[k] = src && Object.prototype.hasOwnProperty.call(src, k) ? src[k] : base[k];
            });
            if (Object.prototype.hasOwnProperty.call(p, 'focus')) p.focus = acc;
        });
        if (onApply) onApply(mode, theme, style);
    };
    return {
        mode() { return mode; },
        theme() { return theme; },
        style() { return style; },
        apply(next, nextTheme, nextStyle) {
            if (next !== 'light' && next !== 'dark') return false;
            const th = nextTheme || theme;
            const st = nextStyle === 'bmw_pad' || nextStyle === 'classic' ? nextStyle : style;
            if (next === mode && th === theme && st === style) return false;
            mode = next;
            theme = th;
            style = st;
            paint();
            return true;
        },
        setTheme(nextTheme) {
            const th = nextTheme || 'm_tricolour';
            if (th === theme) return false;
            theme = th;
            paint();
            return true;
        },
        setStyle(nextStyle) {
            const st = nextStyle === 'bmw_pad' ? 'bmw_pad' : 'classic';
            if (st === style) return false;
            style = st;
            paint();
            return true;
        },
    };
}

module.exports = { createLook, modeFor, isDay, sunElevation, decodeDayNight, chisinauHour, DAY_ELEV, DAY_NIGHT, LIGHT, PAD_DARK, PAD_LIGHT, accentFor, THEME_ACCENTS };
