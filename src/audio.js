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
    var masterGain = null;
    var dryBus = null;
    var shimmerSend = null;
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
        tuneAudio.volume = 0.62;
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

    function initGraph() {
      if (!ctx || masterGain) return;
      try {
        masterGain = ctx.createGain();
        masterGain.gain.value = soundOn ? 0.92 : 0;

        var dest = ctx.destination;
        if (typeof ctx.createDynamicsCompressor === 'function') {
          var comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 18;
          comp.ratio.value = 4;
          comp.attack.value = 0.008;
          comp.release.value = 0.18;
          masterGain.connect(comp);
          comp.connect(dest);
        } else {
          masterGain.connect(dest);
        }

        dryBus = ctx.createGain();
        dryBus.gain.value = 1.0;
        dryBus.connect(masterGain);

        // Warm winter shimmer echo bus (dual filtered delay taps for lush bell/hearth space)
        shimmerSend = ctx.createGain();
        shimmerSend.gain.value = 0.28;
        if (typeof ctx.createDelay === 'function') {
          var d1 = ctx.createDelay(0.6);
          d1.delayTime.value = 0.145;
          var d2 = ctx.createDelay(0.6);
          d2.delayTime.value = 0.235;
          var fb = ctx.createGain();
          fb.gain.value = 0.3;
          var lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 2750;
          var wet = ctx.createGain();
          wet.gain.value = 0.55;

          shimmerSend.connect(lp);
          lp.connect(d1);
          d1.connect(d2);
          d2.connect(fb);
          fb.connect(lp);
          d1.connect(wet);
          d2.connect(wet);
          wet.connect(masterGain);
        } else {
          shimmerSend.connect(masterGain);
        }
      } catch (_e) {
        masterGain = null;
        dryBus = null;
        shimmerSend = null;
      }
    }

    function ensure() {
      try {
        if (!ctx) {
          var AC = global.AudioContext || global.webkitAudioContext;
          if (AC) ctx = new AC();
        }
        if (ctx) initGraph();
        if (ctx && ctx.state === 'suspended') {
          var res = ctx.resume();
          if (res && res.catch) res.catch(function () {});
        }
      } catch (_e) {}
    }

    function outNode() {
      return dryBus || (ctx ? ctx.destination : null);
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

    function beep(freq, dur, type, vol, delay, wetAmount) {
      if (!soundOn) return;
      ensure();
      if (!ctx) return;
      var out = outNode();
      if (!out) return;
      try {
        var t0 = ctx.currentTime + (delay || 0);
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.value = freq;
        var peak = vol || 0.11;
        g.gain.setValueAtTime(0.0005, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.015, dur * 0.2));
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
        osc.connect(g);
        g.connect(out);
        if (wetAmount && shimmerSend) {
          var wg = ctx.createGain();
          wg.gain.value = wetAmount;
          g.connect(wg);
          wg.connect(shimmerSend);
        }
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      } catch (_e) {}
    }

    function toneDrop(f0, f1, dur, type, vol, delay, wetAmount) {
      if (!soundOn) return;
      ensure();
      if (!ctx) return;
      var out = outNode();
      if (!out) return;
      try {
        var t0 = ctx.currentTime + (delay || 0);
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
        g.gain.setValueAtTime(vol || 0.14, t0);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
        osc.connect(g);
        g.connect(out);
        if (wetAmount && shimmerSend) {
          var wg = ctx.createGain();
          wg.gain.value = wetAmount;
          g.connect(wg);
          wg.connect(shimmerSend);
        }
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      } catch (_e) {}
    }

    function noiseHit(dur, filterType, freq, vol, delay, endFreq) {
      if (!soundOn) return;
      ensure();
      if (!ctx) return;
      var out = outNode();
      var buf = getNoiseBuf();
      if (!buf || !out) return;
      try {
        var t0 = ctx.currentTime + (delay || 0);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = 0.74 + Math.random() * 0.52;
        var fl = ctx.createBiquadFilter();
        fl.type = filterType;
        fl.frequency.setValueAtTime(freq, t0);
        if (endFreq && endFreq > 40) {
          fl.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
        }
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.018, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
        src.connect(fl);
        fl.connect(g);
        g.connect(out);
        src.start(t0, Math.random() * 0.45);
        src.stop(t0 + dur + 0.03);
      } catch (_e) {}
    }

    function startWind() {
      if (!ctx || windSrc) return;
      var out = outNode();
      if (!out) return;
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
        windFilter.frequency.value = 390;
        windGain = ctx.createGain();
        windGain.gain.value = 0;
        windSrc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(out);
        windSrc.start();
      } catch (_e) {}
    }

    function setWindLevel(amount) {
      if (!windGain || !ctx) return;
      var target = soundOn ? Math.max(0, Math.min(0.075, amount)) : 0;
      try {
        windGain.gain.setTargetAtTime(target, ctx.currentTime, 0.35);
        if (windFilter) {
          windFilter.frequency.setTargetAtTime(300 + amount * 4400, ctx.currentTime, 0.4);
        }
      } catch (_e) {}
    }

    function playChord() {
      if (!musicOn || !soundOn || !playing) return;
      ensure();
      if (!ctx) return;
      var out = outNode();
      if (!out) return;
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
          g.gain.linearRampToValueAtTime(0.028, t0 + 0.65);
          g.gain.linearRampToValueAtTime(0, t0 + 3.85);
          o.connect(g);
          g.connect(out);
          if (shimmerSend) g.connect(shimmerSend);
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
        sg.gain.linearRampToValueAtTime(0.018, st + 0.05);
        sg.gain.exponentialRampToValueAtTime(0.001, st + 1.5);
        so.connect(sg);
        sg.connect(out);
        if (shimmerSend) sg.connect(shimmerSend);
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
        bg.gain.linearRampToValueAtTime(0.04, bt + 0.35);
        bg.gain.linearRampToValueAtTime(0, bt + 3.9);
        bo.connect(bg);
        bg.connect(out);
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
          mg.gain.linearRampToValueAtTime(0.022, mt + 0.06);
          mg.gain.exponentialRampToValueAtTime(0.001, mt + 1.15);
          mo.connect(mg);
          mg.connect(out);
          if (shimmerSend) mg.connect(shimmerSend);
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
      if (masterGain && ctx) {
        try {
          masterGain.gain.setTargetAtTime(soundOn ? 0.92 : 0, ctx.currentTime, 0.03);
        } catch (_e) {}
      }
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
      uiClick: function () {
        beep(740, 0.055, 'sine', 0.055, 0, 0.35);
        beep(1110, 0.045, 'triangle', 0.025, 0.01, 0.25);
      },
      step: function (deepSnow) {
        stepAlt = !stepAlt;
        // Organic winter snow crunch: soft muffled low thud + fine icy snow-crystal grit
        noiseHit(deepSnow ? 0.11 : 0.072, 'lowpass', deepSnow ? 360 : 480, deepSnow ? 0.055 : 0.036);
        noiseHit(0.052, 'bandpass', stepAlt ? 1180 : 1480, deepSnow ? 0.046 : 0.032, 0.012);
      },
      collect: function (combo) {
        var b = 1046.5 + Math.min(8, combo || 1) * 58;
        // Velvety harmonic lantern bell with winter shimmer tail
        beep(b, 0.56, 'sine', 0.11, 0, 0.9);
        beep(b * 1.004, 0.54, 'triangle', 0.045, 0.012, 0.85);
        beep(b * 1.5, 0.64, 'sine', 0.06, 0.028, 0.95);
        beep(b * 2, 0.36, 'sine', 0.032, 0.06, 0.9);
        beep(1760, 0.38, 'triangle', 0.038, 0.09, 0.8);
      },
      dash: function () {
        noiseHit(0.18, 'bandpass', 920, 0.095, 0, 1850);
        beep(760, 0.09, 'triangle', 0.058, 0, 0.55);
        beep(1180, 0.12, 'sine', 0.055, 0.035, 0.75);
      },
      hold: function () {
        // Warm enveloping hearth chord
        beep(329.63, 1.15, 'triangle', 0.068, 0, 0.85);
        beep(392.0, 1.15, 'triangle', 0.06, 0.045, 0.85);
        beep(493.88, 1.2, 'sine', 0.045, 0.09, 0.9);
        beep(587.33, 1.35, 'sine', 0.04, 0.14, 0.95);
      },
      hint: function () {
        beep(987.77, 0.12, 'sine', 0.075, 0, 0.8);
        beep(1318.5, 0.18, 'sine', 0.07, 0.07, 0.9);
      },
      nearMiss: function () {
        beep(640, 0.09, 'triangle', 0.075, 0, 0.65);
        beep(960, 0.11, 'sine', 0.072, 0.05, 0.8);
      },
      bonus: function () {
        [987.77, 1318.5, 1567.98, 1975.5].forEach(function (fr, i) {
          beep(fr, 0.22, 'sine', 0.095, i * 0.055, 0.9);
        });
      },
      shieldSave: function () {
        beep(440, 0.18, 'triangle', 0.095, 0, 0.8);
        beep(659.25, 0.24, 'sine', 0.085, 0.06, 0.9);
        beep(880, 0.28, 'sine', 0.055, 0.11, 0.9);
      },
      bump: function () {
        toneDrop(152, 52, 0.28, 'sine', 0.18);
        noiseHit(0.16, 'lowpass', 320, 0.12);
      },
      cold: function () {
        toneDrop(215, 118, 0.3, 'triangle', 0.095, 0, 0.5);
      },
      intro: function () {
        beep(261.63, 1.3, 'triangle', 0.06, 0, 0.85);
        beep(329.63, 1.3, 'triangle', 0.055, 0.1, 0.85);
        beep(392.0, 1.5, 'triangle', 0.055, 0.22, 0.9);
        beep(523.25, 1.6, 'sine', 0.04, 0.36, 0.95);
      },
      crackle: function () {
        if (!soundOn) return;
        // Cozy fireplace embers + occasional warm low wood snap
        noiseHit(0.08, 'lowpass', 240, 0.022, 0.02);
        var n = 2 + Math.floor(Math.random() * 2);
        for (var i = 0; i < n; i++) {
          noiseHit(0.026 + Math.random() * 0.032, 'highpass', 2100 + Math.random() * 700, 0.018 + Math.random() * 0.02, Math.random() * 0.28);
        }
      },
      tutorialStep: function () {
        beep(659.25, 0.16, 'sine', 0.082, 0, 0.75);
        beep(987.77, 0.24, 'sine', 0.082, 0.08, 0.85);
      },
      scarf: function () {
        [392.0, 523.25, 659.25, 783.99, 1046.5].forEach(function (fr, i) {
          beep(fr, 0.62, 'triangle', 0.09, i * 0.16, 0.95);
        });
        beep(196.0, 1.8, 'sine', 0.08, 0.1, 0.6);
        beep(130.81, 2.1, 'sine', 0.06, 0.2, 0.4);
      },
      newBest: function () {
        beep(1174.66, 0.14, 'sine', 0.085, 0, 0.85);
        beep(1479.98, 0.2, 'sine', 0.085, 0.075, 0.9);
      },
      brazierIgnite: function () {
        // Warm low-end fire bloom + crackling flare + cozy glowing fifths
        toneDrop(138, 62, 0.32, 'sine', 0.13);
        noiseHit(0.38, 'bandpass', 540, 0.13, 0, 1180);
        noiseHit(0.24, 'highpass', 2000, 0.055, 0.06);
        beep(293.66, 0.44, 'triangle', 0.075, 0.02, 0.85);
        beep(440.0, 0.52, 'triangle', 0.08, 0.07, 0.9);
        beep(659.25, 0.62, 'sine', 0.075, 0.13, 0.95);
        beep(880.0, 0.68, 'sine', 0.055, 0.2, 0.95);
      },
      flarePulse: function () {
        // Radiant golden shockwave + harmonic shimmer bloom
        toneDrop(240, 58, 0.38, 'sine', 0.17, 0, 0.4);
        noiseHit(0.28, 'bandpass', 1100, 0.09, 0, 2400);
        beep(783.99, 0.42, 'triangle', 0.095, 0.02, 0.95);
        beep(1174.66, 0.48, 'sine', 0.09, 0.06, 0.95);
        beep(1567.98, 0.54, 'sine', 0.075, 0.11, 1.0);
        beep(2093.0, 0.44, 'sine', 0.048, 0.16, 1.0);
      },
      iceCrack: function () {
        noiseHit(0.06, 'highpass', 2650, 0.082);
        beep(2040, 0.06, 'triangle', 0.045, 0, 0.6);
      },
      iceBreak: function () {
        toneDrop(235, 62, 0.34, 'triangle', 0.15, 0, 0.45);
        noiseHit(0.24, 'bandpass', 2100, 0.115, 0, 900);
        noiseHit(0.2, 'lowpass', 480, 0.1, 0.03);
      },
      windGust: function () {
        // Dramatic sweeping blizzard howl + faint eerie wind whistle overtone
        noiseHit(0.85, 'bandpass', 340, 0.105, 0, 960);
        noiseHit(0.75, 'bandpass', 1020, 0.055, 0.14, 460);
        toneDrop(540, 390, 0.72, 'sine', 0.022, 0.08, 0.9);
      },
      skateTick: function () {
        noiseHit(0.065, 'bandpass', 3100, 0.034, 0, 2200);
        beep(2240, 0.04, 'sine', 0.015, 0.01, 0.65);
      },
      win: function () {
        [261.63, 329.63, 392.0, 523.25].forEach(function (fr) {
          beep(fr, 2.3, 'triangle', 0.065, 0, 0.9);
        });
        beep(130.81, 2.3, 'sine', 0.08, 0, 0.4);
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (fr, i) {
          beep(fr, 0.56, 'sine', 0.085, 0.14 + i * 0.11, 0.95);
        });
      }
    };
  }

  NS.createAudio = createAudio;
})(window);
