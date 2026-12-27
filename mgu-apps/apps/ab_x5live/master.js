'use strict';
/**
 * Master switches (0.4.2): one click from the iDrive button bar.
 *
 *   appPower  on | off  - "total stop": no telemetry, no logs, no radar, no HUD/KOMBI layers, no chime, no sync.
 *                         The process stays alive (the MGU runtime owns it), but does nothing until switched back on.
 *   hudAll    on | off  - every HUD layer of this app (radar, speed limit, B58/TPMS/12V pill).
 *   kombiAll  on | off  - every KOMBI (instrument cluster) layer of this app.
 *
 * The values are stored with settings.set(), so they survive a head unit restart.
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
const fs = require('fs');
const path = require('path');

const KEYS = { power: 'appPower', hud: 'hudAll', kombi: 'kombiAll' };

const TXT = {
    ro: { power: 'Aplicatie', hud: 'HUD', kombi: 'Bord', on: 'PORNIT', off: 'OPRIT' },
    ru: { power: 'Приложение', hud: 'HUD', kombi: 'Приборы', on: 'ВКЛ', off: 'ВЫКЛ' },
    en: { power: 'App', hud: 'HUD', kombi: 'KOMBI', on: 'ON', off: 'OFF' },
};

function isOn(settings, which) {
    return !settings || settings.get(KEYS[which]) !== 'off';
}

function toggle(settings, which) {
    const next = isOn(settings, which) ? 'off' : 'on';
    settings.set(KEYS[which], next);
    return next === 'on';
}

function label(settings, which, langCode) {
    const t = TXT[langCode] || TXT.en;
    return t[which] + ': ' + (isOn(settings, which) ? t.on : t.off);
}

/** Effective flags for one tick: what may be drawn / done right now. */
function flags(settings) {
    const power = isOn(settings, 'power');
    return {
        power,
        hud: power && isOn(settings, 'hud'),
        kombi: power && isOn(settings, 'kombi'),
    };
}

/** Log text of the switches in use and of those in settings.json: shows whether a choice was really kept. */
function report(settings, dataDir) {
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8')); } catch (e) { /* none yet */ }
    const names = Object.keys(KEYS);
    const text = (get) => names.map((n) => n + ':' + (get(KEYS[n]) === 'off' ? 'off' : 'on')).join(',');
    return 'switches now=' + text((k) => settings.get(k)) + ' saved=' + (saved ? text((k) => saved[k]) : 'none');
}

module.exports = { report, KEYS, TXT, isOn, toggle, label, flags };
