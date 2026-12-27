'use strict';
/**
 * media.js - "now playing" for the music card on LIVE (BMW Live).
 *
 * Source on the car (0.4.11): the HMI media state, read only - de.bmw.infotainment.hmi.hmimediastate.HmiMediaState,
 * instance HMI_CID, fields playerMetadata, trackProgress and coverArt (getter + notifier, confirmed by the 0.4.8 media
 * probe on the unit). main.js subscribes to them and hands every value to fromCar(field, value). Nothing is called
 * or written on the vehicle: the card has no prev / play / next on the car (that would be a SOME/IP method call).
 *
 * The probe gave the field names, not their types, so the values are read defensively: text is found by the names
 * of the struct members (title / artist / album / source), or, in a list of { type, text } entries, by the type;
 * progress by position / duration members (seconds or milliseconds). describe() gives the shape of a value (member
 * names, types and lengths, no long text, no image bytes) for the log, so the next release can read it exactly.
 * coverArt is only described for now: an RGBA image of known size is used, anything else (a JPEG, a resource id)
 * leaves the card's initial-letter tile.
 *
 * In the simulator (tools/sim-web) set() feeds the card instead; the car source never clears what set() gave.
 *
 * state: { title, artist, album, source, position (s), duration (s), playing, cover: { w, h, d: RGBA, key } }
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap, object spread.
 */
const zlib = require('zlib');

let state = null;
let controller = null;

const MAX_DEPTH = 6;
const TITLE = /^(title|tracktitle|trackname|songtitle|songname|track|song|name|maintext|line1|text1)$/i;
const ARTIST = /^(artist|artistname|interpret|performer|subtext|line2|text2)$/i;
const ALBUM = /^(album|albumname|albumtitle|line3|text3)$/i;
const SOURCE = /^(source|sourcename|sourcetitle|entname|devicename|device|player|playername|header|headline)$/i;
const POSITION = /^(position|currentposition|elapsed|elapsedtime|currenttime|playtime|time|progress|currentprogress|pos)$/i;
const DURATION = /^(duration|totaltime|totalduration|length|tracklength|tracktime|total|endtime)$/i;
const STATE = /^(playerstate|playstate|playbackstate|playbackstatus|state|status|isplaying|playing)$/i;

function isObj(v) { return !!v && typeof v === 'object'; }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function toNum(v) {
    if (isNum(v)) return v;
    if (typeof v === 'string') {
        const s = v.trim();
        if (/^-?\d+(\.\d+)?$/.test(s)) {
            const n = Number(s);
            if (isFinite(n)) return n;
        }
    }
    return null;
}
const LATIN_FOLD = {
    '\u0102': 'A', '\u0103': 'a', '\u00c2': 'A', '\u00e2': 'a', '\u00ce': 'I', '\u00ee': 'i',
    '\u0218': 'S', '\u0219': 's', '\u015e': 'S', '\u015f': 's', '\u021a': 'T', '\u021b': 't',
    '\u0162': 'T', '\u0163': 't', '\u00df': 'ss', '\u0110': 'D', '\u0111': 'd', '\u0141': 'L', '\u0142': 'l',
};
function foldLatin(s) {
    return s.replace(/[\u00c0-\u024f\u1e00-\u1eff]/g, (ch) => {
        if (LATIN_FOLD[ch]) return LATIN_FOLD[ch];
        if (typeof ch.normalize === 'function') {
            const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            if (base) return base;
        }
        return ch;
    });
}
function clean(s) {
    if (typeof s !== 'string') return '';
    const t = foldLatin(s.replace(/[\u0000-\u001f]/g, ' ')).replace(/\s+/g, ' ').trim();
    return t.length > 200 ? t.slice(0, 200) : t;
}
function lc(k) { return String(k).replace(/[^a-z0-9]/gi, '').toLowerCase(); }

/** Every (key, value) pair of v, depth-first, with the key it sits under. */
const GENERIC = /^(text|value|string|str|data|content|label|val|v)$/;
function walk(v, fn, d, key) {
    if ((d || 0) > MAX_DEPTH) return;
    if (Buffer.isBuffer(v)) return;
    if (Array.isArray(v)) { for (let i = 0; i < v.length && i < 64; i++) walk(v[i], fn, (d || 0) + 1, key); return; }
    if (!isObj(v)) { fn(key, v); return; }
    // { title: { text: "..." } }: a generic member takes the name of the struct it sits in
    Object.keys(v).forEach((k) => walk(v[k], fn, (d || 0) + 1, GENERIC.test(lc(k)) && key ? key : k));
}

/** A { type / kind / id / key, text / value / string } entry: its type as text and its text. */
function typedEntry(e) {
    if (!isObj(e) || Array.isArray(e)) return null;
    let type = null, text = null;
    Object.keys(e).forEach((k) => {
        const n = lc(k), v = e[k];
        if (type === null && /^(type|kind|key|id|metadatatype|attribute|tag|category)$/.test(n) && (typeof v === 'string' || isNum(v))) type = String(v);
        else if (text === null && /^(text|value|string|str|data|content|label)$/.test(n) && typeof v === 'string') text = clean(v);
    });
    return type !== null && text ? { type: type, text: text } : null;
}

function playingFrom(v) {
    if (v === true || v === false) return v;
    if (isNum(v)) return null;
    const s = String(v || '').toUpperCase();
    if (/PAUS|STOP|IDLE|NOT_PLAY|NO_PLAY|INACTIVE|OFF/.test(s)) return false;
    if (/PLAY|ACTIVE|RUNNING|FF|FAST|REW/.test(s)) return true;
    return null;
}

/** Title / artist / album / source / playing out of a playerMetadata value. */
function readMetadata(v) {
    const out = { title: '', artist: '', album: '', source: '', playing: null };
    if (typeof v === 'string') { out.title = clean(v); return out; }
    if (!isObj(v)) return out;
    const loose = [];
    const set = (k, s) => { if (s && !out[k]) out[k] = s; };
    // BMW HmiMediaState.playerMetadata explicit typed lines (firstLineType / secondLineType)
    if (typeof v.firstLineText === 'string' || typeof v.secondLineText === 'string') {
        const applyLine = (txt, typ) => {
            const s = clean(txt), t = String(typ || '').toUpperCase();
            if (!s) return;
            if (t === 'TITLE') set('title', s);
            else if (t === 'ARTIST') set('artist', s);
            else if (t === 'ALBUM') set('album', s);
        };
        applyLine(v.firstLineText, v.firstLineType);
        applyLine(v.secondLineText, v.secondLineType);
        if (!out.title) {
            if (out.album && String(v.firstLineType || '').toUpperCase() === 'ARTIST') out.title = out.album;
            else if (clean(v.threeRowText)) out.title = clean(v.threeRowText);
        }
    }
    walk(v, (key, x) => {
        const n = lc(key || '');
        if (typeof x === 'string') {
            const s = clean(x);
            if (!s) return;
            if (TITLE.test(n)) set('title', s);
            else if (ARTIST.test(n)) set('artist', s);
            else if (ALBUM.test(n)) set('album', s);
            else if (SOURCE.test(n)) set('source', s);
            else if (STATE.test(n)) { const p = playingFrom(s); if (p !== null && out.playing === null) out.playing = p; }
            else if (!/(id|uri|url|path|code|lang|language|type|kind|format|mime|key)$/.test(n) && !/^[A-Z0-9_]+$/.test(s)) loose.push(s);
        } else if (STATE.test(n) && (x === true || x === false) && out.playing === null) out.playing = x;
    });
    // a list of typed entries: { type: TITLE, text: ... }
    const entries = [];
    (function collect(x, d) {
        if (d > MAX_DEPTH || !isObj(x) || Buffer.isBuffer(x)) return;
        if (Array.isArray(x)) { x.slice(0, 64).forEach((e) => { const t = typedEntry(e); if (t) entries.push(t); else collect(e, d + 1); }); return; }
        Object.keys(x).forEach((k) => collect(x[k], d + 1));
    })(v, 0);
    entries.forEach((e) => {
        const t = lc(e.type);
        if (/title|track|song|name/.test(t) && !/album|artist/.test(t)) set('title', e.text);
        else if (/artist|interpret|performer/.test(t)) set('artist', e.text);
        else if (/album/.test(t)) set('album', e.text);
        else if (/source|device|station|channel/.test(t)) set('source', e.text);
    });
    // nothing named: the first texts in order (main line, then sub line)
    if (!out.title && loose.length) out.title = loose.shift();
    if (!out.artist && loose.length) { const a = loose.shift(); if (a !== out.title) out.artist = a; }
    return out;
}

/** position / duration (s) out of a trackProgress value; a bare number is the position. */
function readProgress(v) {
    let pos = null, dur = null;
    const n0 = toNum(v);
    if (n0 !== null) pos = n0;
    else if (isObj(v)) {
        walk(v, (key, x) => {
            const num = toNum(x);
            if (num === null) return;
            const n = lc(key || '');
            if (pos === null && POSITION.test(n)) pos = num;
            else if (dur === null && DURATION.test(n)) dur = num;
        });
    }
    if (pos !== null && pos < 0) pos = null;
    if (dur !== null && dur <= 0) dur = null;
    // milliseconds: a track over 10 h in seconds is not a track
    if ((dur !== null && dur > 36000) || (dur === null && pos !== null && pos > 36000)) {
        if (pos !== null) pos = pos / 1000;
        if (dur !== null) dur = dur / 1000;
    }
    if (pos !== null && dur !== null && pos > dur) pos = dur;
    return { position: pos, duration: dur };
}

/** Decode an 8-bit non-interlaced PNG buffer into { w, h, d: RGBA } or null. */
function decodePng(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 33) return null;
    if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
    let pos = 8, w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
    let plte = null;
    const idats = [];
    while (pos + 12 <= buf.length) {
        const len = buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        const dataStart = pos + 8;
        if (dataStart + len + 4 > buf.length) break;
        if (type === 'IHDR' && len >= 13) {
            w = buf.readUInt32BE(dataStart);
            h = buf.readUInt32BE(dataStart + 4);
            bitDepth = buf[dataStart + 8];
            colorType = buf[dataStart + 9];
            interlace = buf[dataStart + 12];
        } else if (type === 'PLTE') {
            plte = buf.slice(dataStart, dataStart + len);
        } else if (type === 'IDAT') {
            idats.push(buf.slice(dataStart, dataStart + len));
        } else if (type === 'IEND') break;
        pos = dataStart + len + 4;
    }
    if (!(w > 0) || !(h > 0) || w > 512 || h > 512 || bitDepth !== 8 || interlace !== 0 || !idats.length) return null;
    const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : (colorType === 0 || colorType === 3) ? 1 : 0;
    if (!bpp || (colorType === 3 && !plte)) return null;
    let raw;
    try { raw = zlib.inflateSync(Buffer.concat(idats)); } catch (e) { return null; }
    const stride = w * bpp;
    if (raw.length < h * (stride + 1)) return null;
    const recon = Buffer.alloc(h * stride);
    const paeth = (a, b, c) => {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
    };
    for (let y = 0; y < h; y++) {
        const ft = raw[y * (stride + 1)];
        const rowIn = y * (stride + 1) + 1;
        const rowOut = y * stride;
        for (let i = 0; i < stride; i++) {
            const x = raw[rowIn + i];
            const a = i >= bpp ? recon[rowOut + i - bpp] : 0;
            const b = y > 0 ? recon[rowOut - stride + i] : 0;
            const c = (y > 0 && i >= bpp) ? recon[rowOut - stride + i - bpp] : 0;
            let val = x;
            if (ft === 1) val = (x + a) & 0xff;
            else if (ft === 2) val = (x + b) & 0xff;
            else if (ft === 3) val = (x + ((a + b) >> 1)) & 0xff;
            else if (ft === 4) val = (x + paeth(a, b, c)) & 0xff;
            recon[rowOut + i] = val;
        }
    }
    const rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        const si = i * bpp, di = i * 4;
        if (colorType === 6) {
            rgba[di] = recon[si]; rgba[di + 1] = recon[si + 1]; rgba[di + 2] = recon[si + 2]; rgba[di + 3] = recon[si + 3];
        } else if (colorType === 2) {
            rgba[di] = recon[si]; rgba[di + 1] = recon[si + 1]; rgba[di + 2] = recon[si + 2]; rgba[di + 3] = 255;
        } else if (colorType === 4) {
            rgba[di] = recon[si]; rgba[di + 1] = recon[si]; rgba[di + 2] = recon[si]; rgba[di + 3] = recon[si + 1];
        } else if (colorType === 0) {
            rgba[di] = recon[si]; rgba[di + 1] = recon[si]; rgba[di + 2] = recon[si]; rgba[di + 3] = 255;
        } else if (colorType === 3) {
            const idx = recon[si] * 3;
            rgba[di] = plte[idx] || 0; rgba[di + 1] = plte[idx + 1] || 0; rgba[di + 2] = plte[idx + 2] || 0; rgba[di + 3] = 255;
        }
    }
    return { w: w, h: h, d: rgba };
}

const COVER_PX = 160;   // 0.4.22: the mosaic fallback (renderers without pixmaps, the simulator)
const HI_PX = 480;      // 0.4.22: the real picture (mgu-render pixmap, linear filter) - cover.hi
const JPEG_MAX_BYTES = 1536 * 1024;
let jpegLib = null;
let lastJpeg = { key: null, out: null };

/** Average an RGBA image down so its longer side is at most max px (box filter). */
function shrink(w, h, d, max) {
    const k = Math.max(w, h) / max, nw = Math.max(1, Math.round(w / k)), nh = Math.max(1, Math.round(h / k));
    const out = Buffer.alloc(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
        const y0 = Math.floor(y * h / nh), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / nh));
        for (let x = 0; x < nw; x++) {
            const x0 = Math.floor(x * w / nw), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / nw));
            let R = 0, G = 0, B = 0, n = 0;
            for (let yy = y0; yy < y1; yy += 2) for (let xx = x0; xx < x1; xx += 2) { const o = (yy * w + xx) * 4; R += d[o]; G += d[o + 1]; B += d[o + 2]; n++; }
            const q = (y * nw + x) * 4;
            out[q] = Math.round(R / n); out[q + 1] = Math.round(G / n); out[q + 2] = Math.round(B / n); out[q + 3] = 255;
        }
    }
    return { w: nw, h: nh, d: out };
}

/** A JPEG cover as RGBA (jpeg_decoder.js, jpeg-js), null when too big or unreadable; the last one is kept. */
function decodeJpeg(buf) {
    if (!buf || buf.length > JPEG_MAX_BYTES) return null;
    const key = buf.length + ':' + buf.slice(-16).toString('hex');
    if (lastJpeg.key === key) return lastJpeg.out;
    let out = null;
    try {
        if (!jpegLib) jpegLib = require('./jpeg_decoder');
        const img = jpegLib(buf, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 2.5, maxMemoryUsageInMB: 48, tolerantDecoding: true });
        if (img && img.width > 0 && img.height > 0 && img.data) {
            out = img.width > HI_PX || img.height > HI_PX ? shrink(img.width, img.height, img.data, HI_PX)
                : { w: img.width, h: img.height, d: Buffer.from(img.data.buffer, img.data.byteOffset, img.width * img.height * 4) };
        }
    } catch (e) { out = null; }
    lastJpeg = { key: key, out: out };
    return out;
}

/** An RGBA, PNG or JPEG cover image, or null (empty coverArt / unreadable bytes return null). */
function readCover(v) {
    if (!isObj(v)) return null;
    let w = null, h = null, d = null;
    walk(v, (key, x) => {
        const n = lc(key || '');
        if (isNum(x) && w === null && /^(w|width)$/.test(n)) w = x;
        else if (isNum(x) && h === null && /^(h|height)$/.test(n)) h = x;
    });
    (function find(x, dd) {
        if (d || dd > MAX_DEPTH || !isObj(x)) return;
        if (Buffer.isBuffer(x)) { d = x; return; }
        if (Array.isArray(x) && x.length > 64 && isNum(x[0])) { d = Buffer.from(x); return; }
        Object.keys(x).forEach((k) => find(x[k], dd + 1));
    })(v, 0);
    if (!d || !d.length) return null;
    if (d.length >= 8 && d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) {
        const png = decodePng(d);
        if (!png) return null;
        w = png.w; h = png.h; d = png.d;
    } else if (d.length >= 4 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) {
        // 0.4.19: JPEG (CarPlay / phone covers), decoded once per cover, then made small
        const jpg = decodeJpeg(d);
        if (!jpg) return null;
        w = jpg.w; h = jpg.h; d = jpg.d;
    }
    if (!(w > 0) || !(h > 0) || w > 2048 || h > 2048 || d.length !== w * h * 4) return null;
    // 0.4.19: the card draws it as a 30 x 30 mosaic: bigger covers are averaged down to at most COVER_PX px
    let hi = { w: w, h: h, d: d };
    if (w > HI_PX || h > HI_PX) hi = shrink(w, h, d, HI_PX);
    if (w > COVER_PX || h > COVER_PX) { const sm = shrink(hi.w, hi.h, hi.d, COVER_PX); w = sm.w; h = sm.h; d = sm.d; }
    let sum = 0;
    for (let i = 0; i < hi.d.length; i += 997) sum = (sum * 31 + hi.d[i]) % 1000000007;
    return { w: w, h: h, d: d, hi: hi, key: 'car-' + hi.w + 'x' + hi.h + '-' + hi.d.length + '-' + sum };
}

/** The shape of a value for the log: member names, types, string lengths, a short sample of text. */
function describe(v, d) {
    d = d || 0;
    if (v === null || v === undefined) return String(v);
    if (Buffer.isBuffer(v)) return 'bytes[' + v.length + (v.length > 3 ? ' ' + v.slice(0, 4).toString('hex') : '') + ']';
    if (typeof v === 'string') return JSON.stringify(v.length > 40 ? v.slice(0, 40) + '...' : v) + (v.length > 40 ? '(' + v.length + ')' : '');
    if (typeof v !== 'object') return String(v);
    if (d > 4) return '{...}';
    if (Array.isArray(v)) {
        if (v.length && isNum(v[0]) && v.length > 16) return 'num[' + v.length + ']';
        return '[' + v.length + ': ' + v.slice(0, 6).map((e) => describe(e, d + 1)).join(', ') + (v.length > 6 ? ', ...' : '') + ']';
    }
    const ks = Object.keys(v);
    return '{' + ks.slice(0, 24).map((k) => k + '=' + describe(v[k], d + 1)).join(' ') + (ks.length > 24 ? ' ...' : '') + '}';
}

/* ---- the car source ---- */
const car = { meta: null, prog: null, cover: null, cpMeta: null, cpCover: null, posAt: 0, lastPos: null, movedAt: 0, active: false };

/*
 * 0.4.18: coverArt comes in parts. The car's HmiMediaState.coverArt is { sink, menuEntry, trackId, coverArt: bytes,
 * coverArtId, totalSize, offset } (Int64 members arrive as text): one notification carries the bytes from offset,
 * the image is whole when totalSize bytes have come. Parts are put together per coverArtId; at most 2 MB.
 */
const COVER_MAX = 2 * 1024 * 1024;
let part = null;  // { id, total, buf, got }

function toInt(x) {
    const n = typeof x === 'string' ? parseInt(x, 10) : x;
    return isNum(n) ? n : null;
}

function coverBytes(v) {
    const b = v && v.coverArt;
    if (Buffer.isBuffer(b)) return b;
    if (Array.isArray(b) && (!b.length || isNum(b[0]))) return Buffer.from(b);
    return null;
}

/** The whole cover value (parts put together), null for "no cover", undefined while parts are still coming. */
function assembleCover(v) {
    if (!isObj(v)) return null;
    const bytes = coverBytes(v);
    const total = toInt(v.totalSize);
    if (!bytes || total === null) return v;               // another shape: let readCover look for itself
    if (total <= 0 || !bytes.length) { part = null; return null; }
    const offset = toInt(v.offset) || 0;
    if (offset === 0 && bytes.length >= total) { part = null; return { coverArt: bytes.slice(0, total) }; }
    if (total > COVER_MAX) { part = null; return null; }
    const id = String(v.coverArtId) + '/' + String(v.trackId) + '/' + total;
    if (!part || part.id !== id || offset === 0) part = { id: id, total: total, buf: Buffer.alloc(total), got: 0 };
    if (offset < 0 || offset >= total) return undefined;
    const n = Math.min(bytes.length, total - offset);
    bytes.copy(part.buf, offset, 0, n);
    part.got += n;
    if (part.got < total) return undefined;
    const whole = part.buf;
    part = null;
    return { coverArt: whole };
}

/** What kind of picture the bytes are (for the log): png, jpeg, rgba or unknown. */
function coverKind(v) {
    const b = coverBytes(v);
    if (!b || b.length < 4) return 'none';
    if (b[0] === 0x89 && b[1] === 0x50) return 'png';
    if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
    return 'bytes';
}

function carState() {
    // HmiMediaState first; what it leaves empty comes from CarPlay's metadata (0.4.18)
    const hm = car.meta, cp = car.cpMeta;
    // CarPlay wins when HmiMediaState has no real title (empty, or only the artist moved up as the title)
    const hmWeak = !hm || !hm.title || !hm.artist || (cp && hm.title === cp.artist);
    // 0.4.19: same artist on both = the same track; HmiMediaState then only has artist + album, CarPlay the real title
    const sameTrack = !!(cp && hm && cp.artist && hm.artist && cp.artist === hm.artist);
    const m0 = cp && cp.title && (hmWeak || sameTrack)
        ? { title: cp.title, artist: cp.artist, album: cp.album, source: cp.source || (hm && hm.source), playing: hm && hm.playing !== null ? hm.playing : cp.playing }
        : hm;
    if (!m0 || !m0.title) return null;
    const m = Object.assign({}, m0);
    if (cp && !m.artist && cp.artist) m.artist = cp.artist;
    const p = car.prog || { position: null, duration: null };
    let playing = m.playing;
    if (playing === null) playing = car.movedAt > 0 && Date.now() - car.movedAt < 4000;
    let position = p.position;
    if (position !== null && playing && car.posAt) {
        position += Math.min(10, (Date.now() - car.posAt) / 1000);
        if (p.duration !== null && position > p.duration) position = p.duration;
    }
    return { title: m.title, artist: m.artist, album: m.album, source: m.source,
        position: position === null ? 0 : Math.floor(position), duration: p.duration === null ? 0 : Math.round(p.duration),
        playing: !!playing, cover: car.cover || car.cpCover };
}

/*
 * 0.4.18: CarPlay. The cover CarPlay shows (also on the KOMBI) is not in HmiMediaState: MediaPlayer, instance
 * CarPlayMedia, field currentItemMetadata (read only) is where the HMI takes it from. Its shape is not known yet:
 * bytes inside it are used as a cover, a picture file named in it (png) is read by the caller (coverPathOf), and its
 * title / artist fill what HmiMediaState leaves empty.
 */
const IMG_PATH = /^\/[^\0]{1,240}\.(png|jpe?g|bmp|rgba)$/i;

/** The first picture file path in a value (CarPlay metadata), or null. */
function coverPathOf(v) {
    let found = null;
    (function find(x, dd) {
        if (found || dd > MAX_DEPTH) return;
        if (typeof x === 'string') { if (IMG_PATH.test(x)) found = x; return; }
        if (!isObj(x) || Buffer.isBuffer(x)) return;
        Object.keys(x).forEach((k) => find(x[k], dd + 1));
    })(v, 0);
    return found;
}

/**
 * 0.4.19: CarPlay's currentItemMetadata is a list of { key: 'ARTIST' | 'ALBUM' | 'TITLE' | 'COVER_FILE', value: {
 * stringValue } } (car log 2026-12-19). Read by key; null when the value is not such a list.
 */
function carPlayKeys(v) {
    const list = Array.isArray(v) ? v : (isObj(v) && Array.isArray(v.value) ? v.value : null);
    if (!list) return null;
    const out = {};
    let n = 0;
    list.forEach((e) => {
        if (!isObj(e) || typeof e.key !== 'string') return;
        const val = isObj(e.value) ? (e.value.stringValue !== undefined ? e.value.stringValue : e.value.value) : e.value;
        if (typeof val === 'string') { out[e.key.toUpperCase()] = clean(val); n++; }
    });
    if (!n) return null;
    return { title: out.TITLE || '', artist: out.ARTIST || '', album: out.ALBUM || '', source: 'CarPlay', playing: null };
}

function fromCarPlay(value) {
    car.active = true;
    const m = carPlayKeys(value) || readMetadata(value);
    if (m && (m.title || m.artist)) {
        // another track: its cover is not the last one's
        if (car.cpMeta && (car.cpMeta.title !== m.title || car.cpMeta.artist !== m.artist)) car.cpCover = null;
        car.cpMeta = m;
    }
    const cover = readCover(value);
    if (cover) car.cpCover = cover;
    return { meta: m, cover: cover ? cover.w + 'x' + cover.h : null, path: coverPathOf(value) };
}

/** A picture file read by the caller (from coverPathOf): a PNG / JPEG / RGBA cover, or null. */
function coverFromFile(buf) {
    const c = buf && buf.length ? readCover({ coverArt: buf }) : null;
    if (c) car.cpCover = c;
    return c ? c.w + 'x' + c.h : null;
}

/** A value of an HmiMediaState field from the car. Returns the decoded part (for the log). */
function fromCar(field, value) {
    if (field === 'cpMetadata') return fromCarPlay(value);
    car.active = true;
    if (field === 'playerMetadata') {
        car.meta = readMetadata(value);
        return car.meta;
    }
    if (field === 'trackProgress') {
        const p = readProgress(value);
        if (p.position !== null && car.lastPos !== null && p.position !== car.lastPos) car.movedAt = Date.now();
        car.lastPos = p.position;
        car.prog = p; car.posAt = Date.now();
        return p;
    }
    if (field === 'coverArt') {
        const whole = assembleCover(value);
        if (whole === undefined) return { parts: part ? part.got + '/' + part.total : '?' };
        car.cover = whole ? readCover(whole) : null;
        if (car.cover) return { w: car.cover.w, h: car.cover.h };
        return whole ? { cover: coverKind(whole), bytes: (coverBytes(whole) || []).length, used: false } : null;
    }
    return null;
}

module.exports = {
    current() {
        const s = state || (car.active ? carState() : null);
        if (!s) return null;
        const out = {};
        for (const k in s) out[k] = s[k];
        out.canControl = !!controller;
        return out;
    },
    set(next) { state = next || null; },
    /** fn(cmd) with cmd 'prev' | 'play' | 'next'; null removes the controls from the card */
    setController(fn) { controller = typeof fn === 'function' ? fn : null; },
    control(cmd) {
        if (!controller) return false;
        try { controller(cmd); } catch (e) { return false; }
        return true;
    },
    fromCar: fromCar,
    readMetadata: readMetadata,
    readProgress: readProgress,
    readCover: readCover,
    assembleCover: assembleCover,
    coverPathOf: coverPathOf,
    carPlayKeys: carPlayKeys,
    coverFromFile: coverFromFile,
    describe: describe,
    /** tests only */
    _resetCar() { part = null; car.cpMeta = null; car.cpCover = null; car.meta = null; car.prog = null; car.cover = null; car.posAt = 0; car.lastPos = null; car.movedAt = 0; car.active = false; state = null; controller = null; },
};
