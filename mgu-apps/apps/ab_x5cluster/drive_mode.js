'use strict';
// statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience: a number or a name (as in Live Adjustments / Ambient)
const DRIVE_MODES = {
    1: 'SPORT', 2: 'SPORT PLUS', 3: 'SPORT INDIVIDUAL', 4: 'COMFORT', 5: 'COMFORT PLUS', 6: 'COMFORT INDIVIDUAL',
    7: 'ECO PRO', 8: 'ECO PRO PLUS', 9: 'ECO PRO INDIVIDUAL', 10: 'ADAPTIVE', 15: 'SPORT', 16: 'SPORT INDIVIDUAL',
    17: 'HYBRID', 18: 'HYBRID ECO PRO', 19: 'HYBRID COMFORT', 20: 'ELECTRIC', 21: 'ELECTRIC INDIVIDUAL', 23: 'SPORT PLUS', 28: 'SPORT BOOST',
    SPORT_DYNAMIC: 'SPORT', SPORT_EXPERT: 'SPORT PLUS', ECO_PRO_EFFICIENT: 'ECO PRO', BOOST: 'SPORT BOOST', PHEV_HYBRID_ECO: 'HYBRID ECO PRO',
};

/** Drive mode as shown, or null when the value is not known (never a guess). */
function driveModeOf(v) {
    const raw = v && typeof v === 'object' ? v.actualValueModeDrivingExperience : v;
    if (raw === undefined || raw === null) return null;
    const k = String(raw).trim().toUpperCase();
    if (DRIVE_MODES[k]) return DRIVE_MODES[k];
    if (!/^(PHEV_)?(SPORT|COMFORT|ECO_PRO|ADAPTIVE|HYBRID|ELECTRIC|BATTERY)(_[A-Z]+)*$/.test(k)) return null;
    return k.replace(/^PHEV_/, '').replace(/_STANDARD$/, '').replace(/_/g, ' ');
}

module.exports = { driveModeOf };
