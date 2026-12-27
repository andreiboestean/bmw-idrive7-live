'use strict';
/**
 * Internet status of the head unit, read-only (0.4.18).
 *
 * Source: mgu-uplink's /run/mgu-uplink/status.json (the MGU Store's network driver: Wi-Fi, USB stick,
 * phone tethering). Only read, every POLL_MS; nothing is written and no request goes to the uplink
 * (joining a network needs the Store's updater, which this app does not use).
 * Without that file (no uplink on the unit) the portal's last answer decides.
 *
 * state(senderStatus) -> { online, kind, label, detail, source }
 *   online  true / false / null (unknown)
 *   label   short text for the header badge and the Portal tile, e.g. "Wi-Fi iPhone", "LTE stick"
 */
const fs = require('fs');

const STATUS_FILE = '/run/mgu-uplink/status.json';
const POLL_MS = 10000;
const PORTAL_FRESH_MS = 6 * 60000;
const WORDS = {
    ro: { online: 'Online', offline: 'Offline', noNet: 'fara retea (Wi-Fi / telefon / stick)', scanning: 'caut retele', connecting: 'conectare', disconnected: 'deconectat', connected: 'conectat' },
    ru: { online: 'Онлайн', offline: 'Офлайн', noNet: 'нет сети (Wi-Fi / телефон / модем)', scanning: 'поиск сетей', connecting: 'подключение', disconnected: 'отключено', connected: 'подключено' },
    en: { online: 'Online', offline: 'Offline', noNet: 'no network (Wi-Fi / phone / stick)', scanning: 'scanning', connecting: 'connecting', disconnected: 'disconnected', connected: 'connected' },
};
const KIND = { wifi: 'Wi-Fi', usb: 'USB', usbecm: 'LTE', rndis: 'Android', ncm: 'Android', iphone: 'iPhone' };

function createNetStatus(opts) {
    const file = (opts && opts.file) || STATUS_FILE;
    const now = (opts && opts.now) || Date.now;
    const lcOf = () => (opts && typeof opts.lang === 'function' ? opts.lang() : 'ro');
    const W = () => WORDS[lcOf()] || WORDS.ro;
    let up = null;          // last parsed uplink status, null = no file
    let readAt = 0;
    let reading = false;

    function poll() {
        if (reading || now() - readAt < POLL_MS) return;
        reading = true;
        fs.readFile(file, 'utf8', (err, txt) => {
            reading = false;
            readAt = now();
            if (err) { up = null; return; }
            try { up = JSON.parse(txt); } catch (e) { up = null; }
        });
    }

    function fromUplink(u) {
        const dev = u.device || {};
        const w = u.wifi || null;
        const kind = String(dev.kind || '');
        let name = KIND[kind] || (kind ? kind : '');
        if (kind === 'wifi' && w && w.ssid) name = 'Wi-Fi ' + String(w.ssid).slice(0, 18);
        const online = u.state === 'online';
        let detail = '';
        if (!online) {
            if (u.error) detail = String(u.error).slice(0, 60);
            else if (w && w.link && w.link !== 'off') detail = 'Wi-Fi: ' + (W()[w.link] || w.link);
            else detail = W().noNet;
        } else if (w && kind === 'wifi' && typeof w.signal === 'number') {
            detail = w.signal + ' dBm';
        }
        return { online: online, kind: kind || null, label: online ? (name || W().online) : W().offline, detail: detail, source: 'uplink' };
    }

    return {
        poll: poll,
        state(s) {
            poll();
            if (up && typeof up === 'object' && up.state) return fromUplink(up);
            // no uplink: the portal's last answer is the best sign we have
            const fresh = s && s.lastOk && now() - s.lastOk < PORTAL_FRESH_MS && !s.lastError;
            if (fresh) return { online: true, kind: null, label: W().online, detail: '', source: 'portal' };
            if (s && s.lastError) return { online: false, kind: null, label: W().offline, detail: String(s.lastError).slice(0, 60), source: 'portal' };
            return { online: null, kind: null, label: '--', detail: '', source: 'none' };
        },
        /** The last uplink status as read (null: no uplink file), for the network card. */
        raw() { poll(); return up; },
        _set(v) { up = v; readAt = now(); },
    };
}

const T = {
    ro: { online: 'ONLINE', offline: 'OFFLINE', state: 'Stare', via: 'Conexiune', wifi: 'Wi-Fi', saved: 'Salvate in raza', on: 'pornit', off: 'oprit', none: 'niciuna',
        how: 'Conectare / parola: MGU Store > Settings > Wi-Fi (doar Store-ul poate schimba reteaua).',
        paused: 'Scanarea automata e oprita cat ruleaza CarPlay / Android Auto wireless.', wifiOff: 'Wi-Fi-ul unitatii e oprit.',
        noUplink: 'mgu-uplink nu ruleaza pe unitate: starea vine doar de la portal.' },
    ru: { online: 'ОНЛАЙН', offline: 'ОФЛАЙН', state: 'Состояние', via: 'Подключение', wifi: 'Wi-Fi', saved: 'Сохранённые рядом', on: 'вкл', off: 'выкл', none: 'нет',
        how: 'Подключение / пароль: MGU Store > Settings > Wi-Fi (сеть меняет только Store).',
        paused: 'Автопоиск сетей выключен, пока работает беспроводной CarPlay / Android Auto.', wifiOff: 'Wi-Fi блока выключен.',
        noUplink: 'mgu-uplink не запущен: статус только от портала.' },
    en: { online: 'ONLINE', offline: 'OFFLINE', state: 'State', via: 'Connection', wifi: 'Wi-Fi', saved: 'Saved in range', on: 'on', off: 'off', none: 'none',
        how: 'Join / password: MGU Store > Settings > Wi-Fi (only the Store can change the network).',
        paused: 'Automatic scans pause while wireless CarPlay / Android Auto runs.', wifiOff: 'The unit\'s Wi-Fi is off.',
        noUplink: 'mgu-uplink is not running: the state comes from the portal only.' },
};

/**
 * The network card's content from the uplink status (read only): rows [[label, value, colour?]], note.
 * lc: ro / ru / en. state: createNetStatus().state(...) for the headline.
 */
function wifiSummary(up, state, lc) {
    const L = T[lc] || T.ro;
    const st = state || {};
    const rows = [[L.state, st.online === true ? L.online : st.online === false ? L.offline : '--']];
    const notes = [];
    if (!up || typeof up !== 'object') {
        rows.push([L.via, st.label || '--']);
        notes.push(L.noUplink);
        return { rows: rows, note: notes.concat(L.how).join('  ') };
    }
    const dev = up.device || {};
    rows.push([L.via, st.online ? (st.label || 'Online') : (KIND[dev.kind] || up.state || '--')]);
    const w = up.wifi;
    if (w && typeof w === 'object') {
        const link = !w.enabled ? L.off : w.ssid ? String(w.ssid).slice(0, 18) + (typeof w.signal === 'number' ? ' ' + w.signal + ' dBm' : '') : ((WORDS[lc] || WORDS.ro)[w.link] || String(w.link || L.on));
        rows.push([L.wifi, link]);
        const saved = Array.isArray(w.saved) ? w.saved : [];
        const near = (Array.isArray(w.networks) ? w.networks : []).filter((n) => n && (n.saved || saved.indexOf(n.ssid) >= 0)).map((n) => String(n.ssid).slice(0, 14));
        rows.push([L.saved, near.length ? near.slice(0, 2).join(', ') + (near.length > 2 ? ' +' + (near.length - 2) : '') : L.none + (saved.length ? ' / ' + saved.length : '')]);
        if (!w.enabled) notes.push(L.wifiOff);
        if (w.paused) notes.push(L.paused);
        if (w.error) notes.push(String(w.error).slice(0, 80));
    }
    if (up.error) notes.push(String(up.error).slice(0, 80));
    if (!st.online) notes.push(L.how);
    return { rows: rows, note: notes.join('  ') };
}

module.exports = { createNetStatus, wifiSummary, STATUS_FILE };
