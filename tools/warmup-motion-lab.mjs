// Run from the project root: node tools/warmup-motion-lab.mjs [--preview /absolute/sheet.png]
// Uses the real icon resolver and renderer. All requests are served locally.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import catalog from '../shared/characters/icons/catalog.json' with { type: 'json' };

const { values: { preview } } = parseArgs({ options: { preview: { type: 'string' } } });
if (preview !== undefined) assert.ok(isAbsolute(preview) && /\.png$/i.test(preview), '--preview needs an absolute .png path');
const { chromium } = await import(process.env.PLAYWRIGHT_PATH
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
const origin = 'https://local.test';
const actions = ['idle', 'run', 'dash', 'dodge', 'jump', 'kick', 'cast', 'hit', 'win', 'fall', 'guard'];
const frames = 6;
const styles = ['meadow', 'seaside', 'pixel', 'christmas'];
assert.deepEqual(Object.keys(catalog.styles).sort(), [...styles].sort());
assert.deepEqual(catalog.icons.map(icon => icon.id).sort(),
  Array.from({ length: 60 }, (_, i) => String(i + 1).padStart(2, '0')));

const browser = await chromium.launch({ headless: true, timeout: 15_000, executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [], atlases = new Map();
  page.on('pageerror', error => errors.push(error.message));
  const scripts = ['/platform/js/avatars.js', '/shared/components/bubble-battle/facing.js', '/shared/components/bubble-battle/motion.js'];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = url.pathname;
    if (file === '/') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8">' +
        '<script>window.GameGroup={root:"/"};window.GameAPI={};</script>' +
        scripts.map(src => '<script src="' + src + '"></script>').join('') });
    }
    if (/^\/shared\/characters\/motion-v2\/(meadow|seaside|pixel|christmas)\/\d\d\.webp$/.test(file)) {
      const body = await readFile(resolve(file.slice(1))).catch(() => null);
      if (!body) return route.fulfill({ status: 404, body: 'Missing atlas' });
      atlases.set(file, createHash('sha256').update(body).digest('hex'));
      return route.fulfill({ body, contentType: 'image/webp' });
    }
    if (scripts.includes(file) ||
        /^\/shared\/characters\/(character_\d\d\/stale1|icons\/(meadow|seaside|pixel|christmas)\/\d\d)\.webp$/.test(file)) {
      return route.fulfill({ path: resolve(file.slice(1)) });
    }
    return route.abort();
  });
  await page.goto(origin);
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => ({
    actions: window.GNCharacterMotion?.actions, frames: window.GNCharacterMotion?.frames,
  })), { actions, frames }, 'Motion API needs the complete, ordered action set');

  await page.addScriptTag({path:resolve('tools/warmup-rig.js')});
  for(const file of ['rig-meadow','rig-seaside','rig-pixel','poses'])
    await page.addScriptTag({path:resolve('shared/components/bubble-battle/'+file+'.js')});
  await page.addScriptTag({path:resolve('tools/rig-christmas.js')});
  const result = await page.evaluate(async ({ actions, frames, catalog, styles, preview }) => {
    const size = 96, pad = 16, side = size + pad * 2;
    const strip = document.createElement('canvas');
    strip.width = frames * side; strip.height = side;
    const ctx = strip.getContext('2d', { willReadFrequently: true });
    const urls = new Set(), examples = [];
    let renders = 0, failures = 0, minDistinct = frames, minInk = Infinity, minInset = Infinity;

    function fail(label, detail) {
      failures++;
      if (examples.length < 12) examples.push(label + ' ' + detail);
    }
    // Reject differences confined to anti-alias noise or invisible RGB in
    // transparent areas. At least 24 visible pixels have to change materially.
    function different(data, a, b) {
      let changed = 0;
      for (let y = 0; y < side; y++) {
        let i = 4 * (y * strip.width + a * side), j = i + 4 * (b - a) * side;
        const end = i + side * 4;
        for (; i < end; i += 4, j += 4) {
          const aa = data[i + 3], ab = data[j + 3];
          if (Math.abs(aa - ab) >= 24 || (Math.min(aa, ab) >= 48 &&
              (Math.abs(data[i] - data[j]) >= 28 || Math.abs(data[i + 1] - data[j + 1]) >= 28 ||
               Math.abs(data[i + 2] - data[j + 2]) >= 28))) {
            if (++changed >= 24) return true;
          }
        }
      }
      return false;
    }
    function checkStrip(label) {
      const pixels = ctx.getImageData(0, 0, strip.width, side).data;
      const conflicts = [];
      for (let f = 0; f < frames; f++) {
        let ink = 0, inset = side;
        for (let y = 0; y < side; y++) {
          let i = 4 * (y * strip.width + f * side) + 3;
          for (let x = 0; x < side; x++, i += 4) {
            if (pixels[i] < 24) continue;
            ink++;
            inset = Math.min(inset, x, y, side - 1 - x, side - 1 - y);
          }
        }
        minInk = Math.min(minInk, ink);
        minInset = Math.min(minInset, inset - pad);
        if (ink < size * size * .02) fail(label + '/' + f, 'empty or nearly empty (' + ink + ' pixels)');
        if (inset <= pad) fail(label + '/' + f, 'art touches or exceeds frame edge');
        for (let prev = 0; prev < f; prev++) {
          if (!different(pixels, prev, f)) conflicts.push((1 << prev) | (1 << f));
        }
      }
      // Count mutually distinct poses to help locate a broken clip.
      let distinct = frames;
      if (conflicts.length) {
        distinct = 1;
        for (let subset = 1; subset < (1 << frames); subset++) {
          if (conflicts.some(pair => (pair & subset) === pair)) continue;
          let count = 0;
          for (let s = subset; s; s &= s - 1) count++;
          distinct = Math.max(distinct, count);
        }
      }
      minDistinct = Math.min(minDistinct, distinct);
      if (distinct < frames) fail(label, 'only ' + distinct + ' distinct frames');
    }

    // Compare the two eye regions and the mouth in each character's own
    // coordinate system. Exclude the rest of the costume and effect artwork.
    const expressions = [['idle',0],['win',5],['hit',3],['hit',0]];
    let comparisons = 0, minFaceChange = Infinity;
    const crop = document.createElement('canvas');
    crop.width = crop.height = 20;
    const face = crop.getContext('2d', { willReadFrequently:true });
    function expression(label, frame, style, image, id, action) {
      const features=window.GNWarmupFace(+id,style,image,action,frame);
      const patches=features.map(({x,y})=>{
        face.clearRect(0,0,20,20);
        face.drawImage(strip, frame*side+pad,pad,size,size,-62-x,-62-y,144,144);
        const data=face.getImageData(0,0,20,20).data;
        const luma=new Uint8ClampedArray(400);
        let light=0,dark=255,ink=0;
        for(let i=0;i<400;i++){
          const at=i*4;
          luma[i]=(3*data[at]+6*data[at+1]+data[at+2])/10;
          if(data[at+3]<160) continue;
          light=Math.max(light,luma[i]); dark=Math.min(dark,luma[i]); ink++;
        }
        return {luma,light,dark,ink};
      });
      if(!patches.some(p=>p.ink>220 && p.light-p.dark>35))fail(label,'blank facial landmarks');
      return {label,patches};
    }
    function compareFaces(a,b){
      let best=0;
      for(let j=0;j<a.patches.length;j++){
        const one=a.patches[j], two=b.patches[j];
        let minimum=Infinity;
        const threshold=Math.max(25,Math.max(one.light-one.dark,two.light-two.dark)*.24);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          let diff=0;
          for(let y=3;y<17;y++)for(let x=3;x<17;x++){
            if(Math.abs(one.luma[y*20+x]-two.luma[(y+dy)*20+x+dx])>=threshold)diff++;
          }
          minimum=Math.min(minimum,diff);
        }
        best+=minimum;
      }
      comparisons++;
      minFaceChange=Math.min(minFaceChange,best);
      if(best<13)fail(a.label,'matches '+b.label+' ('+best+' changed feature pixels)');
    }

    // A representative strip per action, copied directly from the QA
    // canvas so the preview shows the exact pixels that were measured.
    function contactSheet() {
      const ids = ['01', '47', '04', '28', '20', '05', '09', '40', '02', '60', '11'];
      const labels = ['待機', '跑步', '衝刺', '閃避', '跳躍', '踢球', '施法', '受擊', '勝利', '跌落', '防禦'];
      const colors = ['#157357', '#13679e', '#8644a6', '#ad213e'];
      const washes = ['#e8f6ea', '#e7f4fc', '#f6edfd', '#ffedf1'];
      const sheet = document.createElement('canvas');
      const top = 114, height = 101, width = 116, left = 194;
      sheet.width = left + frames * width + 18; sheet.height = top + actions.length * height + 14;
      const c = sheet.getContext('2d');
      const ink = '#163346';
      function text(value, x, y, px, color, align = 'left', weight = 700) {
        c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
        c.font = weight + ' ' + px + 'px "Microsoft JhengHei", "Noto Sans TC", system-ui, sans-serif';
        c.fillText(value, x, y);
      }
      c.fillStyle = '#faf8f2'; c.fillRect(0, 0, sheet.width, sheet.height);
      c.fillStyle = ink; c.fillRect(0, 0, sheet.width, 74);
      text('角色動作圖鑑', 24, 37, 31, '#ffffff');
      text(catalog.icons.length+' 個角色　·　'+styles.length+' 種畫風', 245, 39, 17, '#c6e7df');
      text('11 個動作 × 6 幀', sheet.width - 26, 38, 21, '#ffdb80', 'right');
      text('動作　／　畫風與角色', 28, 95, 14, '#536976');
      for (let f = 0; f < frames; f++) text('0' + (f + 1), left + width * (f + .5), 95, 16, '#536976', 'center');
      return {
        add(style, icon, row) {
          const k = row % styles.length;
          if (style !== styles[k] || icon.id !== ids[row]) return;
          const y = top + row * height;
          c.fillStyle = washes[k]; c.beginPath(); c.roundRect(16, y, sheet.width - 32, height - 5, 14); c.fill();
          text(labels[row], 32, y + 33, 24, ink);
          text(catalog.styles[style].label + ' · ' + icon.label, 32, y + 66, 14, colors[k]);
          for (let f = 0; f < frames; f++) {
            const x = left + f * width;
            c.fillStyle = '#ffffffbd'; c.beginPath(); c.roundRect(x + 3, y + 3, width - 6, 90, 11); c.fill();
            c.drawImage(strip, f * side + pad, pad, size, size, x + (width - size) / 2, y, size, size);
          }
        },
        png: () => sheet.toDataURL('image/png').split(',')[1],
      };
    }

    const sheet = preview && contactSheet();
    for (const style of styles) {
      for (const icon of catalog.icons) {
        const image = new Image();
        image.src = window.GameAPI.iconUrl(style, icon.id, 'stale1');
        urls.add(image.src);
        try { await image.decode(); } catch { throw new Error('Could not decode ' + image.src); }
        if (await window.GNCharacterMotion.prepare(image) !== true) {
          throw new Error('Atlas unavailable or invalid for ' + style + '/' + icon.id);
        }
        const faces = [];
        for (const [row, action] of actions.entries()) {
          const label = style + '/' + icon.id + '/' + action;
          ctx.clearRect(0, 0, strip.width, strip.height);
          for (let frame = 0; frame < frames; frame++) {
            ctx.save();
            const drawn = window.GNCharacterMotion.draw(ctx, image, {
              action, frame, x: (frame + .5) * side, y: side / 2, size, facing: 1,
            });
            ctx.restore();
            if (drawn !== true) fail(label + '/' + frame, 'draw() returned ' + drawn);
            renders++;
          }
          checkStrip(label);
          for (const [name, f] of expressions) {
            if (action === name) faces.push(expression(label + '/' + f, f, style, image, icon.id, action));
          }
          if (sheet) sheet.add(style, icon, row);
        }
        for (let i = 0; i < faces.length; i++) {
          for (let j = 0; j < i; j++) compareFaces(faces[i], faces[j]);
        }
      }
    }
    return { renders, sources: urls.size, minDistinct, minInk, minInset, comparisons, minFaceChange, failures, examples,
      png: sheet ? sheet.png() : null };
  }, { actions, frames, catalog, styles, preview: !!preview });

  const { png, ...summary } = result;
  if (preview) await writeFile(preview, Buffer.from(png, 'base64'));
  assert.deepEqual(errors, []);
  assert.equal(summary.sources, styles.length * catalog.icons.length);
  assert.equal(summary.renders, summary.sources * actions.length * frames);
  assert.equal(summary.comparisons, summary.sources * 6, 'All four expressions must be compared pairwise');
  assert.equal(atlases.size, summary.sources, 'Each costume needs its own atlas');
  assert.equal(new Set(atlases.values()).size, summary.sources, 'Two or more atlases have identical artwork');
  for (const style of styles) {
    for (const { id } of catalog.icons) assert.ok(atlases.has('/shared/characters/motion-v2/' + style + '/' + id + '.webp'));
  }
  console.log(JSON.stringify({ ok: !summary.failures, characters: catalog.icons.length, styles, actions: actions.length,
    frames, atlases: atlases.size, ...summary, preview }));
  assert.equal(summary.failures, 0, 'Character motion failed pixel checks. See examples above.');
} finally {
  await browser.close();
}
