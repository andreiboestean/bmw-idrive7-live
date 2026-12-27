'use strict';
/**
 * range_learn.js - what a full tank and a full battery give, learned from the car (BMW Live 0.4.22).
 *
 * The LIVE range bar is as long as full tank + full battery; electric (blue) and petrol (amber) shrink inside it.
 * Petrol: the car's own petrol range / litres in the tank is the consumption it predicts from recent driving;
 * smoothed (EMA) and kept in dataDir, so the full-tank km follows how the car is driven lately.
 * Electric: electric km / SoC, smoothed the same way. Defaults until there are readings: 10.5 L/100 (69 L ->
 * ~657 km) and 60 km electric. Limits: 8.5-15 L/100, 30-90 km. Read only (nothing goes to the car).
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
const fs = require('fs');
const path = require('path');

const TANK_L = 69;                 // X5 G05 45e
const L100_DEFAULT = 10.5, L100_MIN = 8.5, L100_MAX = 15;
const EL_DEFAULT = 60, EL_MIN = 30, EL_MAX = 90;
const ALPHA = 0.1;                 // per minute sample: ~10 min to follow a change
const SAVE_MS = 10 * 60 * 1000;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = (v) => typeof v === 'number' && isFinite(v);

/** One reading: { l100, elFull } (null where the car's values can't tell). */
function sample(car) {
    const out = { l100: null, elFull: null };
    if (!car) return out;
    const el = isNum(car.rangeEl) ? car.rangeEl : null;
    const fuelKm = isNum(car.range) ? Math.max(0, car.range - (el || 0)) : null;
    if (isNum(car.fuel) && car.fuel >= 5 && fuelKm !== null && fuelKm >= 50) out.l100 = clamp(car.fuel / fuelKm * 100, L100_MIN, L100_MAX);
    if (el !== null && el >= 5 && isNum(car.soc) && car.soc >= 20) out.elFull = clamp(el * 100 / car.soc, EL_MIN, EL_MAX);
    return out;
}

/**
 * createRangeLearn({ dataDir, now? }) -> { update(car), full() -> { el, petrol, l100 }, state() }
 */
function createRangeLearn(o) {
    const now = o.now || Date.now;
    const file = o.dataDir ? path.join(o.dataDir, 'range-learn.json') : null;
    let s = { l100: null, elFull: null };
    if (file) {
        try {
            const j = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (isNum(j.l100)) s.l100 = clamp(j.l100, L100_MIN, L100_MAX);
            if (isNum(j.elFull)) s.elFull = clamp(j.elFull, EL_MIN, EL_MAX);
        } catch (e) { /* first run */ }
    }
    let savedAt = 0, dirty = false;
    const ema = (old, v) => (old === null ? v : old * (1 - ALPHA) + v * ALPHA);

    function update(car) {
        const x = sample(car);
        if (x.l100 !== null) { s.l100 = ema(s.l100, x.l100); dirty = true; }
        if (x.elFull !== null) { s.elFull = ema(s.elFull, x.elFull); dirty = true; }
        if (dirty && file && now() - savedAt > SAVE_MS) {
            savedAt = now(); dirty = false;
            try { fs.writeFileSync(file, JSON.stringify({ l100: Math.round(s.l100 * 100) / 100 || null, elFull: Math.round(s.elFull) || null, at: new Date(now()).toISOString() })); } catch (e) { /* read-only disk: keep in memory */ }
        }
    }

    function full() {
        const l100 = s.l100 !== null ? s.l100 : L100_DEFAULT;
        return { el: Math.round(s.elFull !== null ? s.elFull : EL_DEFAULT), petrol: Math.round(TANK_L / l100 * 100), l100: Math.round(l100 * 10) / 10 };
    }

    return { update: update, full: full, state: () => ({ l100: s.l100, elFull: s.elFull }) };
}

module.exports = { createRangeLearn, sample, TANK_L, L100_DEFAULT, EL_DEFAULT };
