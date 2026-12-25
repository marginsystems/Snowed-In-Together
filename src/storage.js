(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};
  var STORAGE_KEY = 'snowedin.v1';
  var LEGACY_KEY = 'snowedContinueLevel';

  function chapterCount() {
    return Array.isArray(NS.CHAPTERS) && NS.CHAPTERS.length > 0 ? NS.CHAPTERS.length : 10;
  }

  function zeroes(count) {
    var out = [];
    for (var i = 0; i < count; i++) out.push(0);
    return out;
  }

  function isValidContinue(val, count) {
    return typeof val === 'number' && isFinite(val) && Math.floor(val) === val && val >= 1 && val < count;
  }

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
      levelStars: zeroes(chapterCount()),
      bestTimes: zeroes(chapterCount()),
      storyIds: [],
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
    var count = chapterCount();
    var data = defaultState();
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          var cc = typeof parsed.continueChapter === 'number'
            ? parsed.continueChapter
            : parseInt(parsed.continueChapter, 10);
          if (isValidContinue(cc, count)) {
            data.continueChapter = cc;
          }
          data.tutorialDone = Boolean(parsed.tutorialDone);
          data.bestScore = Math.max(0, clampInt(parsed.bestScore, 0, 9999999, 0));
          if (Array.isArray(parsed.levelStars)) {
            var stars = zeroes(count);
            for (var i = 0; i < count && i < parsed.levelStars.length; i++) {
              stars[i] = clampInt(parsed.levelStars[i], 0, 3, 0);
            }
            data.levelStars = stars;
          }
          if (Array.isArray(parsed.bestTimes)) {
            for (var j = 0; j < count; j++) {
              var time = parsed.bestTimes[j];
              if (Number.isFinite(time) && time >= 0.1 && time < 86400) data.bestTimes[j] = time;
            }
          }
          if (Array.isArray(parsed.storyIds)) {
            for (var id = 0; id < NS.STORY.length; id++) {
              if (parsed.storyIds.includes(id)) data.storyIds.push(id);
            }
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
          if (isValidContinue(lv, count)) {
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
      var count = chapterCount();
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      if (isValidContinue(data.continueChapter, count)) {
        global.localStorage.setItem(LEGACY_KEY, String(data.continueChapter));
      } else {
        global.localStorage.removeItem(LEGACY_KEY);
      }
    } catch (_e) {}
  }

  NS.storage = {
    load: load,
    save: save,
    defaultState: defaultState,
    isValidContinue: isValidContinue
  };
})(window);
