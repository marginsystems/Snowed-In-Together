(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  // Reaching the cabin earns one star. The other two are independent.
  NS.chapterGoals = function (chapterIndex, seconds, bumps) {
    var par = 46 + chapterIndex * 6;
    var clean = bumps === 0;
    var onTime = seconds <= par;
    return { par: par, clean: clean, onTime: onTime, stars: 1 + Number(clean) + Number(onTime) };
  };

  function insideEllipse(x, y, zone, pad) {
    var rx = (zone.rx || 40) + (pad || 0);
    var ry = (zone.ry || 24) + (pad || 0);
    var dx = (x - zone.x) / rx;
    var dy = (y - zone.y) / ry;
    return dx * dx + dy * dy <= 1;
  }

  function angleDiff(a, b) {
    var d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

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
      tutorialStep: 0,
      tutorialHoldTime: 0,
      tutorialDashed: false,
      chapter: 0, // 0..9
      biome: NS.BIOMES[0],
      biomeId: 0,
      tick: 0,
      player: { x: START.x, y: START.y, vx: 0, vy: 0, r: 26, face: 1 },
      moving: false,
      stride: 0,
      onIce: false,
      onDrift: false,
      nearBrazier: false,
      inWindShelter: false,
      skateSoundAcc: 0,
      keys: { up: false, down: false, left: false, right: false },
      pointerTarget: null,
      lights: [],
      shadows: [],
      windbreaks: [],
      drifts: [],
      iceZones: [],
      braziers: [],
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
      windCfg: null,
      windTimer: 0,
      windPhase: 'calm', // 'calm' | 'warn' | 'gust'
      windStrength: 0,
      windDirX: -0.9,
      windDirY: 0.43,
      windGustTriggered: false,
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
      flareUnlocked: false,
      flareCd: 0,
      flareWave: null,
      flareFlash: 0,
      holding: false,
      holdFx: 0,
      hintTime: 0,
      hintCd: 0,
      helpLevel: 0,
      breathe: 0,
      collectFlash: 0,
      bounceDirty: true,
      newBestShown: false,
      nearMsgCd: 0,
      crackleTimer: 0,
      talkTimer: 9,
      bubble: null,
      nearestTarget: null,
      foundStory: saved.storyIds.map(function (id) { return NS.STORY[id]; }),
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
        var sp = 0.7 + Math.random() * 2.3;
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

    function blockedByRock(x, y, pad) {
      for (var i = 0; i < g.windbreaks.length; i++) {
        if (insideEllipse(x, y, g.windbreaks[i], pad)) return true;
      }
      return false;
    }

    function confineToField(point) {
      point.x = Math.max(g.player.r + 12, Math.min(W - g.player.r - 12, point.x));
      point.y = Math.max(g.player.r + 16, Math.min(H - g.player.r - 12, point.y));
    }

    function setPointerTarget(pt, held) {
      var keys = g.keys;
      if (!pt || g.state !== 'playing' || !g.settings.clickToMove ||
          keys.left || keys.right || keys.up || keys.down) {
        g.pointerTarget = null;
        return;
      }
      g.pointerTarget = { x: pt.x, y: pt.y, held: Boolean(held), closest: Infinity, stalled: 0 };
      confineToField(g.pointerTarget);
    }

    function resolveRockCollision(ent, pad) {
      for (var i = 0; i < g.windbreaks.length; i++) {
        var wb = g.windbreaks[i];
        var rx = wb.rx + pad;
        var ry = wb.ry + pad;
        var dx = ent.x - wb.x;
        var dy = ent.y - wb.y;
        var nx = dx / rx;
        var ny = dy / ry;
        var d2 = nx * nx + ny * ny;
        if (d2 < 1 && d2 > 0.0001) {
          var inv = 1 / Math.sqrt(d2);
          ent.x = wb.x + nx * inv * rx;
          ent.y = wb.y + ny * inv * ry;
        }
      }
    }

    function isInLeeShelter(x, y) {
      if (!g.windbreaks.length) return false;
      var wx = g.windDirX;
      var wy = g.windDirY;
      for (var i = 0; i < g.windbreaks.length; i++) {
        var wb = g.windbreaks[i];
        var dx = x - wb.x;
        var dy = y - wb.y;
        var dist = Math.hypot(dx, dy);
        if (dist > 110) continue;
        // Downwind projection along wind direction
        var along = dx * wx + dy * wy;
        var perp = Math.abs(-dx * wy + dy * wx);
        var shieldWidth = Math.max(wb.rx, wb.ry) + 18;
        if (along > -12 && along < 96 && perp < shieldWidth) {
          return true;
        }
      }
      return false;
    }

    function isInsideLitBrazier(x, y, radius) {
      var r2 = radius * radius;
      for (var i = 0; i < g.braziers.length; i++) {
        var b = g.braziers[i];
        if (!b.lit) continue;
        var dx = x - b.x;
        var dy = y - b.y;
        if (dx * dx + dy * dy <= r2) return b;
      }
      return null;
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
      g.flareCd = 0;
      g.flareWave = null;
      g.flareFlash = 0;
      g.player.x = START.x;
      g.player.y = START.y;
      g.player.vx = 0;
      g.player.vy = 0;
      g.onIce = false;
      g.onDrift = false;
      g.nearBrazier = false;
      g.inWindShelter = false;
      g.skateSoundAcc = 0;
      g.pointerTarget = null;
      g.warmth = 100;
      g.shelterActive = false;
      g.coldWarned = false;
      g.stormWarnLevel = 0;
      g.windTimer = 0;
      g.windPhase = 'calm';
      g.windStrength = 0;
      g.windGustTriggered = false;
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
      g.bounceDirty = true;
    }

    function setupTutorial() {
      g.isTutorial = true;
      g.tutorialStep = 0;
      g.tutorialHoldTime = 0;
      g.tutorialDashed = false;
      g.biome = NS.BIOMES[0];
      g.biomeId = 0;
      resetCommonState();
      g.windCfg = null;
      g.windbreaks = [];
      g.drifts = [];
      g.iceZones = [];
      g.braziers = [];
      g.flareUnlocked = false;
      g.totalLights = 2;
      g.storm = 0.16;
      g.displayStorm = 0.16;
      g.lights = [
        { x: 295, y: 405, taken: false, p: 0.4, first: true }
      ];
      g.shadows = [];
      g.nearestTarget = nearestObjective();
      g.bounceDirty = true;
      emit('tutorial', { step: 0 });
      emit('hud', g);
    }

    function advanceTutorialStep(nextStep) {
      g.tutorialStep = nextStep;
      audio.tutorialStep();
      if (nextStep === 1) {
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
          nearCd: 0,
          banished: 0
        }];
        g.bounceDirty = true;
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
        g.bounceDirty = true;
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
      var cfg = CHAPTERS[g.chapter];
      var biome = NS.biomeForChapter(g.chapter);
      g.biome = biome;
      g.biomeId = biome.id;
      resetCommonState();

      g.totalLights = cfg.lights;
      g.storm = Math.min(0.82, 0.2 + g.chapter * 0.065);
      g.displayStorm = g.storm;
      g.flareUnlocked = Boolean(cfg.flareUnlocked);

      // Wind gusts configuration
      g.windCfg = cfg.wind ? Object.assign({}, cfg.wind) : null;
      if (g.windCfg) {
        g.windDirX = g.windCfg.dirX;
        g.windDirY = g.windCfg.dirY;
        g.windTimer = 1.8; // Start with a short calm breathing window
      }

      // Biome terrain features
      g.windbreaks = biome.windbreaks.map(function (wb) {
        return { x: wb.x, y: wb.y, rx: wb.rx, ry: wb.ry };
      });
      g.drifts = cfg.useDrifts
        ? biome.drifts.map(function (d) { return { x: d.x, y: d.y, rx: d.rx, ry: d.ry }; })
        : [];
      g.iceZones = cfg.useIce
        ? biome.iceZones.map(function (iz) {
            return {
              x: iz.x,
              y: iz.y,
              rx: iz.rx,
              ry: iz.ry,
              thin: Boolean(cfg.useThinIce && iz.thin),
              crack: 0,
              broken: 0,
              crackStage: 0
            };
          })
        : [];

      // Ancient fire braziers (unlit at start; walking close or flaring ignites them permanently!)
      g.braziers = [];
      var bCount = Math.min(cfg.brazierCount || 0, biome.braziers.length);
      for (var bi = 0; bi < bCount; bi++) {
        var bz = biome.braziers[bi];
        g.braziers.push({ x: bz.x, y: bz.y, lit: false, litFlash: 0, warmPulse: 0 });
      }

      // Place lanterns cleanly outside rocks, trunks, start, and shelter
      var treeObstacles = biome.trees || [];
      g.lights = [];
      // Reserve the introductory lantern before spacing the random ones.
      if (g.chapter === 0) {
        g.lights.push({ x: START.x + 125, y: START.y - 78, taken: false, p: 0, first: true });
      }
      var guard = 0;
      while (g.lights.length < cfg.lights && guard < 1200) {
        guard++;
        var lx = 84 + Math.random() * (W - 168);
        var ly = 68 + Math.random() * (H - 136);
        if (!farFrom(lx, ly, [START], 138)) continue;
        if (!farFrom(lx, ly, [SHELTER], 116)) continue;
        if (!farFrom(lx, ly, g.lights, 108)) continue;
        if (!farFrom(lx, ly, g.braziers, 62)) continue;
        if (blockedByRock(lx, ly, 24)) continue;
        if (guard < 850 && !farFrom(lx, ly, treeObstacles, 40)) continue;
        g.lights.push({ x: lx, y: ly, taken: false, p: Math.random() * Math.PI * 2, first: false });
      }

      // Patrol shadows
      g.shadows = [];
      for (var i = 0; i < cfg.shadows; i++) {
        var horiz = i % 2 === 0;
        var sx = 190 + Math.random() * (W - 340);
        var sy = 96 + Math.random() * (H - 210);
        if (!farFrom(sx, sy, [START], 155)) {
          sx = Math.min(W - 180, sx + 175);
          sy = Math.max(100, sy - 115);
        }
        g.shadows.push({
          x: sx,
          y: sy,
          r: 24,
          horiz: horiz,
          min: horiz ? Math.max(70, sx - 148) : Math.max(60, sy - 112),
          max: horiz ? Math.min(W - 70, sx + 148) : Math.min(H - 60, sy + 112),
          pos: horiz ? sx : sy,
          dir: Math.random() < 0.5 ? 1 : -1,
          speed: cfg.speed * (0.86 + Math.random() * 0.3),
          nearCd: 0,
          banished: 0
        });
      }

      // Classic persistent chaser
      if (cfg.chaser) {
        g.shadows.push({
          x: W - 116,
          y: 132,
          r: 25,
          chaser: true,
          speed: cfg.speed * 0.5,
          nearCd: 0,
          dir: 1,
          horiz: false,
          banished: 0
        });
      }

      // Stalker wisps with directional sight cones (Ch 6+)
      var stalkerCount = cfg.stalkers || 0;
      for (var stk = 0; stk < stalkerCount; stk++) {
        var ax = stk === 0 ? 540 : 350;
        var ay = stk === 0 ? 186 : 338;
        g.shadows.push({
          x: ax,
          y: ay,
          homeX: ax,
          homeY: ay,
          orbitRx: 118 + stk * 34,
          orbitRy: 66 + stk * 18,
          orbitPhase: stk * Math.PI,
          angle: Math.PI,
          r: 24,
          stalker: true,
          alert: 0,
          speed: cfg.speed * 0.72,
          nearCd: 0,
          dir: 1,
          banished: 0
        });
      }

      g.nearestTarget = nearestObjective();
      g.bounceDirty = true;
      emit('hud', g);
    }

    function setupPreviewScene() {
      setupChapter(0);
      // Light the central brazier in title preview so live bounce-light glow showcases warm + cool lighting!
      if (NS.BIOMES[0].braziers.length > 0) {
        var b0 = NS.BIOMES[0].braziers[0];
        g.braziers = [{ x: b0.x, y: b0.y, lit: true, litFlash: 0, warmPulse: 0 }];
        g.bounceDirty = true;
      }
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
      }
      if (chIndex >= 1 && chIndex < CHAPTERS.length) {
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
      setBubble(cfg.startBubble, 3.8);
      emit('toast', {
        icon: cfg.flareUnlocked ? 'flare' : cfg.wind ? 'wind' : cfg.useIce ? 'ice' : 'lantern',
        text: cfg.shortTitle + ' - ' + cfg.title + ' (' + cfg.mechanicTag + ')'
      });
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
      g.dashCd = 2.6;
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
        var pd = Math.hypot(pdx, pdy);
        if (pd > 6) { dx = pdx / pd; dy = pdy / pd; }
      }
      if (!dx && !dy) {
        if (g.nearestTarget) {
          var tdx = g.nearestTarget.x - g.player.x;
          var tdy = g.nearestTarget.y - g.player.y;
          var tl = Math.hypot(tdx, tdy) || 1;
          dx = tdx / tl;
          dy = tdy / tl;
        } else {
          dx = g.player.face;
          dy = 0;
        }
      }
      var len = Math.hypot(dx, dy) || 1;
      g.dashDx = dx / len;
      g.dashDy = dy / len;
      // Crisp dash-brake redirect on black ice!
      g.player.vx = g.dashDx * 440;
      g.player.vy = g.dashDy * 440;
      audio.dash();
      burst(g.player.x, g.player.y, 14);
      g.ghosts.push({ x: g.player.x, y: g.player.y, life: 1 });
      if (g.isTutorial && g.tutorialStep === 1) {
        g.tutorialDashed = true;
        addFloater(g.player.x, g.player.y - 38, 'DASH!', '#ffd970');
      }
      emit('hud', g);
    }

    function igniteBrazier(b) {
      if (b.lit) return;
      b.lit = true;
      b.litFlash = 1.0;
      g.bounceDirty = true;
      g.warmth = Math.min(100, g.warmth + 18);
      if (g.warmth > 40) g.coldWarned = false;
      audio.brazierIgnite();
      burst(b.x, b.y - 6, 26, '#ffb948');
      addScore(75, b.x, b.y - 26, 'BRAZIER LIT! +75');
      emit('toast', { icon: 'brazier', text: 'Stone brazier ignited! Warm sanctuary repels frost shadows.' });
    }

    function tryFlare() {
      if (g.state !== 'playing' || !g.flareUnlocked || g.flareCd > 0) return;
      g.flareCd = 7.0;
      if (g.warmth > 22) {
        g.warmth = Math.max(16, g.warmth - 10);
      }
      g.flareWave = { x: g.player.x, y: g.player.y, r: 24, maxR: 255, life: 1.0 };
      g.flareFlash = 1.0;
      g.shake = Math.max(g.shake, 6);
      audio.flarePulse();
      burst(g.player.x, g.player.y, 28, '#ffdf78');

      var banishedCount = 0;
      for (var si = 0; si < g.shadows.length; si++) {
        var s = g.shadows[si];
        var dx = s.x - g.player.x;
        var dy = s.y - g.player.y;
        var d = Math.hypot(dx, dy);
        if (d < 260) {
          s.banished = 4.2;
          s.alert = 0;
          banishedCount++;
          if (d > 1) {
            s.x = Math.max(40, Math.min(W - 40, s.x + (dx / d) * 62));
            s.y = Math.max(40, Math.min(H - 40, s.y + (dy / d) * 62));
            if (!s.chaser && !s.stalker) s.pos = s.horiz ? s.x : s.y;
          }
          burst(s.x, s.y, 14, '#ffe694');
        }
      }
      for (var bi = 0; bi < g.braziers.length; bi++) {
        var b = g.braziers[bi];
        if (!b.lit && Math.hypot(b.x - g.player.x, b.y - g.player.y) < 260) {
          igniteBrazier(b);
        }
      }
      if (banishedCount > 0) {
        addScore(banishedCount * 50, g.player.x, g.player.y - 42, 'BANISHED x' + banishedCount + '!');
      } else {
        addFloater(g.player.x, g.player.y - 38, 'LANTERN FLARE!', '#ffdf78');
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
        emit('toast', { icon: 'hands', text: 'Holding hands: stand still to restore warmth or brace against wind.' });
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
        g.player.vx = 0;
        g.player.vy = 0;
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
      g.player.vx = 0;
      g.player.vy = 0;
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
      g.player.vx = 0;
      g.player.vy = 0;
      g.pointerTarget = null;
      audio.cold();
      setBubble('Huddle close. Warmth is back.', 2.8);
      emit('toast', { icon: 'flame', text: 'Too cold! Huddled together to recover. Lights kept.' });
      emit('hud', g);
    }

    function reportOwaScore(finalRun, stars) {
      try {
        if (!global.OWA || typeof global.OWA.score !== 'function') return;
        if (g.score > 0) {
          global.OWA.score(Math.round(g.score), { unit: 'pts', board: 'journey' });
        }
        if (typeof global.OWA.event === 'function') {
          global.OWA.event(finalRun ? 'journey_complete' : 'chapter_complete', {
            chapter: g.chapter + 1,
            score: Math.round(g.score),
            stars: stars,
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

      var timeBonus = Math.max(0, 130 - Math.floor(g.seconds)) * 2;
      if (timeBonus > 0) g.score += timeBonus;
      var goals = NS.chapterGoals(g.chapter, g.seconds, g.levelBumps);
      if (goals.clean) g.score += 200;
      if (g.score > g.bestScore) g.bestScore = g.score;

      g.levelStars[g.chapter] = Math.max(g.levelStars[g.chapter] || 0, goals.stars);
      // Round up so a finish just over the limit never displays as on time.
      var finishTime = Math.ceil(g.seconds * 10) / 10;
      var previousTime = saved.bestTimes[g.chapter];
      var faster = !previousTime || finishTime < previousTime;
      if (faster) saved.bestTimes[g.chapter] = finishTime;
      var finished = g.chapter >= CHAPTERS.length - 1;
      g.state = finished ? 'finished' : 'won';
      saved.tutorialDone = true;
      saved.continueChapter = finished ? null : g.chapter + 1;
      persist();

      reportOwaScore(finished, goals.stars);

      if (finished) {
        for (var ci = 0; ci < 5; ci++) {
          setTimeout(audio.crackle, 700 + ci * 460);
        }
      }

      emit('win', {
        finished: finished,
        chapter: g.chapter,
        stars: goals.stars,
        goals: goals,
        finishTime: finishTime,
        bestTime: saved.bestTimes[g.chapter],
        improved: Boolean(previousTime && faster),
        score: g.score,
        timeBonus: timeBonus,
        perfect: goals.clean,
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
        g.displayStorm = 0.24;
      } else {
        g.displayStorm += (g.storm - g.displayStorm) * 0.05;
      }

      // Transient FX (with optional drag, gravity, size, and glow support)
      for (var pi = g.particles.length - 1; pi >= 0; pi--) {
        var p = g.particles[pi];
        p.x += p.vx;
        p.y += p.vy;
        if (p.drag) {
          p.vx *= p.drag;
          p.vy *= p.drag;
        }
        p.vy += p.grav !== undefined ? p.grav : 0.02;
        p.life -= p.decay !== undefined ? p.decay : 0.03;
        if (p.life <= 0) g.particles.splice(pi, 1);
      }

      // Ambient world embers rising from chimney and lit braziers (even on title screen!)
      if (!g.settings.reducedMotion && g.particles.length < 220) {
        var windPushX = g.windPhase === 'gust' ? g.windDirX * 1.4 : (g.windCfg ? g.windDirX * 0.25 : 0.2);
        if (g.tick % 9 === 0) {
          g.particles.push({
            x: SHELTER.x + 20 + (Math.random() * 6 - 3),
            y: SHELTER.y - 41,
            vx: windPushX * 0.5 + (Math.random() - 0.5) * 0.35,
            vy: -0.45 - Math.random() * 0.45,
            grav: -0.008,
            drag: 0.99,
            decay: 0.016,
            r: 1.9,
            glow: true,
            life: 0.95,
            color: Math.random() < 0.5 ? '#ffca6b' : '#ff9345'
          });
        }
        for (var ebi = 0; ebi < g.braziers.length; ebi++) {
          var eb = g.braziers[ebi];
          if (eb.lit && (g.tick + ebi * 3) % 7 === 0 && g.particles.length < 220) {
            g.particles.push({
              x: eb.x + (Math.random() * 14 - 7),
              y: eb.y - 10,
              vx: windPushX * 0.6 + (Math.random() - 0.5) * 0.45,
              vy: -0.55 - Math.random() * 0.65,
              grav: -0.01,
              drag: 0.985,
              decay: 0.02,
              r: 2.1,
              glow: true,
              life: 1.0,
              color: Math.random() < 0.6 ? '#ffd872' : '#ff8a36'
            });
          }
        }
        // Wind-shed snow powder drifting off pine boughs during gusts
        if (g.windPhase === 'gust' && g.biome && g.biome.trees && g.biome.trees.length > 0 && g.tick % 4 === 0 && g.particles.length < 220) {
          var stree = g.biome.trees[(g.tick * 7) % g.biome.trees.length];
          g.particles.push({
            x: stree.x + (Math.random() * 20 - 10),
            y: stree.y - 18 * stree.s,
            vx: g.windDirX * (1.8 + Math.random() * 1.4),
            vy: g.windDirY * (1.2 + Math.random() * 0.8) + 0.25,
            grav: 0.006,
            drag: 0.99,
            decay: 0.024,
            r: 2.0,
            life: 0.85,
            color: '#d8eefc'
          });
        }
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
      if (g.flareWave) {
        g.flareWave.r += (g.flareWave.maxR - g.flareWave.r) * Math.min(1, dt * 11) + 210 * dt;
        g.flareWave.life -= dt * 1.9;
        if (g.flareWave.life <= 0) g.flareWave = null;
      }
      if (g.flareFlash > 0) g.flareFlash = Math.max(0, g.flareFlash - dt * 2.2);
      if (g.collectFlash > 0) g.collectFlash = Math.max(0, g.collectFlash - dt * 1.4);
      if (g.bubble && g.bubble.life > 0) g.bubble.life -= dt;
      for (var bfi = 0; bfi < g.braziers.length; bfi++) {
        if (g.braziers[bfi].litFlash > 0) {
          g.braziers[bfi].litFlash = Math.max(0, g.braziers[bfi].litFlash - dt * 1.5);
        }
      }

      if (g.state !== 'playing') {
        audio.setWindLevel(g.state === 'finished' ? 0.002 : 0);
        return;
      }

      g.seconds += dt;
      g.elapsedInLevel += dt;
      var cfg = CHAPTERS[g.chapter] || CHAPTERS[0];
      var cosy = g.settings.pace === 'cosy';
      var stepScale = dt * 60;

      // Shelter hearth & lit brazier crackle proximity
      g.crackleTimer -= dt;
      if (g.crackleTimer <= 0) {
        var dShelter = Math.hypot(SHELTER.x - g.player.x, SHELTER.y - g.player.y);
        var nearLit = Boolean(isInsideLitBrazier(g.player.x, g.player.y, 170));
        if (dShelter < (g.shelterActive ? 290 : 190) || nearLit) {
          g.crackleTimer = 0.36 + Math.random() * 0.45;
          audio.crackle();
        } else {
          g.crackleTimer = 0.35;
        }
      }

      // Blizzard Wind Gust cycle (Ch 5, 6, 8, 9, 10)
      if (g.windCfg && !g.isTutorial) {
        var period = g.windCfg.period * (cosy ? 1.18 : 1.0);
        var dur = g.windCfg.duration;
        var warnDur = 1.6;
        g.windTimer = (g.windTimer + dt) % period;
        var gustStart = period - dur;
        var warnStart = gustStart - warnDur;
        if (g.windTimer >= gustStart) {
          g.windPhase = 'gust';
          var localT = (g.windTimer - gustStart) / dur;
          var env = Math.sin(Math.max(0, Math.min(1, localT)) * Math.PI);
          g.windStrength = 0.35 + env * 0.65;
          if (!g.windGustTriggered) {
            g.windGustTriggered = true;
            audio.windGust();
          }
        } else if (g.windTimer >= warnStart) {
          g.windPhase = 'warn';
          g.windStrength = 0.18;
          g.windGustTriggered = false;
        } else {
          g.windPhase = 'calm';
          g.windStrength = 0;
          g.windGustTriggered = false;
        }
      } else {
        g.windPhase = 'calm';
        g.windStrength = 0;
      }

      // Check terrain surface states
      g.onDrift = false;
      for (var dri = 0; dri < g.drifts.length; dri++) {
        if (insideEllipse(g.player.x, g.player.y + 12, g.drifts[dri], -4)) {
          g.onDrift = true;
          break;
        }
      }

      g.onIce = false;
      var activeThinIce = null;
      for (var izi = 0; izi < g.iceZones.length; izi++) {
        var iz = g.iceZones[izi];
        if (iz.broken > 0) {
          iz.broken = Math.max(0, iz.broken - dt);
        }
        var onThisIce = insideEllipse(g.player.x, g.player.y + 12, iz, -2);
        if (onThisIce && iz.broken <= 0) {
          g.onIce = true;
          if (iz.thin) activeThinIce = iz;
        }
        if (iz.thin && iz.broken <= 0) {
          if (onThisIce && g.dashActive <= 0) {
            iz.crack += dt * (cosy ? 0.78 : 1.0);
            if (iz.crack > 0.32 && iz.crackStage < 1) {
              iz.crackStage = 1;
              audio.iceCrack();
              burst(g.player.x, g.player.y + 16, 6, '#b8ecff');
            } else if (iz.crack > 0.78 && iz.crackStage < 2) {
              iz.crackStage = 2;
              audio.iceCrack();
              burst(g.player.x, g.player.y + 16, 10, '#d8f6ff');
            }
            if (iz.crack >= 1.15) {
              iz.broken = 4.2;
              iz.crack = 0;
              iz.crackStage = 0;
              audio.iceBreak();
              g.shake = Math.max(g.shake, 7);
              burst(g.player.x, g.player.y + 14, 20, '#8edcff');
              if (g.invuln <= 0) {
                if (g.hasShield) {
                  g.hasShield = false;
                  g.invuln = 1.2;
                  audio.shieldSave();
                  addFloater(g.player.x, g.player.y - 34, 'SHIELD SAVED!', '#7ce8d8');
                } else {
                  g.warmth = Math.max(6, g.warmth - 14);
                  g.invuln = 0.9;
                  addFloater(g.player.x, g.player.y - 34, 'ICE BREAK! -14', '#86d6ff');
                  emit('toast', { icon: 'ice', text: 'Thin ice fractured! Keep moving or dash across.' });
                }
              }
            }
          } else if (iz.crack > 0) {
            iz.crack = Math.max(0, iz.crack - dt * 0.48);
            if (iz.crack < 0.25) iz.crackStage = 0;
          }
        }
      }
      if (activeThinIce && activeThinIce.crack > 0.6 && g.tick % 12 === 0) {
        g.particles.push({
          x: g.player.x + (Math.random() * 20 - 10),
          y: g.player.y + 16,
          vx: (Math.random() - 0.5) * 1.1,
          vy: -0.7,
          life: 0.7,
          color: '#cceeff'
        });
      }

      // Check Ancient Fire Braziers (ignite + warm sanctuary!)
      g.nearBrazier = false;
      for (var bri = 0; bri < g.braziers.length; bri++) {
        var bz = g.braziers[bri];
        var bd = Math.hypot(bz.x - g.player.x, bz.y - g.player.y);
        if (!bz.lit && bd < 72) {
          igniteBrazier(bz);
        }
        if (bz.lit && bd < 118) {
          g.nearBrazier = true;
          g.warmth = Math.min(100, g.warmth + 16 * dt);
          if (g.warmth > 40) g.coldWarned = false;
          bz.warmPulse -= dt;
          if (bz.warmPulse <= 0 && g.warmth < 96) {
            bz.warmPulse = 1.1;
            addFloater(g.player.x, g.player.y - 44, '+HEARTH', '#ffd27a');
          }
        }
      }

      g.inWindShelter = g.windPhase === 'gust' && isInLeeShelter(g.player.x, g.player.y);

      // Storm escalation & warmth drain
      if (!g.isTutorial) {
        g.storm = Math.min(
          1,
          0.2 + g.chapter * 0.065 + g.elapsedInLevel * 0.0052 * (cosy ? 0.68 : 1) + g.collected * 0.036 + (g.windPhase === 'gust' ? 0.22 : 0)
        );
        if (g.stormWarnLevel < 1 && g.storm >= 0.58) {
          g.stormWarnLevel = 1;
          emit('toast', { icon: 'wind', text: 'Wind rising. Gather a lantern or light a brazier.' });
        } else if (g.stormWarnLevel < 2 && g.storm >= 0.84) {
          g.stormWarnLevel = 2;
          emit('toast', { icon: 'snowflake', text: 'Blizzard building. Stay close to the warm lights.' });
        }

        if (g.elapsedInLevel > 4 && g.hintTime <= 0 && g.breathe <= 0 && !g.nearBrazier && !g.inWindShelter) {
          var drainMult = cfg.drainMult || 1;
          var windDrain = g.windPhase === 'gust' ? 1.45 : 1;
          g.warmth -= (1.1 + g.storm * 3.15) * drainMult * windDrain * dt * (cosy ? 0.62 : 1);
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
      if (g.flareCd > 0) g.flareCd = Math.max(0, g.flareCd - dt);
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
          emit('toast', { icon: 'flame', text: 'Warmth low. Find a lantern, brazier, or press E to hold hands.' });
        }
        if (g.warmth <= 0) tooCold();

        // Optional Golden Starlight bonus spawn
        if (!g.bonusSpawned && g.elapsedInLevel > 6.5) {
          g.bonusSpawned = true;
          g.bonusTimer = 7.5;
          var bx = 130 + Math.random() * (W - 260);
          var by = 86 + Math.random() * (H - 172);
          for (var btry = 0; btry < 12 && blockedByRock(bx, by, 26); btry++) {
            bx = 130 + Math.random() * (W - 260);
            by = 86 + Math.random() * (H - 172);
          }
          g.bonus = { x: bx, y: by };
          emit('toast', { icon: 'spark', text: 'Golden starlight appeared! +150 & Frost Shield.' });
          audio.bonus();
        }
        if (g.bonus) {
          g.bonusTimer -= dt;
          if (g.bonusTimer <= 0) g.bonus = null;
        }
      }

      // Wind audio modulation
      var gustAudio = g.windPhase === 'gust' ? 0.026 * g.windStrength : 0;
      audio.setWindLevel(g.scarfBeat > 0 ? 0 : (0.01 + g.displayStorm * 0.042 + gustAudio));

      // Movement & terrain physics
      var fever = g.combo >= 3;
      var driftMult = (g.onDrift && g.dashActive <= 0) ? 0.56 : 1.0;
      var moveSpeed = 228 * driftMult * (fever ? 1.18 : 1) * (g.dashActive > 0 ? 2.42 : 1) * (g.scarfBeat > 0 ? 0.45 : 1);
      var dx = 0;
      var dy = 0;
      if (g.keys.left) dx -= 1;
      if (g.keys.right) dx += 1;
      if (g.keys.up) dy -= 1;
      if (g.keys.down) dy += 1;
      var target = g.pointerTarget;
      if (target) {
        var pdx = target.x - g.player.x;
        var pdy = target.y - g.player.y;
        var pdist = Math.hypot(pdx, pdy);
        // A tap ends on arrival, or when a rock blocks progress. A held
        // pointer can steer again even after the pair catches up with it.
        if (!target.held) {
          if (pdist < target.closest - 30 * dt) {
            target.closest = pdist;
            target.stalled = 0;
          } else {
            target.stalled += dt;
          }
          if (pdist <= 8 || target.stalled >= 0.6) g.pointerTarget = null;
        }
        if (g.pointerTarget && pdist > 8) {
          dx = pdx / pdist;
          dy = pdy / pdist;
          // Carry a fast dash through the destination instead of turning back.
          if (!target.held && g.dashActive > 0 && pdist <= moveSpeed * dt) g.pointerTarget = null;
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

      var targetVx = dx * moveSpeed;
      var targetVy = dy * moveSpeed;

      if (g.onIce && g.dashActive <= 0) {
        // Silky low-friction black ice skating momentum
        var iceAccel = (dx || dy) ? Math.min(1, dt * 4.4) : Math.min(1, dt * 1.15);
        g.player.vx += (targetVx - g.player.vx) * iceAccel;
        g.player.vy += (targetVy - g.player.vy) * iceAccel;
      } else {
        var snowAccel = Math.min(1, dt * 22);
        g.player.vx += (targetVx - g.player.vx) * snowAccel;
        g.player.vy += (targetVy - g.player.vy) * snowAccel;
      }

      // Blizzard wind gust push (blocked cleanly by stone windbreaks or braced by holding hands)
      var pushX = 0;
      var pushY = 0;
      if (g.windPhase === 'gust' && g.windCfg && !g.inWindShelter && g.dashActive <= 0) {
        var braceMult = g.holding ? 0.3 : 1.0;
        var paceWind = cosy ? 0.72 : 1.0;
        var gustPx = g.windCfg.strength * 88 * g.windStrength * braceMult * paceWind;
        pushX = g.windDirX * gustPx;
        pushY = g.windDirY * gustPx;
      }

      var speedNow = Math.hypot(g.player.vx, g.player.vy);
      g.moving = Boolean(dx || dy || speedNow > 22);

      g.player.x += (g.player.vx + pushX) * dt;
      g.player.y += (g.player.vy + pushY) * dt;
      confineToField(g.player);
      resolveRockCollision(g.player, g.player.r - 4);

      if (g.moving) {
        var stepDist = speedNow * dt;
        g.stride += dt * (g.dashActive > 0 ? 18 : g.onIce ? 6.5 : g.onDrift ? 7.2 : 10.5);

        if (g.onIce) {
          g.skateSoundAcc += stepDist;
          if (g.skateSoundAcc > 46) {
            g.skateSoundAcc = 0;
            audio.skateTick();
          }
          // Crystalline ice-blade frost sparks when carving across frozen pools
          if (!g.settings.reducedMotion && speedNow > 70 && Math.random() < 0.42 && g.particles.length < 220) {
            g.particles.push({
              x: g.player.x + (Math.random() * 18 - 9),
              y: g.player.y + 19,
              vx: -g.player.vx * 0.004 + (Math.random() - 0.5) * 0.9,
              vy: -0.35 - Math.random() * 0.5,
              grav: 0.025,
              decay: 0.036,
              r: 1.8,
              glow: true,
              life: 0.82,
              color: '#c8f2ff'
            });
          }
        } else {
          g.stepAcc += stepDist;
          if (g.stepAcc > (g.onDrift ? 22 : 28)) {
            g.stepAcc = 0;
            audio.step(g.onDrift);
            // Soft snow-kick puffs under boots on each stride
            if (!g.settings.reducedMotion && g.particles.length < 220) {
              g.particles.push({
                x: g.player.x + (Math.random() * 16 - 8),
                y: g.player.y + 20,
                vx: -dx * 0.5 + (Math.random() - 0.5) * 0.5,
                vy: -0.25 - Math.random() * 0.35,
                grav: 0.014,
                drag: 0.96,
                decay: 0.032,
                r: g.onDrift ? 2.8 : 2.1,
                life: 0.7,
                color: '#d8ecf9'
              });
            }
          }
          g.footprintAcc += stepDist;
          if (g.footprintAcc > 18) {
            g.footprintAcc = 0;
            var ang = Math.atan2(g.player.vy || dy, g.player.vx || dx);
            g.footprints.push({ x: g.player.x - 10, y: g.player.y + 21, ang: ang, life: 1 });
            g.footprints.push({ x: g.player.x + 10, y: g.player.y + 21, ang: ang, life: 1 });
            if (g.footprints.length > 68) g.footprints.splice(0, 2);
          }
        }
        if (g.onDrift && Math.random() < 0.35) {
          g.particles.push({
            x: g.player.x + (Math.random() * 18 - 9),
            y: g.player.y + 18,
            vx: -dx * 0.6 + (Math.random() - 0.5) * 0.7,
            vy: -0.4 - Math.random() * 0.5,
            life: 0.6,
            color: '#dceefa'
          });
        }
        if (g.combo >= 2 && Math.random() < 0.35) {
          g.particles.push({ x: g.player.x + (Math.random() * 14 - 7), y: g.player.y + 15, vx: -dx * 0.4, vy: 0.3, life: 0.55 });
        }
      } else {
        g.stepAcc = 18;
      }

      // Hold Hands mechanic (standing still restores warmth; also braces in gusts)
      if (g.holding && (dx || dy)) g.holding = false;
      if (g.holding) {
        var rate = g.isTutorial ? 16 : 3.6;
        if (g.warmth < 92) g.warmth = Math.min(92, g.warmth + rate * dt);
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

      // Update shadows (patrols, chasers, stalkers + brazier sanctuary repel + flare banish)
      for (var si = 0; si < g.shadows.length; si++) {
        var s = g.shadows[si];
        if (s.nearCd > 0) s.nearCd -= dt;
        if (s.banished > 0) {
          s.banished = Math.max(0, s.banished - dt);
          continue;
        }
        if (g.scarfBeat > 0) continue;

        var helpMult = g.helpLevel === 2 ? 0.68 : g.helpLevel === 1 ? 0.85 : 1;
        var paceMult = cosy ? 0.8 : 1;

        if (s.stalker) {
          // Check sight cone against player (unless player is sheltered inside a lit brazier!)
          var pdx2 = g.player.x - s.x;
          var pdy2 = g.player.y - s.y;
          var pdist2 = Math.hypot(pdx2, pdy2) || 1;
          var toPlayerAng = Math.atan2(pdy2, pdx2);
          var inCone = pdist2 < 168 && Math.abs(angleDiff(toPlayerAng, s.angle)) < 0.82 && !g.nearBrazier;
          if (inCone) {
            if (s.alert <= 0.1) addFloater(s.x, s.y - 26, 'SPOTTED!', '#c59bff');
            s.alert = Math.min(3.2, Math.max(s.alert, 2.2));
          } else if (s.alert > 0) {
            s.alert = Math.max(0, s.alert - dt);
          }

          if (s.alert > 0 && !g.nearBrazier) {
            var huntSpd = s.speed * 1.48 * (1 + g.collected * 0.08) * paceMult * helpMult * stepScale;
            s.x += (pdx2 / pdist2) * huntSpd;
            s.y += (pdy2 / pdist2) * huntSpd;
            s.angle = toPlayerAng;
            s.dir = pdx2 >= 0 ? 1 : -1;
          } else {
            s.orbitPhase += dt * (0.68 * paceMult * helpMult);
            var tx = Math.max(60, Math.min(W - 60, s.homeX + Math.cos(s.orbitPhase) * s.orbitRx));
            var ty = Math.max(60, Math.min(H - 60, s.homeY + Math.sin(s.orbitPhase * 1.3) * s.orbitRy));
            var odx = tx - s.x;
            var ody = ty - s.y;
            var od = Math.hypot(odx, ody) || 1;
            var ospd = s.speed * 0.95 * paceMult * helpMult * stepScale;
            s.x += (odx / od) * Math.min(od, ospd);
            s.y += (ody / od) * Math.min(od, ospd);
            s.angle = Math.atan2(ody, odx);
            s.dir = odx >= 0 ? 1 : -1;
          }
        } else if (s.chaser) {
          var cdx = g.player.x - s.x;
          var cdy = g.player.y - s.y;
          var cl = Math.hypot(cdx, cdy) || 1;
          var cs = s.speed * (1 + g.collected * 0.1) * paceMult * helpMult * stepScale;
          s.x += (cdx / cl) * cs;
          s.y += (cdy / cl) * cs;
          s.dir = cdx >= 0 ? 1 : -1;
        } else {
          var su = (1 + g.collected * 0.12) * paceMult * helpMult * stepScale;
          s.pos += s.dir * s.speed * su;
          if (s.pos > s.max) { s.pos = s.max; s.dir = -1; }
          if (s.pos < s.min) { s.pos = s.min; s.dir = 1; }
          if (s.horiz) s.x = s.pos;
          else s.y = s.pos;
        }

        // Lit braziers gently push shadows outside their warm 108px sanctuary ring
        var hitBz = isInsideLitBrazier(s.x, s.y, 108);
        if (hitBz) {
          var bdx = s.x - hitBz.x;
          var bdy = s.y - hitBz.y;
          var bd2 = Math.hypot(bdx, bdy) || 1;
          s.x = hitBz.x + (bdx / bd2) * 110;
          s.y = hitBz.y + (bdy / bd2) * 110;
          if (!s.chaser && !s.stalker) {
            s.pos = s.horiz ? s.x : s.y;
            s.dir *= -1;
          }
          if (s.stalker) s.alert = 0;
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

      // Gentle magnetic pull & lantern pickup
      for (var li = 0; li < g.lights.length; li++) {
        var L = g.lights[li];
        if (L.taken) continue;
        var mdx = L.x - g.player.x;
        var mdy = L.y - g.player.y;
        var md = Math.hypot(mdx, mdy);
        if (md < 96 && md > 1) {
          g.player.x += (mdx / md) * 0.85 * stepScale;
          g.player.y += (mdy / md) * 0.85 * stepScale;
        }
        if (md < g.player.r + 22) {
          if (g.isTutorial && g.tutorialStep === 1 && !g.tutorialDashed) {
            setBubble('Press Space to dash across first!', 2.2);
            continue;
          }
          L.taken = true;
          g.collected++;
          g.bounceDirty = true;
          g.warmth = Math.min(100, g.warmth + 28);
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
            if (!saved.storyIds.includes(beat.index)) {
              // Keep the journal in reading order even when replaying chapters out of order.
              saved.storyIds.push(beat.index);
              saved.storyIds.sort(function (a, b) { return a - b; });
              g.foundStory = saved.storyIds.map(function (id) { return NS.STORY[id]; });
              persist();
            }

            // Preserve the iconic Scarf Moment in Ch 9!
            if (beat.index === 13 && !g.scarfGiven) {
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
              g.bounceDirty = true;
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

      // Shadow collision & near-miss detection (skip banished shadows)
      for (var shi = 0; shi < g.shadows.length; shi++) {
        var sh = g.shadows[shi];
        if (sh.banished > 0) continue;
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
      tryFlare: tryFlare,
      toggleHoldHands: toggleHoldHands,
      triggerHint: triggerHint,
      updateSetting: updateSetting,
      setKey: function (dir, pressed) {
        g.keys[dir] = pressed;
        if (pressed) g.pointerTarget = null;
      },
      setPointerTarget: setPointerTarget
    };
  }

  NS.createGame = createGame;
})(window);
