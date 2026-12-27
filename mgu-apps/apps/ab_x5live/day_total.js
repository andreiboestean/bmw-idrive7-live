'use strict';
/**
 * day_total.js - today's km / litres / kWh for the Energy card (BMW Live 0.4.26).
 *
 * Until 0.4.25 the day lived only in memory, and the MGU restarts the app with every ignition, so "Today"
 * held just the trip since the last start - the same numbers as "Last trip". Now every finished trip is
 * added to <dataDir>/energy-day.json; a new local date starts from zero. Read only (nothing goes to the car).
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
const fs = require('fs');
const path = require('path');

const isNum = (v) => typeof v === 'number' && isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const dateOf = (d) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();

/** createDayTotal({ dataDir, now? }) -> { get() -> { date, km, fuelL, kwh, trips }, add(trip) } */
function createDayTotal(o) {
    const now = o.now || (() => new Date());
    const file = o.dataDir ? path.join(o.dataDir, 'energy-day.json') : null;
    const fresh = () => ({ date: dateOf(now()), km: 0, fuelL: 0, kwh: 0, trips: 0 });
    let day = null;
    try {
        const j = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
        if (j && typeof j.date === 'string') {
            day = { date: j.date, km: isNum(j.km) ? j.km : 0, fuelL: isNum(j.fuelL) ? j.fuelL : 0,
                kwh: isNum(j.kwh) ? j.kwh : 0, trips: isNum(j.trips) ? j.trips : 0 };
        }
    } catch (e) { /* no file yet */ }
    const get = () => {
        if (!day || day.date !== dateOf(now())) day = fresh();
        return day;
    };
    const add = (t) => {
        if (!t) return get();
        const d = get();
        d.km = r2(d.km + (isNum(t.km) && t.km > 0 ? t.km : 0));
        d.fuelL = r2(d.fuelL + (isNum(t.fuelL) && t.fuelL > 0 ? t.fuelL : 0));
        d.kwh = r2(d.kwh + (isNum(t.kwh) && t.kwh > 0 ? t.kwh : 0));
        d.trips++;
        if (file) { try { fs.writeFileSync(file, JSON.stringify(d)); } catch (e) { /* read-only disk: keep in memory */ } }
        return d;
    };
    return { get, add };
}

module.exports = { createDayTotal, dateOf };
