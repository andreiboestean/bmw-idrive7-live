'use strict';
/*
 * Smoke test: boots BMW Live in the web simulator (background() + screen start() + a few
 * render ticks) and fails on any startup/render error. Unit tests never call start(),
 * which is how the 0.4.20 blank screen (ReferenceError in start()) shipped.
 * Usage: node tests/sim_smoke.js   (exit 0 = OK)
 */
const fs = require('fs');
const net = require('net');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const SERVER = fs.existsSync(path.join(__dirname, '..', '..', 'sim-web', 'server.js'))
    ? path.join(__dirname, '..', '..', 'sim-web', 'server.js')
    : path.join(__dirname, '..', 'tools', 'sim-web', 'server.js');
const BOOT_MS = 20000;
const SETTLE_MS = 4000;
const BAD = /ReferenceError|TypeError|SyntaxError|RangeError|Unhandled|uncaught|\bError:/i;

function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.once('error', reject);
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    });
}

function get(port) {
    return new Promise((resolve) => {
        http.get({ host: '127.0.0.1', port: port, path: '/' }, (res) => { res.resume(); resolve(res.statusCode); })
            .on('error', () => resolve(0));
    });
}

function post(port, p, body) {
    return new Promise((resolve) => {
        const data = JSON.stringify(body);
        const req = http.request({ host: '127.0.0.1', port: port, path: p, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } },
            (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
        req.on('error', () => resolve(0));
        req.end(data);
    });
}

async function main() {
    const port = await freePort();
    const child = spawn(process.execPath, ['--unhandled-rejections=strict', SERVER], {
        env: Object.assign({}, process.env, { SIM_PORT: String(port), SIM_APP: 'ab_x5live' }),
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let listening = false;
    let exited = null;
    child.stdout.on('data', (b) => { out += b; if (/listening on/.test(out)) listening = true; });
    child.stderr.on('data', (b) => { out += b; });
    child.on('exit', (code) => { exited = code; });

    const fail = (why) => {
        child.kill('SIGKILL');
        console.error('FAIL sim smoke: ' + why + '\n' + out.split('\n').slice(0, 40).join('\n'));
        process.exit(1);
    };

    const t0 = Date.now();
    while (!listening) {
        if (exited !== null) return fail('simulator exited (code ' + exited + ') before listening');
        if (BAD.test(out)) return fail('error during boot');
        if (Date.now() - t0 > BOOT_MS) return fail('no "listening" within ' + BOOT_MS + ' ms');
        await new Promise((r) => setTimeout(r, 200));
    }
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    if (exited !== null) return fail('simulator exited (code ' + exited + ') after boot');
    if (BAD.test(out)) return fail('error after boot');
    const code = await get(port);
    if (code !== 200) return fail('GET / returned ' + code);

    // 0.4.22: press every LIVE zone (media buttons, Music / Energy pager, hero, status, the 5 tiles) and every tab.
    // 0.4.19-0.4.21 threw ReferenceError (log) on every tap in the screen part: the kit moved focus, nothing ran.
    const SPLIT_UI = require(path.join(__dirname, '..', 'apps', 'ab_x5live', 'split_ui.js'));
    const L = SPLIT_UI.liveLayout({ w: 1600, extra: 0 });
    const zones = [].concat(L.controls || [], L.pager || [], L.zones || []);
    if (zones.length < 8) return fail('LIVE layout has only ' + zones.length + ' zones');
    const act = (body) => post(port, '/api/action', body);
    for (const z of zones) {
        await act({ action: 'tab', index: 0 });
        await act({ action: 'cidClick', x: z.x + z.w / 2, y: z.y + z.h / 2 });
        await act({ action: 'closeSheet' });
        await new Promise((r) => setTimeout(r, 120));
        if (exited !== null) return fail('simulator died after tapping LIVE "' + z.key + '"');
        if (BAD.test(out)) return fail('error after tapping LIVE "' + z.key + '"');
    }
    for (let i = 0; i < 4; i++) {
        await act({ action: 'tab', index: i });
        await act({ action: 'cidClick', x: 800, y: 400 });
        await act({ action: 'closeSheet' });
        await new Promise((r) => setTimeout(r, 150));
        if (exited !== null || BAD.test(out)) return fail('error on tab ' + i);
    }
    // Toggle touchpad switch in Settings -> Switches, then exercise the navigation hub (5 rows on 1600x720 sheet).
    await act({action:'BTN_SETTINGS'});
    const tap = (x,y) => act({action:'cidClick',x:x,y:y});
    await tap(1372,526);
    await tap(987,526);
    if (BAD.test(out)) return fail('error toggling touchpad setting');
    await tap(140,434);
    await tap(920,292);
    await tap(1120,410);
    await tap(1160,175);
    await tap(1150,290);
    const navigation = () => new Promise(resolve => {
        http.get({host:'127.0.0.1',port:port,path:'/api/versions'}, res => {
            let data = '';
            res.on('data', d => { data += d; });
            res.on('end', () => {
                try { resolve(JSON.parse(data).navigation || {}); } catch (e) { resolve({}); }
            });
        }).on('error', () => resolve({}));
    });
    const selected = await navigation();
    if (selected.navFull !== 'on' || selected.navSide !== 5 || selected.navTurn !== 'bottom')
        return fail('navigation preferences did not reach simulator');
    await tap(1420,175);
    await tap(1000,645);
    await tap(920,645);
    if ((await navigation()).navFull !== 'off' || BAD.test(out)) return fail('navigation reset');
    await act({action:'closeSheet'});
    child.kill('SIGTERM');
    console.log('PASS: sim smoke (BMW Live boots, renders, every LIVE zone and tab tapped, no errors)');
}

main().catch((e) => { console.error('FAIL sim smoke: ' + e.message); process.exit(1); });
