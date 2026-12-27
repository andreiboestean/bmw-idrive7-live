'use strict';

// Recheck live preferences for every upload, including callbacks from queued states.
module.exports = function canUpload(settings, trigger) {
    const mode = settings.get('logUpload');
    if (settings.get('appPower') === 'off' || settings.get('sending') === 'off') return false;
    return mode == null || mode === 'auto' || (mode === 'manual' && trigger === 'manual');
};
