import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import registry from '../games/registry.json' with { type: 'json' };

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const matches = (text, pattern) => Array.from(text.matchAll(pattern), m => m[1]);

for (const { id } of [{ id: 'platform' }, ...registry.games]) {
  test(id + ' host navigation, labels and page targets stay connected', () => {
    const folder = id === 'platform' ? '' : 'games/' + id + '/';
    const html = read(folder + 'admin/index.html').replace(/<!--[\s\S]*?-->/g, '');
    const script = read((folder || 'platform/') + 'js/admin.js');
    const ids = matches(html, /\bid="([^"]+)"/g);
    assert.equal(new Set(ids).size, ids.length, 'Duplicate id in host page');
    for (const ref of matches(html, /\b(?:for|aria-controls|aria-labelledby|aria-describedby)="([^"]+)"/g)) {
      for (const key of ref.split(/\s+/)) assert.ok(ids.includes(key), 'Missing label or control ' + key);
    }
    assert.match(html, /platform\/css\/host\.css/);
    assert.match(html, /platform\/js\/host\.js[^]*js\/admin\.js/);
    const panels = new Set(matches(html, /data-host-page="([^"]+)"/g));
    const mount = script.match(/HostUI\.mount\(\{([\s\S]*?)\}\);/);
    assert.ok(mount, 'Shared navigation is not mounted');
    const tabs = matches(mount[1], /\bid:\s*['"]([\w-]+)['"]/g);
    assert.ok(tabs.length && tabs.length === panels.size);
    assert.deepEqual(new Set(tabs), panels);
    const targets = matches(html, /data-host-go="([^"]+)"/g);
    const [first] = matches(mount[1], /defaultTab:\s*['"]([\w-]+)['"]/g);
    for (const page of [first, ...targets]) assert.ok(panels.has(page), 'Missing view ' + page);
  });
}
