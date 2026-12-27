'use strict';
/**
 * media.js - "now playing" for the music card on LIVE (X5 Sim).
 *
 * Source on the car: none yet. The unit's HMI media state (de.bmw.infotainment.hmi.hmimediastate.HmiMediaState:
 * playerMetadata, coverArt, next) must first be confirmed in the unit's SOME/IP interface database: a manifest that
 * asks for an interface or field the unit does not have makes the whole install refuse. Track changes would also be
 * the first SOME/IP method call of these apps (today 100% read-only), so they wait for an explicit decision.
 * Until then the card shows "Nothing playing" on the car; the simulator feeds this module (tools/sim-web).
 *
 * state: { title, artist, album, source, position (s), duration (s), playing, cover: { w, h, d: RGBA, key } }
 * Node.js v8 strict: no ?., ??, catch {}, replaceAll, flatMap.
 */
let state = null;
let controller = null;

module.exports = {
    current() {
        if (!state) return null;
        const out = {};
        for (const k in state) out[k] = state[k];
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
};
