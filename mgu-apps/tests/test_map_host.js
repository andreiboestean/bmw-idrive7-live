'use strict';
// No connection, even when run on a unit. Capture protocol messages in memory.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ClusterRender = require('../apps/ab_x5live/cluster_render_client').ClusterRender;
const kombiPath = fs.existsSync(path.join(__dirname, '..', '..', 'sim-web', 'render_kombi.js'))
    ? path.join(__dirname, '..', '..', 'sim-web', 'render_kombi.js')
    : path.join(__dirname, '..', 'tools', 'sim-web', 'render_kombi.js');
const windows = require(kombiPath).panelWindows;
const client = new ClusterRender('local_map_test');
const messages = [];
client._send = msg => messages.push(msg);
const hello = { ev:'hello', backend:'id7', targets:'map:1088x480,panel:1920x720,hud:800x480',
    host_layers:1, host_layout:1, cutout:1 };
const layout = {target:'map', layout:'woc/panel', x:0, y:0, w:1920, h:720};
assert.strictEqual(client.host('panel',layout),false);
['host_layers','host_layout','cutout','backend','targets'].forEach(key => {
    client._event(Object.assign({},hello,{[key]:0}));
    assert.strictEqual(client.host('panel',layout),false);
    assert.strictEqual(client.cutout('panel',windows[0],0),false);
});
client._event(hello);
assert.strictEqual(client.host('map',layout),false);
assert.strictEqual(client.cutout('panel',windows[0],8),false);
assert.strictEqual(client.cutout('panel',Object.assign({},windows[0],{x:1}),0),false);
assert.strictEqual(messages.length,0);
assert.strictEqual(windows.length,8);
windows.forEach((r,id) => {
    windows.slice(0,id).forEach(o => assert(r.x+r.w<=o.x || o.x+o.w<=r.x ||
        r.y+r.h<=o.y || o.y+o.h<=r.y));
    assert(client.cutout('panel',r,id));
    assert.deepStrictEqual(messages[id],Object.assign({op:'cutout',target:'panel',id:id},r));
});
assert(client.host('panel',layout));
assert.deepStrictEqual(messages[8],Object.assign({op:'host',into:'panel'},layout));
const events = [];
client.on('hosting',(target,ev)=>events.push([target,ev.state,ev.reason]));
client._event({ev:'hosting',target:'map',state:'waiting',reason:'no anchor'});
client._event({ev:'hosting',target:'map',state:'live',reason:''});
assert.deepStrictEqual(events,[['map','waiting','no anchor'],['map','live','']]);
assert(client.unhost('map'));
assert.deepStrictEqual(messages[9],{op:'unhost',into:'panel',target:'map'});
windows.forEach((r,id) => {
    assert(client.cutout('panel',null,id));
    assert.deepStrictEqual(messages[10+id],{op:'cutout',target:'panel',id:id});
});
client.close();
assert.strictEqual(client.host('panel',layout),false);
client._event(hello);
assert.strictEqual(messages.length,18);
console.log('PASS map protocol, capability gates, 8 windows, events and teardown');

// Resolve the car's kit from the same local runtime as the other BMW tests.
const Module = require('module');
const resolve = Module._resolveFilename;
const KIT_RT = process.env.KIT_RT || path.join(process.env.IDRIVE7_APPS_DIR || path.resolve(__dirname, '..', '..', '..', 'idrive7-apps'), 'kit', 'runtime');
Module._resolveFilename = function (req, parent, main, opts) {
    const name = req.indexOf('./kit/') === 0 ?
        path.join(KIT_RT, req.slice(6)) : req;
    return resolve.call(this,name,parent,main,opts);
};
const RadarOverlay = require('../apps/ab_x5live/overlay').RadarOverlay;
Module._resolveFilename = resolve;
const lines = [];
const radar = new RadarOverlay('local_test',{info:s=>lines.push(s),warn:assert.fail});
const connect = ClusterRender.prototype.connect;
ClusterRender.prototype.connect = function () { this._send = assert.fail; };
try { radar.connect(); } finally { ClusterRender.prototype.connect = connect; }
radar.cr._event(hello);
radar.cr._event({ev:'target',target:'panel',state:'shown',holder:'stock'});
radar.cr._event({ev:'target',target:'panel',state:'shown',holder:'stock'});
radar.cr._event({ev:'hosting',target:'map',state:'live',reason:''});
radar.cr._event({ev:'error',op:'host',ref:0,reason:'busy'});
assert.strictEqual(lines.filter(s=>s.indexOf('x5map panel shown')===0).length,1);
assert(lines.indexOf('x5map features layers=1 layout=1 cutout=1')>=0);
assert(lines.indexOf('x5map targets backend=id7 targets=map:1088x480,panel:1920x720,hud:800x480')>=0);
assert(lines.indexOf('x5map hosting map state=live reason=-')>=0);
assert(lines.indexOf('x5map refused op=host ref=0 reason=busy')>=0);
radar.cr.emit('disconnected');
assert.strictEqual(radar.connected,false);
console.log('PASS passive radar diagnostics without renderer requests');
