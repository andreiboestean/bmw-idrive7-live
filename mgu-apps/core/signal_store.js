(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BMW_SIGNAL_STORE = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var DEFAULTS = {
        // Kinematics & Mode
        speed: 52,
        rpm: 0,
        gear: 'D',
        driveMode: 'ELECTRIC',
        // PHEV / Powertrain
        soc: 92,
        rangeEl: 32,
        range: 224,
        fuel: 22,
        oilC: 88,
        coolantC: 88,
        bat12v: 14.2,
        hvV: 347.2,
        hvTemp: 16,
        powerPct: 18,
        torqueNm: 140,
        powerHp: 58,
        charge: 0,
        chargeKw: 0,
        // Chassis & Body
        fl: 2.5,
        fr: 2.5,
        rl: 2.7,
        rr: 2.6,
        odo: 76504,
        outsideC: 4,
        locked: false,
        wheelHeat: false,
        // ADAS / Navigation
        speedLimit: 50,
        accActive: true,
        accSetSpeed: 70,
        lkaActive: true,
        leadCarDist: 38,
        navDistM: 800,
        navTurn: 'right',
        navExitBar: false,
        street: 'Strada Salcîmilor',
        // GPS & Radar / Portal
        lat: 47.0245,
        lon: 28.8322,
        heading: 120,
        approachRadar: false,
        approachIdx: 0,
        approachCam: null,
        radarCount: 1137,
        portalConnected: true,
        portalQueue: 0,
        hudBackdrop: 'night'
    };

    var PRESETS = {
        electric_city: {
            driveMode: 'ELECTRIC', gear: 'D', speed: 52, rpm: 0,
            soc: 92, rangeEl: 32, range: 224, powerPct: 18, torqueNm: 135, powerHp: 54,
            speedLimit: 50, accActive: true, accSetSpeed: 60, lkaActive: true,
            leadCarDist: 34, navDistM: 800, navTurn: 'right', navExitBar: false,
            street: 'Strada Salcîmilor', approachRadar: false
        },
        hybrid_highway: {
            driveMode: 'HYBRID', gear: 'D', speed: 112, rpm: 1950,
            soc: 64, rangeEl: 21, range: 410, powerPct: 42, torqueNm: 320, powerHp: 175,
            speedLimit: 110, accActive: true, accSetSpeed: 115, lkaActive: true,
            leadCarDist: 55, navDistM: 500, navTurn: 'exit', navExitBar: true,
            street: 'M1 Chișinău – Leușeni', approachRadar: false
        },
        comfort_cruise: {
            driveMode: 'COMFORT', gear: 'D', speed: 78, rpm: 1650,
            soc: 48, rangeEl: 15, range: 365, powerPct: 30, torqueNm: 260, powerHp: 125,
            speedLimit: 70, accActive: true, accSetSpeed: 80, lkaActive: true,
            leadCarDist: 42, navDistM: 350, navTurn: 'left', navExitBar: false,
            street: 'Bd. Ștefan cel Mare', approachRadar: false
        },
        sport_b58: {
            driveMode: 'SPORT', gear: 'S', speed: 136, rpm: 4400,
            soc: 55, rangeEl: 18, range: 310, powerPct: 78, torqueNm: 540, powerHp: 345,
            oilC: 96, coolantC: 92, speedLimit: 90, accActive: false, accSetSpeed: 130,
            lkaActive: false, leadCarDist: null, navDistM: 1200, navTurn: 'straight',
            navExitBar: false, street: 'Autostrada A2', approachRadar: false
        },
        radar_alert: {
            driveMode: 'HYBRID', gear: 'D', speed: 74, rpm: 1400,
            speedLimit: 50, accActive: true, accSetSpeed: 70, lkaActive: true,
            leadCarDist: 28, navDistM: 400, navTurn: 'straight', navExitBar: false,
            approachRadar: true
        },
        parked_charging: {
            driveMode: 'ELECTRIC', gear: 'P', speed: 0, rpm: 0,
            soc: 68, rangeEl: 24, powerPct: 0, torqueNm: 0, powerHp: 0,
            charge: 2, chargeKw: 3.7, accActive: false, lkaActive: false,
            leadCarDist: null, approachRadar: false
        }
    };

    function clone(obj) {
        var out = {};
        var keys = Object.keys(obj);
        for (var i = 0; i < keys.length; i++) {
            out[keys[i]] = obj[keys[i]];
        }
        return out;
    }

    function normalizeMode(m) {
        var u = String(m || 'ELECTRIC').toUpperCase();
        if (u === 'HYBRID' || u === 'COMFORT' || u === 'ADAPTIVE' || u === 'BATTERY' || u === 'SPORT') return u;
        return 'ELECTRIC';
    }

    function computeDerived(s) {
        s.driveMode = normalizeMode(s.driveMode);
        if (s.speed <= 0) {
            s.speed = 0;
            if (s.gear !== 'P' && s.gear !== 'N' && s.gear !== 'R') s.gear = 'D';
        }
        if (s.driveMode === 'ELECTRIC' && s.speed < 110 && s.rpm === 0) {
            s.powerPct = Math.min(45, Math.round(s.speed * 0.45));
        }
        s.b58Cold = s.rpm > 400 && s.oilC < 75;
        var frontDiff = Math.abs((s.fl || 0) - (s.fr || 0));
        var rearDiff = Math.abs((s.rl || 0) - (s.rr || 0));
        var minTyre = Math.min(s.fl || 9, s.fr || 9, s.rl || 9, s.rr || 9);
        s.tpmsAlert = minTyre < 1.9 || frontDiff >= 0.25 || rearDiff >= 0.25;
        return s;
    }

    function createSignalStore(initial) {
        var state = computeDerived(clone(DEFAULTS));
        if (initial) {
            var k = Object.keys(initial);
            for (var i = 0; i < k.length; i++) state[k[i]] = initial[k[i]];
            computeDerived(state);
        }
        var listeners = [];

        function notify() {
            var snap = clone(state);
            for (var i = 0; i < listeners.length; i++) {
                try { listeners[i](snap); } catch (e) { /* ignore */ }
            }
        }

        return {
            getState: function () { return clone(state); },
            patch: function (partial) {
                if (!partial) return clone(state);
                var keys = Object.keys(partial);
                for (var i = 0; i < keys.length; i++) {
                    state[keys[i]] = partial[keys[i]];
                }
                computeDerived(state);
                notify();
                return clone(state);
            },
            applyPreset: function (name) {
                var p = PRESETS[name];
                if (!p) return clone(state);
                return this.patch(p);
            },
            subscribe: function (fn) {
                if (typeof fn === 'function') listeners.push(fn);
                return function () {
                    var idx = listeners.indexOf(fn);
                    if (idx >= 0) listeners.splice(idx, 1);
                };
            },
            PRESETS: PRESETS
        };
    }

    return {
        DEFAULTS: DEFAULTS,
        PRESETS: PRESETS,
        createSignalStore: createSignalStore
    };
}));
