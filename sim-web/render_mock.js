'use strict';
/**
 * Stand-in for the head unit's cluster-render service (PROTOCOL.md) for tools/sim-web:
 * supports image layers, effect layers (curved mask tracking), host/unhost (map -> panel),
 * and rectangular cutouts so BOTH BMW Live and KombiCluster run unmodified over the UNIX socket.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');

const JSON_T = 0x4a;
const FRAME_T = 0x46;

function redirectSocket(mockPath) {
    const connect = net.connect;
    if (connect.__x5SimPatched) return;
    const patched = function (port, host, cb) {
        if (typeof port === 'string' && port.indexOf('cluster-render') >= 0) {
            return connect.call(net, mockPath, host, cb);
        }
        return connect.apply(net, arguments);
    };
    patched.__x5SimPatched = true;
    net.connect = patched;
    net.createConnection = patched;
}

function scaleInto(iw, ih, w, h, img) {
    if (iw === w && ih === h) return Buffer.from(img);
    const out = Buffer.alloc(w * h * 4); // bilinear, as the head unit samples these layers
    for (let y = 0; y < h; y++) {
        const fy = Math.max(0, Math.min(ih - 1, (y + 0.5) * ih / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(ih - 1, y0 + 1), wy = fy - y0;
        for (let x = 0; x < w; x++) {
            const fx = Math.max(0, Math.min(iw - 1, (x + 0.5) * iw / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(iw - 1, x0 + 1), wx = fx - x0;
            const a = (y0 * iw + x0) * 4, b = (y0 * iw + x1) * 4, c = (y1 * iw + x0) * 4, e = (y1 * iw + x1) * 4, di = (y * w + x) * 4;
            for (let n = 0; n < 4; n++) out[di + n] = (img[a + n] * (1 - wx) + img[b + n] * wx) * (1 - wy) + (img[c + n] * (1 - wx) + img[e + n] * wx) * wy;
        }
    }
    return out;
}

function installMockRenderer(opts) {
    const sockPath = path.join(opts.dir, 'render.sock');
    try { fs.unlinkSync(sockPath); } catch (e) { /* */ }
    redirectSocket(sockPath);

    const panelState = opts.panelState || { hosted: null, cutouts: new Map(), effects: new Map() };
    let nextId = 900000;

    function publish(conn, l) {
        if (!l.visible || !l.img) { opts.layers.delete(l.uid); opts.bump(l.target); return; }
        opts.layers.set(l.uid, {
            id: l.uid, appId: conn.app, target: l.target,
            x: l.x, y: l.y, w: l.w, h: l.h, z: l.z, visible: true,
            rgba: scaleInto(l.iw, l.ih, l.w, l.h, l.img),
        });
        opts.bump(l.target);
    }

    function handleFrame(conn, body) {
        if (body.length < 14) return;
        const l = conn.layers.get(body.readUInt32LE(0));
        if (!l) return;
        const nrect = body.readUInt16LE(12);
        const head = 14 + nrect * 8;
        if (body.length < head) return;
        const px = body.slice(head);
        if (!nrect) {
            if (px.length < l.iw * l.ih * 4) return;
            px.copy(l.img, 0, 0, l.iw * l.ih * 4);
        } else {
            let off = 0;
            for (let i = 0; i < nrect; i++) {
                const rx = body.readUInt16LE(14 + i * 8);
                const ry = body.readUInt16LE(16 + i * 8);
                const rw = body.readUInt16LE(18 + i * 8);
                const rh = body.readUInt16LE(20 + i * 8);
                for (let y = 0; y < rh; y++) {
                    const di = ((ry + y) * l.iw + rx) * 4;
                    if (di < 0 || di + rw * 4 > l.img.length || off + rw * 4 > px.length) return;
                    px.copy(l.img, di, off, off + rw * 4);
                    off += rw * 4;
                }
            }
        }
        publish(conn, l);
    }

    function handleJson(conn, msg) {
        if (msg.op === 'hello') {
            conn.app = String(msg.app || 'app');
            return {
                ev: 'hello', backend: 'id7',
                targets: 'map:1088x480,panel:1920x720,hud:800x480',
                host_layers: 1, host_layout: 1, host_card: 1, host_edge: 1, cutout: 1, render_state: 1,
            };
        }
        if (msg.op === 'layer' && msg.kind === 'image') {
            if (!(msg.iw > 0 && msg.ih > 0 && msg.w > 0 && msg.h > 0)) return null;
            conn.layers.set(msg.ref, {
                uid: nextId++, target: msg.target === 'panel' ? 'panel' : 'hud',
                iw: msg.iw, ih: msg.ih, x: msg.x || 0, y: msg.y || 0, w: msg.w, h: msg.h,
                z: msg.z || 1, visible: msg.visible !== 0,
                img: Buffer.alloc(msg.iw * msg.ih * 4),
            });
            return null;
        }
        if (msg.op === 'layer' && msg.kind === 'effect') {
            const uid = nextId++;
            conn.effects.set(msg.ref, uid);
            panelState.effects.set(uid, {
                app: conn.app,
                target: msg.target === 'panel' ? 'panel' : 'hud',
                bottomOem: typeof msg.fs === 'string' && msg.fs.indexOf('618.0') >= 0,
            });
            opts.bump('panel');
            return null;
        }
        if (msg.op === 'set') {
            const l = conn.layers.get(msg.ref);
            if (!l) return null;
            ['x', 'y', 'w', 'h', 'z'].forEach((k) => { if (typeof msg[k] === 'number') l[k] = msg[k]; });
            if (msg.visible !== undefined) l.visible = msg.visible !== 0;
            publish(conn, l);
            return null;
        }
        if (msg.op === 'drop') {
            const l = conn.layers.get(msg.ref);
            if (l) {
                conn.layers.delete(msg.ref);
                opts.layers.delete(l.uid);
                opts.bump(l.target);
            }
            const euid = conn.effects.get(msg.ref);
            if (euid) {
                conn.effects.delete(msg.ref);
                panelState.effects.delete(euid);
                opts.bump('panel');
            }
            return null;
        }
        if (msg.op === 'host' && msg.into === 'panel' && msg.target === 'map') {
            panelState.hosted = {
                app: conn.app,
                x: msg.x || 0, y: msg.y || 0, w: msg.w || 1920, h: msg.h || 720,
                layout: msg.layout || 'woc/panel',
                card_x: msg.card_x || 0, card_top: msg.card_top || 0, card_w: msg.card_w || 0,
            };
            opts.bump('panel');
            return { ev: 'hosting', target: 'map', state: 'live', reason: '-' };
        }
        if (msg.op === 'unhost' && msg.target === 'map') {
            if (panelState.hosted && panelState.hosted.app === conn.app) {
                panelState.hosted = null;
                opts.bump('panel');
            }
            return { ev: 'hosting', target: 'map', state: 'idle', reason: 'unhost' };
        }
        if (msg.op === 'cutout' && msg.target === 'panel' && Number.isInteger(msg.id)) {
            const key = conn.app + ':' + msg.id;
            if (msg.w > 0 && msg.h > 0) {
                panelState.cutouts.set(key, { x: msg.x, y: msg.y, w: msg.w, h: msg.h });
            } else {
                panelState.cutouts.delete(key);
            }
            opts.bump('panel');
            return null;
        }
        return null;
    }

    const server = net.createServer((sock) => {
        const conn = { app: 'app', layers: new Map(), effects: new Map() };
        let buf = Buffer.alloc(0);
        sock.on('data', (d) => {
            buf = buf.length ? Buffer.concat([buf, d]) : d;
            let off = 0;
            while (buf.length - off >= 5) {
                const len = buf.readUInt32LE(off);
                if (len < 1 || len > 16 * 1024 * 1024) { sock.destroy(); return; }
                if (buf.length - off < 4 + len) break;
                const type = buf[off + 4];
                const body = buf.slice(off + 5, off + 4 + len);
                off += 4 + len;
                if (type === JSON_T) {
                    let msg;
                    try { msg = JSON.parse(body.toString('utf8')); } catch (e) { continue; }
                    const rep = handleJson(conn, msg);
                    if (rep) {
                        const payload = Buffer.from(JSON.stringify(rep), 'utf8');
                        const m = Buffer.alloc(5 + payload.length);
                        m.writeUInt32LE(payload.length + 1, 0);
                        m[4] = JSON_T;
                        payload.copy(m, 5);
                        sock.write(m);
                    }
                } else if (type === FRAME_T) {
                    handleFrame(conn, body);
                }
            }
            buf = buf.slice(off);
        });
        sock.on('close', () => {
            for (const l of conn.layers.values()) opts.layers.delete(l.uid);
            for (const uid of conn.effects.values()) panelState.effects.delete(uid);
            if (panelState.hosted && panelState.hosted.app === conn.app) panelState.hosted = null;
            for (const k of Array.from(panelState.cutouts.keys())) {
                if (k.indexOf(conn.app + ':') === 0) panelState.cutouts.delete(k);
            }
            for (const t of ['hud', 'panel']) opts.bump(t);
            conn.layers.clear();
            conn.effects.clear();
        });
    });
    server.listen(sockPath);
    return { socketPath: sockPath, close: () => { try { server.close(); } catch (e) { /* */ } } };
}

module.exports = { installMockRenderer };
