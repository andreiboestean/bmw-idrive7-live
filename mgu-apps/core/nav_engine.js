(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BMW_NAV_ENGINE = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * iDrive 7 Rotary & Touch Navigation Engine.
     * Supports ArrowLeft/Right/Up/Down, Enter, Escape, and direct pointer focus.
     * Zones: ordered array of { id, items: ['id1', 'id2', ...] }.
     */
    function createNavEngine(zones, onActivate, onBack) {
        var list = Array.isArray(zones) ? zones : [];
        var zIdx = 0;
        var iIdx = 0;

        function clamp() {
            if (!list.length) { zIdx = 0; iIdx = 0; return; }
            if (zIdx < 0) zIdx = 0;
            if (zIdx >= list.length) zIdx = list.length - 1;
            var items = list[zIdx].items || [];
            if (!items.length) { iIdx = 0; return; }
            if (iIdx < 0) iIdx = 0;
            if (iIdx >= items.length) iIdx = items.length - 1;
        }

        function getFocusedId() {
            clamp();
            if (!list.length) return null;
            var items = list[zIdx].items || [];
            return items.length ? items[iIdx] : null;
        }

        function focusId(id) {
            for (var z = 0; z < list.length; z++) {
                var items = list[z].items || [];
                var idx = items.indexOf(id);
                if (idx >= 0) {
                    zIdx = z;
                    iIdx = idx;
                    return id;
                }
            }
            return getFocusedId();
        }

        function handleKey(key) {
            clamp();
            if (!list.length) return null;
            var items = list[zIdx].items || [];
            if (key === 'ArrowRight') {
                if (items.length) iIdx = (iIdx + 1) % items.length;
                return getFocusedId();
            }
            if (key === 'ArrowLeft') {
                if (items.length) iIdx = (iIdx - 1 + items.length) % items.length;
                return getFocusedId();
            }
            if (key === 'ArrowDown') {
                zIdx = (zIdx + 1) % list.length;
                clamp();
                return getFocusedId();
            }
            if (key === 'ArrowUp') {
                zIdx = (zIdx - 1 + list.length) % list.length;
                clamp();
                return getFocusedId();
            }
            if (key === 'Enter' || key === ' ') {
                var id = getFocusedId();
                if (id && typeof onActivate === 'function') onActivate(id);
                return id;
            }
            if (key === 'Escape' || key === 'Backspace') {
                if (typeof onBack === 'function') onBack();
                return getFocusedId();
            }
            return getFocusedId();
        }

        return {
            getFocusedId: getFocusedId,
            focusId: focusId,
            handleKey: handleKey,
            setZones: function (nextZones) {
                list = Array.isArray(nextZones) ? nextZones : [];
                clamp();
            }
        };
    }

    return {
        createNavEngine: createNavEngine
    };
}));
