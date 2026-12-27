'use strict';

// Navigation settings + parked-only 15 s direct KOMBI tests (map, camera, turn, all) with x5map logs.
const keys = ['navFull','navSide','navVertical','navShade','navTurn','navEta','navBc','navLines'];
const words = {
    ro: ['Navigatie','Afisaj','Continut','Diagnostic','Fullscreen','Margine laterala','Margine sus / jos','Umbrire margini','Viraj','Sosire si distanta','Informatii BC','Radar pe bord','Test KOMBI','Linii de jurnal','Jurnal navigatie','Setari navigatie','Trimite','Confirma','Resetare','Simulator','Deconectat','Doar simulator','Test direct pe KOMBI in Diagnostic (in P, 15 s auto-stop, cu loguri).','Sus','Jos','Fara date','Trimitere oprita','Se trimite','Trimis','Eroare','Ocupat','Resetat','Anuleaza'],
    en: ['Navigation','Display','Content','Diagnostics','Fullscreen','Side margin','Top / bottom margin','Edge shading','Turn card','Arrival and distance','BC information','Cluster radar','KOMBI test','Log lines','Navigation log','Navigation settings','Send','Confirm','Reset','Simulator','Disconnected','Simulator only','Direct KOMBI test in Diagnostics (in P, 15 s auto-stop, with logs).','Top','Bottom','No data','Sending off','Sending','Sent','Failed','Busy','Reset done','Cancel'],
    ru: ['Навигация','Экран','Содержимое','Диагностика','На весь экран','Боковой отступ','Отступ по высоте','Затемнение краев','Маневр','Время и расстояние','Данные BC','Радар на приборке','Тест KOMBI','Строк журнала','Журнал навигации','Настройки карты','Отправить','Подтвердить','Сбросить','Симулятор','Нет связи','Только симулятор','Прямой тест на KOMBI в Диагностике (в P, 15 с, с логами).','Сверху','Снизу','Нет данных','Отправка отключена','Отправка','Отправлено','Ошибка','Занято','Сброшено','Отмена']
};

const TEST_LABELS = {
    ro: { map: 'Harta', camera: 'Camera', turn: 'Viraj', all: 'Tot', full: 'Harta full', blend: 'Fullscreen', stop: 'Opreste', enableKombi: 'Porneste bordul' },
    en: { map: 'Map', camera: 'Camera', turn: 'Turn', all: 'All', full: 'Map full', blend: 'Fullscreen', stop: 'Stop', enableKombi: 'Turn on cluster' },
    ru: { map: 'Карта', camera: 'Камера', turn: 'Маневр', all: 'Всё', full: 'Весь экран', blend: 'Fullscreen', stop: 'Стоп', enableKombi: 'Вкл. приборку' },
};

const X5MAP_LINE_RE = /^\[[0-9TZ:.+-]+\] \[INFO\] x5map (features layers=[01] layout=[01] cutout=[01]|targets backend=[a-z0-9_.-]+ targets=[a-z0-9_:,.-]+|(panel|map) [a-z_]+ holder=(other|stock|foreign)|radar [a-z_]+|turn [a-z_]+(?: [a-z0-9_.-]+)?|hosting [a-z0-9_]+ state=[a-z0-9_]+ reason=[a-z0-9_.-]+|refused op=[a-z0-9_]+ ref=[0-9-]+ reason=[a-z0-9_.-]+|switches now=[a-z:,]+ saved=[a-z:,]+|test (?:start|stop|refused|host) [a-z0-9_= .:-]+)$/i;

function navigationLines(ring, limit) {
    const count = [50,100,200,500].indexOf(Number(limit)) >= 0 ? Number(limit) : 100;
    return ring.filter(line => X5MAP_LINE_RE.test(line)).slice(-count);
}

/** Short, localized reason shown on the KOMBI test button while it cannot start. */
function blockText(lc, reason) {
    const r = String(reason || '');
    const L = {
        ro: {gear:'treceti in P',nospeed:'astept viteza 0 km/h',speed:'opriti (0 km/h)',power:'aplicatie oprita',kombi:'bord oprit',demo:'mod demo activ',renderer:'fara renderer',unsupported:'fara suport harta',nomap:'porniti harta',other:'P + 0 km/h'},
        en: {gear:'shift to P',nospeed:'waiting for 0 km/h',speed:'stop (0 km/h)',power:'app is off',kombi:'cluster off',demo:'demo mode on',renderer:'no renderer',unsupported:'no map host',nomap:'start the map',other:'P + 0 km/h'},
        ru: {gear:'включите P',nospeed:'жду 0 км/ч',speed:'остановитесь (0 км/ч)',power:'приложение выкл.',kombi:'приборка выкл.',demo:'демо-режим',renderer:'нет рендерера',unsupported:'нет поддержки карты',nomap:'включите карту',other:'P + 0 км/ч'}
    };
    const t = L[lc] || L.en;
    if (t[r]) return t[r];
    if (r.indexOf('speed=') === 0) return t.speed;
    return t.other;
}

function create(opts, item, optionsOf) {
    let page = 0, pending = '', until = 0, result = '', refusedUntil = 0, refusedReason = '';
    const settings = opts.settings;
    const text = lc => words[lc] || words.en;
    function cancel() { pending = ''; until = 0; }
    function rows(lc) {
        const t = text(lc);
        const tl = TEST_LABELS[lc] || TEST_LABELS.en;
        const control = (key, label) => {
            const spec = item(key);
            const saved = settings.get(key);
            const value = saved == null ? spec.default : saved;
            const options = optionsOf(spec,lc).map(o => ({
                label: key === 'navFull' && o.v === 'on' ? 'Classic' : o.v === 'top' ? t[23] : o.v === 'bottom' ? t[24] : o.label,
                on: String(o.v) === String(value),
                act: () => { cancel(); settings.set(key,o.v); }
            }));
            return {label:t[label],options};
        };
        const tabs = {label:'KOMBI', options:[0,1,2].map(i => ({label:t[i+1],on:i===page,act:()=>{cancel();page=i;}}))};
        if (page === 0) return [tabs,control('navFull',4),control('navSide',5),control('navVertical',6),control('navShade',7)];
        if (page === 1) return [tabs,control('navTurn',8),control('navEta',9),control('navBc',10),control('cluster',11)];
        const states = {empty:25,disabled:26,sending:27,sent:28,failed:29,busy:30,sim:21};
        function action(name,label,button) {
            const armed = pending === name && Date.now() < until;
            const act = () => {
                if (result === 'sending') return;
                if (pending !== name || Date.now() >= until) {
                    pending = name;
                    until = Date.now()+10000;
                    return;
                }
                cancel();
                if (name === 'reset') {
                    keys.forEach(key=>settings.set(key,item(key).default));
                    result = 'reset';
                } else if (opts.sendNavigation) {
                    result = 'sending';
                    opts.sendNavigation(status => {
                        result = status;
                        if (opts.refreshNavigation) opts.refreshNavigation();
                    });
                }
            };
            const choices = [{label:armed?t[17]:t[button],act:act}];
            if (armed) choices.push({label:t[32],act:cancel});
            return {label:t[label],options:choices};
        }
        const send = action('send',14,16);
        if (states[result] && !pending) send.label = t[states[result]];
        const reset = action('reset',15,18);
        if (result === 'reset' && !pending) reset.label = t[31];
        const info = opts.navigationInfo && opts.navigationInfo();
        const renderer = {label:t[12],info:info === 'sim' ? t[19] : info || t[20]};
        if (opts.startKombiTest && info !== 'sim') {
            const active = opts.kombiTestStatus && opts.kombiTestStatus();
            delete renderer.info;
            if (active) {
                const kName = tl[active.kind] || active.kind;
                renderer.label = t[12] + ' · ' + kName;
                renderer.options = [{
                    label: tl.stop + ' (' + active.remainingS + ' s)',
                    on: true,
                    act: () => {
                        cancel();
                        if (opts.stopKombiTest) opts.stopKombiTest('manual');
                    }
                }];
            } else {
                // Check generic parked + renderer eligibility (using 'turn' so map-unsupported still lets camera/turn run)
                const baseReason = opts.kombiTestWhy ? opts.kombiTestWhy('turn') : '';
                const fresh = Date.now() < refusedUntil;
                if (!baseReason) {
                    renderer.label = fresh && refusedReason ? ('! ' + blockText(lc, refusedReason)) : (info || t[12]);
                    renderer.options = ['map', 'camera', 'turn', 'all', 'full', 'blend'].map(kind => ({
                        label: tl[kind],
                        act: () => {
                            cancel();
                            const res = opts.startKombiTest(kind);
                            if (res && res.ok === false) {
                                refusedReason = res.reason || 'blocked';
                                refusedUntil = Date.now() + 4000;
                            } else if (baseReason === 'kombi') {
                    renderer.label = t[12] + ' · ' + blockText(lc, 'kombi');
                    renderer.options = [{
                        label: tl.enableKombi,
                        act: () => {
                            cancel();
                            settings.set('kombiAll', 'on');
                            refusedUntil = 0;
                            refusedReason = '';
                        }
                    }];
                } else {
                                refusedUntil = 0;
                                refusedReason = '';
                            }
                        }
                    }));
                } else if (baseReason === 'kombi') {
                    renderer.label = t[12] + ' · ' + blockText(lc, 'kombi');
                    renderer.options = [{
                        label: tl.enableKombi,
                        act: () => {
                            cancel();
                            settings.set('kombiAll', 'on');
                            refusedUntil = 0;
                            refusedReason = '';
                        }
                    }];
                } else {
                    const label = 'KOMBI: ' + blockText(lc, baseReason);
                    renderer.label = info || t[12];
                    renderer.options = [{
                        label: fresh ? '! ' + label : label,
                        act: () => {
                            cancel();
                            const res = opts.startKombiTest('all');
                            if (!res || res.ok === false) {
                                refusedReason = (res && res.reason) || baseReason;
                                refusedUntil = Date.now() + 4000;
                            }
                        }
                    }];
                }
            }
        }
        return [tabs,renderer,control('navLines',13),send,reset];
    }
    return {rows, cancel, title:lc=>text(lc)[0], hint:lc=>text(lc)[22]};
}
module.exports = {keys,create,navigationLines,blockText};
