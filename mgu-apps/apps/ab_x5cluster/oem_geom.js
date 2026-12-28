'use strict';
/**
 * oem_geom.js - geometry of the G05 45e dials in panel px (1920x720), measured on three photos of the genuine cluster
 * (rectified to the panel; they agree within about 10 px). Used by the car code and by tools/cluster-bake. Node.js v8 strict.
 * The right dial is the mirror image of the left one about x = AXIS.
 */
const AXIS = 959;
const mir = (p) => [2 * AXIS - p[0], p[1]];

// Outer line, from the camera round to the end of the scale at "0" and on along the bottom
const OUTER = [[698, 43], [600, 50], [500, 61], [420, 75], [343, 91], [290, 116], [230, 158], [170, 209], [125, 256], [96, 300],
    [82, 345], [92, 396], [118, 452], [155, 517], [193, 577], [222, 616], [252, 638], [290, 648], [340, 650], [376, 650]];
// Inner edge of the dark tick band (the bright blue line around the grey area)
const INNER = [[670, 96], [600, 103], [500, 114], [420, 129], [360, 145], [300, 178], [230, 230], [180, 283], [154, 332], [153, 368],
    [171, 415], [201, 472], [241, 542], [274, 582], [312, 601], [370, 605], [508, 605]];
const PIVOT = [453, 343]; // needles and major ticks point here (0 km/h needle, 140 tick and the level 60 agree)
const SPEED_AT = [[0, 376, 650], [20, 236, 627], [40, 141, 494], [60, 82, 345], [100, 180, 200], [140, 327, 98], [145, 343, 91], [260, 690, 44]];
// Right dial, share of the full power (the blue arc ends at 40, eBOOST is beyond 100: straight photo of the assisted view); mirrored coordinates
const POWER_AT = [[-100, 236, 627], [0, 80, 340], [20, 145, 236], [40, 225, 162], [60, 311, 103], [80, 420, 75], [100, 531, 57], [110, 690, 44]];
// Sport: rev counter in thousands, share 0..100 = 0..7500 1/min (photo of a G05 with the same engine, agrees within 4 px); mirrored coordinates
const RPM_MAX = 7500, RPM_RED = 6500;
const RPM_AT = [[0, 390, 650], [1000, 250, 604], [2000, 160, 484], [3000, 90, 346], [4000, 176, 214], [5000, 300, 118], [6000, 453, 74], [7000, 613, 55], [7500, 696, 44]];
const RPM_LABELS = [['0', 1520, 612], ['1', 1643, 584], ['2', 1717, 486], ['3', 1776, 362], ['4', 1713, 255], ['5', 1594, 167], ['6', 1457, 133], ['7', 1301, 117]];
const SPEED_LABELS = [['0', 382, 611], ['20', 278, 582], ['40', 197, 480], ['60', 150, 361], ['100', 238, 246], ['140', 357, 158]];
const SPEED_LABELS_HI = [['200', 516, 124], ['260', 686, 111]];
const POWER_LABELS = [['20', 1712, 272], ['40', 1633, 205]];
const POWER_LABELS_HI = [['60', 1567, 175], ['80', 1470, 150], ['100', 1371, 140]];

// Fuel tank (left); the battery on the right is its mirror image
const POD = [[205, 632], [160, 654], [112, 655], [85, 646], [60, 622], [35, 584], [12, 540], [8, 505], [22, 470], [42, 450], [108, 446]];
const POD_IN = [[205, 632], [170, 585], [135, 520], [108, 446]];

/** Catmull-Rom through the points, n steps per span. */
function smooth(pts, n) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
        for (let k = 0; k < n; k++) {
            const t = k / n, t2 = t * t, t3 = t2 * t, q = [0, 0];
            for (let j = 0; j < 2; j++) q[j] = 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
            out.push(q);
        }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
}

function lengths(line) {
    const s = [0];
    for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    return s;
}
function pointAt(line, len, s) {
    const v = Math.max(0, Math.min(len[len.length - 1], s));
    let i = 1;
    while (i < len.length - 1 && len[i] < v) i++;
    const f = (v - len[i - 1]) / ((len[i] - len[i - 1]) || 1), a = line[i - 1], b = line[i];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
function nearest(line, len, x, y) {
    let best = 1e9, at = 0;
    for (let i = 0; i < line.length; i++) { const d = Math.hypot(line[i][0] - x, line[i][1] - y); if (d < best) { best = d; at = len[i]; } }
    return at;
}

const OUT = smooth(OUTER, 10), OUT_LEN = lengths(OUT);
const speedS = SPEED_AT.map((a) => [a[0], nearest(OUT, OUT_LEN, a[1], a[2])]);
const powerS = POWER_AT.map((a) => [a[0], nearest(OUT, OUT_LEN, a[1], a[2])]);
const rpmS = RPM_AT.map((a) => [a[0] * 100 / RPM_MAX, nearest(OUT, OUT_LEN, a[1], a[2])]);
function onScale(tab, v) {
    const x = Math.max(tab[0][0], Math.min(tab[tab.length - 1][0], v));
    let i = 1;
    while (i < tab.length - 1 && tab[i][0] < x) i++;
    const a = tab[i - 1], b = tab[i];
    return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
}
/** Point of the outer line at a value, and the unit vector from it to the pivot. */
function ray(tab, v, right) {
    const p = pointAt(OUT, OUT_LEN, onScale(tab, v)), dx = PIVOT[0] - p[0], dy = PIVOT[1] - p[1], l = Math.hypot(dx, dy);
    return right ? { p: mir(p), d: [-dx / l, dy / l] } : { p: p, d: [dx / l, dy / l] };
}
const speedRay = (v) => ray(speedS, v, false);
const powerRay = (v) => ray(powerS, v, true);
const rpmRay = (u) => ray(rpmS, u, true); // u = 0..100

const POD_LINE = smooth(POD, 8), POD_LEN = lengths(POD_LINE);
// 0, 1/2 and 1 on the pod's outer line
const POD_S = [[0, nearest(POD_LINE, POD_LEN, 112, 655)], [0.5, nearest(POD_LINE, POD_LEN, 35, 584)], [1, nearest(POD_LINE, POD_LEN, 30, 458)]];
/** The level bar at u = 0..1 (left pod): outer end, inner end, unit vector. It is steeper when nearly empty, as on the photos. */
function podLevel(u) {
    const v = Math.max(0, Math.min(1, u)), a = pointAt(POD_LINE, POD_LEN, onScale(POD_S, v)), k = 0.27 - 0.2 * v, l = Math.hypot(1, k), d = [1 / l, -k / l], n = 104 - 22 * v;
    return { a: [a[0] + d[0] * 9, a[1] + d[1] * 9], b: [a[0] + d[0] * n, a[1] + d[1] * n], d: d };
}
/** Everything below the level (left pod); the picture of the fill has the shape of the pod itself. */
function podFill(u) {
    const v = Math.max(0, Math.min(1, u)), s1 = onScale(POD_S, v), out = [], L = podLevel(v), far = [L.a[0] + L.d[0] * 240, L.a[1] + L.d[1] * 240];
    for (let i = 0; i < POD_LINE.length; i++) if (POD_LEN[i] <= s1) out.push([POD_LINE[i][0] - (POD_LINE[i][0] < 100 ? 6 : 0), POD_LINE[i][1] + (POD_LINE[i][1] > 600 ? 6 : 0)]);
    out.push([L.a[0] - L.d[0] * 16, L.a[1] - L.d[1] * 16], far, [far[0], 700]);
    return out;
}

// Windows to the genuine cluster, whole panel px, none on a line of ours: the bottom strip; "km/h" with SET and the speed-limit
// sign, and the middle at the bottom (seat belts, messages); right corner (AUTO H, parking brake) x3; left corner x2 (the lane
// icon stands at 82-135, 157-222); the assistance icons above the speed line (cruise, steering wheel: no signal known, so BMW's own). The renderer takes 8.
const CUTOUTS = [
    { x: 0, y: 657, w: 1920, h: 63 }, { x: 410, y: 580, w: 806, h: 77 },
    { x: 1768, y: 0, w: 152, h: 213 }, { x: 1826, y: 213, w: 94, h: 60 }, { x: 1856, y: 273, w: 64, h: 150 },
    { x: 0, y: 0, w: 198, h: 165 }, { x: 0, y: 165, w: 138, h: 58 }, { x: 366, y: 262, w: 204, h: 78 },
];
/** The windows now. view 'bmw': the middle shows BMW's own picture (Assisted Driving View, whatever is chosen in BMW's menu), below a warning of ours. */
function cutoutsFor(look, view, alertOn) {
    const icons = look === 'sport' ? { x: 365, y: 452, w: 300, h: 62 } : CUTOUTS[7];
    if (view !== 'bmw') return CUTOUTS.slice(0, 7).concat([icons]);
    const top = alertOn ? 348 : 284;
    return [CUTOUTS[0], { x: 410, y: 580, w: 292, h: 77 }, CUTOUTS[2], CUTOUTS[3], CUTOUTS[4], { x: 0, y: 0, w: 138, h: 223 }, { x: 702, y: top, w: 514, h: 657 - top }, icons];
}

/** The middle window of a list from cutoutsFor, null when the map is shown there. */
const midOf = (cuts) => (cuts[6].x === 702 ? cuts[6] : null);

module.exports = { cutoutsFor, midOf, AXIS, mir, OUTER, INNER, PIVOT, SPEED_LABELS, SPEED_LABELS_HI, POWER_LABELS, POWER_LABELS_HI, RPM_LABELS, RPM_MAX, RPM_RED, POD, POD_IN,
    smooth, OUT, speedRay, powerRay, rpmRay, podLevel, podFill, CUTOUTS };
