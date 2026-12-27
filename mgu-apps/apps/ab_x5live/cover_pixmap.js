'use strict';
/**
 * cover_pixmap.js - the album cover as a real picture on the car's renderer (BMW Live 0.4.22).
 *
 * mgu-render (the Store's renderer, native dialect mgu-render/1, pixmaps since 0.6.23) takes pixmaps: X_PIXMAP
 * defines one (id, w, h, format, filter), X_PIXELS writes its pixels, and OP_IMAGE (x y w h r id) draws it over a
 * rect with rounded corners. The kit's RenderClient only speaks the older part of that dialect, so this module
 * writes the two messages on the kit's own connection (display.gpu) and the op into the page's recording.
 * The pixmap is the cover cropped to the card's shape (aspect fill), up to 480 px, drawn with a linear filter.
 * It is sent once per cover, and again after the renderer reconnects (it keeps nothing across a connection).
 * A renderer without pixmaps ignores X_PIXMAP / X_PIXELS and draws nothing for the op.
 * Elsewhere (the simulator, the software path) draw() returns false and the card falls back to the mosaic.
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
const X_PIXMAP = 0x4d520003, X_PIXELS = 0x4d520004, X_READY = 0x4d520101;   // X_READY payload: version, modes, caps
const PIX_RGBA_OPAQUE = 2, FILTER_LINEAR = 1, OP_IMAGE = 18;
const CAP_PIXMAP = 8;
const PIXMAP_ID = 0x0c0e1;      // one per app connection (ids are per client)
const MAX_SIDE = 480;

function msg(type, payload) {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(type, 0); h.writeUInt32LE(payload.length, 4);
    return Buffer.concat([h, payload]);
}
function u32(arr) { const b = Buffer.alloc(arr.length * 4); arr.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; }

/** src (RGBA w x h) cropped to aspect aw:ah (centred) and box-scaled to at most MAX_SIDE: { w, h, d }. */
function cropFill(src, aw, ah) {
    let cw = src.w, ch = Math.round(src.w * ah / aw);
    if (ch > src.h) { ch = src.h; cw = Math.round(src.h * aw / ah); }
    const ox = Math.floor((src.w - cw) / 2), oy = Math.floor((src.h - ch) / 2);
    const k = Math.max(1, Math.max(cw, ch) / MAX_SIDE);
    const w = Math.max(1, Math.round(cw / k)), h = Math.max(1, Math.round(ch / k));
    const d = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
        const y0 = oy + Math.floor(y * ch / h), y1 = Math.max(y0 + 1, oy + Math.floor((y + 1) * ch / h));
        for (let x = 0; x < w; x++) {
            const x0 = ox + Math.floor(x * cw / w), x1 = Math.max(x0 + 1, ox + Math.floor((x + 1) * cw / w));
            let R = 0, G = 0, B = 0, n = 0;
            for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const o = (yy * src.w + xx) * 4; R += src.d[o]; G += src.d[o + 1]; B += src.d[o + 2]; n++; }
            const q = (y * w + x) * 4;
            d[q] = Math.round(R / n); d[q + 1] = Math.round(G / n); d[q + 2] = Math.round(B / n); d[q + 3] = 255;
        }
    }
    return { w: w, h: h, d: d };
}

/**
 * createCoverPixmap({ gpu() -> the kit's RenderClient or null, log }) ->
 *   { draw(rec, cover, x, y, w, h, r) -> true when the picture is drawn by the renderer, supported() }
 */
function createCoverPixmap(o) {
    const log = o.log || { info: () => {} };
    let gpu = null, sent = null, caps = null, logged = false;

    /** Watch a new connection: its READY tells the renderer's caps; every READY means the pixmap is gone. */
    function adopt(g) {
        gpu = g; sent = null; caps = null;
        if (!g || g.__x5pix) return;
        g.__x5pix = true;
        if (typeof g._data === 'function') {
            const orig = g._data;
            g._data = function (d) {
                try {
                    const b = this.inbuf && this.inbuf.length ? Buffer.concat([this.inbuf, d]) : d;
                    if (b.length >= 20 && b.readUInt32LE(0) === X_READY) { caps = b.readUInt32LE(16); sent = null; }
                } catch (e) { /* only a peek */ }
                return orig.call(this, d);
            };
        }
        if (typeof g.on === 'function') g.on('ready', () => { sent = null; });
    }

    function supported() {
        return !!(gpu && gpu.native && gpu.ready && typeof gpu._write === 'function' && (caps === null || (caps & CAP_PIXMAP)));
    }

    function send(cover, w, h) {
        const pm = cropFill(cover.hi || cover, w, h);
        gpu._write(msg(X_PIXMAP, u32([PIXMAP_ID, pm.w, pm.h, PIX_RGBA_OPAQUE, FILTER_LINEAR])));
        gpu._write(msg(X_PIXELS, Buffer.concat([u32([PIXMAP_ID, 1, 0, 0, pm.w, pm.h]), pm.d])));
        if (!logged) { logged = true; log.info('x5live cover pixmap ' + pm.w + 'x' + pm.h + ' (caps ' + (caps === null ? '?' : caps) + ')'); }
        return pm;
    }

    function draw(rec, cover, x, y, w, h, r) {
        const g = typeof o.gpu === 'function' ? o.gpu() : null;
        if (g !== gpu) adopt(g);
        if (!cover || !rec || typeof rec._grow !== 'function' || !rec.u || !rec.f || !supported()) return false;
        const key = cover.key + '@' + Math.round(w) + 'x' + Math.round(h);
        try {
            if (sent !== key) { send(cover, w, h); sent = key; }
        } catch (e) { log.info('x5live cover pixmap err: ' + (e && e.message)); return false; }
        // OP_IMAGE, native form: x y w h r (floats) id (u32)
        rec._grow(7);
        const i = rec.n;
        rec.u[i] = OP_IMAGE; rec.f[i + 1] = x; rec.f[i + 2] = y; rec.f[i + 3] = w; rec.f[i + 4] = h; rec.f[i + 5] = r || 0; rec.u[i + 6] = PIXMAP_ID;
        rec.n += 7;
        return true;
    }

    return { draw: draw, supported: supported };
}

module.exports = { createCoverPixmap, cropFill, PIXMAP_ID };
