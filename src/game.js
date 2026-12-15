(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  function createGame(opts) {
    var renderer = opts.renderer;
    var audio = opts.audio;
    var saved = opts.saved;
    var callbacks = opts.callbacks || {};

    var W = NS.WORLD.W;
    var H = NS.WORLD.H;
    var START = NS.WORLD.START;
    var SHELTER = NS.WORLD.SHELTER;
    var CHAPTERS = NS.CHAPTERS;

    var g = {
      state: 'title', // 'title' | 'playing' | 'paused' | 'won' | 'finished' | 'tutorial_won'
      isTutorial: false,
      tutorialStep: 0, // 0: move, 1: dash, 2: hold, 3: shelter
      tutorialHoldTime: 0,
      tutorialDashed: false,
      chapter: 0, // 0..2
      tick: 0,
      player: { x: START.x, y: START.y, r: 28, face: 1 },
      moving: false,
      stride: 0,
      keys: { up: false, down: false, left: false, right: false },
      pointerTarget: null,
      lights: [],
      shadows: [],
      particles: [],
      confetti: [],
      floaters: [],
      ghosts: [],
      footprints: [],
      footprintAcc: 0,
      stepAcc: 0,
      collected: 0,
      totalLights: 3,
      bumps: 0,
      levelBumps: 0,
      seconds: 0,
      elapsedInLevel: 0,
      winGlow: 0,
      warmth: 100,
      storm: 0.24,
      displayStorm: 0.24,
      shelterActive: false,
      coldWarned: false,
      stormWarnLevel: 0,
      scarfGiven: false,
      scarfBeat: 0,
      score: 0,
      levelScoreStart: 0,
      bestScore: saved.bestScore || 0,
      combo: 0,
      bestCombo: 0,
      comboTimer: 0,
      hasShield: false,
      invuln: 0,
      shake: 0,
      bonus: null,
      bonusTimer: 0,
      bonusSpawned: false,
      dashCd: 0,
      dashActive: 0,
      dashDx: 1,
      dashDy: 0,
      holding: false,
      holdFx: 0,
      hintTime: 0,
      hintCd: 0,
      helpLevel: 0,
      breathe: 0,
      collectFlash: 0,
      newBestShown: false,
      nearMsgCd: 0,
      crackleTimer: 0,
      talkTimer: 9,
      bubble: null,
      nearestTarget: null,
      foundStory: [],
      levelStars: saved.levelStars.slice(),
      settings: Object.assign({}, saved.settings)
    };

    audio.setSettings({
      soundOn: g.settings.soundOn,
      musicOn: g.settings.musicOn
    });
    audio.setBrightnessProvider(function () {
      return g.totalLights > 0 ? g.collected / g.totalLights : 0;
    });

    function persist() {
      saved.bestScore = g.bestScore;
      saved.levelStars = g.levelStars.slice();
      saved.settings = Object.assign({}, g.settings);
      NS.storage.save(saved);
    }

    function emit(name, payload) {
      if (callbacks[name]) callbacks[name](payload);
    }

    function addFloater(x, y, text, color) {
      g.floaters.push({ x: x, y: y, text: text, color: color || '#ffd970', life: 1 });
    }

    function burst(x, y, count, color) {
      count = count || 18;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = 0.7 + Math.random() * 2.1;
        g.particles.push({
          x: x,
          y: y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 1,
          color: color || null
        });
      }
    }

    function setBubble(text, dur) {
      g.bubble = { text: text, life: dur || 3.4 };
    }

    function farFrom(x, y, pts, dist) {
      for (var i = 0; i < pts.length; i++) {
        var dx = pts[i].x - x;
        var dy = pts[i].y - y;
        if (dx * dx + dy * dy < dist * dist) return false;
      }
      return true;
    }

    function nearestObjective() {
      if (g.isTutorial) {
        if (g.tutorialStep === 2) return null;
        if (g.shelterActive) return { x: SHELTER.x, y: SHELTER.y };
      }
      if (g.shelterActive) return { x: SHELTER.x, y: SHELTER.y };
      var best = null;
      var bd = 1e9;
      for (var i = 0; i < g.lights.length; i++) {
        var L = g.lights[i];
        if (L.taken) continue;
        var dx = L.x - g.player.x;
        var dy = L.y - g.player.y;
        var d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = L;
        }
      }
      return best;
    }

    function addScore(pts, x, y, label) {
      if (g.isTutorial) {
        if (x !== undefined) addFloater(x, y, label || ('+' + pts), '#ffd970');
        return;
      }
      g.score += pts;
      if (g.bestScore > 0 && g.score > g.bestScore && !g.newBestShown && g.state === 'playing') {
        g.newBestShown = true;
        addFloater(g.player.x, g.player.y - 54, 'NEW BEST!', '#8ce8b0');
        audio.newBest();
      }
      if (x !== undefined) addFloater(x, y, label || ('+' + pts), '#ffd970');
      emit('hud', g);
    }

    function resetCommonState() {
      g.collected = 0;
      g.seconds = 0;
      g.elapsedInLevel = 0;
      g.winGlow = 0;
      g.combo = 0;
      g.comboTimer = 0;
      g.invuln = 0;
      g.shake = 0;
      g.levelBumps = 0;
      g.levelScoreStart = g.score;
      g.bonus = null;
      g.bonusTimer = 0;
      g.bonusSpawned = false;
      g.floaters = [];
      g.ghosts = [];
      g.particles = [];
      g.confetti = [];
      g.footprints = [];
      g.footprintAcc = 0;
      g.dashCd = 0;
      g.dashActive = 0;
      g.player.x = START.x;
      g.player.y = START.y;
      g.pointerTarget = null;
      g.warmth = 100;
      g.shelterActive = false;
      g.coldWarned = false;
      g.stormWarnLevel = 0;
      g.helpLevel = 0;
      g.newBestShown = false;
      g.nearMsgCd = 0;
      g.collectFlash = 0;
      g.hintTime = 0;
      g.hintCd = 0;
      g.bubble = null;
      g.talkTimer = 10;
      g.breathe = 0;
      g.scarfGiven = false;
      g.scarfBeat = 0;
      g.holding = false;
      g.holdFx = 0;
    }

    function setupTutorial() {
      g.isTutorial = true;
      g.tutorialStep = 0;
      g.tutorialHoldTime = 0;
      g.tutorialDashed = false;
      resetCommonState();
      g.totalLights = 2;
      g.storm = 0.16;
      g.displayStorm = 0.16;
      g.lights = [
        { x: 295, y: 405, taken: false, p: 0.4, first: true }
      ];
      g.shadows = [];
      g.nearestTarget = nearestObjective();
      emit('tutorial', { step: 0 });
      emit('hud', g);
    }

    function advanceTutorialStep(nextStep) {
      g.tutorialStep = nextStep;
      audio.tutorialStep();
      if (nextStep === 1) {
        // Spawn a slow vertical patrol frost shadow and a lantern just beyond it
        g.lights.push({ x: 640, y: 268, taken: false, p: 1.8, first: true });
        g.shadows = [{
          x: 472,
          y: 320,
          r: 25,
          horiz: false,
          min: 190,
          max: 430,
          pos: 320,
          dir: -1,
          speed: 0.62,
          nearCd: 0
        }];
        setBubble('Watch the frost path. Dash across!', 3.6);
        emit('toast', { icon: 'dash', text: 'Press Space to Dash past the shadow.' });
      } else if (nextStep === 2) {
        g.shadows = [];
        g.warmth = 54;
        g.tutorialHoldTime = 0;
        setBubble('Cold gust! Let us hold hands.', 3.6);
        emit('toast', { icon: 'hands', text: 'Press E and stand still to warm up together.' });
      } else if (nextStep === 3) {
        g.holding = false;
        g.warmth = Math.max(g.warmth, 85);
        g.shelterActive = true;
        burst(SHELTER.x, SHELTER.y, 24);
        audio.bonus();
        setBubble('The cabin is lit! Let us go inside.', 3.6);
        emit('toast', { icon: 'cabin', text: 'Follow the golden trail into the cabin.' });
      }
      g.nearestTarget = nearestObjective();
      emit('tutorial', { step: nextStep });
      emit('hud', g);
    }

    function setupChapter(chIndex) {
      g.isTutorial = false;
      g.chapter = Math.max(0, Math.min(CHAPTERS.length - 1, chIndex));
      resetCommonState();
      var cfg = CHAPTERS[g.chapter];
      g.totalLights = cfg.lights;
      g.storm = 0.24 + g.chapter * 0.12;
      g.displayStorm = g.storm;

      // Deterministic-feeling safe placement of lanterns away from Start, Shelter & pine trunks
      var treeObstacles = renderer.getClearingTrees ? renderer.getClearingTrees() : [];
      g.lights = [];
      var guard = 0;
      while (g.lights.length < cfg.lights && guard < 900) {
        guard++;
        var lx = 88 + Math.random() * (W - 176);
        var ly = 72 + Math.random() * (H - 144);
        if (!farFrom(lx, ly, [START], 140)) continue;
        if (!farFrom(lx, ly, [SHELTER], 115)) continue;
        if (!farFrom(lx, ly, g.lights, 118)) continue;
        if (guard < 650 && !farFrom(lx, ly, treeObstacles, 44)) continue;
        g.lights.push({ x: lx, y: ly, taken: false, p: Math.random() * Math.PI * 2, first: false });
      }
      if (g.chapter === 0 && g.lights.length > 0) {
        g.lights[0].x = START.x + 125;
        g.lights[0].y = START.y - 78;
        g.lights[0].first = true;
      }

      // Patrol shadows away from starting clearing
      g.shadows = [];
      for (var i = 0; i < cfg.shadows; i++) {
        var horiz = i % 2 === 0;
        var sx = 190 + Math.random() * (W - 340);
        var sy = 96 + Math.random() * (H - 210);
        if (!farFrom(sx, sy, [START], 150)) {
          sx = Math.min(W - 180, sx + 170);
          sy = Math.max(100, sy - 110);
        }
        g.shadows.push({
          x: sx,
          y: sy,
          r: 25,
          horiz: horiz,
          min: horiz ? Math.max(70, sx - 145) : Math.max(60, sy - 108),
          max: horiz ? Math.min(W - 70, sx + 145) : Math.min(H - 60, sy + 108),
          pos: horiz ? sx : sy,
          dir: Math.random() < 0.5 ? 1 : -1,
          speed: cfg.speed * (0.86 + Math.random() * 0.34),
          nearCd: 0
        });
      }
      if (cfg.chaser) {
        g.shadows.push({
          x: W - 110,
          y: 120,
          r: 26,
          chaser: true,
          speed: cfg.speed * 0.54,
          nearCd: 0,
          dir: 1,
          horiz: false
        });
      }

      g.nearestTarget = nearestObjective();
      emit('hud', g);
    }

    function setupPreviewScene() {
      setupChapter(0);
      g.state = 'title';
      emit('state', { state: g.state });
      emit('hud', g);
    }

    function startTutorial() {
      setupTutorial();
      g.state = 'playing';
      audio.ensure();
      audio.startMusic();
      audio.intro();
      setBubble('Let us find the first lantern.', 3.2);
      emit('state', { state: g.state });
      emit('hud', g);
    }

    function startChapter(chIndex, optsStart) {
      optsStart = optsStart || {};
      if (optsStart.resetRun) {
        g.score = 0;
        g.bumps = 0;
        g.bestCombo = 0;
        g.hasShield = false;
        g.foundStory = [];
      }
      if (chIndex === 1 || chIndex === 2) {
        saved.continueChapter = chIndex;
      } else if (chIndex === 0 && optsStart.resetRun) {
        saved.continueChapter = null;
      }
      persist();

      setupChapter(chIndex);
      g.state = 'playing';
      audio.ensure();
      audio.startMusic();
      if (chIndex === 0) audio.intro();
      var cfg = CHAPTERS[g.chapter];
      setBubble(cfg.startBubble, 3.6);
      emit('toast', { icon: 'lantern', text: cfg.shortTitle + ' - ' + cfg.title });
      emit('state', { state: g.state });
      emit('hud', g);
    }

    function skipTutorial() {
      saved.tutorialDone = true;
      persist();
      startChapter(0, { resetRun: true });
    }

    function pause() {
      if (g.state !== 'playing') return;
      g.state = 'paused';
      audio.stopMusic();
      g.keys.up = g.keys.down = g.keys.left = g.keys.right = false;
      g.pointerTarget = null;
      emit('state', { state: g.state });
      emit('hud', g);
    }

    function resume() {
      if (g.state !== 'paused') return;
      g.state = 'playing';
      audio.startMusic();
      emit('state', { state: g.state });
      emit('hud', g);
    }

    function returnToTitle() {
      audio.stopMusic();
      setupPreviewScene();
    }

    function restartLevel() {
      if (g.isTutorial) {
        startTutorial();
      } else {
        g.score = g.levelScoreStart;
        startChapter(g.chapter, { resetRun: false });
      }
    }

    function tryDash() {
      if (g.state !== 'playing' || g.dashCd > 0) return;
      g.dashCd = 2.8;
      g.holding = false;
      g.dashActive = 0.24;
      var dx = 0;
      var dy = 0;
      if (g.keys.left) dx -= 1;
      if (g.keys.right) dx += 1;
      if (g.keys.up) dy -= 1;
      if (g.keys.down) dy += 1;
      if (!dx && !dy && g.pointerTarget) {
        var pdx = g.pointerTarget.x - g.player.x;
        var pdy = g.pointerTarget.y - g.player.y;
        var pd = Math.sqrt(pdx * pdx + pdy * pdy);
        if (pd > 6) { dx = pdx / pd; dy = pdy / pd; }
      }
      if (!dx && !dy) {
        if (g.nearestTarget) {
          var tdx = g.nearestTarget.x - g.player.x;
          var tdy = g.nearestTarget.y - g.player.y;
          var tl = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
          dx = tdx / tl;
          dy = tdy / tl;
        } else {
          dx = g.player.face;
          dy = 0;
        }
      }
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      g.dashDx = dx / len;
      g.dashDy = dy / len;
      audio.dash();
      burst(g.player.x, g.player.y, 14);
      g.ghosts.push({ x: g.player.x, y: g.player.y, life: 1 });
      if (g.isTutorial && g.tutorialStep === 1) {
        g.tutorialDashed = true;
        addFloater(g.player.x, g.player.y - 38, 'DASH!', '#ffd970');
      }
      emit('hud', g);
    }

    function toggleHoldHands() {
      if (g.state !== 'playing') return;
      g.holding = !g.holding;
      if (g.holding) {
        g.pointerTarget = null;
        audio.hold();
        setBubble('Warm hands, warm hearts.', 2.8);
        emit('toast', { icon: 'hands', text: 'Holding hands: stand still to restore warmth.' });
      }
      emit('hud', g);
    }

    function triggerHint() {
      if (g.state !== 'playing' || g.hintCd > 0) return;
      g.hintTime = 6;
      g.hintCd = 11;
      audio.hint();
      var tg = nearestObjective();
      if (tg) {
        var steps = Math.max(1, Math.round(Math.hypot(tg.x - g.player.x, tg.y - g.player.y) / 40));
        emit('toast', {
          icon: 'hint',
          text: (g.shelterActive ? 'Shelter' : 'Next lantern') + ' is ~' + steps + ' steps away. Cold paused.'
        });
      }
      emit('hud', g);
    }

    function bumpPlayer() {
      if (g.invuln > 0) return;
      if (g.hasShield) {
        g.hasShield = false;
        g.invuln = 2;
        g.shake = 9;
        audio.shieldSave();
        burst(g.player.x, g.player.y, 18, '#7ce8d8');
        addFloater(g.player.x, g.player.y - 34, 'SHIELD SAVED!', '#7ce8d8');
        emit('toast', { icon: 'shield', text: 'Your frost shield absorbed the hit.' });
        emit('hud', g);
        return;
      }

      if (g.isTutorial) {
        g.invuln = 1.6;
        g.shake = 8;
        audio.bump();
        g.player.x = 325;
        g.player.y = 385;
        g.pointerTarget = null;
        setBubble('Try pressing Space to dash past!', 3.2);
        emit('toast', { icon: 'dash', text: 'Press Space to dash right past the shadow.' });
        return;
      }

      g.bumps++;
      g.levelBumps++;
      g.combo = 0;
      g.holding = false;
      g.warmth = Math.max(8, g.warmth - 12);
      g.shake = 12;
      g.breathe = 2.4;
      g.invuln = 2.2;
      g.player.x = START.x;
      g.player.y = START.y;
      g.pointerTarget = null;
      audio.bump();
      setBubble('Breathe in... I have you.', 2.6);
      emit('toast', { icon: 'hands', text: 'Lights kept. Cold pauses while you catch your breath.' });
      emit('hud', g);
    }

    function tooCold() {
      g.warmth = 48;
      g.combo = 0;
      g.shake = 10;
      g.invuln = 1.5;
      g.breathe = 2.4;
      g.coldWarned = false;
      g.player.x = START.x;
      g.player.y = START.y;
      g.pointerTarget = null;
      audio.cold();
      setBubble('Huddle close. Warmth is back.', 2.8);
      emit('toast', { icon: 'flame', text: 'Too cold! Huddled together to recover. Lights kept.' });
      emit('hud', g);
    }

    function calcStars() {
      var s = 1;
      if (g.levelBumps === 0) s++;
      if (g.seconds <= 48) s++;
      return Math.min(3, s);
    }

    function reportOwaScore(finalRun) {
      try {
        if (!global.OWA || typeof global.OWA.score !== 'function') return;
        if (g.score > 0) {
          global.OWA.score(Math.round(g.score), { unit: 'pts', board: 'journey' });
        }
        if (typeof global.OWA.event === 'function') {
          global.OWA.event(finalRun ? 'journey_complete' : 'chapter_complete', {
            chapter: g.chapter + 1,
            score: Math.round(g.score),
            stars: g.levelStars[g.chapter],
            pace: g.settings.pace
          });
        }
      } catch (_e) {}
    }

    function winLevel() {
      for (var i = 0; i < 48; i++) {
        g.confetti.push({
          x: Math.random() * W,
          y: -12 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 1.4,
          vy: 1.1 + Math.random() * 2.1,
          c: ['#f0b429', '#38b8a8', '#e04c3e', '#ffe082', '#eef6fc'][i % 5],
          r: 3 + Math.random() * 4
        });
      }
      burst(g.player.x, g.player.y - 8, 22);
      audio.win();

      if (g.isTutorial) {
        saved.tutorialDone = true;
        persist();
        g.state = 'tutorial_won';
        emit('state', { state: g.state });
        emit('hud', g);
        return;
      }

      var timeBonus = Math.max(0, 120 - Math.floor(g.seconds)) * 2;
      if (timeBonus > 0) g.score += timeBonus;
      var perfect = g.levelBumps === 0;
      if (perfect) g.score += 200;
      if (g.score > g.bestScore) g.bestScore = g.score;

      var stars = calcStars();
      g.levelStars[g.chapter] = Math.max(g.levelStars[g.chapter], stars);
      var finished = g.chapter >= CHAPTERS.length - 1;
      g.state = finished ? 'finished' : 'won';
      saved.tutorialDone = true;
      saved.continueChapter = finished ? null : g.chapter + 1;
      persist();

      // Report live session score (never stale persisted bestScore) to Open Web Arcade
      reportOwaScore(finished);

      if (finished) {
        for (var ci = 0; ci < 5; ci++) {
          setTimeout(audio.crackle, 700 + ci * 460);
        }
      }

      emit('win', {
        finished: finished,
        chapter: g.chapter,
        stars: stars,
        score: g.score,
        timeBonus: timeBonus,
        perfect: perfect,
        seconds: g.seconds,
        levelBumps: g.levelBumps,
        bestCombo: Math.max(1, g.bestCombo)
      });
      emit('state', { state: g.state });
      emit('hud', g);
    }

    function updateSetting(key, value) {
      g.settings[key] = value;
      if (key === 'soundOn' || key === 'musicOn') {
        audio.setSettings({ soundOn: g.settings.soundOn, musicOn: g.settings.musicOn });
      }
      if (key === 'clickToMove' && !value) {
        g.pointerTarget = null;
      }
      persist();
      emit('settings', g.settings);
      emit('hud', g);
    }

    function update(dt) {
      g.tick++;

      // Smooth atmospheric updates even on title / win screens
      if (g.state === 'won' || g.state === 'finished' || g.state === 'tutorial_won') {
        g.displayStorm += (0.03 - g.displayStorm) * 0.025;
        if (g.state === 'finished' && g.winGlow < 0.34) g.winGlow += 0.004;
      } else if (g.state === 'title') {
        g.displayStorm = 0.22;
      } else {
        g.displayStorm += (g.storm - g.displayStorm) * 0.05;
      }

      // Update transient FX even after win
      for (var pi = g.particles.length - 1; pi >= 0; pi--) {
        var p = g.particles[pi];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.02;
        p.life -= 0.03;
        if (p.life <= 0) g.particles.splice(pi, 1);
      }
      for (var ci = g.confetti.length - 1; ci >= 0; ci--) {
        var c = g.confetti[ci];
        c.x += c.vx;
        c.y += c.vy;
        if (c.y > H + 20) g.confetti.splice(ci, 1);
      }
      for (var fli = g.floaters.length - 1; fli >= 0; fli--) {
        var fl = g.floaters[fli];
        fl.y -= 0.65;
        fl.life -= 0.017;
        if (fl.life <= 0) g.floaters.splice(fli, 1);
      }
      for (var gi = g.ghosts.length - 1; gi >= 0; gi--) {
        g.ghosts[gi].life -= 0.035;
        if (g.ghosts[gi].life <= 0) g.ghosts.splice(gi, 1);
      }
      for (var fpi = g.footprints.length - 1; fpi >= 0; fpi--) {
        g.footprints[fpi].life -= dt * 0.14;
        if (g.footprints[fpi].life <= 0) g.footprints.splice(fpi, 1);
      }
      if (g.collectFlash > 0) g.collectFlash = Math.max(0, g.collectFlash - dt * 1.4);
      if (g.bubble && g.bubble.life > 0) g.bubble.life -= dt;

      if (g.state !== 'playing') {
        audio.setWindLevel(g.state === 'finished' ? 0.002 : 0);
        return;
      }

      g.seconds += dt;
      g.elapsedInLevel += dt;

      // Shelter hearth crackle proximity
      g.crackleTimer -= dt;
      if (g.crackleTimer <= 0) {
        var dShelter = Math.hypot(SHELTER.x - g.player.x, SHELTER.y - g.player.y);
        if (dShelter < (g.shelterActive ? 290 : 190)) {
          g.crackleTimer = 0.38 + Math.random() * 0.5;
          audio.crackle();
        } else {
          g.crackleTimer = 0.35;
        }
      }

      var cosy = g.settings.pace === 'cosy';
      if (!g.isTutorial) {
        g.storm = Math.min(
          1,
          0.24 + g.chapter * 0.12 + g.elapsedInLevel * 0.0058 * (cosy ? 0.68 : 1) + g.collected * 0.05
        );
        if (g.stormWarnLevel < 1 && g.storm >= 0.58) {
          g.stormWarnLevel = 1;
          emit('toast', { icon: 'wind', text: 'Wind rising. Gather a lantern to stay warm.' });
        } else if (g.stormWarnLevel < 2 && g.storm >= 0.82) {
          g.stormWarnLevel = 2;
          emit('toast', { icon: 'snowflake', text: 'Blizzard building. Stay close to the lights.' });
        }

        if (g.elapsedInLevel > 4 && g.hintTime <= 0 && g.breathe <= 0) {
          g.warmth -= (1.15 + g.storm * 3.4) * dt * (cosy ? 0.6 : 1);
        }

        var wantHelp = g.levelBumps >= 4 ? 2 : g.levelBumps >= 2 ? 1 : 0;
        if (wantHelp > g.helpLevel) {
          g.helpLevel = wantHelp;
          emit('toast', { icon: 'hands', text: 'Shadows eased slightly. Keep going together.' });
        }
      }

      if (g.nearMsgCd > 0) g.nearMsgCd -= dt;
      if (g.breathe > 0) g.breathe = Math.max(0, g.breathe - dt);
      if (g.scarfBeat > 0) {
        g.scarfBeat = Math.max(0, g.scarfBeat - dt);
        if (Math.random() < dt * 9) {
          g.particles.push({
            x: g.player.x + (Math.random() * 48 - 24),
            y: g.player.y - 8 - Math.random() * 20,
            vx: 0,
            vy: -0.36,
            life: 1,
            color: '#ffd970'
          });
        }
      }

      if (!g.isTutorial) {
        g.talkTimer -= dt;
        if (g.talkTimer <= 0) {
          g.talkTimer = 16 + Math.random() * 7;
          if (!g.bubble || g.bubble.life <= 0) {
            setBubble(NS.AMBIENT_TALK[Math.floor(Math.random() * NS.AMBIENT_TALK.length)], 3.0);
          }
        }
      }

      if (g.hintTime > 0) g.hintTime = Math.max(0, g.hintTime - dt);
      if (g.hintCd > 0) g.hintCd = Math.max(0, g.hintCd - dt);
      if (g.invuln > 0) g.invuln = Math.max(0, g.invuln - dt);
      if (g.shake > 0) g.shake = Math.max(0, g.shake - dt * 28);
      if (g.comboTimer > 0) {
        g.comboTimer -= dt;
        if (g.comboTimer <= 0) { g.combo = 0; g.comboTimer = 0; }
      }
      if (g.dashCd > 0) g.dashCd = Math.max(0, g.dashCd - dt);
      if (g.dashActive > 0) g.dashActive = Math.max(0, g.dashActive - dt);

      if (!g.isTutorial) {
        if (g.warmth < 30 && !g.coldWarned) {
          g.coldWarned = true;
          emit('toast', { icon: 'flame', text: 'Warmth low. Find a lantern or press E to hold hands.' });
        }
        if (g.warmth <= 0) tooCold();

        // Optional Golden Starlight bonus spawn
        if (!g.bonusSpawned && g.elapsedInLevel > 6.5) {
          g.bonusSpawned = true;
          g.bonusTimer = 7;
          g.bonus = { x: 130 + Math.random() * (W - 260), y: 86 + Math.random() * (H - 172) };
          emit('toast', { icon: 'spark', text: 'Golden starlight appeared! +150 & Frost Shield.' });
          audio.bonus();
        }
        if (g.bonus) {
          g.bonusTimer -= dt;
          if (g.bonusTimer <= 0) g.bonus = null;
        }
      }

      // Wind audio modulation
      audio.setWindLevel(g.scarfBeat > 0 ? 0 : (0.01 + g.displayStorm * 0.048));

      // Movement calculation (dt-normalized to 60fps baseline)
      var fever = g.combo >= 3;
      var moveSpeed = 225 * (fever ? 1.18 : 1) * (g.dashActive > 0 ? 2.45 : 1) * (g.scarfBeat > 0 ? 0.45 : 1);
      var dx = 0;
      var dy = 0;
      if (g.keys.left) dx -= 1;
      if (g.keys.right) dx += 1;
      if (g.keys.up) dy -= 1;
      if (g.keys.down) dy += 1;
      if (dx === 0 && dy === 0 && g.pointerTarget && g.settings.clickToMove) {
        var pdx = g.pointerTarget.x - g.player.x;
        var pdy = g.pointerTarget.y - g.player.y;
        var pdist = Math.hypot(pdx, pdy);
        if (pdist > 8) {
          dx = pdx / pdist;
          dy = pdy / pdist;
        }
      } else if (dx || dy) {
        var len = Math.hypot(dx, dy);
        dx /= len;
        dy /= len;
      }

      if (dx) g.player.face = dx > 0 ? 1 : -1;
      if (g.dashActive > 0) {
        if (dx || dy) { g.dashDx = dx; g.dashDy = dy; }
        else { dx = g.dashDx; dy = g.dashDy; }
        if (Math.random() < 0.65) g.ghosts.push({ x: g.player.x, y: g.player.y, life: 0.72 });
      }

      g.moving = Boolean(dx || dy);
      if (g.moving) {
        var stepDist = moveSpeed * dt;
        g.player.x = Math.max(g.player.r + 12, Math.min(W - g.player.r - 12, g.player.x + dx * stepDist));
        g.player.y = Math.max(g.player.r + 16, Math.min(H - g.player.r - 12, g.player.y + dy * stepDist));
        g.stride += dt * (g.dashActive > 0 ? 18 : 10.5);

        g.stepAcc += stepDist;
        if (g.stepAcc > 28) {
          g.stepAcc = 0;
          audio.step();
        }
        g.footprintAcc += stepDist;
        if (g.footprintAcc > 18) {
          g.footprintAcc = 0;
          var ang = Math.atan2(dy, dx);
          g.footprints.push({ x: g.player.x - 10, y: g.player.y + 21, ang: ang, life: 1 });
          g.footprints.push({ x: g.player.x + 10, y: g.player.y + 21, ang: ang, life: 1 });
          if (g.footprints.length > 64) g.footprints.splice(0, 2);
        }
        if (g.combo >= 2 && Math.random() < 0.35) {
          g.particles.push({ x: g.player.x + (Math.random() * 14 - 7), y: g.player.y + 15, vx: -dx * 0.4, vy: 0.3, life: 0.55 });
        }
      } else {
        g.stepAcc = 18;
      }

      // Hold Hands mechanic (standing still together warms you up!)
      if (g.holding && g.moving) g.holding = false;
      if (g.holding) {
        var rate = g.isTutorial ? 16 : 3.2;
        g.warmth = Math.min(90, g.warmth + rate * dt);
        g.holdFx -= dt;
        if (g.holdFx <= 0) {
          g.holdFx = 1.1;
          addFloater(g.player.x, g.player.y - 52, '+WARMTH', '#ff9e86');
          burst(g.player.x, g.player.y - 6, 6, '#ffb28c');
        }
        if (g.isTutorial && g.tutorialStep === 2) {
          g.tutorialHoldTime += dt;
          if (g.tutorialHoldTime >= 1.35 || g.warmth >= 80) {
            advanceTutorialStep(3);
          }
        }
      }

      // Update shadows
      var stepScale = dt * 60;
      for (var si = 0; si < g.shadows.length; si++) {
        var s = g.shadows[si];
        if (s.nearCd > 0) s.nearCd -= dt;
        if (g.scarfBeat > 0) continue;
        var helpMult = g.helpLevel === 2 ? 0.68 : g.helpLevel === 1 ? 0.85 : 1;
        var paceMult = cosy ? 0.8 : 1;
        if (s.chaser) {
          var cdx = g.player.x - s.x;
          var cdy = g.player.y - s.y;
          var cl = Math.hypot(cdx, cdy) || 1;
          var cs = s.speed * (1 + g.collected * 0.14) * paceMult * helpMult * stepScale;
          s.x += (cdx / cl) * cs;
          s.y += (cdy / cl) * cs;
          s.dir = cdx >= 0 ? 1 : -1;
        } else {
          var su = (1 + g.collected * 0.18) * paceMult * helpMult * stepScale;
          s.pos += s.dir * s.speed * su;
          if (s.pos > s.max) { s.pos = s.max; s.dir = -1; }
          if (s.pos < s.min) { s.pos = s.min; s.dir = 1; }
          if (s.horiz) s.x = s.pos;
          else s.y = s.pos;
        }
      }

      // Golden bonus pickup
      if (g.bonus) {
        if (Math.hypot(g.bonus.x - g.player.x, g.bonus.y - g.player.y) < g.player.r + 20) {
          g.hasShield = true;
          g.bonus = null;
          burst(g.player.x, g.player.y, 20, '#80efe0');
          audio.bonus();
          addScore(150, g.player.x, g.player.y - 30, '+150 SHIELD');
          emit('toast', { icon: 'shield', text: 'Golden starlight! +150 and Frost Shield active.' });
        }
      }

      // Gentle magnetic pull toward nearby lanterns & active shelter
      for (var li = 0; li < g.lights.length; li++) {
        var L = g.lights[li];
        if (L.taken) continue;
        var mdx = L.x - g.player.x;
        var mdy = L.y - g.player.y;
        var md = Math.hypot(mdx, mdy);
        if (md < 96 && md > 1) {
          g.player.x += (mdx / md) * 0.9 * stepScale;
          g.player.y += (mdy / md) * 0.9 * stepScale;
        }
        if (md < g.player.r + 22) {
          // Dash step: the lantern beyond the shadow is only collected after a real dash
          if (g.isTutorial && g.tutorialStep === 1 && !g.tutorialDashed) {
            setBubble('Press Space to dash across first!', 2.2);
            continue;
          }
          L.taken = true;
          g.collected++;
          g.warmth = Math.min(100, g.warmth + 30);
          if (g.warmth > 40) g.coldWarned = false;
          g.combo = g.comboTimer > 0 ? g.combo + 1 : 1;
          g.comboTimer = 8;
          g.collectFlash = 1;
          if (g.combo > g.bestCombo) g.bestCombo = g.combo;
          var pts = 100 * g.combo * (g.combo >= 3 ? 2 : 1);
          burst(L.x, L.y, 24);
          audio.collect(g.combo);

          if (g.isTutorial) {
            addFloater(L.x, L.y - 20, 'WARM LIGHT!', '#ffd970');
            if (g.tutorialStep === 0) advanceTutorialStep(1);
            else if (g.tutorialStep === 1) advanceTutorialStep(2);
          } else {
            addScore(pts, L.x, L.y - 18, '+' + pts + (g.combo >= 3 ? ' FEVER x' + g.combo : g.combo >= 2 ? ' x' + g.combo : ''));
            var beat = NS.storyForChapter(g.chapter, g.collected);
            if (g.foundStory.indexOf(beat.text) === -1) g.foundStory.push(beat.text);

            if (beat.index === 8) {
              g.scarfGiven = true;
              g.scarfBeat = 4.0;
              g.warmth = Math.min(100, g.warmth + 25);
              audio.scarf();
              burst(L.x, L.y, 26, '#ffd970');
            }
            if (NS.CLASH_BUBBLES[beat.index]) setBubble(NS.CLASH_BUBBLES[beat.index], 3.8);
            else setBubble(NS.AMBIENT_TALK[Math.floor(Math.random() * NS.AMBIENT_TALK.length)], 3.0);

            if (g.collected >= g.totalLights) {
              g.shelterActive = true;
              burst(SHELTER.x, SHELTER.y, 26);
              audio.bonus();
              emit('toast', { icon: 'cabin', text: 'All lights gathered! Head into the glowing cabin.' });
            } else {
              emit('toast', { icon: 'book', text: beat.text });
            }
          }
        }
      }

      if (g.shelterActive) {
        var sdx = SHELTER.x - g.player.x;
        var sdy = SHELTER.y - g.player.y;
        var sd = Math.hypot(sdx, sdy);
        if (sd < 115 && sd > 1) {
          g.player.x += (sdx / sd) * 0.78 * stepScale;
          g.player.y += (sdy / sd) * 0.78 * stepScale;
        }
        if (sd < g.player.r + 28) {
          g.warmth = 100;
          winLevel();
          return;
        }
      }

      // Shadow collision & near-miss detection
      for (var shi = 0; shi < g.shadows.length; shi++) {
        var sh = g.shadows[shi];
        var dist = Math.hypot(sh.x - g.player.x, sh.y - g.player.y);
        var hitR = g.player.r - 5 + sh.r;
        if (dist < hitR) {
          bumpPlayer();
          break;
        }
        if (dist < hitR + 24 && sh.nearCd <= 0 && g.invuln <= 0 && !g.isTutorial) {
          sh.nearCd = 1.6;
          audio.nearMiss();
          addScore(25, g.player.x, g.player.y - 34, 'CLOSE! +25');
        }
      }

      g.nearestTarget = nearestObjective();
      if (Math.floor(g.elapsedInLevel * 5) !== Math.floor((g.elapsedInLevel - dt) * 5)) {
        emit('hud', g);
      }
    }

    var lastTime = 0;
    function frame(ts) {
      var dt = lastTime ? Math.min(0.05, Math.max(0, (ts - lastTime) / 1000)) : 0.016;
      lastTime = ts;
      update(dt);
      renderer.render(g);
      global.requestAnimationFrame(frame);
    }

    var started = false;
    function boot() {
      if (started) return;
      started = true;
      setupPreviewScene();
      global.requestAnimationFrame(frame);
    }

    return {
      state: g,
      boot: boot,
      startTutorial: startTutorial,
      skipTutorial: skipTutorial,
      startChapter: startChapter,
      pause: pause,
      resume: resume,
      returnToTitle: returnToTitle,
      restartLevel: restartLevel,
      tryDash: tryDash,
      toggleHoldHands: toggleHoldHands,
      triggerHint: triggerHint,
      updateSetting: updateSetting,
      setKey: function (dir, pressed) { g.keys[dir] = pressed; },
      setPointerTarget: function (pt) { g.pointerTarget = pt; }
    };
  }

  NS.createGame = createGame;
})(window);
