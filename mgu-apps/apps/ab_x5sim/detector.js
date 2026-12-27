'use strict';
/**
 * detector.js — Spatial grid & curved-trajectory speed-camera detector (Node 8 compatible).
 *
 *   - Spatial hash grid of 0.02 deg (~2.2 km cells) for O(1) lookup around the car.
 *   - Curved trajectory prediction (yaw-rate arc projection) + cross-track filter.
 *   - Fixed cameras prioritized over mobile points on the same path.
 *   - Camera azimuth matching (dt=1 one-way, dt=2 bidirectional, dt=0 omnidirectional).
 *   - Speed-aware automatic warning distance (350 m city, 550 m suburban, 800 m highway).
 *   - Rear-facing camera 100 m post-pass hold + stale GPS guard (> 10 s -> auto-drop).
 *   - Persistent O(1) muted camera ID exclusion surviving DB updates.
 */

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const EARTH_R = 6371000;
const CELL = 0.02;
const GPS_STALE_MS = 10000;
const GPS_PARKED_STALE_MS = 120000;

function haversineM(lat1, lon1, lat2, lon2) {
    const p1 = lat1 * DEG, p2 = lat2 * DEG;
    const dp = (lat2 - lat1) * DEG, dl = (lon2 - lon1) * DEG;
    const s1 = Math.sin(dp * 0.5), s2 = Math.sin(dl * 0.5);
    const a = s1 * s1 + Math.cos(p1) * Math.cos(p2) * s2 * s2;
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function bearingDeg(lat1, lon1, lat2, lon2) {
    const p1 = lat1 * DEG, p2 = lat2 * DEG, dl = (lon2 - lon1) * DEG;
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * RAD + 360) % 360;
}

function angleDiff(a, b) {
    return Math.abs(((a - b) % 360 + 540) % 360 - 180);
}

function signedAngleDelta(fromDeg, toDeg) {
    return ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
}

function cellKey(cy, cx) {
    return cy + ':' + cx;
}

function shortType(t, fam) {
    const s = String(t || '').toLowerCase();
    if (s.indexOf('medie') >= 0 || s.indexOf('средн') >= 0 || s.indexOf('average') >= 0) return 'VITEZA MEDIE';
    if (s.indexOf('stop') >= 0 || s.indexOf('стоп') >= 0) return 'STOP-LINIE';
    if (s.indexOf('semafor') >= 0 || s.indexOf('rosu') >= 0 || s.indexOf('roșu') >= 0 || s.indexOf('красн') >= 0 || s.indexOf('red') >= 0) return 'SEMAFOR';
    if (s.indexOf('band') >= 0 || s.indexOf('полос') >= 0 || s.indexOf('bus') >= 0) return 'BANDA BUS';
    if (s.indexOf('complex') >= 0 || s.indexOf('пдд') >= 0 || s.indexOf('нарушен') >= 0) return 'TRAFIC';
    if (s.indexOf('mobil') >= 0 || s.indexOf('мобил') >= 0 || fam === 'm') return 'RADAR MOBIL';
    if (s.indexOf('cantar') >= 0 || s.indexOf('cântar') >= 0 || s.indexOf('вес') >= 0) return 'CANTAR';
    return 'RADAR FIX';
}

function isRedlightKind(shortT) {
    return shortT === 'SEMAFOR' || shortT === 'STOP-LINIE';
}

class CameraDetector {
    constructor(cameras) {
        this.cameras = [];
        this.cells = Object.create(null);
        this.muted = Object.create(null);
        this.activeId = null;
        this.activeMinDist = Infinity;
        this.lastPos = null;
        this.derivedHeading = null;
        this.lastHeading = null;
        this.lastHeadingAt = 0;
        this.yawRateDegS = 0;
        this.sector = null;
        this.mdGrid = null;
        this.load(cameras || []);
    }

    setMuted(ids) {
        this.muted = Object.create(null);
        if (!Array.isArray(ids)) return;
        for (let i = 0; i < ids.length; i++) {
            const id = String(ids[i] || '').trim();
            if (id) this.muted[id] = true;
        }
    }

    muteId(id) {
        const k = String(id || '').trim();
        if (k) this.muted[k] = true;
        if (this.activeId === k) {
            this.activeId = null;
            this.activeMinDist = Infinity;
        }
    }

    loadMdLimits(pts) {
        this.mdGrid = Object.create(null);
        if (!Array.isArray(pts)) return;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (!Array.isArray(p) || p.length < 3) continue;
            const lat = p[0] / 10000;
            const lon = p[1] / 10000;
            const lim = p[2];
            const k = cellKey(Math.floor(lat / 0.005), Math.floor(lon / 0.005));
            if (!this.mdGrid[k]) this.mdGrid[k] = [];
            this.mdGrid[k].push([lat, lon, lim]);
        }
    }

    lookupMdLimit(lat, lon) {
        if (!this.mdGrid) return null;
        if (lat < 45.4 || lat > 48.5 || lon < 26.6 || lon > 30.2) return null;
        const cy = Math.floor(lat / 0.005);
        const cx = Math.floor(lon / 0.005);
        let bestD = 160;
        let bestLim = null;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const arr = this.mdGrid[cellKey(cy + dy, cx + dx)];
                if (!arr) continue;
                for (let i = 0; i < arr.length; i++) {
                    const p = arr[i];
                    const d = haversineM(lat, lon, p[0], p[1]);
                    if (d < bestD) { bestD = d; bestLim = p[2]; }
                }
            }
        }
        return bestLim;
    }

    load(cameras) {
        this.cameras = [];
        this.cells = Object.create(null);
        for (let i = 0; i < cameras.length; i++) {
            const c = cameras[i];
            if (!c || typeof c.lat !== 'number' || typeof c.lon !== 'number') continue;
            const mod = c.m || c.model || null;
            const item = {
                id: String(c.id || ('cam-' + i)),
                lat: c.lat,
                lon: c.lon,
                lim: typeof c.lim === 'number' && c.lim > 0 ? c.lim : null,
                fam: c.fam === 'm' ? 'm' : 'f',
                t: String(c.t || 'Camera'),
                shortT: shortType(c.t, c.fam),
                model: mod ? String(mod).trim().slice(0, 32) : null,
                hdg: typeof c.hdg === 'number' ? c.hdg : null,
                dt: typeof c.dt === 'number' ? c.dt : 0,
                rear: !!c.rear,
                reg: c.reg || 'MD',
            };
            this.cameras.push(item);
            const k = cellKey(Math.floor(item.lat / CELL), Math.floor(item.lon / CELL));
            if (!this.cells[k]) this.cells[k] = [];
            this.cells[k].push(item);
        }
    }

    /** Compute dynamic warning distance (meters) based on speed & setting. */
    warnDistance(speedKmh, setting) {
        if (setting && setting !== 'auto') {
            const n = Number(setting);
            if (isFinite(n) && n >= 150 && n <= 1500) return n;
        }
        const v = typeof speedKmh === 'number' && isFinite(speedKmh) ? speedKmh : 0;
        if (v >= 95) return 800;
        if (v >= 65) return 600;
        if (v >= 45) return 450;
        return 350;
    }

    /**
     * Evaluate current car pose against camera database.
     * fix = { lat, lon, headingDeg, speedKmh, gpsAgeMs }
     * opts = { warnDist, overspeedMargin, includeMobile, includeRedlight, onlyOverspeed, mdLimits, nowMs }
     */
    evaluate(fix, opts) {
        const o = opts || {};
        const now = typeof o.nowMs === 'number' ? o.nowMs : Date.now();
        if (!fix || typeof fix.lat !== 'number' || typeof fix.lon !== 'number') {
            this.activeId = null;
            this.activeMinDist = Infinity;
            return { active: null, nearby: [], sector: null, roadLimit: null, gpsStale: true };
        }
        const speed = typeof fix.speedKmh === 'number' && isFinite(fix.speedKmh) ? fix.speedKmh : 0;
        const maxAgeMs = speed > 3 ? GPS_STALE_MS : GPS_PARKED_STALE_MS;
        if (typeof fix.gpsAgeMs === 'number' && fix.gpsAgeMs > maxAgeMs) {
            this.activeId = null;
            this.activeMinDist = Infinity;
            return { active: null, nearby: [], sector: null, roadLimit: null, gpsStale: true };
        }
        let heading = typeof fix.headingDeg === 'number' && isFinite(fix.headingDeg) ? fix.headingDeg : null;

        // Derive heading from GPS motion if car heading is absent
        if (this.lastPos) {
            const moved = haversineM(this.lastPos.lat, this.lastPos.lon, fix.lat, fix.lon);
            if (moved >= 8) {
                this.derivedHeading = bearingDeg(this.lastPos.lat, this.lastPos.lon, fix.lat, fix.lon);
                this.lastPos = { lat: fix.lat, lon: fix.lon };
            }
        } else {
            this.lastPos = { lat: fix.lat, lon: fix.lon };
        }
        if (heading === null) heading = this.derivedHeading;

        // Smooth yaw-rate estimation (deg/s) for curved-road trajectory prediction
        if (heading !== null && speed >= 12) {
            if (this.lastHeading !== null && this.lastHeadingAt > 0) {
                const dtS = (now - this.lastHeadingAt) / 1000;
                if (dtS >= 0.15 && dtS <= 4.0) {
                    const instRate = signedAngleDelta(this.lastHeading, heading) / dtS;
                    const clamped = Math.max(-25, Math.min(25, instRate));
                    this.yawRateDegS = this.yawRateDegS * 0.65 + clamped * 0.35;
                } else if (dtS > 4.0) {
                    this.yawRateDegS = 0;
                }
            }
            this.lastHeading = heading;
            this.lastHeadingAt = now;
        } else if (speed < 8) {
            this.yawRateDegS = 0;
        }

        const maxDist = this.warnDistance(speed, o.warnDist);
        const includeMobile = o.includeMobile !== false;
        const includeRedlight = o.includeRedlight !== false;
        const margin = typeof o.overspeedMargin === 'number' && isFinite(o.overspeedMargin) ? o.overspeedMargin : 10;
        const onlyOverspeed = !!o.onlyOverspeed;
        const speedMs = Math.max(2.5, speed / 3.6);

        const cy = Math.floor(fix.lat / CELL);
        const cx = Math.floor(fix.lon / CELL);
        const candidates = [];
        const nearby = [];

        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const list = this.cells[cellKey(cy + dy, cx + dx)];
                if (!list) continue;
                for (let i = 0; i < list.length; i++) {
                    const c = list[i];
                    if (this.muted[c.id]) continue;
                    if (!includeMobile && c.fam === 'm') continue;
                    if (!includeRedlight && isRedlightKind(c.shortT)) continue;

                    const dist = haversineM(fix.lat, fix.lon, c.lat, c.lon);
                    if (dist <= 1800) {
                        nearby.push({ cam: c, dist: Math.round(dist) });
                    }
                    if (dist > maxDist) continue;

                    const brg = bearingDeg(fix.lat, fix.lon, c.lat, c.lon);
                    const isActiveCam = c.id === this.activeId;

                    if (heading !== null && speed >= 5) {
                        const relStraight = angleDiff(heading, brg);
                        // Curved road projection: expected chord bearing turns by 0.5 * yawRate * t_ahead
                        const tAhead = Math.min(3.0, dist / speedMs);
                        const curveShift = Math.max(-32, Math.min(32, this.yawRateDegS * tAhead * 0.5));
                        const projHeading = (heading + curveShift + 360) % 360;
                        const relCurve = angleDiff(projHeading, brg);
                        const rel = Math.min(relStraight, relCurve);

                        // Check rear-facing hold after passing camera
                        let rearHold = false;
                        if (isActiveCam && c.rear && dist <= 110 && relStraight >= 120) {
                            rearHold = true;
                        }
                        if (!rearHold) {
                            const maxCone = dist < 120 ? 52 : 38;
                            if (rel > maxCone) continue;
                            const crossTrack = dist * Math.sin(rel * DEG);
                            const maxLateral = dist < 120 ? 55 : 48;
                            if (crossTrack > maxLateral) continue;
                        }

                        // Match camera enforcement direction against either current or predicted curve exit heading
                        if (c.hdg !== null && (c.dt === 1 || c.dt === 2)) {
                            const exitHeading = (heading + curveShift * 1.6 + 360) % 360;
                            const dFwd = Math.min(angleDiff(heading, c.hdg), angleDiff(exitHeading, c.hdg));
                            const dRev = Math.min(angleDiff(heading, (c.hdg + 180) % 360), angleDiff(exitHeading, (c.hdg + 180) % 360));
                            if (c.dt === 1) {
                                const okDir = c.rear ? (dFwd <= 58 || dRev <= 58) : (dFwd <= 58);
                                if (!okDir) continue;
                            } else if (c.dt === 2) {
                                if (dFwd > 58 && dRev > 58) continue;
                            }
                        }
                    } else if (speed < 5 && dist > 200) {
                        continue;
                    }

                    const lim = c.lim;
                    const overBy = lim !== null ? Math.round(speed - lim) : 0;
                    const overspeed = lim !== null && speed >= lim + margin;
                    if (onlyOverspeed && !overspeed) continue;

                    // Priority score: closer wins; real fixed cameras clearly outrank mobile ambushes
                    const score = dist + (c.fam === 'm' ? 140 : 0) - (isActiveCam ? 40 : 0);
                    candidates.push({
                        cam: c,
                        dist: Math.round(dist),
                        maxDist: maxDist,
                        brg: Math.round(brg),
                        speed: Math.round(speed),
                        limit: lim,
                        overBy: overBy,
                        overspeed: overspeed,
                        severeOver: lim !== null && overBy >= 20,
                        rearHold: heading !== null && angleDiff(heading, brg) >= 120 && c.rear,
                        score: score,
                    });
                }
            }
        }

        nearby.sort((a, b) => a.dist - b.dist);
        candidates.sort((a, b) => a.score - b.score);

        let active = candidates.length ? candidates[0] : null;
        if (active) {
            if (active.cam.id === this.activeId) {
                if (!active.cam.rear && this.activeMinDist < 40 && active.dist > this.activeMinDist + 25) {
                    active = null;
                    this.activeId = null;
                    this.activeMinDist = Infinity;
                } else if (active.dist < this.activeMinDist) {
                    this.activeMinDist = active.dist;
                }
            } else {
                this.activeId = active.cam.id;
                this.activeMinDist = active.dist;
            }
        } else {
            this.activeId = null;
            this.activeMinDist = Infinity;
        }

        // Average-speed section calculator (0 KB overhead, O(1) arithmetic)
        if (this.sector) {
            const stepM = haversineM(this.sector.lastLat, this.sector.lastLon, fix.lat, fix.lon);
            if (stepM >= 2 && stepM < 500) {
                this.sector.distM += stepM;
                this.sector.lastLat = fix.lat;
                this.sector.lastLon = fix.lon;
            }
            const elapsedS = Math.max(1, (now - this.sector.startAt) / 1000);
            const avgKmh = this.sector.distM >= 50 ? Math.round((this.sector.distM / elapsedS) * 3.6) : Math.round(speed);
            this.sector.avgKmh = avgKmh;
            this.sector.overBy = this.sector.limit !== null ? avgKmh - this.sector.limit : 0;
            this.sector.overspeed = this.sector.limit !== null && avgKmh >= this.sector.limit + margin;
            this.sector.severeOver = this.sector.limit !== null && this.sector.overBy >= 20;

            const hitExit = active && active.cam.shortT === 'VITEZA MEDIE' && active.cam.id !== this.sector.startCamId && active.dist <= 45 && this.sector.distM >= 400;
            if (hitExit || this.sector.distM > 15000 || elapsedS > 900) {
                this.sector = null;
            }
        } else if (active && active.cam.shortT === 'VITEZA MEDIE' && active.dist <= 45 && speed >= 15) {
            this.sector = {
                startCamId: active.cam.id,
                startAt: now,
                limit: active.limit,
                distM: 0,
                lastLat: fix.lat,
                lastLon: fix.lon,
                avgKmh: Math.round(speed),
                overBy: 0,
                overspeed: false,
                severeOver: false,
            };
        }

        const mdMode = o.mdLimits;
        const allowMd = mdMode !== false && mdMode !== 'off' && (mdMode !== 'moving' || speed >= 5);
        const roadLimit = allowMd ? this.lookupMdLimit(fix.lat, fix.lon) : null;

        return { active: active, nearby: nearby.slice(0, 3), sector: this.sector, roadLimit: roadLimit, gpsStale: false };
    }
}

module.exports = { CameraDetector, haversineM, bearingDeg, angleDiff, signedAngleDelta, shortType, GPS_STALE_MS, GPS_PARKED_STALE_MS };
