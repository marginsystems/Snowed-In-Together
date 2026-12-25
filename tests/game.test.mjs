import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Exercise the simulation only. No browser, real clock, graphics or audio engine.
function setup(progress = {}) {
  const settings = { soundOn: false, musicOn: false };
  const data = new Map([['snowedin.v1', JSON.stringify({ ...progress, settings })]]);
  const audio = new Proxy({}, { get: () => () => {} });
  let frame, now = 0, seed = 17;
  const events = [];
  const window = {
    OWA: { score() {}, event: (name, payload) => events.push({ name, ...payload }) },
    localStorage: {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key)
    },
    requestAnimationFrame: callback => { frame = callback; }
  };
  const math = Object.create(Math);
  math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const context = vm.createContext({ window, Math: math });
  for (const file of ['levels.js', 'storage.js', 'game.js']) {
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
    vm.runInContext(source, context, { filename: file });
  }
  const ns = window.SnowedIn;
  const saved = ns.storage.load();
  assert.equal(saved.settings.soundOn, false);
  assert.equal(saved.settings.musicOn, false);
  const wins = [];
  const game = ns.createGame({
    saved, audio, renderer: { render() {} }, callbacks: { win: result => wins.push(result) }
  });
  const state = game.state;
  function advance(frames = 1) {
    for (let i = 0; i < frames; i++) frame(now += 20);
  }
  function finish(seconds, bumps = 0) {
    Object.assign(state.player, ns.WORLD.SHELTER);
    state.shelterActive = true;
    state.levelBumps = bumps;
    state.seconds = seconds - 0.02;
    advance();
  }
  game.boot();
  advance();
  return { ns, game, state, advance, finish, wins, events };
}

test('a tap reaches the tutorial lantern, then clears the destination', () => {
  const { game, state, advance } = setup();
  game.startTutorial();
  game.setPointerTarget(state.lights[0]);
  advance(75);
  assert.equal(state.collected, 1);
  assert.equal(state.tutorialStep, 1);
  assert.equal(state.pointerTarget, null);
});

test('holding at a destination allows more steering until release', () => {
  const { game, state, advance } = setup();
  game.startTutorial();
  game.setPointerTarget(state.player, true);
  advance(40);
  assert.ok(state.pointerTarget.held);
  const x = state.player.x;
  game.setPointerTarget({ x: x + 100, y: state.player.y }, true);
  advance(10);
  assert.ok(state.player.x > x);
  game.setPointerTarget(null);
  assert.equal(state.pointerTarget, null);
});

test('a rock blocks travel and cancels the stalled destination', () => {
  const { game, state, advance } = setup();
  game.startTutorial();
  state.windbreaks = [{ x: 175, y: state.player.y, rx: 30, ry: 20 }];
  game.setPointerTarget({ x: 220, y: state.player.y });
  advance(15);
  assert.ok(state.pointerTarget);
  advance(50);
  assert.equal(state.pointerTarget, null);
  assert.ok(state.player.x < 145);
});

test('keys, pause, restart, holding hands and disabling taps cancel travel', () => {
  const { game, state } = setup();
  game.startTutorial();
  const walk = () => game.setPointerTarget(state.lights[0]);
  for (const cancel of [
    () => { game.setKey('up', true); game.setKey('up', false); },
    () => { game.pause(); game.resume(); },
    game.restartLevel,
    game.toggleHoldHands,
    () => game.updateSetting('clickToMove', false)
  ]) {
    walk();
    assert.ok(state.pointerTarget);
    cancel();
    assert.equal(state.pointerTarget, null);
  }
  walk();
  assert.equal(state.pointerTarget, null);
});

test('each chapter awards a cabin star and independent clean and inclusive time stars', () => {
  const { ns } = setup();
  for (const { index } of ns.CHAPTERS) {
    const par = 46 + 6 * index;
    assert.deepEqual({ ...ns.chapterGoals(index, par, 0) }, { par, clean: true, onTime: true, stars: 3 });
    assert.equal(ns.chapterGoals(index, par + 0.01, 0).stars, 2);
    assert.equal(ns.chapterGoals(index, par, 1).stars, 2);
    assert.equal(ns.chapterGoals(index, par + 0.01, 1).stars, 1);
  }
});

test('replays keep the best time and stars separately without stacking score', () => {
  const { ns, game, state, finish, wins, events } = setup({ levelStars: [0, 2] });
  game.startChapter(0, { resetRun: true });
  finish(45.01);
  assert.equal(wins[0].stars, 3);
  assert.equal(wins[0].improved, false);
  assert.equal(ns.storage.load().bestTimes[0], 45.1);
  game.restartLevel();
  assert.equal(state.score, 0);
  finish(46.01, 1);
  assert.equal(wins[1].stars, 1);
  assert.equal(wins[1].finishTime, 46.1);
  assert.equal(wins[1].improved, false);
  assert.equal(ns.storage.load().bestTimes[0], 45.1);
  game.restartLevel();
  finish(30.09, 1);
  assert.equal(wins[2].improved, true);
  assert.deepEqual(events.filter(e => e.name === 'chapter_complete').map(e => e.stars), [3, 1, 2]);
  const saved = ns.storage.load();
  assert.equal(saved.bestTimes[0], 30.1);
  assert.equal(saved.bestTimes[1], 0);
  assert.deepEqual(Array.from(saved.levelStars).slice(0, 2), [3, 2]);
});

test('tutorial completion awards neither stars nor a chapter record', () => {
  const { ns, game, state, finish, wins } = setup();
  game.startTutorial();
  finish(5);
  assert.equal(state.state, 'tutorial_won');
  assert.equal(wins.length, 0);
  assert.equal(ns.storage.load().bestTimes[0], 0);
  assert.equal(ns.storage.load().levelStars[0], 0);
});

test('the journal survives a new run and reload without duplicate or invalid entries', () => {
  const { game, state, ns, advance } = setup({ storyIds: [12, 12, -1, 'bad', 999] });
  game.startChapter(0, { resetRun: true });
  for (const light of state.lights.slice(1)) {
    assert.ok(Math.hypot(light.x - state.lights[0].x, light.y - state.lights[0].y) >= 108);
  }
  for (let i = 0; i < 2; i++) {
    game.restartLevel();
    state.player.x = state.lights[0].x;
    state.player.y = state.lights[0].y;
    advance();
  }
  const reloaded = setup(ns.storage.load());
  assert.deepEqual(Array.from(reloaded.state.foundStory), [ns.STORY[0], ns.STORY[12]]);
});
