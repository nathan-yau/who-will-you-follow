import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const source = read('shared/components/bubble-battle/motion.js');

test('all warm-up hosts load the same renderer before their controls or engine', () => {
  for (const host of ['undercover/phone', 'undercover/tv', 'who-will-you-follow/lobby', 'who-will-you-follow/tv']) {
    const html = read('games/' + host + '/index.html');
    const includes = Array.from(html.matchAll(/bubble-battle\/([\w-]+)\.js/g), m => m[1]);
    assert.equal(includes.filter(s => s === 'motion').length, 1, host);
    assert.ok(includes.indexOf('motion') < includes.indexOf(host.endsWith('/tv') ? 'engine' : 'phone'), host);
  }
});

test('each named clip advances six frames on the simulation clock, with a stable reduced pose', () => {
  const window = {};
  runInNewContext(source, { window });
  const motion = window.GNCharacterMotion;
  assert.deepEqual([...motion.actions], ['idle', 'run', 'dash', 'dodge', 'jump', 'kick', 'cast', 'hit', 'win', 'fall', 'guard']);
  assert.equal(motion.frames, 6);
  for (const name of motion.actions) {
    const step = motion.duration(name) / motion.frames;
    assert.ok(step > 0 && Number.isFinite(step));
    for (let i = 0; i < motion.frames; i++) {
      assert.equal(motion.frameAt(name, i * step), i);
      assert.equal(motion.frameAt(name, (i + 1) * step - .01), i);
      assert.equal(motion.frameAt(name, i * step, true), motion.frameAt(name, 0, true));
    }
    assert.equal(motion.frameAt(name, step * motion.frames), 0);
  }
});

const root = 'https://local.test/games-night/shared/characters/';
const icon = style => root + 'icons/' + style + '/58.webp';
const pose = { x: 120, y: 70, size: 48, action: 'kick', frame: 4 };
test('adventure decodes only its own atlas on demand and plays six columns in each new row', async () => {
  const { image, ctx, motion, requests, paints } = fixture();
  const prep = motion.prepare(image, true);
  assert.equal(requests.length, 1);
  assert.match(requests[0].src, /adventure-v1\/seaside\/58\.webp/);
  const steps = [130, 53, 99, 59, 77, 53, 56, 131, 137, 76, 50, 20, 114, 78, 65, 90, 60];
  assert.equal(motion.adventureActions.length, steps.length);
  requests[0].finish(432, 72 * steps.length);
  assert.equal(await prep, true);
  motion.adventureActions.forEach((name, row) => {
    assert.equal(motion.duration(name), 6 * steps[row]);
    for (let i = 0; i < 6; i++) {
      assert.equal(motion.frameAt(name, steps[row] * i), i);
      assert.ok(motion.drawAdventure(ctx, image, name, { ...pose, facing: -1 }, steps[row] * i, false));
      const stamp = paints.at(-1);
      assert.equal(stamp.flip, true);
      assert.deepEqual(stamp.args.slice(0, 4), [72*i, 72*row, 72, 72]);
    }
  });
  assert.equal(requests.length, 1);
  assert.equal(motion.draw(ctx, image, pose), false);
  assert.match(requests[1].src, /motion-v2\/seaside\/58\.webp/);
});

const settle = () => new Promise(resolve => setImmediate(resolve));

// Controllable decodes exercise cache hits, failures and out-of-order loads
// without shipping binary fixtures or requiring a browser for the unit tests.
function fixture() {
  const events = new Map(), timers = new Map(), paints = [], requests = [];
  let t = 0, seq = 0, watch;
  class Image {
    decode() {
      requests.push(this);
      return new Promise((resolve, reject) => {
        this.finish = (width = 6 * 128, height = 11 * 128) => {
          this.naturalWidth = width;
          this.naturalHeight = height;
          resolve();
        };
        this.fail = () => reject(new Error('missing sheet'));
      });
    }
  }
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe() { watch = this.fn; }
    disconnect() { watch = null; }
  }
  const image = { naturalWidth: 100, naturalHeight: 90, complete: true, isConnected: true,
    src: icon('seaside'), style: { opacity: '' },
    addEventListener: (k, f) => events.set(k, f), removeEventListener: k => events.delete(k),
    after(node) { this.badge = node; } };
  const ctx = {
    imageSmoothingEnabled: true,
    save() { this.original = this.imageSmoothingEnabled; },
    restore() { this.imageSmoothingEnabled = this.original; this.flip = false; },
    scale(x) { this.flip = x < 0; }, clearRect() {},
    drawImage(source, ...args) {
      paints.push({ url: source.src, args, smooth: this.imageSmoothingEnabled, flip: !!this.flip });
    },
  };
  const document = {
    currentScript: { src: 'https://local.test/games-night/shared/components/bubble-battle/motion.js?v=2' },
    createElement: () => ({ getContext: () => ctx, setAttribute() {}, remove() { image.badge = null; } }),
  };
  const window = {};
  runInNewContext(source, { window, document, URL, Image, MutationObserver, performance: { now: () => t },
    setTimeout: (fn, delay) => { timers.set(++seq, { fn, delay }); return seq; }, clearTimeout: id => timers.delete(id) });
  document.currentScript = null;
  return { motion: window.GNCharacterMotion, image, ctx, requests, paints, timers, events,
    tick(ms) {
      const [id, timer] = timers.entries().next().value;
      timers.delete(id); t += ms; timer.fn();
    },
    switchTo(url) { image.src = url; watch?.(); },
    observing: () => !!watch,
  };
}

test('classic running and hit variants share one sheet and use the exact clip cell', async () => {
  const { motion, ctx, image, requests, paints } = fixture();
  const base = root + 'character_05/';
  const run = { ...image, src: base + 'running2.webp?v=6#gn-char=character_02/running2' };
  const hit = { ...image, src: base + 'hit2.webp' };
  const ready = motion.prepare(base + 'stale1.webp');
  assert.equal(motion.draw(ctx, run, pose), false);
  assert.equal(motion.prepare(hit), ready);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].src, root + 'motion-v2/meadow/05.webp?v=4');
  requests[0].finish(576, 1056);
  assert.equal(await ready, true);
  assert.equal(motion.draw(ctx, hit, pose), true);
  assert.deepEqual(paints[0].args, [4 * 96, 5 * 96, 96, 96, 96, 46, 48, 48]);
  assert.equal(motion.draw(ctx, run, { ...pose, action: 'guard', frame: 5 }), true);
  assert.deepEqual(paints[1].args.slice(0, 2), [5 * 96, 10 * 96]);
  assert.equal(motion.draw(ctx, hit, { ...pose, frame: 6 }), false);
  assert.equal(motion.draw(ctx, hit, { ...pose, action: 'unknown' }), false);
  assert.equal(requests.length, 1);
});

test('a late sheet cannot replace a new costume, even with stale currentSrc', async () => {
  const { motion, ctx, image, requests, paints } = fixture();
  image.currentSrc = image.src;
  const first = motion.prepare(image);
  image.src = icon('pixel');
  const second = motion.prepare(image);
  requests[1].finish();
  await second;
  requests[0].finish();
  await first;
  assert.equal(motion.draw(ctx, image, { ...pose, facing: -1 }), true);
  assert.equal(paints[0].url, root + 'motion-v2/pixel/58.webp?v=4');
  assert.equal(paints[0].smooth, false);
  assert.equal(paints[0].flip, true);
  assert.equal(ctx.imageSmoothingEnabled, true);
  assert.equal(ctx.flip, false);
  image.src = '/api/platform/char-img/character_02/stale1.webp#gn-char=character_02/stale1';
  assert.equal(motion.draw(ctx, image, pose), false);
  assert.equal(await motion.prepare(image), false);
  assert.equal(await motion.prepare(icon('meadow').replace('58.', '61.')), false);
  assert.equal(requests.length, 2);
});

test('one delayed retry shared by TV draws and a still badge wakes it after a transient failure', async () => {
  const { motion, ctx, image, requests, paints, timers, tick } = fixture();
  const actor = motion.attach(image, { size: 128 });
  actor.still(true);
  actor.play('idle', true);
  const ready = motion.prepare(image);
  requests[0].fail();
  await settle();
  assert.equal(actor.painted, false);
  assert.equal(image.style.opacity, '');
  for (let i = 0; i < 30; i++) assert.equal(motion.draw(ctx, image, pose), false);
  assert.equal(timers.size, 1);
  assert.equal(timers.values().next().value.delay, 500);
  assert.equal(requests.length, 1);
  tick(500);
  await settle();
  assert.equal(requests.length, 2);
  assert.notEqual(requests[1].src, requests[0].src);
  assert.equal(new URL(requests[1].src).pathname, new URL(requests[0].src).pathname);
  assert.equal(motion.prepare({ ...image }), ready);
  requests[1].finish();
  assert.equal(await ready, true);
  assert.equal(actor.painted, true);
  assert.equal(paints.at(-1).url, requests[1].src);
  assert.equal(image.style.opacity, '0');
  assert.equal(timers.size, 0);
  actor.stop();
  assert.equal(actor.painted, false);
});

test('a second failure or invalid dimensions keep the original without retrying each frame', async () => {
  const { motion, ctx, image, requests, paints, timers, tick } = fixture();
  const missing = motion.prepare(image);
  requests[0].fail();
  await settle();
  tick(500);
  await settle();
  requests[1].fail();
  assert.equal(await missing, false);
  for (let i = 0; i < 30; i++) assert.equal(motion.draw(ctx, image, pose), false);
  image.src = icon('meadow');
  const malformed = motion.prepare(image);
  requests[2].finish(600, 600);
  assert.equal(await malformed, false);
  assert.equal(motion.draw(ctx, image, pose), false);
  assert.equal(requests.length, 3);
  assert.equal(timers.size, 0);
  assert.equal(paints.length, 0);
});

test('a failed static icon can use its own sheet, and switching to custom art clears the pose', async () => {
  const { motion, ctx, image, requests, paints, timers, events, switchTo } = fixture();
  image.complete = false;
  image.naturalWidth = image.naturalHeight = 0;
  const actor = motion.attach(image, { size: 128 });
  actor.still(true);
  actor.play('idle', true);
  requests[0].finish();
  assert.equal(await motion.prepare(image), true);
  assert.equal(actor.painted, false);
  image.complete = true;
  events.get('error')();
  assert.equal(actor.painted, true);
  assert.equal(motion.draw(ctx, image, pose), true);
  assert.equal(paints.length, 2);
  image.currentSrc = image.src;
  switchTo('/api/platform/char-img/custom_avatar/stale1.webp#gn-char=character_58/stale1');
  assert.equal(actor.painted, false);
  assert.equal(image.style.opacity, '');
  assert.equal(motion.draw(ctx, image, pose), false);
  assert.equal(requests.length, 1);
  assert.equal(timers.size, 0);
  actor.stop();
});

test('idle greetings wake on the first win frame, preserve the idle clock and respect reduced motion', async () => {
  const { motion, image, paints, timers, requests, tick } = fixture();
  const win = motion.duration('win'), idleStep = motion.duration('idle') / motion.frames;
  const first = 7 * win, cycle = 8 * win;
  assert.equal(motion.idleAction(-1, false), 'idle');
  for (let offset of [0, cycle, cycle * 20]) {
    assert.equal(motion.idleAction(offset + first - 1, false), 'idle');
    assert.equal(motion.idleAction(offset + first, false), 'win');
    assert.equal(motion.idleAction(offset + cycle - 1, false), 'win');
    assert.equal(motion.idleAction(offset + cycle, false), 'idle');
    assert.equal(motion.idleAction(offset + first, true), 'idle');
  }
  const actor = motion.attach(image, { size: 128 });
  actor.play('idle', true);
  requests[0].finish();
  await motion.prepare(image);
  const delay = () => timers.values().next().value.delay;
  const poseAt = (name, ms) => assert.deepEqual(paints.at(-1).args.slice(0, 2),
    [128 * motion.frameAt(name, ms), 128 * motion.actions.indexOf(name)]);
  assert.equal(delay(), idleStep);
  tick(first - first % idleStep);
  assert.equal(delay(), first % idleStep);
  tick(delay());
  poseAt('win', first);
  assert.equal(delay(), win / motion.frames);
  actor.still(true);
  poseAt('idle', 0);
  assert.equal(timers.size, 0);
  actor.still(false);
  for (let i = 1; i < motion.frames; i++) {
    tick(delay());
    poseAt('win', first + i * win / motion.frames);
  }
  tick(delay());
  poseAt('idle', cycle);
  assert.equal(delay(), idleStep - cycle % idleStep);
  actor.stop();
});

test('DOM badges wake on decode while still, use one timer, and stop observing on exit', async () => {
  const { motion, image, paints, timers, requests, events, tick, switchTo, observing } = fixture();
  const actor = motion.attach(image, { size: 128 });
  actor.still(true);
  actor.play('idle', true);
  assert.equal(image.style.opacity, '');
  assert.equal(timers.size, 0);
  requests[0].finish();
  await motion.prepare(image);
  assert.equal(image.style.opacity, '0');
  assert.equal(timers.size, 0);
  const idle = paints.at(-1);
  actor.still(false);
  actor.play('kick', false);
  actor.play('run', true);
  assert.equal(timers.size, 1);
  assert.notDeepEqual(paints.at(-1), idle);
  tick(motion.duration('kick'));
  assert.equal(paints.at(-1).args[1], 128);
  actor.still(true);
  assert.equal(timers.size, 0);
  image.complete = false;
  switchTo(icon('pixel'));
  assert.equal(image.style.opacity, '');
  requests[1].finish();
  await motion.prepare(image);
  assert.equal(image.style.opacity, '');
  image.complete = true;
  events.get('load')();
  assert.equal(paints.at(-1).smooth, false);
  assert.equal(image.style.opacity, '0');
  assert.equal(timers.size, 0);
  actor.stop();
  assert.equal(observing(), false);
  assert.equal(timers.size + events.size, 0);
  assert.equal(image.badge, null);
  assert.equal(image.style.opacity, '');
  actor.still(false);
  actor.play('idle', true);
  assert.equal(timers.size, 1);
  assert.equal(image.badge.className, 'gn-char-motion');
  switchTo(icon('meadow'));
  actor.stop();
  const before = paints.length;
  requests[2].finish();
  await motion.prepare(image);
  assert.equal(paints.length, before);
  assert.equal(timers.size + events.size, 0);
  assert.equal(image.style.opacity, '');
});
