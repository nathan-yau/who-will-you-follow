// Run at the project root. Optional --style pixel or --script shared/.../extra.js
// (repeatable, before motion.js). stdout is JSON. No server or live game needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: { style, script } } = parseArgs({ options: {
  style: { type: 'string', default: 'meadow' },
  script: { type: 'string', multiple: true, default: [] },
} });
assert.ok(['meadow', 'seaside', 'pixel'].includes(style), 'Unknown avatar style');
const files = ['platform/js/avatars.js', ...script, 'shared/components/bubble-battle/motion.js'];
const sources = new Map();
const hash = createHash('sha256');
for (const file of files) {
  assert.match(file, /^(shared|platform)\/[\w/-]+\.js$/);
  const body = await readFile(file);
  sources.set('/' + file, body);
  hash.update(body);
}
const { chromium } = await import(process.env.PLAYWRIGHT_PATH
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
let timeout;
try {
  const page = await browser.newPage({ viewport: { width: 1536, height: 864 }, serviceWorkers: 'block' });
  const errors = [], origin = 'https://local.test', atlases = new Set();
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host !== origin) return route.abort();
    if (pathname === '/') return route.fulfill({
      contentType: 'text/html',
      headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
      body: '<!doctype html><body style="margin:0"><canvas width="1536" height="864"></canvas>' +
        '<script>window.GameGroup={root:"/"};window.GameAPI={};</script>' +
        files.map(src => '<script src="/' + src + '"></script>').join(''),
    });
    if (sources.has(pathname)) return route.fulfill({ contentType: 'text/javascript', body: sources.get(pathname) });
    if (/^\/shared\/characters\/(character_\d\d\/stale1|(icons|motion-v2)\/(meadow|seaside|pixel)\/\d\d)\.webp$/.test(pathname)) {
      if (pathname.includes('/motion-v2/')) atlases.add(pathname);
      return route.fulfill({ path: resolve(pathname.slice(1)) }).catch(() => route.abort());
    }
    return route.abort();
  });
  await page.goto(origin);
  const result = await Promise.race([
    page.evaluate(benchmark, style),
    new Promise((_, reject) => { timeout = setTimeout(() => reject(Error('Renderer benchmark timed out')), 45_000); }),
  ]);
  assert.deepEqual(errors, []);
  if (result.prepareAllMs != null) assert.equal(atlases.size, result.players, 'Expected one unique atlas per player');
  console.log(JSON.stringify({ chromium: browser.version(), style, files, sha256: hash.digest('hex'), ...result }, null, 2));
} finally {
  clearTimeout(timeout);
  await browser.close();
}

async function benchmark(style) {
  const motion = window.GNCharacterMotion, canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  ctx.scale(1.5, 1.5); // The same backing store and logical coordinates as party-tv.js.
  const images = await Promise.all(Array.from({ length: 20 }, async (_, i) => {
    const im = new Image();
    im.src = window.GameAPI.iconUrl(style, String(i + 1).padStart(2, '0'), 'stale1');
    await im.decode();
    return im;
  }));
  // Include local asset reads and decoding in preparation, separately from
  // the first on-screen pass. This does not model production download time.
  let prepareAllMs = null;
  if (motion.prepare) {
    const start = performance.now();
    const loaded = await Promise.all(images.map(im => motion.prepare(im)));
    prepareAllMs = +(performance.now() - start).toFixed(3);
    if (!loaded.every(value => value === true)) throw Error('Not all 20 motion atlases were ready');
  }
  const clips = motion.actions, tick = () => new Promise(requestAnimationFrame);
  function summary(samples) {
    const sorted = samples.slice().sort((a, b) => a - b);
    const p = q => +sorted[Math.ceil(sorted.length * q) - 1].toFixed(3);
    return { p50: p(.5), p95: p(.95), max: p(1) };
  }
  // A fixed input sequence gives identical cache pressure even if Chrome drops
  // frames. Draw time is synchronous Canvas submission, not a GPU fence.
  async function sample(mixed, count, warmup = 0) {
    const draw = [], pacing = [];
    let last = await tick();
    for (let n = -warmup; n < count; n++) {
      const t = (n + warmup) / 60;
      const start = performance.now();
      ctx.clearRect(0, 152, 1024, 424);
      for (let i = 0; i < images.length; i++) {
        const action = mixed ? clips[(i + Math.floor(n / 24)) % clips.length] : 'run';
        const ms = mixed ? (n % 24) / 24 * motion.duration(action) : t * 1000 + i * 347;
        const a = t * 2.4 + i * .8;
        const ok = motion.draw(ctx, images[i], {
          action, frame: motion.frameAt(action, ms, false), size: 48,
          x: 102 + i % 5 * 205 + 66 * Math.sin(a), y: 207 + Math.floor(i / 5) * 104 + 19 * Math.sin(a * 2),
          facing: Math.cos(a) > 0 ? 1 : -1,
        });
        if (!ok) throw Error('Could not draw ' + action + ' for player ' + (i + 1));
      }
      const submit = performance.now() - start;
      const next = await tick();
      if (n >= 0) { draw.push(submit); pacing.push(next - last); }
      last = next;
    }
    return { frames: count, drawSubmitMs: summary(draw), frameIntervalMs: summary(pacing),
      // 1.5× a nominal 60 Hz frame. This is a pacing proxy, not network latency.
      over25ms: pacing.filter(ms => ms > 25).length, over50ms: pacing.filter(ms => ms > 50).length };
  }
  for (let i = 0; i < 6; i++) await tick();
  return { players: images.length, prepareAllMs, clips, coldMixed: await sample(true, clips.length * 24),
    sustainedRun: await sample(false, 240, 60) };
}
