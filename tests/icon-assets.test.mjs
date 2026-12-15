import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import catalog from '../shared/characters/icons/catalog.json' with { type: 'json' };
import base from '../shared/characters/characters.json' with { type: 'json' };

const root = new URL('../shared/characters/', import.meta.url);
const read = file => readFileSync(new URL(file, root));

test('every preset has a distinct local WebP in each style and original animations stay available', () => {
  for (const style of ['meadow', 'pixel', 'seaside']) assert.ok(catalog.styles[style]);
  assert.equal(catalog.icons.length, 60);
  const ids = new Set(catalog.icons.map(icon => icon.id));
  assert.equal(ids.size, catalog.icons.length);
  for (const c of base.characters) assert.ok(ids.has(c.id.slice('character_'.length)), c.id);
  const digests = new Set();
  for (const { id, label } of catalog.icons) {
    assert.match(id, /^\d{2}$/);
    assert.ok(label);
    for (const style of Object.keys(catalog.styles)) {
      const animated = style === 'meadow' && Number(id) <= 20;
      const frames = animated ? ['stale1', 'stale2', 'running1', 'running2', 'hit1', 'hit2'] : ['stale1'];
      for (const frame of frames) {
        const path = animated ? 'character_' + id + '/' + frame + '.webp' : 'icons/' + style + '/' + id + '.webp';
        const image = read(path);
        assert.equal(image.toString('ascii', 0, 4), 'RIFF', path);
        assert.equal(image.toString('ascii', 8, 12), 'WEBP', path);
        assert.equal(image.readUInt32LE(4) + 8, image.length, path);
        if (frame !== 'stale1') continue;
        const hash = createHash('sha256').update(image).digest('hex');
        assert.ok(!digests.has(hash), path + ' duplicates another preset');
        digests.add(hash);
      }
    }
  }
});
