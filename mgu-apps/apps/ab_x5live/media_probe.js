'use strict';
/**
 * media_probe.js - read-only look at the unit's SOME/IP interface database for the music card.
 *
 * The music card needs "now playing" (title, artist, cover) for every source, CarPlay included. The unit installs an
 * app's manifest against /etc/oap/someip/someip-interfaces.json and refuses it if an interface, instance or field it
 * names is missing, so the media interface is asked for only once this database shows what the unit has.
 *
 * This module only reads that file (once, in the background) and describes the media-related interfaces in plain
 * lines: service id, instances, fields (r = getter, w = setter, s = notifier), methods, broadcasts. main.js sends the
 * lines to the portal with the logs. Nothing is subscribed to, called or written on the vehicle.
 *
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
const fs = require('fs');

const DB_FILE = '/etc/oap/someip/someip-interfaces.json';
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_LINES = 400;
const MAX_LINE = 600;
const MATCH = /media|player|entertain|audio|carplay|smartphone|projection|nowplaying|tuner|cover|track|music/i;
// 0.4.18: the iDrive controller's touchpad - which interfaces carry touch / gesture / handwriting input (read only)
const MATCH_INPUT = /touch|ccu|controller|zbe|handwrit|gesture|rotary|pointer|cursor|speller|swipe|inputevent/i;
const MAX_INPUT_LINES = 40;

function isMap(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

function keys(v) { return isMap(v) ? Object.keys(v).sort() : []; }

function clip(s) { return s.length > MAX_LINE ? s.slice(0, MAX_LINE - 3) + '...' : s; }

function fieldText(name, f) {
    let p = '';
    if (isMap(f)) {
        if (f.getter) p += 'r';
        if (f.setter) p += 'w';
        if (f.notifier) p += 's';
    }
    return name + (p ? ':' + p : '');
}

/** The description of a parsed database, as lines. */
function describe(db) {
    if (!isMap(db) || !isMap(db.interfaces)) return ['probe: no "interfaces" in the database'];
    const ifs = db.interfaces, inst = isMap(db.instanceIDs) ? db.instanceIDs : {};
    const all = Object.keys(ifs);
    const hit = all.filter((id) => MATCH.test(id)).sort();
    const out = ['probe: database version=' + (db.version === undefined ? '?' : db.version) +
        ' interfaces=' + all.length + ' media-related=' + hit.length];
    for (let i = 0; i < hit.length && out.length < MAX_LINES; i++) {
        const id = hit[i], d = isMap(ifs[id]) ? ifs[id] : {};
        const im = inst[id];
        const instText = isMap(im) ? keys(im).map((n) => n + '=' + im[n]).join(',') : '-';
        out.push(clip('if ' + id + ' sid=' + (d.serviceId === undefined ? '?' : d.serviceId) +
            (d.extends ? ' extends=' + d.extends : '') + ' inst=' + instText));
        const fields = isMap(d.fields) ? d.fields : {};
        const f = keys(fields).map((n) => fieldText(n, fields[n]));
        if (f.length) out.push(clip('  fields ' + f.join(' ')));
        const m = keys(d.methods);
        if (m.length) out.push(clip('  methods ' + m.join(' ')));
        const b = keys(d.broadcasts).concat(keys(d.events));
        if (b.length) out.push(clip('  broadcasts ' + b.join(' ')));
    }
    if (out.length >= MAX_LINES) out.push('probe: cut at ' + MAX_LINES + ' lines');
    const inp = all.filter((id) => MATCH_INPUT.test(id)).sort();
    out.push('probe: input-related=' + inp.length);
    const start = out.length;
    for (let i = 0; i < inp.length && out.length - start < MAX_INPUT_LINES; i++) {
        const id = inp[i], d = isMap(ifs[id]) ? ifs[id] : {};
        const fields = isMap(d.fields) ? d.fields : {};
        out.push(clip('in ' + id + ' sid=' + (d.serviceId === undefined ? '?' : d.serviceId) +
            ' fields=' + keys(fields).map((n) => fieldText(n, fields[n])).join(',') +
            ' methods=' + keys(d.methods).join(',') + ' bc=' + keys(d.broadcasts).concat(keys(d.events)).join(',')));
    }
    return out;
}

/** Read and describe the database once; cb(lines). Never throws; file errors become a line. */
function run(cb, file) {
    const f = file || DB_FILE;
    fs.stat(f, (err, st) => {
        if (err) return cb(['probe: ' + f + ' not readable (' + (err.code || err.message) + ')']);
        if (st.size > MAX_BYTES) return cb(['probe: ' + f + ' too large (' + st.size + ' bytes)']);
        fs.readFile(f, 'utf8', (e2, text) => {
            if (e2) return cb(['probe: read failed (' + (e2.code || e2.message) + ')']);
            let db = null;
            try { db = JSON.parse(text); } catch (e3) { return cb(['probe: not JSON (' + e3.message + ')']); }
            let lines;
            try { lines = describe(db); } catch (e4) { lines = ['probe: describe failed (' + e4.message + ')']; }
            lines.unshift('probe: ' + f + ' size=' + st.size);
            cb(lines);
        });
    });
}

/** 0.4.11: the SOME/IP config the installer generated for one interface (its field types), as lines of JSON
 * text, at most maxLines; for reading the shape of HmiMediaState values. cfg comes from kit/signals loadConfig. */
function describeConfig(name, cfg, maxLines) {
    const max = maxLines || 30;
    let text = '';
    try { text = JSON.stringify(cfg); } catch (e) { return ['probe: config ' + name + ' not serialisable']; }
    if (!text) return ['probe: config ' + name + ' empty'];
    const out = ['probe: config ' + name + ' (' + text.length + ' chars)'];
    const step = MAX_LINE - 20;
    for (let i = 0; i < text.length && out.length <= max; i += step) out.push('  cfg ' + text.slice(i, i + step));
    if (text.length > step * max) out.push('probe: config cut at ' + max + ' lines');
    return out;
}

module.exports = { DB_FILE, describe, describeConfig, run };
