'use strict';
/**
 * chime.js — Native BMW iDrive 7 SOME/IP audio chime for X5 Radar (Node.js v8 strict).
 *
 * Uses BMW's built-in AudioManagement (CommandControl) + MediaPlayer (OapGenericOverlay)
 * to play /usr/share/pal/sounds/bmw/kling.wav without PulseAudio or any HDD writes.
 */

const CHIME_FILE = '/usr/share/pal/sounds/bmw/kling.wav';
const SOURCE_ID = 1048;
const SINK_ID = 1024;
const LANGUAGE_CODE = 7695972;

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function playNativeChime(opts) {
    const o = opts || {};
    const wait = o.wait || delay;
    const file = o.file || CHIME_FILE;
    const build = o.buildProxy || require('oap-sdk').someipBuilders.buildAndInitTypedProxy;
    let route = null;
    let player = null;

    try {
        route = await build('org.genivi.am.commandinterface.CommandControl', '1');
        player = await build('de.bmw.infotainment.entertainment.mediaplayer.MediaPlayer', 'OapGenericOverlay');

        const res = await route.connect({ sourceID: SOURCE_ID, sinkID: SINK_ID });
        if (!res || res.amError !== 'E_OK' || !Number.isInteger(res.mainConnectionID)) {
            throw new Error('Notification audio route unavailable');
        }
        try {
            await wait(250);
            const pb = await player.playFile({ path: file, languageCode: LANGUAGE_CODE });
            if (!pb || pb.EntError !== 'OK') {
                throw new Error('Notification sound unavailable');
            }
            await wait(1400);
        } finally {
            await route.disconnect({ mainConnectionID: res.mainConnectionID });
        }
    } finally {
        const cleanups = [];
        if (route && route.shutdown) cleanups.push(route.shutdown());
        if (player && player.shutdown) cleanups.push(player.shutdown());
        if (cleanups.length) {
            await Promise.all(cleanups.map((p) => Promise.resolve(p).catch(() => {})));
        }
    }
}

function RadarChime(opts) {
    const o = opts || {};
    this.cooldownMs = o.cooldownMs || 8000;
    this.playFn = o.playFn || playNativeChime;
    this.onError = o.onError || (() => {});
    this.busy = false;
    this.lastAt = -Infinity;
    this.lastCamId = null;
}

RadarChime.prototype.clear = function () {
    this.lastCamId = null;
};

RadarChime.prototype.evaluate = function (mode, alert, nowMs) {
    if (!mode || mode === 'off' || !alert || alert.roadLimitOnly) {
        if (!alert || alert.roadLimitOnly) this.lastCamId = null;
        return false;
    }
    const camId = (alert.cam && alert.cam.id) || (alert.isSector ? 'sector:' + alert.limit : null);
    if (!camId) return false;
    if (mode === 'overspeed' && !alert.overspeed) return false;
    if (camId === this.lastCamId) return false;
    if (this.busy || nowMs - this.lastAt < this.cooldownMs) return false;

    this.lastCamId = camId;
    this.fire(nowMs);
    return true;
};

RadarChime.prototype.triggerTest = function (mode, nowMs) {
    if (!mode || mode === 'off' || this.busy) return false;
    this.fire(nowMs);
    return true;
};

RadarChime.prototype.fire = function (nowMs) {
    if (this.busy) return;
    this.busy = true;
    this.lastAt = nowMs;
    Promise.resolve(this.playFn())
        .catch((e) => this.onError(e))
        .then(() => {
            this.busy = false;
        });
};

module.exports = {
    CHIME_FILE,
    SOURCE_ID,
    SINK_ID,
    LANGUAGE_CODE,
    playNativeChime,
    RadarChime,
};
