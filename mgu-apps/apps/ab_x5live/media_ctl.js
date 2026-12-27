'use strict';
/**
 * media_ctl.js - the music card's Prev / Play-Pause / Next buttons (0.4.19).
 *
 * A tap calls one SOME/IP method on the player that is playing (the user approved this exception to read-only):
 *   1. MediaPlayer.sendButtonEvent on the active source's instance (CarPlayMedia, ExternalDeviceBtA, ...);
 *   2. prev / next only, when 1 fails: HmiMediaState.selectTrack (HMI_CID).
 * The arguments come from the method's own schema in the app's interface config (enum names matched to the
 * command), so no guessed member names reach the car. Proxies are built once through the kit (signals.proxy /
 * signals.call) and kept; every step has a timeout, so a provider that never answers cannot block the buttons.
 * Every attempt, its arguments and its answer or error go to the log.
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */

const MP = 'de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer';
const HMS = 'de.bmw.infotainment.hmi.hmimediastate.HmiMediaState';
const STEP_MS = 4000;
const ACTIVE_MS = 10 * 60000;

const WANT = {
    play: [/^PLAY_?PAUSE$/, /PLAY_?PAUSE|PAUSE_?PLAY|TOGGLE/, /^PLAY$/, /PLAY/],
    pause: [/^PLAY_?PAUSE$/, /PLAY_?PAUSE|PAUSE_?PLAY|TOGGLE/, /^PAUSE$/],
    // 0.4.23: the car's enum has ITEM_NEXT / ITEM_PREV (track) next to CHAPTER_* and BACK (menu back): track first.
    next: [/^ITEM_NEXT$/, /^NEXT$/, /^(NEXT|SKIP)_?(TRACK|ITEM|SONG)$/, /^(TRACK|SONG)_?NEXT$/, /NEXT|FORWARD|SKIP_?F|SEEK_?UP/],
    prev: [/^ITEM_PREV(IOUS)?$/, /^PREV(IOUS)?$/, /^PREV(IOUS)?_?(TRACK|ITEM|SONG)$/, /^(TRACK|SONG)_?PREV(IOUS)?$/, /PREV|SKIP_?B|SEEK_?DOWN/],
};

function isMap(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

function withTimeout(p, ms, what) {
    return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(what + ': no answer in ' + ms + ' ms')), ms);
        Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
    });
}

/** The in-argument struct schema of a method config, or null. */
function inSchema(m) {
    if (!isMap(m)) return null;
    const names = ['in', 'inArgs', 'inputs', 'input', 'request', 'params', 'args', 'arguments', 'schema'];
    for (let i = 0; i < names.length; i++) {
        const v = m[names[i]];
        if (isMap(v) && v.t) return v;
        if (Array.isArray(v)) return { t: 'Struct', e: v };
    }
    if (m.t === 'Struct') return m;
    return null;
}

function enumKeys(e) { return isMap(e) ? Object.keys(e) : (Array.isArray(e) ? e.map(String) : []); }

function pickEnum(keys, res) {
    for (let r = 0; r < res.length; r++) {
        for (let i = 0; i < keys.length; i++) if (res[r].test(String(keys[i]).toUpperCase())) return keys[i];
    }
    return null;
}

/**
 * Arguments for cmd from a struct schema ({t:'Struct', e:[{n, t, e?}]}). Returns { params, ok, note }:
 * ok false when no enum member matched the command (the call would do something else).
 */
function argsFor(schema, cmd, release) {
    const params = {};
    const notes = [];
    let matched = false;
    const members = schema && Array.isArray(schema.e) ? schema.e : [];
    for (let i = 0; i < members.length; i++) {
        const m = members[i] || {};
        const n = String(m.n || ''), t = String(m.t || '');
        if (!n) continue;
        if (t === 'Enum') {
            const keys = enumKeys(m.e);
            if (/sink|screen|display|zone|seat/i.test(n)) { params[n] = pickEnum(keys, [/^FRONT$/, /FRONT|CID|MAIN/]) || keys[0]; continue; }
            if (/state|action|type|mode|press/i.test(n) && pickEnum(keys, [/PRESS|SHORT|CLICK/])) {
                const rel = release ? pickEnum(keys, [/^RELEASED?$/, /RELEASE/]) : null;
                params[n] = rel || pickEnum(keys, [/^SHORT_?PRESS$/, /SHORT/, /^PRESS(ED)?$/, /CLICK/, /PRESS/]); continue;
            }
            const k = pickEnum(keys, WANT[cmd] || []);
            if (k !== null) { params[n] = k; matched = true; continue; }
            params[n] = keys[0];
            notes.push(n + '=' + keys.slice(0, 12).join('|'));
        } else if (/^U?Int/.test(t)) {
            if (/offset|step|delta|direction|count|skip/i.test(n) && cmd !== 'play') { params[n] = cmd === 'next' ? 1 : -1; matched = true; } else params[n] = 0;
        } else if (t === 'Boolean' || t === 'Bool') {
            params[n] = /press|down|active|on/i.test(n);
        } else if (t === 'String') {
            params[n] = '';
        } else {
            notes.push(n + ':' + t);
        }
    }
    return { params: params, ok: matched, note: notes.join(' ') };
}

/**
 * createMediaCtl({ signals, log, activeInstance() }) -> { run(cmd), describe() }
 * activeInstance(): the MediaPlayer instance whose metadata changed last (null: none known).
 */
function createMediaCtl(o) {
    const signals = o.signals;
    const log = o.log;
    const proxies = {};
    let busy = false;

    function cfgMethod(iface, method) {
        try {
            const cfg = signals && signals.loadConfig ? signals.loadConfig(iface) : null;
            return cfg && isMap(cfg.methods) ? cfg.methods[method] || null : null;
        } catch (e) { return null; }
    }

    function proxyOf(iface, inst) {
        const key = iface + '@' + inst;
        if (proxies[key]) return proxies[key];
        const p = withTimeout(signals.proxy(iface, inst), STEP_MS, 'proxy ' + key.split('.').pop());
        proxies[key] = p;
        p.catch(() => { if (proxies[key] === p) delete proxies[key]; });
        return p;
    }

    function attempt(iface, inst, method, cmd) {
        const short = iface.split('.').pop() + '@' + inst + '.' + method;
        const mc = cfgMethod(iface, method);
        if (!mc) return Promise.reject(new Error(short + ': not in the app interface config'));
        const sc = inSchema(mc);
        const a = argsFor(sc, cmd);
        if (!a.ok) return Promise.reject(new Error(short + ': no argument matches ' + cmd + (a.note ? ' (' + a.note + ')' : '')));
        // 0.4.23: a key is PRESS then RELEASE (a hardware key); a PRESS alone is answered OK but may do nothing.
        const r = argsFor(sc, cmd, true);
        const rel = JSON.stringify(r.params) !== JSON.stringify(a.params) ? r.params : null;
        const call = (p, params) => {
            log.info('x5live media ' + short + ' ' + JSON.stringify(params));
            return withTimeout(signals.call(p, method, params, STEP_MS), STEP_MS + 500, short)
                .then((res) => { log.info('x5live media ' + short + ' ok: ' + JSON.stringify(res).slice(0, 200)); return res; });
        };
        return proxyOf(iface, inst).then((p) => call(p, a.params).then((res) => (rel ? call(p, rel) : res)));
    }

    function run(cmd) {
        if (busy) { log.info('x5live media control ' + cmd + ': busy'); return Promise.resolve(false); }
        if (!signals || typeof signals.proxy !== 'function' || typeof signals.call !== 'function') {
            log.info('x5live media control ' + cmd + ': no SOME/IP');
            return Promise.resolve(false);
        }
        busy = true;
        const inst = (o.activeInstance && o.activeInstance()) || 'CarPlayMedia';
        // 0.4.23: one Play/Pause button - PAUSE while playing, PLAY otherwise (a PLAY_PAUSE toggle matches both).
        if (cmd === 'play' && o.isPlaying && o.isPlaying()) cmd = 'pause';
        log.info('x5live media control: ' + cmd + ' on ' + inst);
        let chain = attempt(MP, inst, 'sendButtonEvent', cmd);
        if (cmd === 'pause') chain = chain.catch(() => attempt(MP, inst, 'sendButtonEvent', 'play'));
        if (cmd === 'prev' || cmd === 'next') {
            chain = chain.catch((e) => {
                log.info('x5live media ' + (e && e.message ? e.message : e));
                return attempt(HMS, 'HMI_CID', 'selectTrack', cmd);
            });
        }
        return chain.then(() => true, (e) => {
            log.info('x5live media control err: ' + (e && e.message ? e.message : String(e)));
            return false;
        }).then((r) => { busy = false; return r; });
    }

    /** The method schemas, for the probe lines (one line each). */
    function describe() {
        return [[MP, 'sendButtonEvent'], [HMS, 'selectTrack']].map((x) => {
            let t = '';
            try { t = JSON.stringify(cfgMethod(x[0], x[1])); } catch (e) { t = '?'; }
            return 'probe: method ' + x[0].split('.').pop() + '.' + x[1] + ' ' + String(t).slice(0, 560);
        }).concat(memberLines());
    }

    /** sendButtonEvent member by member (enum names only) + the args sent per command: the full schema is cut at 600 chars. */
    function memberLines() {
        const out = [];
        let sc = null;
        try { sc = inSchema(cfgMethod(MP, 'sendButtonEvent')); } catch (e) { sc = null; }
        const members = sc && Array.isArray(sc.e) ? sc.e : [];
        members.forEach((m, i) => {
            const keys = m && m.t === 'Enum' ? enumKeys(m.e) : [];
            out.push('probe: member sendButtonEvent #' + i + ' ' + (m && m.n) + ':' + (m && m.t) + (keys.length ? ' [' + keys.length + '] ' + keys.filter((k) => !/^(NUM\d|COLOR_\d)$/.test(k)).join('|') : '').slice(0, 480));
        });
        if (members.length) {
            ['prev', 'play', 'pause', 'next'].forEach((cmd) => {
                const a = argsFor(sc, cmd);
                let t = '';
                try { t = JSON.stringify(a.params); } catch (e) { t = '?'; }
                out.push('probe: args sendButtonEvent ' + cmd + ' ' + t + (a.ok ? '' : ' (no match)') + (a.note ? ' ' + a.note : ''));
            });
        }
        return out;
    }

    return { run: run, describe: describe };
}

/** True when a metadata value holds a non-empty string somewhere (a player with no track sends empty fields). */
function hasText(v, d) {
    if ((d || 0) > 6 || v === null || v === undefined) return false;
    if (typeof v === 'string') return v.trim().length > 0 && !/^(key|value|stringValue|TITLE|ARTIST|ALBUM|COVER\w*)$/.test(v);
    if (typeof v !== 'object') return false;
    const ks = Object.keys(v);
    for (let i = 0; i < ks.length; i++) if (hasText(v[ks[i]], (d || 0) + 1)) return true;
    return false;
}

/**
 * Which MediaPlayer instance plays (0.4.23): the one whose metadata CHANGED last, within ACTIVE_MS.
 * The first value per instance is the subscription's snapshot, not activity: it only counts while nothing changed,
 * CarPlay first (in 0.4.22 BtA's stale snapshot, arriving after CarPlay's, took the buttons away from CarPlay).
 * Empty metadata (no track) never counts.
 */
function createActiveTracker(now) {
    const clock = now || Date.now;
    const seen = {}, keys = {};
    return {
        saw(inst, v) {
            if (arguments.length > 1 && !hasText(v)) return;
            let k = '';
            try { k = JSON.stringify(v === undefined ? null : v); } catch (e) { k = String(Math.random()); }
            if (!(inst in keys)) seen[inst] = inst === 'CarPlayMedia' ? -1 : -2;
            else if (keys[inst] !== k || arguments.length < 2) seen[inst] = clock();
            keys[inst] = k;
        },
        active() {
            let best = null, at = -Infinity;
            Object.keys(seen).forEach((k) => { if (seen[k] > at) { at = seen[k]; best = k; } });
            if (best === null) return null;
            return at < 0 || clock() - at < ACTIVE_MS ? best : null;
        },
    };
}

module.exports = { createMediaCtl, createActiveTracker, argsFor, inSchema, MP, HMS };
