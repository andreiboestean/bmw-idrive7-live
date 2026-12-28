'use strict';
/**
 * cluster_client.js - Node.js v8 client for BMW MGU cluster-render (/dev/shm/cluster-render/render.sock).
 * Supports negotiated PROTOCOL.md capabilities: host_layers, host_layout, host_card, host_edge,
 * cutout, render_state, text, canvas, image, effect. Never replays host/cutout across reconnects.
 */
const net = require('net');
const EventEmitter = require('events');

const DEFAULT_PATH = '/dev/shm/cluster-render/render.sock';
const PROTO = 1;
const JSON_T = 0x4a;
const FRAME_T = 0x46;
const BACKOFF_MS = [250, 500, 1000, 2000];
const SET_KEYS = ['klass', 'z', 'x', 'y', 'w', 'h', 'visible', 'exclusive', 'prewarm', 'contend',
    'guide_hold', 'opacity', 'rotate', 'sx', 'sy', 'px', 'py',
    'blend', 'blend_src', 'blend_dst', 'blend_src_alpha', 'blend_dst_alpha', 'blend_op', 'blend_op_alpha', 'color_mask'];

function flag(v) { return v ? 1 : 0; }

function message(type, body) {
    const m = Buffer.alloc(5 + body.length);
    m.writeUInt32LE(body.length + 1, 0);
    m[4] = type;
    body.copy(m, 5);
    return m;
}

function jsonMessage(obj) {
    return message(JSON_T, Buffer.from(JSON.stringify(obj), 'utf8'));
}

function frameMessage(ref, id, rects, pixels) {
    const head = 14 + rects.length * 8;
    const body = Buffer.alloc(head + pixels.length);
    body.writeUInt32LE(ref >>> 0, 0);
    body.writeUInt32LE(id % 0x100000000, 4);
    body.writeUInt32LE(Math.floor(id / 0x100000000), 8);
    body.writeUInt16LE(rects.length, 12);
    for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        body.writeUInt16LE(r.x, 14 + i * 8);
        body.writeUInt16LE(r.y, 16 + i * 8);
        body.writeUInt16LE(r.w, 18 + i * 8);
        body.writeUInt16LE(r.h, 20 + i * 8);
    }
    pixels.copy(body, head);
    return message(FRAME_T, body);
}

class ClusterClient extends EventEmitter {
    constructor(app, sockPath) {
        super();
        this.app = app || 'ab_x5cluster';
        this.sockPath = sockPath || DEFAULT_PATH;
        this.sock = null;
        this.connected = false;
        this.ready = false;
        this.closed = false;
        this.timer = null;
        this.backoff = 0;
        this.layers = new Map();
        this.nextRef = 1;
        this.blocked = false;
        this.inbuf = Buffer.alloc(0);
        this.backend = '';
        this.targets = '';
        this.caps = {};
        this.targetStates = Object.create(null);
    }

    connect() {
        this.closed = false;
        this._open();
    }

    close() {
        this.closed = true;
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        if (this.sock) { try { this.sock.destroy(); } catch (e) { /* */ } }
        this.sock = null;
        this.connected = false;
        this.ready = false;
    }

    _open() {
        if (this.closed || this.sock) return;
        const s = net.connect(this.sockPath);
        this.sock = s;
        s.on('connect', () => {
            this.connected = true;
            this.blocked = false;
            this.inbuf = Buffer.alloc(0);
            this._send({ op: 'hello', app: this.app, proto: PROTO });
        });
        s.on('data', (d) => this._data(d));
        s.on('drain', () => { this.blocked = false; this._pump(); });
        s.on('error', () => { /* handled on close */ });
        s.on('close', () => {
            const wasReady = this.ready;
            this.sock = null;
            this.connected = false;
            this.ready = false;
            this.layers.clear();
            if (wasReady) this.emit('disconnected');
            if (this.closed) return;
            const ms = BACKOFF_MS[Math.min(this.backoff, BACKOFF_MS.length - 1)];
            this.backoff++;
            this.timer = setTimeout(() => { this.timer = null; this._open(); }, ms);
            if (this.timer.unref) this.timer.unref();
        });
    }

    _data(d) {
        this.inbuf = this.inbuf.length ? Buffer.concat([this.inbuf, d]) : d;
        let off = 0;
        while (this.inbuf.length - off >= 5) {
            const len = this.inbuf.readUInt32LE(off);
            if (len < 1 || len > 8 * 1024 * 1024) { if (this.sock) this.sock.destroy(); return; }
            if (this.inbuf.length - off < 4 + len) break;
            const type = this.inbuf[off + 4];
            const body = this.inbuf.slice(off + 5, off + 4 + len);
            off += 4 + len;
            if (type !== JSON_T) continue;
            let ev;
            try { ev = JSON.parse(body.toString('utf8')); } catch (e) { continue; }
            this._event(ev);
        }
        this.inbuf = this.inbuf.slice(off);
    }

    _event(ev) {
        if (ev.ev === 'hello') {
            this.backend = ev.backend || '';
            this.targets = ev.targets || '';
            this.caps = {
                host_layers: ev.host_layers === 1,
                host_layout: ev.host_layout === 1,
                host_card: ev.host_card === 1,
                host_edge: ev.host_edge === 1,
                host_hide: ev.host_hide === 1,
                cutout: ev.cutout === 1,
                render_state: ev.render_state === 1,
                text: ev.text === 1,
                canvas: ev.canvas === 1,
                shm_frames: ev.shm_frames === 1,
            };
            this.targetStates = Object.create(null);
            this.ready = true;
            this.backoff = 0;
            this.emit('ready', this.caps);
        } else if (ev.ev === 'hosting') {
            this.emit('hosting', ev.target, ev);
        } else if (ev.ev === 'layer') {
            this.emit('layer', ev.ref, ev.state, ev.reason);
        } else if (ev.ev === 'target') {
            this.targetStates[ev.target] = ev.state;
            this.emit('target', ev.target, ev.state, ev.holder, ev.reason);
        } else if (ev.ev === 'error') {
            this.emit('refused', ev.op, ev.ref, ev.reason);
        }
    }

    _send(obj) {
        if (!this.sock || !this.connected) return;
        if (!this.sock.write(jsonMessage(obj))) this.blocked = true;
    }

    _pump() {
        if (!this.sock || !this.ready || this.blocked) return;
        this.layers.forEach((l, ref) => {
            if (this.blocked || l.kind !== 'image' || !(l.whole || l.dirty) || !l.image) return;
            const q = l.whole ? null : l.dirty;
            let px = l.image;
            if (q) {
                px = Buffer.alloc(q.w * q.h * 4);
                for (let y = 0; y < q.h; y++) { const o = ((q.y + y) * l.iw + q.x) * 4; l.image.copy(px, y * q.w * 4, o, o + q.w * 4); }
            }
            l.whole = false;
            l.dirty = null;
            if (!this.sock.write(frameMessage(ref, 0, q ? [q] : [], px))) this.blocked = true;
        });
    }

    hasPanel() {
        return !!(this.ready && this.backend === 'id7' && String(this.targets || '').indexOf('panel:1920x720') >= 0);
    }

    supportsHosting() {
        return !!(this.hasPanel() && this.caps.host_layers && String(this.targets || '').indexOf('map:1088x480') >= 0);
    }

    image(opts) {
        if (!this.ready || !opts || !opts.target) return 0;
        const iw = opts.iw || opts.w, ih = opts.ih || opts.h;
        if (!(iw > 0 && ih > 0 && iw * ih * 4 <= 1920 * 720 * 4)) return 0;
        const ref = this.nextRef++;
        const m = { op: 'layer', ref: ref, target: opts.target, kind: 'image', iw: iw, ih: ih };
        for (let i = 0; i < SET_KEYS.length; i++) {
            const k = SET_KEYS[i];
            if (opts[k] !== undefined) m[k] = (k === 'visible' || k === 'exclusive' || k === 'prewarm' || k === 'contend') ? flag(opts[k]) : opts[k];
        }
        if (opts.fps !== undefined) m.fps = opts.fps;
        if (opts.sampling !== undefined) m.sampling = opts.sampling;
        this.layers.set(ref, { kind: 'image', iw: iw, ih: ih, image: Buffer.alloc(iw * ih * 4), whole: false });
        this._send(m);
        return ref;
    }

    effect(opts) {
        if (!this.ready || !opts || !opts.target || !opts.fs) return 0;
        const ref = this.nextRef++;
        const m = { op: 'layer', ref: ref, target: opts.target, kind: 'effect', fs: opts.fs };
        for (let i = 0; i < SET_KEYS.length; i++) {
            const k = SET_KEYS[i];
            if (opts[k] !== undefined) m[k] = (k === 'visible' || k === 'exclusive' || k === 'prewarm' || k === 'contend') ? flag(opts[k]) : opts[k];
        }
        if (opts.time) m.time = 1;
        this.layers.set(ref, { kind: 'effect' });
        this._send(m);
        return ref;
    }

    pixels(ref, rgbaBuf) {
        const l = this.layers.get(ref);
        if (!l || l.kind !== 'image' || !rgbaBuf || rgbaBuf.length !== l.image.length) return false;
        rgbaBuf.copy(l.image);
        l.whole = true;
        this._pump();
        return true;
    }

    /** Clears rect a, puts the picture px at rect b (either may be null) and sends only the rectangle around both. */
    replaceRect(ref, a, b, px) {
        const l = this.layers.get(ref);
        if (!l || l.kind !== 'image') return false;
        const bad = (q) => q && !(q.x >= 0 && q.y >= 0 && q.w > 0 && q.h > 0 && q.x + q.w <= l.iw && q.y + q.h <= l.ih);
        if (bad(a) || bad(b) || (b && px.length !== b.w * b.h * 4)) return false;
        if (a) for (let y = 0; y < a.h; y++) { const o = ((a.y + y) * l.iw + a.x) * 4; l.image.fill(0, o, o + a.w * 4); }
        if (b) for (let y = 0; y < b.h; y++) px.copy(l.image, ((b.y + y) * l.iw + b.x) * 4, y * b.w * 4, (y + 1) * b.w * 4);
        if (!l.sent) { l.sent = true; l.whole = true; } // the first picture of a layer is a whole one
        [a, b].forEach((q) => {
            if (!q) return;
            const d = l.dirty;
            if (!d) { l.dirty = { x: q.x, y: q.y, w: q.w, h: q.h }; return; }
            const x = Math.min(d.x, q.x), y = Math.min(d.y, q.y);
            l.dirty = { x: x, y: y, w: Math.max(d.x + d.w, q.x + q.w) - x, h: Math.max(d.y + d.h, q.y + q.h) - y };
        });
        this._pump();
        return true;
    }

    set(ref, opts) {
        if (!this.ready || !ref || !opts) return false;
        const m = { op: 'set', ref: ref };
        let any = false;
        for (let i = 0; i < SET_KEYS.length; i++) {
            const k = SET_KEYS[i];
            if (opts[k] !== undefined) { m[k] = opts[k]; any = true; }
        }
        if (!any) return false;
        this._send(m);
        return true;
    }

    drop(ref) {
        if (!ref || !this.layers.has(ref)) return;
        this.layers.delete(ref);
        this._send({ op: 'drop', ref: ref });
    }

    host(into, opts) {
        if (!this.supportsHosting() || into !== 'panel' || !opts || opts.target !== 'map') return false;
        const x = Math.round(opts.x || 0), y = Math.round(opts.y || 0);
        const w = Math.round(opts.w || 1920), h = Math.round(opts.h || 720);
        if (x < 0 || y < 0 || w < 64 || h < 32 || x + w > 1920 || y + h > 720) return false;
        const m = { op: 'host', into: 'panel', target: 'map', x: x, y: y, w: w, h: h };
        if (this.caps.host_layout && opts.layout) m.layout = opts.layout;
        if (this.caps.host_card && opts.card_w > 0) {
            m.card_x = Math.round(opts.card_x);
            m.card_top = Math.round(opts.card_top);
            m.card_w = Math.round(opts.card_w);
            if (opts.card_bottom > 0) m.card_bottom = Math.round(opts.card_bottom);
        }
        if (this.caps.host_edge && (opts.edge_top > 0 || opts.edge_bottom > 0)) {
            if (opts.edge_top > 0) m.edge_top = Math.round(opts.edge_top);
            if (opts.edge_bottom > 0) m.edge_bottom = Math.round(opts.edge_bottom);
            if (opts.edge_blur > 0) m.edge_blur = Math.round(opts.edge_blur);
            if (opts.edge_dim > 0) m.edge_dim = Math.round(opts.edge_dim);
            if (opts.edge_fade > 0) m.edge_fade = Math.round(opts.edge_fade);
        }
        this._send(m);
        return true;
    }

    unhost(target) {
        if (!this.ready || target !== 'map') return false;
        this._send({ op: 'unhost', into: 'panel', target: 'map' });
        return true;
    }

    cutout(target, rect, id) {
        if (!this.ready || !this.caps.cutout || target !== 'panel' || !Number.isInteger(id) || id < 0 || id >= 8) return false;
        const m = { op: 'cutout', target: 'panel', id: id };
        if (rect !== null) {
            if (!rect || ![rect.x, rect.y, rect.w, rect.h].every(Number.isInteger) ||
                rect.x < 0 || rect.y < 0 || rect.w <= 0 || rect.h <= 0 ||
                rect.x + rect.w > 1920 || rect.y + rect.h > 720) return false;
            m.x = rect.x; m.y = rect.y; m.w = rect.w; m.h = rect.h;
        }
        this._send(m);
        return true;
    }
}

module.exports = { ClusterClient, DEFAULT_PATH };
