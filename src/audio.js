(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  var CHORDS = [
    [261.63, 329.63, 392.0],
    [349.23, 440.0, 523.25],
    [392.0, 493.88, 587.33],
    [261.63, 329.63, 392.0],
    [293.66, 369.99, 440.0],
    [349.23, 440.0, 523.25],
    [392.0, 493.88, 587.33],
    [523.25, 659.25, 783.99]
  ];
  var SPARKLE = [523.25, 587.33, 659.25, 783.99, 880.0];
  var MEL = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 880.0, 783.99, 1046.5, 880.0, 783.99, 659.25];

  function createAudio() {
    var soundOn = true;
    var musicOn = true;
    var ctx = null;
    var noiseBuf = null;
    var windSrc = null;
    var windGain = null;
    var windFilter = null;
    var musicTimer = null;
    var chordIdx = 0;
    var tuneAudio = null;
    var tuneFailed = false;
    var playing = false;
    var brightnessProvider = function () { return 0; };

    function initTune() {
      if (tuneAudio || tuneFailed) return;
      try {
        tuneAudio = new Audio('./assets/music.mp3');
        tuneAudio.loop = true;
        tuneAudio.preload = 'auto';
        tuneAudio.volume = 0.72;
        tuneAudio.addEventListener('error', function () {
          tuneFailed = true;
          stopTune();
          if (playing && musicOn && soundOn) startFallbackMusic();
        }, true);
        tuneAudio.addEventListener('canplay', function () {
          if (playing && musicOn && soundOn && tuneAudio.paused) playTune();
        });
      } catch (_e) {
        tuneFailed = true;
        tuneAudio = null;
      }
    }

    function ensure() {
      try {
        if (!ctx) {
          var AC = global.AudioContext || global.webkitAudioContext;
          if (AC) ctx = new AC();
        }
        if (ctx && ctx.state === 'suspended') {
          var res = ctx.resume();
          if (res && res.catch) res.catch(function () {});
        }
      } catch (_e) {}
    }

    function getNoiseBuf() {
      if (noiseBuf) return noiseBuf;
      if (!ctx) return null;
      try {
        var len = ctx.sampleRate;
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        return noiseBuf;
      } catch (_e) {
        return null;
      }
    }

    function beep(freq, dur, type, vol, delay) {
      if (!soundOn) return;
      ensure();
      if (!ctx) return;
      try {
        var t0 = ctx.currentTime + (delay || 0);
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(vol || 0.11, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur);
      } catch (_e) {}
    }

    function toneDrop(f0, f1, dur, type, vol, delay) {
      if (!soundOn) return;
      ensure();
      if (!ctx) return;
      try {
        var t0 = ctx.currentTime + (delay || 0);
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
        g.gain.setValueAtTime(vol || 0.14, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur);
      } catch (_e) {}
    }

    function noiseHit(dur, filterType, freq, vol, delay) {
      if (!soundOn) return;
      ensure();
      if (!ctx) return;
      var buf = getNoiseBuf();
      if (!buf) return;
      try {
        var t0 = ctx.currentTime + (delay || 0);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = 0.72 + Math.random() * 0.56;
        var fl = ctx.createBiquadFilter();
        fl.type = filterType;
        fl.frequency.value = freq;
        var g = ctx.createGain();
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        src.connect(fl);
        fl.connect(g);
        g.connect(ctx.destination);
        src.start(t0, Math.random() * 0.45);
        src.stop(t0 + dur + 0.02);
      } catch (_e) {}
    }

    function startWind() {
      if (!ctx || windSrc) return;
      try {
        var len = 2 * ctx.sampleRate;
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = buf.getChannelData(0);
        var lp = 0;
        for (var i = 0; i < len; i++) {
          var wn = Math.random() * 2 - 1;
          lp = (lp + 0.022 * wn) / 1.022;
          d[i] = lp * 3.1;
        }
        windSrc = ctx.createBufferSource();
        windSrc.buffer = buf;
        windSrc.loop = true;
        windFilter = ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.value = 420;
        windGain = ctx.createGain();
        windGain.gain.value = 0;
        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(ctx.destination);
        windSrc.start();
      } catch (_e) {}
    }

    function setWindLevel(amount) {
      if (!windGain || !ctx) return;
      var target = soundOn ? Math.max(0, Math.min(0.08, amount)) : 0;
      try {
        windGain.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
        if (windFilter) {
          windFilter.frequency.setTargetAtTime(320 + amount * 4600, ctx.currentTime, 0.4);
        }
      } catch (_e) {}
    }

    function playChord() {
      if (!musicOn || !soundOn || !playing) return;
      ensure();
      if (!ctx) return;
      var bright = Math.max(0, Math.min(1, brightnessProvider()));
      var idx = Math.min(CHORDS.length - 1, Math.floor((chordIdx % 4) + bright * 4));
      var ch = CHORDS[idx];
      chordIdx++;
      ch.forEach(function (fr) {
        try {
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.value = fr;
          var t0 = ctx.currentTime;
          g.gain.setValueAtTime(0, t0);
          g.gain.linearRampToValueAtTime(0.032, t0 + 0.6);
          g.gain.linearRampToValueAtTime(0, t0 + 3.8);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(t0);
          o.stop(t0 + 4);
        } catch (_e) {}
      });
      try {
        var so = ctx.createOscillator();
        var sg = ctx.createGain();
        so.type = 'sine';
        so.frequency.value = SPARKLE[chordIdx % SPARKLE.length];
        var st = ctx.currentTime + 1.2;
        sg.gain.setValueAtTime(0, st);
        sg.gain.linearRampToValueAtTime(0.02, st + 0.05);
        sg.gain.exponentialRampToValueAtTime(0.001, st + 1.5);
        so.connect(sg);
        sg.connect(ctx.destination);
        so.start(st);
        so.stop(st + 1.6);
      } catch (_e) {}
      try {
        var bo = ctx.createOscillator();
        var bg = ctx.createGain();
        bo.type = 'sine';
        bo.frequency.value = ch[0] / 2;
        var bt = ctx.currentTime;
        bg.gain.setValueAtTime(0, bt);
        bg.gain.linearRampToValueAtTime(0.045, bt + 0.35);
        bg.gain.linearRampToValueAtTime(0, bt + 3.9);
        bo.connect(bg);
        bg.connect(ctx.destination);
        bo.start(bt);
        bo.stop(bt + 4);
      } catch (_e) {}
      [0.5, 2.1].forEach(function (off, mi) {
        try {
          var mo = ctx.createOscillator();
          var mg = ctx.createGain();
          mo.type = 'triangle';
          mo.frequency.value = MEL[(chordIdx * 2 + mi) % MEL.length];
          var mt = ctx.currentTime + off;
          mg.gain.setValueAtTime(0, mt);
          mg.gain.linearRampToValueAtTime(0.024, mt + 0.06);
          mg.gain.exponentialRampToValueAtTime(0.001, mt + 1.15);
          mo.connect(mg);
          mg.connect(ctx.destination);
          mo.start(mt);
          mo.stop(mt + 1.25);
        } catch (_e) {}
      });
    }

    function stopTune() {
      if (tuneAudio) {
        try { tuneAudio.pause(); } catch (_e) {}
      }
    }

    function playTune() {
      if (!tuneAudio || tuneFailed || tuneAudio.error) return false;
      try {
        var p = tuneAudio.play();
        if (p && p.catch) {
          p.catch(function () {
            if (playing && musicOn && soundOn) startFallbackMusic();
          });
        }
        return true;
      } catch (_e) {
        tuneFailed = true;
        return false;
      }
    }

    function startFallbackMusic() {
      if (musicTimer) clearInterval(musicTimer);
      playChord();
      musicTimer = setInterval(playChord, 4000);
    }

    function stopFallbackMusic() {
      if (musicTimer) {
        clearInterval(musicTimer);
        musicTimer = null;
      }
    }

    function startMusic() {
      playing = true;
      ensure();
      startWind();
      initTune();
      if (!musicOn || !soundOn) {
        stopTune();
        stopFallbackMusic();
        return;
      }
      if (tuneAudio && !tuneFailed && !tuneAudio.error) {
        stopFallbackMusic();
        if (playTune()) return;
      }
      startFallbackMusic();
    }

    function stopMusic() {
      playing = false;
      stopTune();
      stopFallbackMusic();
      setWindLevel(0);
    }

    function setSettings(opts) {
      if (typeof opts.soundOn === 'boolean') soundOn = opts.soundOn;
      if (typeof opts.musicOn === 'boolean') musicOn = opts.musicOn;
      if (!soundOn || !musicOn) {
        stopTune();
        stopFallbackMusic();
      } else if (playing) {
        startMusic();
      }
      if (!soundOn) setWindLevel(0);
    }

    var stepAlt = false;

    return {
      ensure: ensure,
      setBrightnessProvider: function (fn) { brightnessProvider = fn; },
      setSettings: setSettings,
      startMusic: startMusic,
      stopMusic: stopMusic,
      setWindLevel: setWindLevel,
      uiClick: function () { beep(720, 0.06, 'sine', 0.06); },
      step: function () {
        stepAlt = !stepAlt;
        noiseHit(0.075, 'bandpass', stepAlt ? 540 : 760, 0.048);
        noiseHit(0.045, 'lowpass', 880, 0.025, 0.015);
      },
      collect: function (combo) {
        var b = 1174.66 + (combo || 1) * 44;
        beep(b, 0.45, 'sine', 0.12);
        beep(b * 1.5, 0.58, 'sine', 0.065);
        beep(b * 2, 0.28, 'sine', 0.032, 0.02);
        beep(1760, 0.36, 'triangle', 0.045, 0.07);
      },
      dash: function () {
        noiseHit(0.16, 'bandpass', 1100, 0.09);
        beep(780, 0.08, 'triangle', 0.065);
        beep(1180, 0.09, 'sine', 0.06, 0.04);
      },
      hold: function () {
        beep(329.63, 1.0, 'triangle', 0.075);
        beep(392.0, 1.0, 'triangle', 0.065, 0.05);
        beep(523.25, 1.2, 'sine', 0.055, 0.1);
      },
      hint: function () {
        beep(987.77, 0.1, 'sine', 0.085);
        beep(1318.5, 0.14, 'sine', 0.075, 0.07);
      },
      nearMiss: function () {
        beep(640, 0.08, 'triangle', 0.085);
        beep(960, 0.09, 'triangle', 0.08, 0.055);
      },
      bonus: function () {
        [987.77, 1318.5, 1567.98].forEach(function (fr, i) {
          beep(fr, 0.15, 'sine', 0.11, i * 0.065);
        });
      },
      shieldSave: function () {
        beep(440, 0.14, 'triangle', 0.11);
        beep(659.25, 0.18, 'sine', 0.09, 0.07);
      },
      bump: function () {
        toneDrop(150, 54, 0.26, 'sine', 0.2);
        noiseHit(0.15, 'lowpass', 300, 0.14);
      },
      cold: function () {
        toneDrop(210, 120, 0.28, 'triangle', 0.1);
      },
      intro: function () {
        beep(261.63, 1.2, 'triangle', 0.065);
        beep(329.63, 1.2, 'triangle', 0.058, 0.1);
        beep(392.0, 1.4, 'triangle', 0.058, 0.22);
      },
      crackle: function () {
        if (!soundOn) return;
        var n = 2 + Math.floor(Math.random() * 2);
        for (var i = 0; i < n; i++) {
          noiseHit(0.03 + Math.random() * 0.035, 'highpass', 1800, 0.022 + Math.random() * 0.025, Math.random() * 0.28);
        }
      },
      tutorialStep: function () {
        beep(659.25, 0.14, 'sine', 0.09);
        beep(987.77, 0.2, 'sine', 0.09, 0.08);
      },
      scarf: function () {
        [392.0, 523.25, 659.25, 783.99, 1046.5].forEach(function (fr, i) {
          beep(fr, 0.52, 'triangle', 0.1, i * 0.16);
        });
        beep(196.0, 1.7, 'sine', 0.085, 0.1);
        beep(130.81, 2.0, 'sine', 0.065, 0.2);
      },
      newBest: function () {
        beep(1174.66, 0.11, 'sine', 0.09);
        beep(1479.98, 0.15, 'sine', 0.09, 0.075);
      },
      brazierIgnite: function () {
        noiseHit(0.32, 'bandpass', 620, 0.13);
        noiseHit(0.22, 'highpass', 1800, 0.06, 0.05);
        beep(440.0, 0.32, 'triangle', 0.09, 0.02);
        beep(659.25, 0.44, 'sine', 0.1, 0.08);
        beep(880.0, 0.56, 'sine', 0.08, 0.14);
      },
      flarePulse: function () {
        toneDrop(260, 72, 0.34, 'sine', 0.17);
        noiseHit(0.24, 'bandpass', 1480, 0.09);
        beep(1046.5, 0.36, 'sine', 0.11, 0.03);
        beep(1567.98, 0.45, 'triangle', 0.085, 0.08);
        beep(2093.0, 0.38, 'sine', 0.055, 0.14);
      },
      iceCrack: function () {
        noiseHit(0.065, 'highpass', 2400, 0.085);
        beep(1860, 0.055, 'triangle', 0.05);
      },
      iceBreak: function () {
        toneDrop(240, 68, 0.32, 'triangle', 0.16);
        noiseHit(0.22, 'bandpass', 1950, 0.12);
        noiseHit(0.18, 'lowpass', 520, 0.11, 0.03);
      },
      windGust: function () {
        noiseHit(0.65, 'bandpass', 520, 0.11);
        noiseHit(0.55, 'bandpass', 980, 0.06, 0.12);
      },
      skateTick: function () {
        noiseHit(0.06, 'highpass', 2600, 0.032);
      },
      win: function () {
        [261.63, 329.63, 392.0, 523.25].forEach(function (fr) {
          beep(fr, 2.2, 'triangle', 0.07);
        });
        beep(130.81, 2.2, 'sine', 0.085);
        [523.25, 659.25, 783.99, 1046.5].forEach(function (fr, i) {
          beep(fr, 0.48, 'sine', 0.095, 0.14 + i * 0.12);
        });
      }
    };
  }

  NS.createAudio = createAudio;
})(window);
