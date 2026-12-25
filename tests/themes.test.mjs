import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { globSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const themes = join(root, 'shared', 'themes');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const registry = json(join(themes, 'registry.json'));
const packs = Object.entries(registry.themes).flatMap(([name, theme]) =>
  theme.versions.map(version => ({ name, version, id: name + '@' + version })));

test('the theme catalog has a usable default and an explicit set of shared asset keys', () => {
  const { styles } = json(join(root, 'shared', 'characters', 'icons', 'catalog.json'));
  for (const theme of Object.values(registry.themes)) {
    assert.ok(Object.hasOwn(styles, theme.iconStyle), theme.label + ' needs a registered icon set');
  }
  assert.ok(packs.some(pack => pack.id === registry.default), 'default must be registered');
  assert.equal(new Set(packs.map(pack => pack.id)).size, packs.length);
  assert.ok(Array.isArray(registry.requiredAssets) && registry.requiredAssets.length > 0);
  assert.equal(new Set(registry.requiredAssets).size, registry.requiredAssets.length);
  for (const key of registry.requiredAssets) assert.match(key, /^[a-z0-9-]+$/);
});

function localFile(dir, file) {
  const path = realpathSync(file);
  assert.ok(path.startsWith(dir + sep), file + ' points outside ' + dir);
  const stat = statSync(path);
  assert.ok(stat.isFile() && stat.size > 0, file + ' must be a nonempty file');
  return path;
}

test('each theme owns a complete, self-contained set of artwork, styles, sounds and fonts', () => {
  const artwork = new Map();
  for (const { name, version, id } of packs) {
    assert.match(id, /^[a-z0-9-]+@v\d+$/);
    const dir = realpathSync(join(themes, name, version));
    const { assets } = json(localFile(dir, join(dir, 'pack.json')));
    for (const key of registry.requiredAssets) assert.ok(assets[key], id + ' missing ' + key);
    for (const [key, file] of Object.entries(assets)) {
      // Match the path contract of shared/themes/theme.js, including optional assets.
      assert.match(key, /^[a-z0-9-]+$/);
      assert.match(file, /^(img|fonts|audio)\/[a-zA-Z0-9_-]+\.[a-z0-9]+$/, id + ' invalid ' + key);
      const path = localFile(dir, join(dir, file));
      if (!file.startsWith('img/')) continue;
      // Versions of one theme can retain artwork. Different themes need their own art.
      const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
      const previous = artwork.get(hash);
      if (previous) assert.equal(previous.name, name, id + '/' + file + ' duplicates ' + previous.source);
      artwork.set(hash, { name, source: id + '/' + file });
    }

    const cssFile = localFile(dir, join(dir, 'theme.css'));
    const css = readFileSync(cssFile, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, key] of css.matchAll(/--gn-asset-([\w-]+)/g)) {
      assert.ok(assets[key], id + ' stylesheet references unknown asset ' + key);
    }
    for (const [, ref] of css.matchAll(/(?:url\(\s*['"]?|@import\s+['"])([^'")\s]+)/gi)) {
      if (ref.startsWith('#') || ref.startsWith('data:')) continue;
      localFile(dir, fileURLToPath(new URL(ref, pathToFileURL(cssFile))));
    }
  }
});

test('watercolor offline projection uses the exact TV art and lettering from the theme', async () => {
  const dir = join(themes, 'watercolor', 'v1');
  const window = {};
  const calls = [];
  const canvas = {
    width: 1920, height: 1080,
    getContext: () => ({ drawImage: image => calls.push(image) })
  };
  class Image {
    async decode() { assert.ok(this.src.startsWith('data:image/webp;base64,')); }
  }
  runInNewContext(readFileSync(join(dir, 'projector.js'), 'utf8'), {
    window, Image, ChristmasArt: { canvas: () => canvas }
  });
  const [paper, , lettering] = await window.WatercolorPaper();
  assert.equal(paper, canvas);
  for (const [name, image] of [['tv', calls[0]], ['lettering', lettering]]) {
    const bytes = readFileSync(join(dir, 'img', name + '.webp'));
    // Avoid printing hundreds of kilobytes of base64 when artwork changes.
    assert.ok(image?.src === 'data:image/webp;base64,' + bytes.toString('base64'),
      'Update watercolor/projector.js to match img/' + name + '.webp');
  }
});

test('all game, app and platform pages load the shared theme without pinning a pack', () => {
  const files = globSync(['index.html', '{characters,admin,tv,system}/index.html', 'games/**/index.html'], { cwd: root });
  assert.ok(files.includes('index.html'));
  for (const file of files) {
    const page = resolve(root, file);
    const html = readFileSync(page, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const loaders = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']*shared\/themes\/theme\.js(?:\?[^"']*)?)["']/gi)];
    const groupScript = html.indexOf('platform/js/group.js');
    assert.ok(groupScript >= 0 && groupScript < html.indexOf('shared/themes/theme.js'), file + ' must identify the group before loading the theme');
    assert.equal(loaders.length, 1, file + ' needs one shared theme loader');
    assert.equal(fileURLToPath(new URL(loaders[0][1], pathToFileURL(page))), join(themes, 'theme.js'), file);
    assert.doesNotMatch(html, /shared\/themes\/[a-z0-9-]+\/v\d+\//i, file);
    for (const [, key] of html.matchAll(/data-gn-asset=["']([^"']+)["']/g)) {
      assert.ok(registry.requiredAssets.includes(key), file + ' needs a shared asset for ' + key);
    }
  }
});
