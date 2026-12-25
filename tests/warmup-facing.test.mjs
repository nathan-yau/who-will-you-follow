import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../shared/components/bubble-battle/motion.js', import.meta.url), 'utf8');
const orientation = readFileSync(new URL('../shared/components/bubble-battle/facing.js', import.meta.url), 'utf8');
const base = ['idle', 'run', 'dash', 'dodge', 'jump', 'kick', 'cast', 'hit', 'win', 'fall', 'guard'];
// Pose count in packed order, independent of the rendering implementation.
const extra = {
  duck: 6, push: 9, carry: 6, toss: 9, carried: 6, slide: 6, drop: 6,
  charge: 6, bubble: 6, tumble: 6, climb: 6, land: 6, walk: 8,
  rescue: 6, use: 6, wave: 6, escape: 6, sprint: 8, brake: 6, leap: 10, jog: 10,
  peek: 6, balance: 6, fear: 6, slam: 6, highfive: 6, float: 6, burst: 6, transform: 6,
};

// Record where the two source corners actually land. A flipped transform
// alone would also pass a sprite incorrectly drawn off the left edge.
function canvas() {
  const stack = [], draws = [];
  const ctx = {
    sx: 1, sy: 1, tx: 0, ty: 0, imageSmoothingEnabled: true,
    save() {
      const { sx, sy, tx, ty, imageSmoothingEnabled } = this;
      stack.push({ sx, sy, tx, ty, imageSmoothingEnabled });
    },
    restore() {
      assert.ok(stack.length, 'unbalanced restore');
      Object.assign(this, stack.pop());
    },
    translate(x, y) { this.tx += this.sx * x; this.ty += this.sy * y; },
    scale(x, y) { this.sx *= x; this.sy *= y; },
    drawImage(image, x, y, w, h, dx, dy, dw, dh) {
      draws.push({
        url: image.src.split('?')[0], cell: [x, y, w, h],
        corners: [this.tx + this.sx * dx, this.ty + this.sy * dy,
          this.tx + this.sx * (dx + dw), this.ty + this.sy * (dy + dh)],
        smooth: this.imageSmoothingEnabled,
      });
    },
  };
  // At this camera offset and scale, the 48 × 48 actor at (120, 70)
  // covers x = 229 ± 48 and y = 114 ± 36 on the target canvas.
  ctx.translate(-11, 9);
  ctx.scale(2, 1.5);
  return { ctx, draws, stack };
}

for (const style of ['meadow', 'pixel', 'seaside', 'christmas']) {
  for (const adventure of [false, true]) {
    const names = adventure ? Object.keys(extra) : base;
    test(style + ' mirrors every frame of ' + names.length + (adventure ? ' adventure' : ' base') + ' actions in place', async () => {
      const window = {}, root = '/shared/characters/';
      // The #39 original faces left in all styles. Its pre-normalized atlas
      // must not receive the static icon correction a second time.
      const image = { src: root + 'icons/' + style + '/39.webp', complete: true };
      const cell = style === 'pixel' ? 48 : adventure ? 64 : 96;
      const path = adventure ? 'adventure' : 'motion';
      const sheets = [];
      class Image {
        async decode() {
          sheets.push(this.src.split('?')[0]);
          this.naturalWidth = 6 * cell;
          this.naturalHeight = (adventure ? 32 : names.length) * cell;
        }
      }
      runInNewContext(orientation, { window });
      runInNewContext(source, { window, Image });
      const motion = window.GNCharacterMotion;
      assert.equal(motion.iconScale(image), -1);
      assert.deepEqual(Array.from(adventure ? motion.adventureActions : motion.actions), names);
      assert.equal(await motion.prepare(image, adventure), true);
      assert.match(sheets[0], new RegExp('^' + root + path + '-v[0-9]+/' + style + '/39[.]webp$'));
      const { ctx, draws, stack } = canvas();
      let index = 0;
      for (const action of names) {
        const count = adventure ? extra[action] : 6;
        if (adventure) assert.equal(motion.adventureClips[action].ends.length, count);
        for (let frame = 0; frame < count; frame++, index++) {
          const time = adventure && frame > 0 ? motion.adventureClips[action].ends[frame - 1] : 0;
          for (const facing of [-1, 1]) {
            const label = [style, action, frame, facing].join('/');
            const pose = { x: 120, y: 70, size: 48, facing };
            const shown = adventure
              ? motion.drawAdventure(ctx, image, action, pose, time, false)
              : motion.draw(ctx, image, { ...pose, action, frame });
            assert.equal(shown, true, label);
            assert.deepEqual(draws.splice(0), [{
              url: sheets[0],
              cell: [index % 6 * cell, Math.floor(index / 6) * cell, cell, cell],
              corners: [229 - 48 * facing, 78, 229 + 48 * facing, 150],
              smooth: style !== 'pixel',
            }], label);
            assert.deepEqual([stack.length, ctx.sx, ctx.sy, ctx.tx, ctx.ty, ctx.imageSmoothingEnabled],
              [0, 2, 1.5, -11, 9, true], label + ' leaked canvas state');
          }
        }
      }
    });
  }
}
