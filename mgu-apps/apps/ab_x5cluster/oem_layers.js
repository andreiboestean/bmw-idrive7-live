'use strict';
/**
 * oem_layers.js - puts the replica dials (oem_dials.js) on cluster-render: plate z1, light and levels z2, needles and digits z3.
 * Needles live in a fixed layer and only the changed rectangle is sent, so place and picture can never get out of step.
 */
const O = require('./oem_dials');

const FRAME_MS = 60;      // needle animation
const SPEED_STALE_MS = 3000;
const POWER_STALE_MS = 1500;

function region(rayOf, from, to, len) {
    let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
    for (let v = from; v <= to; v++) {
        const b = O.needleBox(rayOf(v), len);
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    }
    // the eased needle also stops between whole values: 4 px to spare, inside the panel
    x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(1920, x1 + 4); y1 = Math.min(720, y1 + 4);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x: x, y: y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
const REGION = { speed: region(O.speedRay, 0, 260, O.NEEDLE.speed), power: union(region(O.powerRay, -100, 40, O.NEEDLE.power), region(O.rpmRay, 0, 100, O.NEEDLE.power)) };

/** Moving, but no speed for a while: the replica must not go on showing the last one. */
const speedFresh = (s, now) => s.speedAt > 0 && (!(s.speed >= 0.5) || now - s.speedAt < SPEED_STALE_MS);
/** The last power when it is recent, or resting at zero (the signal may only come on change). */
const powerNow = (s, now) => (typeof s.powerPct === 'number' && (Math.abs(s.powerPct) <= 2 || now - s.powerAt < POWER_STALE_MS) ? s.powerPct : null);

function createOemLayers(cr, Canvas) {
    const buf = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length);
    const needleCv = new Canvas(212, 212), podCv = new Canvas(O.POD_BOX.fuel.w, O.POD_BOX.fuel.h), glowCv = new Canvas(180, 150);
    const speedCv = new Canvas(O.SPEED_BOX.w, O.SPEED_BOX.h), readyCv = new Canvas(O.READY_BOX.w, O.READY_BOX.h);
    let refs = {}, last = {}, pos = {}, win = null;
    /** BMW's middle window, or null: the map fades out around it (with the next update). */
    function setWindow(w) { win = w; }

    function add(name, box, iw, ih, z, fps) {
        refs[name] = cr.image({ target: 'panel', klass: 'overlay', z: z, x: box.x, y: box.y, w: box.w, h: box.h, iw: iw, ih: ih, fps: fps, sampling: 'bilinear' });
        return !!refs[name];
    }
    function start(state) {
        refs = {}; last = {}; pos = {};
        const ok = add('plate', { x: 0, y: 0, w: 1920, h: 720 }, 1920, 720, 1, 5) &&
            add('glowL', O.GLOW_BOX.l, 180, 150, 2, 17) && add('glowR', O.GLOW_BOX.r, 180, 150, 2, 17) &&
            add('fuel', O.POD_BOX.fuel, O.POD_BOX.fuel.w, O.POD_BOX.fuel.h, 2, 2) && add('hv', O.POD_BOX.hv, O.POD_BOX.fuel.w, O.POD_BOX.fuel.h, 2, 2) &&
            add('speed', REGION.speed, REGION.speed.w, REGION.speed.h, 3, 17) && add('power', REGION.power, REGION.power.w, REGION.power.h, 3, 17) &&
            add('digits', O.SPEED_BOX, O.SPEED_BOX.w, O.SPEED_BOX.h, 3, 10) && add('ready', O.READY_BOX, O.READY_BOX.w, O.READY_BOX.h, 3, 5);
        if (ok) update(state, Date.now());
        else stop();
        return ok;
    }
    function stop() {
        Object.keys(refs).forEach((k) => { if (refs[k]) { try { cr.drop(refs[k]); } catch (e) { /* */ } } });
        refs = {}; last = {}; pos = {};
    }
    const owns = (ref) => !!ref && Object.keys(refs).some((k) => refs[k] === ref);

    /** Runs fn when the key of a layer changed. */
    function on(name, key, fn) { if (last[name] !== key) { last[name] = key; fn(); } }

    /** Eases towards the target, so the needle glides between two values from the car. */
    function ease(name, target) {
        if (target === null) { pos[name] = null; return null; }
        const p = pos[name];
        pos[name] = typeof p !== 'number' || Math.abs(target - p) < 0.15 ? target : p + (target - p) * 0.35;
        return pos[name];
    }
    function needle(name, value, rayOf, len, look) {
        const g = REGION[name];
        on(name, value === null ? 'none' : value.toFixed(1) + look, () => {
            let r = null;
            if (value === null) needleCv.clear([0, 0, 0, 0]);
            else { const ray = rayOf(value), b = O.needleBox(ray, len); O.drawNeedle(needleCv, ray, len, b, look); r = { x: b.x - g.x, y: b.y - g.y, w: 212, h: 212 }; }
            cr.replaceRect(refs[name], last[name + 'Rect'] || null, r, buf(needleCv.d));
            last[name + 'Rect'] = r;
        });
    }
    function update(state, now) {
        if (!refs.plate) return;
        const look = O.lookOf(state), r = O.rightPos(look === 'sport' ? state : { rpm: state.rpm, speed: state.speed, powerPct: powerNow(state, now) }, look, now);
        on('plate', look + (win ? win.y : ''), () => {
            cr.pixels(refs.plate, O.plateFor(look, win)); // ready-made pictures: about 40 ms to unpack, only when the look changes
            const b = O.speedBox(look), q = O.readyBox(look); cr.set(refs.digits, { x: b.x, y: b.y, w: b.w, h: b.h }); cr.set(refs.ready, { x: q.x, y: q.y, w: q.w, h: q.h });
        });
        on('dial', look === 'sport', () => { delete pos.power; }); // other scale: the needle starts at its new place
        const sv = O.speedPos(state, look), v = ease('speed', sv === null ? null : Math.max(0, Math.min(260, sv))), p = ease('power', r.v);
        needle('speed', v, O.speedRay, O.NEEDLE.speed, look);
        needle('power', p, r.ray, O.NEEDLE.power, look);
        on('glowL', (v === null ? 'none' : Math.round(v)) + look, () => { O.drawGlow(glowCv, v === null ? null : O.speedRay(v), false, look); cr.pixels(refs.glowL, buf(glowCv.d)); });
        on('glowR', (p === null ? 'none' : Math.round(p)) + look, () => { O.drawGlow(glowCv, p === null ? null : r.ray(p), true, look); cr.pixels(refs.glowR, buf(glowCv.d)); });
        on('digits', Math.round(state.speed || 0) + (look === 'sport' ? 's' : ''), () => { O.drawSpeed(speedCv, state.speed, look); cr.pixels(refs.digits, buf(speedCv.d)); });
        const rk = O.readyKey(state, look);
        on('ready', rk + (look === 'sport' ? 's' : ''), () => { O.drawReady(readyCv, rk, look); cr.pixels(refs.ready, buf(readyCv.d)); });
        const f = O.fuelU(state), h = O.socU(state);
        on('fuel', (f === null ? 'none' : f.toFixed(2)), () => { O.drawPod(podCv, f, false); cr.pixels(refs.fuel, buf(podCv.d)); });
        on('hv', (h === null ? 'none' : h.toFixed(2)), () => { O.drawPod(podCv, h, true); cr.pixels(refs.hv, buf(podCv.d)); });
    }
    return { start, stop, update, owns, setWindow };
}

module.exports = { createOemLayers, speedFresh, powerNow, REGION, FRAME_MS };
