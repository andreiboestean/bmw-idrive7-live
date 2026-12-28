'use strict';
/**
 * oem_dials.js - the replica of the G05 45e dials: the ready-made plate (oem_plate.js) and the parts that move.
 * Pure drawing, no I/O; the same code runs on the car, in the page preview and in tools/sim-web. Node.js v8 strict.
 */
const zlib = require('zlib');
const G = require('./oem_geom');
const PLATES = require('./oem_plate');

const FUEL_MAX_L = 69; // tank of the G05 45e
const PLATE_RPM = 300; // above it the engine runs: white dials, full scale
const POD_W = 210, POD_H = 240, POD_Y = 430;

/** Differences between rows -> RGBA. */
function unpack(key) {
    const d = zlib.inflateSync(Buffer.from(PLATES[key], 'base64'));
    if (key === 'mask' || key === 'digits' || key === 'ready' || key === 'edrive' || key === 'zero' || key === 'unit' || key === 'figures' || key === 'figuresSport') return d;
    const row = (key === 'electric' || key === 'hybrid' || key === 'engine' || key === 'sport' ? 1920 : POD_W) * 4;
    for (let i = row; i < d.length; i++) d[i] = (d[i] + d[i - row]) & 255;
    return d;
}
const plate = (look) => unpack(look === true ? 'engine' : (look || 'electric')); // 5.5 MB: not kept, the renderer has its own copy
const small = {};
const part = (k) => small[k] || (small[k] = unpack(k));

const engineOn = (s) => typeof s.rpm === 'number' && s.rpm >= PLATE_RPM;
/** Which picture: Sport has its own (rev counter); an unknown mode never gives Sport. ELECTRIC has short scales, the others on battery (also a mode whose name we do not know) the whole ones with eBOOST. */
const lookOf = (s) => { const m = s.driveMode || ''; return /^SPORT/.test(m) ? 'sport' : (engineOn(s) ? 'engine' : ((m ? !/^ELECTRIC/.test(m) : s.driveRaw !== undefined && s.driveRaw !== null) ? 'hybrid' : 'electric')); };
const figures = (look) => part(look === 'sport' ? 'figuresSport' : 'figures');
const RPM_STALE_MS = 3000;
/** Speed for needle and light. Sport hides both needles at rest (photo of the 45e). */
const speedPos = (s, look) => (look === 'sport' && !(s.speed >= 0.5) ? null : (s.speed || 0));
/** Needle of the right dial { v, ray }: revs in Sport, power otherwise. v = null: not known, or engine off in Sport. */
function rightPos(s, look, now) {
    if (look !== 'sport') return { v: powerPos(s), ray: G.powerRay };
    const known = s.rpm > 0 && s.rpmAt !== 0 && !(now && s.rpmAt && now - s.rpmAt > RPM_STALE_MS);
    return { v: known ? Math.max(0, Math.min(100, s.rpm * 100 / G.RPM_MAX)) : null, ray: G.rpmRay };
}

/** Needle position on the power scale: electric 0..100 % ends at 40, recuperation 0..100 % at the end of CHARGE. null = not known. */
function powerPos(s) {
    if (engineOn(s) && s.speed < 0.5) return 0; // standing with the engine running: at 0 (photo of Battery Control)
    if (engineOn(s) || typeof s.powerPct !== 'number' || !isFinite(s.powerPct)) return null;
    const v = Math.max(-100, Math.min(100, s.powerPct));
    return v >= 0 ? v * 0.4 : v;
}

const NEEDLE = { speed: 180, power: 126 };
const PAD = 14;
/** Box in panel px that holds the needle at this ray. */
function needleBox(ray, len) {
    const e = [ray.p[0] + ray.d[0] * len, ray.p[1] + ray.d[1] * len];
    const x = Math.floor(Math.min(ray.p[0], e[0])) - PAD, y = Math.floor(Math.min(ray.p[1], e[1])) - PAD;
    return { x: Math.max(0, Math.min(1920 - 212, x)), y: Math.max(0, Math.min(720 - 212, y)), w: 212, h: 212, e: e }; // always whole on the panel
}
/** White needle, a little wider at the free end, with a soft glow; the figures of the scale stay in front of it. cv is 212x212 and stands at box. */
function drawNeedle(cv, ray, len, box, look) {
    cv.clear([0, 0, 0, 0]);
    const ax = ray.p[0] - box.x, ay = ray.p[1] - box.y, bx = box.e[0] - box.x, by = box.e[1] - box.y;
    const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy, l = Math.sqrt(L2), d = cv.d, fig = figures(look), hot = look === 'sport';
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx)) - PAD), x1 = Math.min(cv.w - 1, Math.ceil(Math.max(ax, bx)) + PAD);
    const y0 = Math.max(0, Math.floor(Math.min(ay, by)) - PAD), y1 = Math.min(cv.h - 1, Math.ceil(Math.max(ay, by)) + PAD);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const at = ((x + 0.5 - ax) * vx + (y + 0.5 - ay) * vy) / L2, t = Math.max(0, Math.min(1, at));
        const q = Math.hypot(x + 0.5 - ax - vx * t, y + 0.5 - ay - vy * t), half = 2.7 + 1.4 * t;
        const over = Math.max(-at, at - 1) * l, core = Math.max(0, Math.min(1, half + 0.5 - q)) * Math.max(0, Math.min(1, 0.5 - over)), glow = q < half + 12 ? 0.34 * Math.pow(1 - Math.max(0, q - half) / 12, 2) : 0;
        const a = (core + glow * (1 - core)) * (1 - fig[(box.y + y) * 1920 + box.x + x] / 255);
        if (a <= 0) continue;
        const o = (y * cv.w + x) * 4, c = core / a;
        if (hot) { d[o] = 255; d[o + 1] = 70 + 48 * c; d[o + 2] = 25 + 42 * c; } else { d[o] = 190 + 65 * c; d[o + 1] = 222 + 33 * c; d[o + 2] = 245 + 10 * c; }
        d[o + 3] = a * 255;
    }
}

const SPEED_BOX = { x: 389, y: 361, w: 292, h: 92 };
const SPEED_BOX_SPORT = { x: 355, y: 326, w: 292, h: 92 }; // Sport: the speed stands on its line
const speedBox = (look) => (look === 'sport' ? SPEED_BOX_SPORT : SPEED_BOX);
const CELL = 64, STEP = 53, MID = 110;
/** Alpha picture (iw wide) -> white pixels of cv at dx. */
function stamp(cv, a, iw, sx, w, dx, col, dy) {
    const top = dy || 0, c = col || [255, 255, 255];
    for (let y = 0; y < Math.min(cv.h - top, a.length / iw); y++) for (let x = 0; x < w; x++) {
        const v = a[y * iw + sx + x], X = dx + x;
        if (!v || X < 0 || X >= cv.w) continue;
        const o = ((y + top) * cv.w + X) * 4;
        cv.d[o] = c[0]; cv.d[o + 1] = c[1]; cv.d[o + 2] = c[2]; cv.d[o + 3] = Math.max(cv.d[o + 3], v);
    }
}
/** Digital speed; null = two dashes. */
function drawSpeed(cv, v, look) {
    cv.clear([0, 0, 0, 0]);
    const s = v === null ? '--' : String(Math.max(0, Math.min(999, Math.round(v)))), a = part('digits');
    const x0 = Math.round(MID - (s.length - 1) * STEP / 2 - CELL / 2);
    for (let i = 0; i < s.length; i++) stamp(cv, a, CELL * 11, (s[i] === '-' ? 10 : Number(s[i])) * CELL, CELL, x0 + i * STEP);
    stamp(cv, part('unit'), 84, 0, 84, x0 + (s.length - 1) * STEP + CELL - 2, [196, 196, 200], look === 'sport' ? 52 : 0); // Sport: the unit on the line of the digits
}

const READY_BOX = { x: 1654, y: 308, w: 141, h: 92 };
const READY_BOX_SPORT = { x: 1481, y: 555, w: 141, h: 92 }; // Sport: between "x1000" and the 1, in the place of the 0
const readyBox = (look) => (look === 'sport' ? READY_BOX_SPORT : READY_BOX);
/** key from readyKey: 'ready', 'zero' (Sport), 'edrive' (lit) or ''. */
function drawReady(cv, key, look) {
    const sport = look === 'sport';
    cv.clear([0, 0, 0, 0]);
    if (key === 'ready') stamp(cv, part('ready'), 112, 0, 112, sport ? 14 : 25, null, sport ? 24 : 59);
    else if (key === 'zero') stamp(cv, part('zero'), 40, 0, 40, 19, null, 21);
    else if (key === 'edrive') stamp(cv, part('edrive'), 84, 0, 84, 4, [74, 178, 232], 4);
}
/** READY as on the photos: standing, engine off, able to drive off (gear in D/R, or in P when the car says it is ready). Gone as soon as it rolls. */
const readyOf = (s) => s.rpmAt !== 0 && !engineOn(s) && !(s.speed >= 0.5) && (s.gear === 'D' || s.gear === 'R' || (s.gear === 'P' && s.ready === true));
/** What stands there now: eDRIVE is lit while the car rolls on battery, READY only standing. */
const readyKey = (s, look) => (readyOf(s) ? 'ready' : (look === 'sport' ? 'zero' : (look !== 'engine' && s.speed >= 0.5 ? 'edrive' : '')));

function inside(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
}
/** Level of the tank (right = false) or of the high-voltage battery; u = 0..1, null = no data, empty pod. */
function drawPod(cv, u, right) {
    cv.clear([0, 0, 0, 0]);
    if (u !== null) {
        const src = part(right ? 'hv' : 'fuel'), poly = G.podFill(u), d = cv.d;
        for (let y = 0; y < POD_H; y++) for (let x = 0; x < POD_W; x++) {
            const o = (y * POD_W + x) * 4;
            if (!src[o + 3]) continue;
            let n = 0;
            for (let k = 0; k < 4; k++) if (inside(poly, x + (k & 1 ? 0.75 : 0.25), POD_Y + y + (k & 2 ? 0.75 : 0.25))) n++;
            if (!n) continue;
            const q = (y * POD_W + (right ? POD_W - 1 - x : x)) * 4;
            d[q] = src[o]; d[q + 1] = src[o + 1]; d[q + 2] = src[o + 2]; d[q + 3] = src[o + 3] * n / 4;
        }
        const L = G.podLevel(u), X = (p) => (right ? POD_W - p[0] : p[0]);
        cv.line(X(L.a), L.a[1] - POD_Y, X(L.b), L.b[1] - POD_Y, 6.5, '#f6f6f4');
    }
    blend(cv, part(right ? 'hvText' : 'fuelText'), POD_W, POD_H, { x: 0, y: 0, w: POD_W, h: POD_H });
}
const POD_BOX = { fuel: { x: 0, y: POD_Y, w: POD_W, h: POD_H }, hv: { x: 2 * G.AXIS - POD_W, y: POD_Y, w: POD_W, h: POD_H } };
const fuelU = (s) => (typeof s.fuel === 'number' && s.fuel >= 0 ? Math.min(1, s.fuel / FUEL_MAX_L) : null);
const socU = (s) => (typeof s.soc === 'number' && s.soc >= 0 ? Math.min(1, s.soc / 100) : null);

let band = null;
/** For the trail of light in Sport: distance outwards from the inner line (px, negative = inside it) and the angle round the pivot, per point of the 180x150 picture. */
function bandMap() {
    if (band) return band;
    const line = G.smooth(G.INNER, 4), dist = new Float32Array(180 * 150), ang = new Float32Array(180 * 150);
    for (let y = 0; y < 150; y++) for (let x = 0; x < 180; x++) {
        const X = x * 4 + 2, Y = y * 4 + 62; let b = 1e9, n = 0;
        for (let i = 0; i < line.length; i++) { const dx = line[i][0] - X, dy = line[i][1] - Y, q = dx * dx + dy * dy; if (q < b) { b = q; n = i; } }
        const out = Math.hypot(X - G.PIVOT[0], Y - G.PIVOT[1]) >= Math.hypot(line[n][0] - G.PIVOT[0], line[n][1] - G.PIVOT[1]);
        dist[y * 180 + x] = Math.sqrt(b) * (out ? 1 : -1); ang[y * 180 + x] = angle(X, Y);
    }
    band = { dist: dist, ang: ang };
    return band;
}
/** Grows from the start of the scale (bottom) to its end (top), left dial. */
function angle(x, y) { return (Math.atan2(y - G.PIVOT[1], x - G.PIVOT[0]) * 180 / Math.PI + 270) % 360; }

const GLOW_BOX = { l: { x: 0, y: 60, w: 720, h: 600 }, r: { x: 2 * G.AXIS - 720, y: 60, w: 720, h: 600 } };
/** Soft light on the grey area next to the needle: 180x150 picture shown four times larger. */
function drawGlow(cv, ray, right, look) {
    cv.clear([0, 0, 0, 0]);
    if (!ray) return;
    const m = part('mask'), fig = figures(look), d = cv.d, hot = look === 'sport', k = hot ? [240, 92, 40] : (look === 'electric' || look === 'hybrid' ? [70, 190, 235] : [215, 222, 235]);
    const B = hot ? bandMap() : null, from = hot ? angle(393, 640) : 0, upTo = hot ? angle(right ? 2 * G.AXIS - ray.p[0] : ray.p[0], ray.p[1]) : 0;
    const px = (right ? 2 * G.AXIS - ray.p[0] : ray.p[0]) + (right ? -ray.d[0] : ray.d[0]) * 120, py = ray.p[1] + ray.d[1] * 120;
    for (let y = 0; y < 150; y++) for (let x = 0; x < 180; x++) {
        const i = y * 180 + x, a = m[i];
        if (hot && B.dist[i] > 0 && B.dist[i] < 48) { // the band is lit from zero up to the needle, with a bright red line in it
            const D = B.dist[i], O4 = (y * 180 + (right ? 179 - x : x)) * 4, e = (D - 24) / 5.8, l = Math.exp(-e * e), at = (y * 4 + 62) * 1920 + (right ? GLOW_BOX.r.x + (179 - x) * 4 : x * 4) + 2;
            const f = Math.max(0, Math.min(1, (upTo - B.ang[i]) * 1.5)) * Math.max(0, Math.min(1, (B.ang[i] - from) * 1.5));
            // the colour also where nothing is lit: the stretched picture would get a dark edge otherwise
            d[O4] = 255; d[O4 + 1] = 78 - 14 * l; d[O4 + 2] = 34; d[O4 + 3] = f * Math.max(240 * l, 72 * Math.max(0, Math.min(1, (30 - D) / 14))) * (1 - fig[at] / 255);
            continue;
        }
        if (!a) continue;
        const q = Math.hypot(x * 4 + 2 - px, y * 4 + 62 - py) / 190;
        if (q >= 1) continue;
        const X = right ? 179 - x : x, o = (y * 180 + X) * 4, at = (y * 4 + 62) * 1920 + (right ? GLOW_BOX.r.x : 0) + X * 4 + 2;
        const f = (1 - q) * (1 - q) * (1 - fig[at] / 255); // the figures keep their own colour
        d[o] = k[0]; d[o + 1] = k[1]; d[o + 2] = k[2]; d[o + 3] = a * (hot ? 0.62 : 0.42) * f;
    }
}

/** Source-over of a layer picture; iw/ih are stretched to the box (preview and tests). */
function blend(cv, src, iw, ih, box) {
    const D = cv.d;
    for (let y = 0; y < box.h; y++) {
        const Y = box.y + y; if (Y < 0 || Y >= cv.h) continue;
        const fy = Math.max(0, Math.min(ih - 1, (y + 0.5) * ih / box.h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(ih - 1, y0 + 1), wy = fy - y0;
        for (let x = 0; x < box.w; x++) {
            const X = box.x + x; if (X < 0 || X >= cv.w) continue;
            const fx = Math.max(0, Math.min(iw - 1, (x + 0.5) * iw / box.w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(iw - 1, x0 + 1), wx = fx - x0;
            const a = (y0 * iw + x0) * 4, b = (y0 * iw + x1) * 4, c = (y1 * iw + x0) * 4, e = (y1 * iw + x1) * 4;
            const at = (n) => (src[a + n] * (1 - wx) + src[b + n] * wx) * (1 - wy) + (src[c + n] * (1 - wx) + src[e + n] * wx) * wy;
            const A = at(3) / 255; if (A <= 0) continue;
            const o = (Y * cv.w + X) * 4;
            for (let n = 0; n < 3; n++) D[o + n] = D[o + n] * (1 - A) + at(n) * A;
            D[o + 3] = Math.max(D[o + 3], A * 255);
        }
    }
}
const FADE = 170, FADE_UP = 30; // upwards short: the turn card (to y 254) is under the plate and must stay clear
/** The plate with the map fading to black all around BMW's middle window: a window itself cannot be see-through or soft-edged. */
function plateFor(look, win) {
    const src = plate(look); if (!win) return src;
    const d = Buffer.from(src), x1 = win.x + win.w, y1 = win.y + win.h;
    for (let y = Math.max(0, win.y - FADE_UP); y < Math.min(720, y1 + FADE); y++) for (let x = Math.max(0, win.x - FADE); x < Math.min(1920, x1 + FADE); x++) {
        const dx = Math.max(win.x - x, x - x1 + 1, 0), dy = y < win.y ? (win.y - y) / FADE_UP : Math.max(y - y1 + 1, 0) / FADE, k = 1 - Math.sqrt(dx * dx / (FADE * FADE) + dy * dy);
        if (k <= 0) continue;
        const f = k * k * (3 - 2 * k), o = (y * 1920 + x) * 4, a = d[o + 3] / 255, t = a + f * (1 - a); if (t <= 0) continue;
        d[o] = (d[o] * a + 5 * (t - a)) / t; d[o + 1] = (d[o + 1] * a + 7 * (t - a)) / t; d[o + 2] = (d[o + 2] * a + 11 * (t - a)) / t; d[o + 3] = Math.round(t * 255);
    }
    return d;
}

/** Everything at once over what is on cv already (page preview, tests). */
function compose(cv, Canvas, s, win) {
    const look = lookOf(s), sv = speedPos(s, look), sp = sv === null ? null : G.speedRay(sv), rb = readyBox(look), rp = rightPos(s, look), pr = rp.v === null ? null : rp.ray(rp.v), db = speedBox(look);
    blend(cv, plateFor(look, win), 1920, 720, { x: 0, y: 0, w: 1920, h: 720 });
    const put = (iw, ih, box, f) => { const c = new Canvas(iw, ih); f(c); blend(cv, c.d, iw, ih, box); };
    put(180, 150, GLOW_BOX.l, (c) => drawGlow(c, sp, false, look));
    put(180, 150, GLOW_BOX.r, (c) => drawGlow(c, pr, true, look));
    put(POD_W, POD_H, POD_BOX.fuel, (c) => drawPod(c, fuelU(s), false));
    put(POD_W, POD_H, POD_BOX.hv, (c) => drawPod(c, socU(s), true));
    let b; if (sp) { b = needleBox(sp, NEEDLE.speed); put(212, 212, b, (c) => drawNeedle(c, sp, NEEDLE.speed, b, look)); }
    if (pr) { b = needleBox(pr, NEEDLE.power); put(212, 212, b, (c) => drawNeedle(c, pr, NEEDLE.power, b, look)); }
    put(db.w, db.h, db, (c) => drawSpeed(c, typeof s.speed === 'number' ? s.speed : null, look));
    put(rb.w, rb.h, rb, (c) => drawReady(c, readyKey(s, look), look));
}

module.exports = { CUTOUTS: G.CUTOUTS, cutoutsFor: G.cutoutsFor, NEEDLE, SPEED_BOX, READY_BOX, POD_BOX, GLOW_BOX, FUEL_MAX_L, plate, plateFor, midOf: G.midOf, engineOn, lookOf, rightPos, speedPos, speedBox, readyBox, powerPos, readyOf, readyKey, fuelU, socU,
    speedRay: G.speedRay, powerRay: G.powerRay, rpmRay: G.rpmRay, needleBox, drawNeedle, drawSpeed, drawReady, drawPod, drawGlow, blend, compose };
