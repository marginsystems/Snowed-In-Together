(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};
  var STORAGE_KEY = 'snowedin.v1';
  var LEGACY_KEY = 'snowedContinueLevel';

  function defaultState() {
    var prefersReduced = false;
    try {
      prefersReduced = Boolean(
        global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (_e) {}

    return {
      continueChapter: null,
      tutorialDone: false,
      bestScore: 0,
      levelStars: [0, 0, 0],
      settings: {
        pace: 'cosy',
        soundOn: true,
        musicOn: true,
        dpadMode: 'auto',
        clickToMove: true,
        reducedMotion: prefersReduced
      }
    };
  }

  function clampInt(val, min, max, fallback) {
    var n = typeof val === 'number' ? val : parseInt(val, 10);
    if (!isFinite(n)) return fallback;
    n = Math.floor(n);
    if (n < min || n > max) return fallback;
    return n;
  }

  function load() {
    var data = defaultState();
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.continueChapter === 1 || parsed.continueChapter === 2) {
            data.continueChapter = parsed.continueChapter;
          }
          data.tutorialDone = Boolean(parsed.tutorialDone);
          data.bestScore = Math.max(0, clampInt(parsed.bestScore, 0, 9999999, 0));
          if (Array.isArray(parsed.levelStars) && parsed.levelStars.length >= 3) {
            data.levelStars = [
              clampInt(parsed.levelStars[0], 0, 3, 0),
              clampInt(parsed.levelStars[1], 0, 3, 0),
              clampInt(parsed.levelStars[2], 0, 3, 0)
            ];
          }
          if (parsed.settings && typeof parsed.settings === 'object') {
            var s = parsed.settings;
            if (s.pace === 'cosy' || s.pace === 'brave') data.settings.pace = s.pace;
            if (typeof s.soundOn === 'boolean') data.settings.soundOn = s.soundOn;
            if (typeof s.musicOn === 'boolean') data.settings.musicOn = s.musicOn;
            if (s.dpadMode === 'auto' || s.dpadMode === 'on' || s.dpadMode === 'off') {
              data.settings.dpadMode = s.dpadMode;
            }
            if (typeof s.clickToMove === 'boolean') data.settings.clickToMove = s.clickToMove;
            if (typeof s.reducedMotion === 'boolean') data.settings.reducedMotion = s.reducedMotion;
          }
        }
      } else if (global.localStorage) {
        var legacy = global.localStorage.getItem(LEGACY_KEY);
        if (legacy !== null) {
          var lv = parseInt(legacy, 10);
          if (lv === 1 || lv === 2) {
            data.continueChapter = lv;
            data.tutorialDone = true;
          }
        }
      }
    } catch (_e) {}
    return data;
  }

  function save(data) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      if (data.continueChapter === 1 || data.continueChapter === 2) {
        global.localStorage.setItem(LEGACY_KEY, String(data.continueChapter));
      } else {
        global.localStorage.removeItem(LEGACY_KEY);
      }
    } catch (_e) {}
  }

  NS.storage = {
    load: load,
    save: save,
    defaultState: defaultState
  };
})(window);
