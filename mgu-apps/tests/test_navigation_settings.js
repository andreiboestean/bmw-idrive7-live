'use strict';
const assert = require('assert');
const hub = require('../apps/ab_x5live/settings_sheet');
const nav = require('../apps/ab_x5live/navigation_settings');
const spec = require('../apps/ab_x5live/app.json');
const values = {};
const settings = {get:k=>values[k],set:(k,v)=>{values[k]=v;}};
nav.keys.forEach(k=>assert(spec.settings.some(it=>it.key===k && it.hidden)));
const good = '[2026-12-20T00:00:00.000Z] [INFO] x5map panel shown holder=stock';
const goodExtra = [
    '[2026-12-21T16:55:00.000Z] [INFO] x5map targets backend=id7 targets=map:1088x480,panel:1920x720,hud:800x480',
    '[2026-12-21T16:55:01.000Z] [INFO] x5map test start kind=all host=1 cutouts=8 turn=top eta=on camera=1 navFull=off',
    '[2026-12-21T16:55:01.000Z] [INFO] x5map hosting map state=live reason=-',
    '[2026-12-21T16:55:01.000Z] [INFO] x5map turn shown',
    '[2026-12-22T16:56:13.375Z] [INFO] x5map switches now=power:on,hud:on,kombi:off saved=power:on,hud:on,kombi:off',
    '[2026-12-22T16:56:14.375Z] [INFO] x5map switches now=power:on,hud:on,kombi:on saved=none',
    '[2026-12-21T16:55:02.000Z] [INFO] x5map refused op=host ref=- reason=busy',
    '[2026-12-21T16:55:16.000Z] [INFO] x5map test stop kind=all reason=timeout dur=15000',
];
assert.deepStrictEqual(nav.navigationLines([good,good+' GPS', 'x5map panel', 'unrelated'],50),[good]);
assert.deepStrictEqual(nav.navigationLines(goodExtra,50),goodExtra);
assert.strictEqual(nav.navigationLines(Array(90).fill(good),50).length,50);
let sent = 0;
const opts = {start:'nav',settings,sendNavigation:cb=>{sent++;cb('sent');}};
const model = nav.create(opts,hub.item,hub.optionsOf);
for (const lc of ['ro','ru','en']) {
    for (const extra of [0,200]) {
        const view = hub.createSettingsHub(Object.assign({lang:()=>lc},opts));
        const r = {extra,clear(){},textWidth:t=>t.length*13,roundRect(){},strokeRoundRect(){},fillRect(){},
            text(t){assert(t && typeof t==='string');}};
        for (let page=0;page<3;page++) {
            const buttons=view.draw(r);
            buttons[hub.SECTIONS.length+page].act();
            view.draw(r).forEach(b=>assert(b.x>=0 && b.x+b.w<=1600 && b.y+b.h<=520+extra));
        }
    }
}
const rows=()=>model.rows('ro');
for (const mode of ['dynamic','preview']) {
    rows()[1].options.find(o=>o.label==='AR '+mode[0].toUpperCase()+mode.slice(1)).act();
    assert.strictEqual(values.navFull,mode);
}
rows()[1].options[0].act();
assert.strictEqual(values.navFull,'on');
rows()[2].options[2].act();
assert.strictEqual(values.navSide,5);
rows()[0].options[1].act();
rows()[1].options[1].act();
assert.strictEqual(values.navTurn,'bottom');
rows()[0].options[2].act();
rows()[3].options[0].act();
rows()[3].options[1].act();
assert.strictEqual(sent,0);
rows()[3].options[0].act();
rows()[3].options[0].act();
assert.strictEqual(sent,1);
rows()[4].options[0].act();
assert.strictEqual(values.navFull,'on');
rows()[4].options[0].act();
assert.strictEqual(values.navFull,'off');
assert.strictEqual(values.navSide,0);
const controller=hub.createSettingsHub(opts);
controller.press(); controller.move(1); controller.press();
assert.strictEqual(values.navFull,'on');

// kombiAll=off shows one-tap enable button and controller steps through Map/Camera/Turn/All
values.kombiAll='off';
const started=[];
const diagOpts={
    start:'nav', settings,
    navigationInfo:()=>'id7   Host 1   Layout 1   Cutout 1',
    kombiTestWhy:()=>values.kombiAll==='off'?'kombi':'',
    startKombiTest:kind=>{started.push(kind); return {ok:true};},
};
const diagHub=hub.createSettingsHub(diagOpts);
const diagNav=nav.create(diagOpts,hub.item,hub.optionsOf);
diagNav.rows('ro')[0].options[2].act();
let diagRows=diagNav.rows('ro');
assert.strictEqual(diagRows[1].options.length,1);
assert.strictEqual(diagRows[1].options[0].label,'Porneste bordul');
diagRows[1].options[0].act();
assert.strictEqual(values.kombiAll,'on');
diagRows=diagNav.rows('ro');
assert.strictEqual(diagRows[1].options.length,6); assert.strictEqual(diagRows[1].options[4].label,'Harta full');
// Controller: open Diagnostic tab (tap), enter rows, move to Test KOMBI (row 1), step to 'all' (4th button)
const rMock={extra:0,clear(){},textWidth:t=>t.length*13,roundRect(){},strokeRoundRect(){},fillRect(){},text(){}};
diagHub.draw(rMock)[hub.SECTIONS.length+2].act(); // Diagnostic tab
diagHub.press(); // enter rows (row 0 = tabs)
diagHub.move(1); // row 1 = Test KOMBI, sub = 0 (map)
diagHub.move(1); // sub = 1 (camera)
diagHub.move(1); // sub = 2 (turn)
diagHub.move(1); // sub = 3 (all)
diagHub.press(); // starts 'all'
assert.deepStrictEqual(started,['all']);
console.log('PASS navigation settings: controls, reset, log filter, 3 languages and both CID sizes');
