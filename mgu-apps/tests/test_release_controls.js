'use strict';
const assert = require('assert');
const Module = require('module');
const path = require('path');
const KIT_RT = process.env.KIT_RT || path.join(process.env.IDRIVE7_APPS_DIR || path.resolve(__dirname, '..', '..', '..', 'idrive7-apps'), 'kit', 'runtime');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (req, parent, main, opts) {
    return origResolve.call(this, req.indexOf('./kit/') === 0 ? path.join(KIT_RT, req.slice(6)) : req, parent, main, opts);
};
const hub = require('../apps/ab_x5live/settings_sheet');
const kombiTest = require('../apps/ab_x5live/kombi_test');
const ClusterRender = require('../apps/ab_x5live/cluster_render_client').ClusterRender;
const upload = require('../apps/ab_x5live/log_policy');
const spec = require('../apps/ab_x5live/app.json');
const Recorder = require(path.join(KIT_RT, 'record')).Recorder;
Module._resolveFilename = origResolve;

const values = {};
const settings = {get:k=>values[k],set:(k,v)=>{values[k]=v;}};
const car = {previewPark:true,speed:0,previewSpeedAt:1000};
assert(kombiTest.parked(car,1000));
assert(kombiTest.parked(car,121000), 'stationary 0 km/h stays parked after 120 s');
assert(kombiTest.parked({speed:0,previewSpeedAt:1000},60000), 'cold boot in P before gear lever moved');
assert(!kombiTest.parked({previewPark:false,speed:0,previewSpeedAt:1000},1500), 'stopped in D at traffic light');
for (const patch of [{speed:1},{speed:null},{previewPark:false},{demo:true},{previewSpeedAt:0},{previewSpeedAt:2000}])
    assert(!kombiTest.parked(Object.assign({},car,patch),1000));
assert.strictEqual(kombiTest.why(car,1000),'');
assert(kombiTest.parked({previewPark:true,speed:0.015625,previewSpeedAt:1000},1500), 'residual last speed sample in P');
assert.strictEqual(kombiTest.why({previewPark:false,speed:0,previewSpeedAt:1000},1500),'gear');
assert.strictEqual(kombiTest.why({previewPark:true,speed:12.34,previewSpeedAt:1000},1500),'speed=12.3');
assert.strictEqual(kombiTest.why({previewPark:true,speed:0,previewSpeedAt:0},1500),'nospeed');
assert.strictEqual(kombiTest.why(Object.assign({},car,{demo:true}),1000),'demo');

// Direct KOMBI test controller: map, camera, turn, all + refusal + auto-teardown
function makeMockCr() {
    const cr = new ClusterRender('kombi_test_unit');
    cr.sent = [];
    cr.frames = [];
    cr.sock = { write: (buf) => { cr.frames.push(buf); return true; } };
    cr.connected = true;
    cr._send = msg => cr.sent.push(msg);
    cr._event({ ev:'hello', backend:'id7', targets:'map:1088x480,panel:1920x720,hud:800x480',
        host_layers:1, host_layout:1, cutout:1 });
    return cr;
}

{
    const cr = makeMockCr();
    const carLive = { previewPark: true, speed: 0, previewSpeedAt: 1000 };
    const logs = [];
    let power = true, kombi = true, camUntil = 0, camStops = 0;
    const kt = kombiTest.create({
        getCr: () => cr, getCar: () => carLive, settings,
        powerOn: () => power, kombiOn: () => kombi,
        log: { info: m => logs.push(m), warn: m => logs.push('W:' + m) },
        onCameraStart: u => { camUntil = u; },
        onCameraStop: () => { camUntil = 0; camStops++; },
    });

    // 1. Map test: 8 cutouts + host, then clean unhost + 8 null cutouts on timeout
    assert.strictEqual(kt.start('map', 2000).ok, true);
    assert.strictEqual(cr.sent.filter(m => m.op === 'cutout' && m.w > 0).length, 8);
    assert.strictEqual(cr.sent.filter(m => m.op === 'host' && m.target === 'map').length, 1);
    assert(kt.status(2000) && kt.status(2000).kind === 'map');
    assert.strictEqual(kt.tick(17001), false);
    assert.strictEqual(kt.status(17001), null);
    assert.strictEqual(cr.sent.filter(m => m.op === 'unhost' && m.target === 'map').length, 1);
    assert.strictEqual(cr.sent.filter(m => m.op === 'cutout' && m.w === undefined).length, 8);
    assert(logs.some(l => l.indexOf('x5map test start kind=map host=1 cutouts=8') === 0));
    assert(logs.some(l => l.indexOf('x5map test stop kind=map reason=timeout') === 0));

    // 1b. Full map test (0.4.30): host on the whole panel, zero cutouts, unhost on gear leaving P
    cr.sent.length = 0;
    assert.strictEqual(kt.start('full', 18000).ok, true);
    assert.strictEqual(cr.sent.filter(m => m.op === 'cutout').length, 0, 'full map sends no cutouts');
    assert.strictEqual(cr.sent.filter(m => m.op === 'host' && m.target === 'map').length, 1);
    assert(logs.some(l => l.indexOf('x5map test start kind=full host=1 cutouts=0') === 0));
    carLive.previewPark = false;
    kt.tick(19000);
    assert.strictEqual(kt.status(19000), null, 'full map stops when leaving P');
    assert.strictEqual(cr.sent.filter(m => m.op === 'unhost' && m.target === 'map').length, 1);
    assert.strictEqual(cr.sent.filter(m => m.op === 'cutout').length, 0, 'no cutout cleanup needed');
    carLive.previewPark = true;

    // 1c. Fullscreen (0.4.32): needs the phone map; windows, contour, host; nothing left behind
    cr.sent.length = 0;
    const target = state => cr._event({ ev:'target', target:'map', state:state, holder:'x' });
    assert.strictEqual(kt.start('blend', 19000).reason, 'nomap', 'unknown map state');
    target('shown'); target('idle');
    assert.strictEqual(kt.start('blend', 19000).reason, 'nomap', 'a covered cluster without a map');
    assert.strictEqual(cr.sent.length, 0);
    target('shown');
    values.navEta = 'off';
    assert.strictEqual(kt.start('blend', 19000).ok, true);
    const wins = kombiTest.BLEND_WINDOWS;
    assert.deepStrictEqual(cr.sent.slice(0, wins.length), wins.map((r, id) => Object.assign({ op:'cutout', target:'panel', id:id }, r)));
    const contour = cr.sent[wins.length];
    assert(contour.op === 'layer' && contour.kind === 'effect' && contour.z < 5, 'under alerts and cards');
    assert(Object.keys(contour).every(key => key.indexOf('blend') < 0), 'erasing would remove the genuine dials');
    assert.deepStrictEqual(cr.sent[wins.length + 1], { op:'host', into:'panel', target:'map', layout:'woc/panel', x:523, y:0, w:1224, h:540 });
    const cards = cr.sent.filter(m => m.op === 'layer' && m.kind === 'image');
    assert.strictEqual(cards.length, 2);
    const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    wins.forEach((r, id) => wins.slice(0, id).concat(cards).forEach(o => assert(apart(r, o), 'window ' + id + ' overlaps')));
    // Genuine content measured on the photos: whole inside the windows
    const inside = (x, y) => wins.some(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    [[330,122,398,162],[214,211,281,235],[130,321,180,345],[175,437,225,461],[253,535,303,559],[364,335,692,454],
        [1600,186,1660,217],[1690,258,1738,282],[1662,321,1777,362],[1688,378,1780,402]].forEach(b => {
        for (let x = b[0]; x <= b[2]; x += 2) for (let y = b[1]; y <= b[3]; y++) assert(inside(x, y), 'dial covered at ' + x + ',' + y);
    });
    // The position arrow (413-460 of 480 map lines, middle column) clears every window
    const host = cr.sent[wins.length + 1];
    const arrowX = host.x + host.w / 2, arrowY = l => host.y + host.h * l / 480;
    assert(apart({ x:arrowX - 40, y:arrowY(413), w:80, h:arrowY(460) - arrowY(413) }, { x:0, y:525, w:1920, h:195 }));
    assert(wins.every(r => apart({ x:arrowX - 40, y:arrowY(413), w:80, h:arrowY(460) - arrowY(413) }, r)), 'arrow cut');
    const made = cr.sent.filter(m => m.op === 'layer').map(m => m.ref);
    made.forEach(ref => assert(kt.ownsLayer(ref)));
    // Hosting turns the map target idle: a restart still works, and the state after stop is checked again
    target('idle');
    assert.strictEqual(kt.canStart('blend', 19100), '');
    cr.sent.length = 0;
    carLive.speed = 3;
    assert.strictEqual(kt.tick(19500), false, 'stops when the car moves');
    carLive.speed = 0;
    assert.strictEqual(cr.sent[0].op, 'unhost');
    assert.deepStrictEqual(cr.sent.filter(m => m.op === 'drop').map(m => m.ref).sort(), made.sort());
    assert.deepStrictEqual(cr.sent.slice(-8).map(m => [m.op, m.id, m.w]), [0,1,2,3,4,5,6,7].map(id => ['cutout', id, undefined]), 'windows close last');
    assert.strictEqual(cr.layers.size, 0);
    assert.strictEqual(kt.canStart('blend', 19550), 'nomap');
    // The service refusing the contour ends the test, another layer's refusal does not
    target('acquiring');
    assert.strictEqual(kt.start('blend', 19600).ok, true);
    const ref2 = cr.sent.filter(m => m.kind === 'effect').pop().ref;
    kt.onRefused('layer', ref2 + 100);
    assert(kt.status(19600));
    kt.onRefused('layer', ref2);
    assert.strictEqual(kt.status(19600), null);
    assert(logs.some(l => l.indexOf('x5map test stop kind=blend reason=contour') === 0));
    // A window the client rejects: nothing stays on the cluster
    const realCutout = cr.cutout;
    cr.cutout = (t, r, id) => (r && id === 3 ? false : realCutout.call(cr, t, r, id));
    cr.sent.length = 0;
    assert.strictEqual(kt.start('blend', 19700).ok, false);
    cr.cutout = realCutout;
    assert.strictEqual(cr.sent.filter(m => m.op === 'host').length, 0);
    assert.strictEqual(cr.sent.filter(m => m.op === 'cutout' && m.w === undefined).length, 8);
    assert.strictEqual(cr.layers.size, 0);
    values.navEta = 'on';

    // 2. Camera test: activates camera alert without map hosting, clears on stop
    cr.sent.length = 0;
    assert.strictEqual(kt.start('camera', 20000).ok, true);
    assert.strictEqual(camUntil, 35000);
    assert.strictEqual(cr.sent.filter(m => m.op === 'host').length, 0);
    assert.strictEqual(kt.stop('manual'), true);
    assert.strictEqual(camUntil, 0);
    assert.strictEqual(camStops, 1);

    // 3. Turn test: creates panel image layers (turn + ETA), drops on gear != P
    cr.sent.length = 0;
    values.navTurn = 'bottom'; values.navEta = 'on';
    assert.strictEqual(kt.start('turn', 40000).ok, true);
    const layers = cr.sent.filter(m => m.op === 'layer' && m.target === 'panel');
    assert.strictEqual(layers.length, 2);
    carLive.previewPark = false;
    assert.strictEqual(kt.tick(41000), false);
    assert.strictEqual(cr.sent.filter(m => m.op === 'drop').length, 2);
    assert(logs.some(l => l.indexOf('x5map test stop kind=turn reason=gear') === 0));

    // 4. Refusal in D logs cleanly and sends nothing
    cr.sent.length = 0;
    const ref = kt.start('all', 42000);
    assert.strictEqual(ref.ok, false);
    assert.strictEqual(ref.reason, 'gear');
    assert.strictEqual(cr.sent.length, 0);
    assert(logs.some(l => l === 'x5map test refused kind=all reason=gear'));

    // 5. All test: map + camera + turn + ETA simultaneously, stops when kombi master off
    carLive.previewPark = true;
    assert.strictEqual(kt.start('all', 50000).ok, true);
    assert.strictEqual(camUntil, 65000);
    assert.strictEqual(cr.sent.filter(m => m.op === 'host').length, 1);
    assert.strictEqual(cr.sent.filter(m => m.op === 'layer' && m.target === 'panel').length, 2);
    kombi = false;
    assert.strictEqual(kt.tick(51000), false);
    assert.strictEqual(camUntil, 0);
    assert.strictEqual(cr.sent.filter(m => m.op === 'unhost').length, 1);
    assert.strictEqual(cr.sent.filter(m => m.op === 'drop').length, 2);
}

for (const mode of ['off','manual','auto']) for (const sending of ['on','off'])
    for (const power of ['on','off']) for (const trigger of ['manual','remote_request','media_probe','auto_error','auto_daily']) {
        Object.assign(values,{logUpload:mode,appPower:power,sending});
        assert.strictEqual(upload(settings,trigger),power==='on' && sending==='on' &&
            (mode==='auto'||(mode==='manual' && trigger==='manual')));
    }

for (const extra of [0,200]) for (const lc of ['ro','en','ru']) {
    const seen = new Set();
    const draw = view => {
        const r = new Recorder(1600,520+extra);
        r.extra=extra;
        const targets=view.draw(r);
        assert(r.words().length);
        return targets;
    };
    for (const sec of hub.SECTIONS) {
        if (sec.door) continue;
        const view=hub.createSettingsHub({settings,start:sec.id,lang:()=>lc});
        const tap = i=>draw(view)[hub.SECTIONS.length+i].act();
        const pages=sec.id==='nav' ? [['navFull','navSide','navVertical','navShade'],['navTurn','navEta','navBc','cluster'],['navLines']] : [sec.keys];
        pages.forEach((keys,page)=>{
            let pos=0;
            if (sec.id==='nav') {tap(page);pos=3;}
            keys.forEach(k=>{
                const item=hub.item(k), list=hub.optionsOf(item,lc);
                assert(list.length>1);
                list.forEach((o,i)=>{tap(pos+i);assert.strictEqual(values[k],o.v,k);});
                const reset=list.findIndex(o=>o.v===item.default);
                assert(reset>=0,k);
                tap(pos+reset);
                assert.strictEqual(values[k],item.default);
                seen.add(k);
                pos+=list.length;
            });
        });
    }
    assert.strictEqual(seen.size,spec.settings.length);

    // Diagnostic KOMBI test buttons: 4 buttons when ready, Stop while active, reason when blocked
    let active = null, whyVal = '';
    const started = [], stopped = [];
    const navDiag = require('../apps/ab_x5live/navigation_settings').create({
        settings,
        kombiTestStatus: () => active,
        kombiTestWhy: () => whyVal,
        startKombiTest: k => {
            if (whyVal) return { ok: false, reason: whyVal };
            started.push(k);
            active = { kind: k, remainingS: 14, hosted: k === 'map' || k === 'all' };
            return { ok: true };
        },
        stopKombiTest: r => { stopped.push(r); active = null; return true; },
    }, hub.item, hub.optionsOf);
    navDiag.rows(lc)[0].options[2].act();
    const readyRow = navDiag.rows(lc)[1];
    assert.strictEqual(readyRow.options.length, 6, 'Map/Camera/Turn/All/Map full/Fullscreen buttons');
    assert.ok(['Harta full', 'Map full', 'Весь экран'].indexOf(readyRow.options[4].label) >= 0, 'Map full label');
    readyRow.options[3].act();
    assert.deepStrictEqual(started, ['all']);
    const runningRow = navDiag.rows(lc)[1];
    assert.strictEqual(runningRow.options.length, 1);
    assert(/14 s/.test(runningRow.options[0].label));
    runningRow.options[0].act();
    assert.deepStrictEqual(stopped, ['manual']);

    // In D: button names the reason and flags on refused tap
    whyVal = 'gear';
    const blockedRow = navDiag.rows(lc)[1];
    assert.strictEqual(blockedRow.options.length, 1);
    assert(/P|Р/.test(blockedRow.options[0].label) && !/^!/.test(blockedRow.options[0].label));
    blockedRow.options[0].act();
    assert(/^! /.test(navDiag.rows(lc)[1].options[0].label));
}
console.log('PASS',spec.settings.length,'settings, all choices and defaults, 3 languages, 2 CID sizes, KOMBI live tests (map/camera/turn/all), 60 log policy cases');
