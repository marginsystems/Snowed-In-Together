(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};
  var icon = NS.icon;

  function $(id) { return document.getElementById(id); }

  function fmtTime(sec, tenths) {
    var m = Math.floor(sec / 60);
    var r = Math.floor(sec % 60);
    return m + ':' + (r < 10 ? '0' : '') + r + (tenths ? '.' + (Math.round(sec * 10) % 10) : '');
  }

  function star(earned) {
    return earned ? icon('starFull', { className: 'star-on' }) : icon('starEmpty', { className: 'star-off' });
  }

  function bumpsText(count) {
    return count === 0 ? 'No bumps' : count + (count === 1 ? ' bump' : ' bumps');
  }

  function resultGoal(label, met, detail) {
    return '<div class="result-goal" role="img" aria-label="' + label +
      (met ? ', star earned' : ', star missed') + (detail ? ', ' + detail : '') + '">' +
      star(met) + '<span>' + label + '</span>' +
      (detail ? '<small>' + detail + '</small>' : '') + '</div>';
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function init() {
    var canvas = $('game');
    var saved = NS.storage.load();
    var audio = NS.createAudio();
    var renderer = NS.createRenderer(canvas, $('playArea'));
    var CHAPTERS = NS.CHAPTERS;
    var STORY_TOTAL = NS.STORY.length;
    var MAX_STARS = CHAPTERS.length * 3;

    var ui = {
      hud: $('hud'),
      hudStage: $('hudStage'),
      hudBiome: $('hudBiome'),
      lanternPips: $('lanternPips'),
      hudGoals: $('hudGoals'),
      timeGoal: $('timeGoal'),
      cleanGoal: $('cleanGoal'),
      warmthCluster: $('warmthCluster'),
      warmthIcon: $('warmthIcon'),
      warmthBar: $('warmthBar'),
      warmthFill: $('warmthFill'),
      warmthPct: $('warmthPct'),
      stormChip: $('stormChip'),
      windChip: $('windChip'),
      scoreBox: $('scoreBox'),
      scoreVal: $('scoreVal'),
      comboTag: $('comboTag'),
      shieldTag: $('shieldTag'),
      btnSettings: $('btnSettings'),
      btnMute: $('btnMute'),
      btnPause: $('btnPause'),
      btnFullscreen: $('btnFullscreen'),
      tutorialBar: $('tutorialBar'),
      tutSteps: $('tutSteps'),
      tutIco: $('tutIco'),
      tutKey: $('tutKey'),
      tutText: $('tutText'),
      btnSkipTutorial: $('btnSkipTutorial'),
      toast: $('toast'),
      btnDash: $('btnDash'),
      btnHold: $('btnHold'),
      btnFlare: $('btnFlare'),
      btnHint: $('btnHint'),
      dashIco: $('dashIco'),
      holdIco: $('holdIco'),
      flareIco: $('flareIco'),
      hintIco: $('hintIco'),
      dashCdBar: $('dashCdBar'),
      flareCdBar: $('flareCdBar'),
      hintCdBar: $('hintCdBar'),
      dpadWrap: $('dpadWrap'),
      titleModal: $('titleModal'),
      titleCosy: $('titleCosy'),
      titleBrave: $('titleBrave'),
      btnTitlePrimary: $('btnTitlePrimary'),
      btnTitleSecA: $('btnTitleSecA'),
      btnTitleChapters: $('btnTitleChapters'),
      btnTitleControls: $('btnTitleControls'),
      btnTitleSound: $('btnTitleSound'),
      resultModal: $('resultModal'),
      resultStars: $('resultStars'),
      resultEmblem: $('resultEmblem'),
      resultHeading: $('resultHeading'),
      resultSub: $('resultSub'),
      resultQuote: $('resultQuote'),
      resultStats: $('resultStats'),
      btnResultPrimary: $('btnResultPrimary'),
      btnResultSecondary: $('btnResultSecondary'),
      btnResultTitle: $('btnResultTitle'),
      drawerBackdrop: $('drawerBackdrop'),
      drawerTitle: $('drawerTitle'),
      btnCloseDrawer: $('btnCloseDrawer'),
      btnDrawerResume: $('btnDrawerResume'),
      tabControls: $('tabControls'),
      tabOptions: $('tabOptions'),
      tabChapters: $('tabChapters'),
      tabJournal: $('tabJournal')
    };

    var activeTab = 'controls';
    var drawerOpen = false;
    var openedFromPlaying = false;
    var toastTimer = null;
    var lastWinPayload = null;
    var coarsePointer = false;
    try {
      coarsePointer = Boolean(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
    } catch (_e) {}

    // Hydrate HUD & drawer SVG icons (title screen icons are already pre-rendered in index.html for zero CLS)
    ui.warmthIcon.innerHTML = icon('flame');
    ui.shieldTag.innerHTML = icon('shield') + '<span>Shield</span>';
    ui.btnSettings.innerHTML = icon('settings');
    ui.btnPause.innerHTML = icon('pause');
    ui.btnFullscreen.innerHTML = icon('fullscreen');
    ui.btnSkipTutorial.innerHTML = icon('skip') + '<span>Skip</span>';
    ui.dashIco.innerHTML = icon('dash');
    ui.holdIco.innerHTML = icon('hands');
    ui.flareIco.innerHTML = icon('flare');
    ui.hintIco.innerHTML = icon('hint');
    ui.drawerTitle.innerHTML = icon('settings') + '<span>Controls &amp; Settings</span>';
    ui.btnCloseDrawer.innerHTML = icon('close');

    var dpadIcons = { up: 'arrowUp', down: 'arrowDown', left: 'arrowLeft', right: 'arrowRight' };
    document.querySelectorAll('.dpad-btn[data-dir]').forEach(function (btn) {
      btn.innerHTML = icon(dpadIcons[btn.getAttribute('data-dir')]);
    });

    if (!document.fullscreenEnabled) {
      ui.btnFullscreen.hidden = true;
    }

    function showToast(payload) {
      if (!payload || !payload.text) return;
      ui.toast.innerHTML = icon(payload.icon || 'lantern') + '<span>' + escapeHtml(payload.text) + '</span>';
      ui.toast.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        ui.toast.classList.remove('show');
      }, 3400);
    }

    var game = NS.createGame({
      renderer: renderer,
      audio: audio,
      saved: saved,
      callbacks: {
        hud: renderHud,
        state: renderScreenState,
        tutorial: renderTutorialBar,
        toast: showToast,
        win: function (payload) { lastWinPayload = payload; },
        settings: function () {
          syncSettingsUI();
          syncDpadVisibility();
        }
      }
    });

    // Expose read-only runtime telemetry for automated tests
    NS._runtime = {
      game: game,
      renderer: renderer
    };

    function syncDpadVisibility() {
      var mode = game.state.settings.dpadMode;
      var show = mode === 'on' || (mode === 'auto' && coarsePointer);
      ui.dpadWrap.hidden = !show;
      ui.hud.classList.toggle('has-dpad', show);
    }

    function setContentIfChanged(el, key, html) {
      if (el.dataset.renderKey === key) return;
      el.dataset.renderKey = key;
      el.innerHTML = html;
    }

    function syncTitleCard() {
      var cosy = game.state.settings.pace === 'cosy';
      ui.titleCosy.classList.toggle('selected', cosy);
      ui.titleBrave.classList.toggle('selected', !cosy);
      ui.titleCosy.setAttribute('aria-pressed', String(cosy));
      ui.titleBrave.setAttribute('aria-pressed', String(!cosy));

      var soundKey = game.state.settings.soundOn ? 'on' : 'off';
      if (ui.btnTitleSound.dataset.soundKey !== soundKey) {
        ui.btnTitleSound.dataset.soundKey = soundKey;
        if (soundKey === 'off' || ui.btnTitleSound.dataset.hydrated === '1') {
          ui.btnTitleSound.innerHTML =
            icon(game.state.settings.soundOn ? 'soundOn' : 'soundOff') +
            '<span>' + (game.state.settings.soundOn ? 'Audio On' : 'Muted') + '</span>';
        }
        ui.btnTitleSound.dataset.hydrated = '1';
      }

      var hasContinue = NS.storage.isValidContinue(saved.continueChapter, CHAPTERS.length);
      if (hasContinue) {
        var chNum = saved.continueChapter + 1;
        setContentIfChanged(ui.btnTitlePrimary, 'continue-' + chNum, icon('play') + '<span>Continue Ch. ' + chNum + '</span>');
        ui.btnTitlePrimary.dataset.action = 'continue';
        setContentIfChanged(ui.btnTitleSecA, 'new', icon('restart') + '<span>New Run</span>');
        ui.btnTitleSecA.dataset.action = 'new';
      } else if (saved.tutorialDone) {
        setContentIfChanged(ui.btnTitlePrimary, 'play', icon('play') + '<span>Play Ch. 1</span>');
        ui.btnTitlePrimary.dataset.action = 'new';
        setContentIfChanged(ui.btnTitleSecA, 'tutorial', icon('lantern') + '<span>Tutorial</span>');
        ui.btnTitleSecA.dataset.action = 'tutorial';
      } else {
        // Matches pre-rendered index.html defaults verbatim -> zero DOM mutation / zero CLS!
        ui.btnTitlePrimary.dataset.action = 'tutorial';
        ui.btnTitleSecA.dataset.action = 'new';
      }
    }

    function renderTutorialBar(info) {
      var g = game.state;
      if (!g.isTutorial || g.state !== 'playing') {
        ui.tutorialBar.hidden = true;
        ui.btnDash.classList.remove('pulse');
        ui.btnHold.classList.remove('pulse');
        return;
      }
      var idx = info ? info.step : g.tutorialStep;
      var step = NS.TUTORIAL_STEPS[idx] || NS.TUTORIAL_STEPS[0];
      ui.tutorialBar.hidden = false;

      var pips = '';
      for (var i = 0; i < NS.TUTORIAL_STEPS.length; i++) {
        pips += '<span class="tut-pip' + (i < idx ? ' done' : i === idx ? ' active' : '') + '"></span>';
      }
      ui.tutSteps.innerHTML = pips;
      ui.tutIco.innerHTML = icon(step.icon);
      ui.tutKey.textContent = step.keyHint;
      ui.tutText.textContent = step.prompt;

      ui.btnDash.classList.toggle('pulse', idx === 1);
      ui.btnHold.classList.toggle('pulse', idx === 2);
    }

    function renderHud(g) {
      var biome = g.biome || NS.BIOMES[0];
      ui.hudStage.textContent = g.isTutorial ? 'TUTORIAL' : 'CH ' + (g.chapter + 1) + ' / ' + CHAPTERS.length;
      ui.hudBiome.textContent = g.isTutorial ? 'First Steps' : biome.name;

      // Lantern pips (compact counter for 6-8 lanterns so HUD width stays sleek)
      var pipKey = g.shelterActive ? 'home' : g.collected + '/' + g.totalLights;
      if (ui.lanternPips.dataset.pipKey !== pipKey) {
        ui.lanternPips.dataset.pipKey = pipKey;
        ui.lanternPips.setAttribute('aria-label', g.shelterActive ? 'Reach the cabin' : pipKey + ' lanterns');
        if (g.shelterActive) {
          ui.lanternPips.innerHTML = '<span class="lantern-compact">' + icon('cabin') + ' Cabin</span>';
        } else {
          var pipsHtml = '';
          if (g.totalLights <= 5) {
            for (var i = 0; i < g.totalLights; i++) {
              var lit = i < g.collected;
              pipsHtml += '<span class="lantern-pip' + (lit ? ' lit' : '') + '">' + icon(lit ? 'lantern' : 'lanternOff') + '</span>';
            }
          }
          ui.lanternPips.innerHTML = pipsHtml +
            '<span class="lantern-compact">' + icon('lantern') + '<span>' + pipKey + '</span></span>';
        }
      }

      ui.hudGoals.hidden = g.isTutorial;
      if (!g.isTutorial) {
        var goals = NS.chapterGoals(g.chapter, g.seconds, g.levelBumps);
        var clock = goals.onTime ? fmtTime(g.seconds) + ' / ' + fmtTime(goals.par) : 'Over ' + fmtTime(goals.par);
        setContentIfChanged(ui.cleanGoal, String(g.levelBumps),
          star(goals.clean) + '<span>' + bumpsText(g.levelBumps) + '</span>');
        setContentIfChanged(ui.timeGoal, clock + goals.onTime, star(goals.onTime) + '<span>' + clock + '</span>');
      }

      // Warmth gauge
      var wPct = Math.max(0, Math.round(g.warmth));
      ui.warmthPct.textContent = wPct + '%';
      ui.warmthFill.style.width = wPct + '%';
      ui.warmthBar.setAttribute('aria-valuenow', String(wPct));
      ui.warmthCluster.classList.toggle('low', g.warmth < 30);

      // Storm state
      var calm = g.state === 'won' || g.state === 'finished' || g.isTutorial;
      var stormLabel = calm ? 'Calm'
        : g.storm < 0.4 ? 'Light'
        : g.storm < 0.62 ? 'Rising'
        : g.storm < 0.84 ? 'Heavy'
        : 'Blizzard';
      var stormIcon = g.storm >= 0.84 ? 'snowflake' : 'wind';
      if (ui.stormChip.dataset.stormKey !== stormLabel) {
        ui.stormChip.dataset.stormKey = stormLabel;
        ui.stormChip.innerHTML = icon(stormIcon) + '<span>' + stormLabel + '</span>';
      }
      ui.stormChip.classList.toggle('heavy', !calm && g.storm >= 0.62);

      // Wind gust / shelter indicator
      if (!calm && (g.windPhase === 'warn' || g.windPhase === 'gust')) {
        var wMode = g.inWindShelter ? 'sheltered' : g.windPhase;
        ui.windChip.hidden = false;
        ui.windChip.className = 'wind-chip ' + wMode;
        if (ui.windChip.dataset.wMode !== wMode) {
          ui.windChip.dataset.wMode = wMode;
          ui.windChip.innerHTML = wMode === 'sheltered'
            ? icon('rock') + '<span>Sheltered</span>'
            : wMode === 'gust'
              ? icon('wind') + '<span>Gale</span>'
              : icon('wind') + '<span>Gust Soon</span>';
        }
      } else {
        ui.windChip.hidden = true;
      }

      // Score & dynamic badges
      ui.scoreBox.hidden = g.isTutorial;
      ui.scoreVal.textContent = String(g.score);
      if (!g.isTutorial && g.combo >= 2) {
        ui.comboTag.hidden = false;
        ui.comboTag.textContent = g.combo >= 3 ? 'FEVER x' + g.combo : 'x' + g.combo;
        ui.comboTag.classList.toggle('fever', g.combo >= 3);
      } else {
        ui.comboTag.hidden = true;
      }
      ui.shieldTag.hidden = !g.hasShield;

      // Audio mute & pause button icons
      var muteKey = g.settings.soundOn ? 'on' : 'off';
      if (ui.btnMute.dataset.muteKey !== muteKey) {
        ui.btnMute.dataset.muteKey = muteKey;
        ui.btnMute.innerHTML = icon(g.settings.soundOn ? 'soundOn' : 'soundOff');
      }
      ui.btnMute.classList.toggle('active', !g.settings.soundOn);

      var pauseKey = g.state === 'paused' ? 'paused' : 'live';
      if (ui.btnPause.dataset.pauseKey !== pauseKey) {
        ui.btnPause.dataset.pauseKey = pauseKey;
        ui.btnPause.innerHTML = icon(g.state === 'paused' ? 'play' : 'pause');
      }

      // Bottom ability dock state
      ui.btnDash.disabled = g.dashCd > 0;
      ui.dashCdBar.style.width = g.dashCd > 0 ? Math.min(100, (g.dashCd / 2.6) * 100) + '%' : '0%';
      ui.btnHold.classList.toggle('is-active', g.holding);

      ui.btnFlare.hidden = !g.flareUnlocked;
      if (g.flareUnlocked) {
        ui.btnFlare.disabled = g.flareCd > 0;
        ui.flareCdBar.style.width = g.flareCd > 0 ? Math.min(100, (g.flareCd / 7.0) * 100) + '%' : '0%';
      }

      ui.btnHint.disabled = g.hintCd > 0;
      ui.hintCdBar.style.width = g.hintCd > 0 ? Math.min(100, (g.hintCd / 11) * 100) + '%' : '0%';

      if (g.isTutorial && g.state === 'playing') {
        renderTutorialBar({ step: g.tutorialStep });
      }
    }

    function renderResultModal(st) {
      if (st === 'tutorial_won') {
        ui.resultStars.hidden = true;
        ui.resultEmblem.hidden = false;
        ui.resultEmblem.innerHTML = icon('cabin');
        ui.resultHeading.textContent = 'Ready for the Forest';
        ui.resultSub.textContent = 'Ten chapters await across frozen brooks, howling ridges, and cracking lakes.';
        ui.resultQuote.hidden = true;
        ui.resultStats.hidden = true;
        ui.btnResultPrimary.innerHTML = icon('play') + '<span>Start Chapter 1</span>';
        ui.btnResultPrimary.dataset.action = 'start_ch1';
        ui.btnResultSecondary.innerHTML = icon('restart') + '<span>Replay</span>';
        ui.btnResultSecondary.dataset.action = 'replay_tutorial';
        ui.btnResultTitle.innerHTML = icon('cabin') + '<span>Title</span>';
        ui.resultModal.hidden = false;
        return;
      }

      var w = lastWinPayload;
      if (!w) return;

      ui.resultEmblem.hidden = true;
      ui.resultStars.hidden = false;
      ui.resultStars.setAttribute('aria-label', w.stars + ' of 3 chapter stars');
      ui.resultStars.classList.toggle('still', game.state.settings.reducedMotion);
      ui.resultStars.innerHTML =
        resultGoal('Reach the cabin', true, 'Safe inside') +
        resultGoal('No bumps', w.goals.clean, w.goals.clean ? '+200 pts' : bumpsText(w.levelBumps)) +
        resultGoal('By ' + fmtTime(w.goals.par), w.goals.onTime, fmtTime(w.finishTime, true));
      ui.resultStats.hidden = false;

      if (st === 'finished') {
        var totalStars = game.state.levelStars.reduce(function (a, b) { return a + b; }, 0);
        ui.resultHeading.textContent = 'Hearth at Dawn';
        ui.resultSub.textContent = 'The storm broke at sunrise. Two gold scarves dry side by side by the fire.';
        ui.resultQuote.hidden = false;
        ui.resultQuote.textContent = '"We won by not letting go."';
        ui.resultStats.innerHTML =
          '<div class="stat-cell"><span class="stat-label">Score</span><span class="stat-num">' + w.score + '</span></div>' +
          '<div class="stat-cell"><span class="stat-label">Stars</span><span class="stat-num">' + totalStars + ' / ' + MAX_STARS + '</span></div>' +
          '<div class="stat-cell"><span class="stat-label">Story</span><span class="stat-num">' + game.state.foundStory.length + ' / ' + STORY_TOTAL + '</span></div>' +
          '<div class="final-best">' + (w.improved ? 'New chapter best' : 'Chapter best') + ' · ' + fmtTime(w.bestTime, true) + '</div>';
        ui.btnResultPrimary.innerHTML = icon('play') + '<span>Play Again</span>';
        ui.btnResultPrimary.dataset.action = 'new_run';
        ui.btnResultSecondary.innerHTML = icon('book') + '<span>Story</span>';
        ui.btnResultSecondary.dataset.action = 'open_journal';
        ui.btnResultTitle.innerHTML = icon('cabin') + '<span>Title</span>';
      } else {
        var nextCfg = CHAPTERS[w.chapter + 1];
        ui.resultHeading.textContent = 'Chapter ' + (w.chapter + 1) + ' Complete';
        ui.resultSub.textContent = nextCfg ? 'Next up, ' + nextCfg.title + '. ' + nextCfg.teaser : 'Safe in the warm shelter.';
        ui.resultQuote.hidden = true;
        ui.resultStats.innerHTML =
          '<div class="stat-cell"><span class="stat-label">Run score</span><span class="stat-num">' + w.score + '</span></div>' +
          '<div class="stat-cell"><span class="stat-label">Time bonus</span><span class="stat-num">+' + w.timeBonus + '</span></div>' +
          '<div class="stat-cell"><span class="stat-label">' + (w.improved ? 'New best' : 'Best time') +
          '</span><span class="stat-num">' + fmtTime(w.bestTime, true) + '</span></div>';
        ui.btnResultPrimary.innerHTML = icon('play') + '<span>Chapter ' + (w.chapter + 2) + '</span>';
        ui.btnResultPrimary.dataset.action = 'next_chapter';
        ui.btnResultSecondary.innerHTML = icon('restart') + '<span>Replay</span>';
        ui.btnResultSecondary.dataset.action = 'replay_chapter';
        ui.btnResultTitle.innerHTML = icon('cabin') + '<span>Title</span>';
      }

      ui.resultModal.hidden = false;
    }

    function renderScreenState(ev) {
      var st = ev.state;
      ui.titleModal.hidden = st !== 'title';
      ui.hud.hidden = st === 'title';

      if (st === 'title') {
        ui.resultModal.hidden = true;
        ui.tutorialBar.hidden = true;
        syncTitleCard();
      } else if (st === 'won' || st === 'finished' || st === 'tutorial_won') {
        ui.tutorialBar.hidden = true;
        ui.toast.classList.remove('show');
        renderResultModal(st);
      } else {
        ui.resultModal.hidden = true;
        renderTutorialBar();
      }
      syncDpadVisibility();
      renderHud(game.state);
    }

    /* ========================
       SETTINGS / CONTROLS / CHAPTERS / JOURNAL DRAWER
       ======================== */

    function renderControlsTab() {
      ui.tabControls.innerHTML =
        '<div class="goal-strip">' +
          '<div class="goal-tile">' + icon('lantern') + '<span>Gather Lights</span></div>' +
          '<div class="goal-tile">' + icon('brazier') + '<span>Light Braziers</span></div>' +
          '<div class="goal-tile">' + icon('cabin') + '<span>Reach Hearth</span></div>' +
        '</div>' +
        '<p class="star-guide">' + star(true) + 'Reach the cabin for one star. Earn extra stars for avoiding bumps and finishing by the target time.</p>' +
        '<div class="key-list">' +
          '<div class="key-row"><span class="key-row-label">' + icon('controls') + 'Move / Skate</span><span class="key-row-keys"><span class="keycap">WASD</span><span class="keycap">Arrows</span><span class="keycap">Tap / Drag</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('dash') + 'Dash (brake on ice / cross drifts)</span><span class="key-row-keys"><span class="keycap">Space</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('hands') + 'Hold Hands (warm up &amp; brace gale)</span><span class="key-row-keys"><span class="keycap">E</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('flare') + 'Lantern Flare Pulse (Ch. 7+)</span><span class="key-row-keys"><span class="keycap">Q</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('hint') + 'Hint &amp; pause cold</span><span class="key-row-keys"><span class="keycap">H</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('rock') + 'Duck behind rocks in wind gusts</span><span class="key-row-keys"><span class="keycap">Lee Side</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('pause') + 'Pause / Settings</span><span class="key-row-keys"><span class="keycap">P</span><span class="keycap">Esc</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('restart') + 'Restart chapter</span><span class="key-row-keys"><span class="keycap">R</span></span></div>' +
          '<div class="key-row"><span class="key-row-label">' + icon('soundOn') + 'Mute / Fullscreen</span><span class="key-row-keys"><span class="keycap">M</span><span class="keycap">F</span></span></div>' +
        '</div>';
    }

    function renderOptionsTab() {
      var s = game.state.settings;
      function segBtn(key, val, label, selected) {
        return '<button type="button" data-opt="' + key + '" data-val="' + val + '" class="' + (selected ? 'selected' : '') + '">' + label + '</button>';
      }
      ui.tabOptions.innerHTML =
        '<div class="opt-group">' +
          '<div class="opt-row"><div class="opt-meta"><strong>Storm Pace</strong><span>Cosy is gentler; Brave rises faster</span></div><div class="seg">' +
            segBtn('pace', 'cosy', 'Cosy', s.pace === 'cosy') +
            segBtn('pace', 'brave', 'Brave', s.pace === 'brave') +
          '</div></div>' +
          '<div class="opt-row"><div class="opt-meta"><strong>On-Screen D-Pad</strong><span>Show directional movement pad</span></div><div class="seg">' +
            segBtn('dpadMode', 'auto', 'Auto', s.dpadMode === 'auto') +
            segBtn('dpadMode', 'on', 'On', s.dpadMode === 'on') +
            segBtn('dpadMode', 'off', 'Off', s.dpadMode === 'off') +
          '</div></div>' +
          '<div class="opt-row"><div class="opt-meta"><strong>Click or Tap to Walk</strong><span>Pick a destination or drag to steer</span></div><div class="seg">' +
            segBtn('clickToMove', 'true', 'On', s.clickToMove) +
            segBtn('clickToMove', 'false', 'Off', !s.clickToMove) +
          '</div></div>' +
          '<div class="opt-row"><div class="opt-meta"><strong>Sound Effects</strong><span>Chimes, steps, wind, ice and hearths</span></div><div class="seg">' +
            segBtn('soundOn', 'true', 'On', s.soundOn) +
            segBtn('soundOn', 'false', 'Off', !s.soundOn) +
          '</div></div>' +
          '<div class="opt-row"><div class="opt-meta"><strong>Music</strong><span>Warm winter music-box theme</span></div><div class="seg">' +
            segBtn('musicOn', 'true', 'On', s.musicOn) +
            segBtn('musicOn', 'false', 'Off', !s.musicOn) +
          '</div></div>' +
          '<div class="opt-row"><div class="opt-meta"><strong>Reduced Motion</strong><span>Soften shake, snow speed and flashes</span></div><div class="seg">' +
            segBtn('reducedMotion', 'true', 'On', s.reducedMotion) +
            segBtn('reducedMotion', 'false', 'Off', !s.reducedMotion) +
          '</div></div>' +
        '</div>';
    }

    function renderChaptersTab() {
      var g = game.state;
      var earned = g.levelStars.reduce(function (a, b) { return a + b; }, 0);
      var html = '<div class="journal-head"><span>Chapter stars</span><strong>' + earned + ' / ' + MAX_STARS +
        '</strong></div><div class="chapter-list">';
      html +=
        '<button type="button" class="chapter-item' + (g.isTutorial && g.state !== 'title' ? ' current' : '') + '" data-jump="tutorial">' +
          '<div><span class="chapter-title">Tutorial - First Steps</span><span class="chapter-sub">Move, Dash, Hold Hands, Cabin</span></div>' +
          '<span class="chapter-stars">' + (saved.tutorialDone ? icon('check', { className: 'star-on' }) : icon('play')) + '</span>' +
        '</button>';

      CHAPTERS.forEach(function (ch) {
        var cur = !g.isTutorial && g.state !== 'title' && g.chapter === ch.index;
        var biome = NS.BIOMES[ch.biome] || NS.BIOMES[0];
        html +=
          '<button type="button" class="chapter-item' + (cur ? ' current' : '') + '" data-jump="' + ch.index + '">' +
            '<div><span class="chapter-title">' + escapeHtml(ch.shortTitle + ' - ' + ch.title) + '</span>' +
            '<span class="chapter-sub">' + escapeHtml(biome.name + ' · ' + ch.mechanicTag + ' · ' + ch.lights + ' lights') + '</span></div>' +
            '<span class="chapter-record"><span class="chapter-stars" role="img" aria-label="' + g.levelStars[ch.index] +
            ' of 3 stars">' + NS.starsSvg(g.levelStars[ch.index], 3) + '</span>' +
            (saved.bestTimes[ch.index] ? 'Best ' + fmtTime(saved.bestTimes[ch.index], true) :
              'Goal ' + fmtTime(NS.chapterGoals(ch.index, 0, 0).par)) + '</span>' +
          '</button>';
      });

      if (g.state === 'playing' || g.state === 'paused') {
        html +=
          '<div class="drawer-actions">' +
            '<button type="button" class="btn-secondary" data-jump="restart">' + icon('restart') + '<span>Restart</span></button>' +
            '<button type="button" class="btn-secondary" data-jump="title">' + icon('cabin') + '<span>Title</span></button>' +
          '</div>';
      }
      html += '</div>';
      ui.tabChapters.innerHTML = html;
    }

    function renderJournalTab() {
      var found = game.state.foundStory;
      var items = found.length
        ? found.map(function (line) {
            return '<li>' + icon('lantern') + '<span>' + escapeHtml(line) + '</span></li>';
          }).join('')
        : '<li class="journal-empty">' + icon('book') + '<span>Gather lanterns across the 10 chapters to uncover Maya and Rosa\'s full journey.</span></li>';
      ui.tabJournal.innerHTML =
        '<div class="journal-head"><span>Story moments discovered</span><strong>' + found.length + ' / ' + STORY_TOTAL + '</strong></div>' +
        '<ul class="journal-list">' + items + '</ul>';
    }

    function syncSettingsUI() {
      renderOptionsTab();
      syncTitleCard();
    }

    function setTab(tabName) {
      activeTab = tabName;
      ui.tabControls.parentElement.scrollTop = 0;
      document.querySelectorAll('.drawer-tabs .tab-btn').forEach(function (btn) {
        var isOn = btn.getAttribute('data-tab') === tabName;
        btn.classList.toggle('active', isOn);
        btn.setAttribute('aria-selected', String(isOn));
      });
      ui.tabControls.hidden = tabName !== 'controls';
      ui.tabOptions.hidden = tabName !== 'options';
      ui.tabChapters.hidden = tabName !== 'chapters';
      ui.tabJournal.hidden = tabName !== 'journal';

      if (tabName === 'controls') renderControlsTab();
      else if (tabName === 'options') renderOptionsTab();
      else if (tabName === 'chapters') renderChaptersTab();
      else if (tabName === 'journal') renderJournalTab();
    }

    function openDrawer(tabName) {
      openedFromPlaying = game.state.state === 'playing';
      if (openedFromPlaying) game.pause();
      drawerOpen = true;
      setTab(tabName || activeTab);
      ui.btnDrawerResume.innerHTML = openedFromPlaying || game.state.state === 'paused'
        ? icon('play') + '<span>Resume Game</span>'
        : icon('check') + '<span>Done</span>';
      ui.drawerBackdrop.hidden = false;
    }

    function closeDrawer(shouldResume) {
      if (!drawerOpen) return;
      drawerOpen = false;
      ui.drawerBackdrop.hidden = true;
      if (shouldResume && (openedFromPlaying || game.state.state === 'paused')) {
        game.resume();
      }
      openedFromPlaying = false;
    }

    /* ========================
       EVENT BINDINGS
       ======================== */

    function toggleFullscreen() {
      try {
        var el = $('app');
        if (document.fullscreenElement) document.exitFullscreen();
        else if (el && el.requestFullscreen) el.requestFullscreen();
      } catch (_e) {}
    }

    document.addEventListener('fullscreenchange', function () {
      ui.btnFullscreen.innerHTML = icon(document.fullscreenElement ? 'exitFullscreen' : 'fullscreen');
    });

    ui.titleCosy.addEventListener('click', function () {
      audio.uiClick();
      game.updateSetting('pace', 'cosy');
    });
    ui.titleBrave.addEventListener('click', function () {
      audio.uiClick();
      game.updateSetting('pace', 'brave');
    });

    function runTitleAction(action) {
      audio.ensure();
      audio.uiClick();
      if (action === 'tutorial') game.startTutorial();
      else if (action === 'continue') game.startChapter(saved.continueChapter || 1, { resetRun: true });
      else game.startChapter(0, { resetRun: true });
    }

    ui.btnTitlePrimary.addEventListener('click', function () { runTitleAction(this.dataset.action); });
    ui.btnTitleSecA.addEventListener('click', function () { runTitleAction(this.dataset.action); });
    ui.btnTitleChapters.addEventListener('click', function () {
      audio.uiClick();
      openDrawer('chapters');
    });
    ui.btnTitleControls.addEventListener('click', function () {
      audio.uiClick();
      openDrawer('controls');
    });
    ui.btnTitleSound.addEventListener('click', function () {
      game.updateSetting('soundOn', !game.state.settings.soundOn);
      if (game.state.settings.soundOn) audio.uiClick();
    });

    ui.btnSettings.addEventListener('click', function () { openDrawer('controls'); });
    ui.btnMute.addEventListener('click', function () {
      game.updateSetting('soundOn', !game.state.settings.soundOn);
      if (game.state.settings.soundOn) audio.uiClick();
    });
    ui.btnPause.addEventListener('click', function () {
      if (game.state.state === 'playing') openDrawer('controls');
      else if (game.state.state === 'paused') {
        if (drawerOpen) closeDrawer(true);
        else game.resume();
      }
    });
    ui.btnFullscreen.addEventListener('click', toggleFullscreen);
    ui.btnSkipTutorial.addEventListener('click', function () {
      audio.uiClick();
      game.skipTutorial();
    });

    ui.btnDash.addEventListener('click', function () { game.tryDash(); });
    ui.btnHold.addEventListener('click', function () { game.toggleHoldHands(); });
    ui.btnFlare.addEventListener('click', function () { game.tryFlare(); });
    ui.btnHint.addEventListener('click', function () { game.triggerHint(); });

    ui.btnResultPrimary.addEventListener('click', function () {
      audio.uiClick();
      var act = this.dataset.action;
      if (act === 'start_ch1' || act === 'new_run') game.startChapter(0, { resetRun: true });
      else if (act === 'next_chapter') game.startChapter(game.state.chapter + 1, { resetRun: false });
    });

    ui.btnResultSecondary.addEventListener('click', function () {
      audio.uiClick();
      var act = this.dataset.action;
      if (act === 'replay_tutorial') game.startTutorial();
      else if (act === 'replay_chapter') game.restartLevel();
      else if (act === 'open_journal') openDrawer('journal');
    });

    ui.btnResultTitle.addEventListener('click', function () {
      audio.uiClick();
      game.returnToTitle();
    });

    ui.btnCloseDrawer.addEventListener('click', function () { closeDrawer(true); });
    ui.btnDrawerResume.addEventListener('click', function () { closeDrawer(true); });
    ui.drawerBackdrop.addEventListener('click', function (e) {
      if (e.target === ui.drawerBackdrop) closeDrawer(true);
    });

    document.querySelectorAll('.drawer-tabs .tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        audio.uiClick();
        setTab(btn.getAttribute('data-tab'));
      });
    });

    ui.tabOptions.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-opt]');
      if (!btn) return;
      var key = btn.getAttribute('data-opt');
      var raw = btn.getAttribute('data-val');
      var val = raw === 'true' ? true : raw === 'false' ? false : raw;
      game.updateSetting(key, val);
      audio.uiClick();
    });

    ui.tabChapters.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-jump]');
      if (!btn) return;
      var dest = btn.getAttribute('data-jump');
      closeDrawer(false);
      audio.uiClick();
      if (dest === 'tutorial') game.startTutorial();
      else if (dest === 'restart') game.restartLevel();
      else if (dest === 'title') game.returnToTitle();
      else {
        var ch = parseInt(dest, 10);
        if (!isNaN(ch)) game.startChapter(ch, { resetRun: ch === 0 });
      }
    });

    document.querySelectorAll('.dpad-btn[data-dir]').forEach(function (btn) {
      var dir = btn.getAttribute('data-dir');
      function down(e) {
        e.preventDefault();
        game.setKey(dir, true);
        btn.classList.add('held');
      }
      function up(e) {
        if (e) e.preventDefault();
        game.setKey(dir, false);
        btn.classList.remove('held');
      }
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    });

    var walkGesture = null;
    function movedBeyondTap(e) {
      return Math.hypot(e.clientX - walkGesture.x, e.clientY - walkGesture.y) > 8;
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') {
        coarsePointer = true;
        syncDpadVisibility();
      }
      if (e.button !== 0 || (game.state.pointerTarget && game.state.pointerTarget.held)) return;
      game.setPointerTarget(renderer.screenToWorld(e.clientX, e.clientY), true);
      if (!game.state.pointerTarget) return;
      walkGesture = { id: e.pointerId, x: e.clientX, y: e.clientY, start: e.timeStamp, dragging: false };
      try { canvas.setPointerCapture(e.pointerId); } catch (_e) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!walkGesture || walkGesture.id !== e.pointerId || !game.state.pointerTarget) return;
      if (!walkGesture.dragging && !movedBeyondTap(e)) return;
      walkGesture.dragging = true;
      game.setPointerTarget(renderer.screenToWorld(e.clientX, e.clientY), true);
    });

    function endWalkGesture(e) {
      if (!walkGesture || walkGesture.id !== e.pointerId) return;
      // A short, still press leaves the destination in place. Releasing a
      // drag or a long press stops steering, as does losing pointer capture.
      var tapped = e.type === 'pointerup' && !walkGesture.dragging &&
        !movedBeyondTap(e) && e.timeStamp - walkGesture.start < 300;
      walkGesture = null;
      game.setPointerTarget(tapped ? game.state.pointerTarget : null);
    }
    global.addEventListener('pointerup', endWalkGesture);
    global.addEventListener('pointercancel', endWalkGesture);
    canvas.addEventListener('lostpointercapture', endWalkGesture);

    var dirMap = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
      w: 'up', s: 'down', a: 'left', d: 'right',
      W: 'up', S: 'down', A: 'left', D: 'right'
    };

    global.addEventListener('keydown', function (e) {
      var d = dirMap[e.key];
      if (d) {
        if (e.key.indexOf('Arrow') === 0) e.preventDefault();
        if (game.state.state === 'playing') game.setKey(d, true);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (game.state.state === 'playing') game.tryDash();
        return;
      }
      var k = (e.key || '').toLowerCase();
      if (k === 'escape') {
        e.preventDefault();
        if (drawerOpen) closeDrawer(true);
        else if (game.state.state === 'playing') openDrawer('controls');
        return;
      }
      if (k === 'p') {
        if (drawerOpen) closeDrawer(true);
        else if (game.state.state === 'playing') openDrawer('controls');
        else if (game.state.state === 'paused') game.resume();
        return;
      }
      if (k === 'e' && game.state.state === 'playing') {
        game.toggleHoldHands();
        return;
      }
      if (k === 'q' && game.state.state === 'playing') {
        game.tryFlare();
        return;
      }
      if (k === 'h' && game.state.state === 'playing') {
        game.triggerHint();
        return;
      }
      if (k === 'r' && (game.state.state === 'playing' || game.state.state === 'paused')) {
        closeDrawer(false);
        game.restartLevel();
        return;
      }
      if (k === 'm') {
        game.updateSetting('soundOn', !game.state.settings.soundOn);
        return;
      }
      if (k === 'f') {
        toggleFullscreen();
        return;
      }
      if (k === 'enter') {
        if (drawerOpen) { closeDrawer(true); return; }
        if (!ui.titleModal.hidden) { ui.btnTitlePrimary.click(); return; }
        if (!ui.resultModal.hidden) { ui.btnResultPrimary.click(); return; }
      }
    });

    global.addEventListener('keyup', function (e) {
      var d = dirMap[e.key];
      if (d) game.setKey(d, false);
    });

    global.addEventListener('blur', function () {
      game.setKey('up', false);
      game.setKey('down', false);
      game.setKey('left', false);
      game.setKey('right', false);
      game.setPointerTarget(null);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && game.state.state === 'playing') {
        openDrawer('controls');
      }
    });

    game.boot();
    syncTitleCard();
    syncDpadVisibility();
    renderHud(game.state);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
