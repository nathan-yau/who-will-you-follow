import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createContext, runInContext } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const base = 'https://local.test/party/';
const html = read('index.html');

function storage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
}

// Run the production route selection, platform scripts and submit handler in
// page order. Only the DOM, clock, QR encoder, storage and network are stubs.
function portal(query = '') {
  const elements = new Map(), requests = [], destinations = [], timers = [];
  const location = new URL(query, base);
  location.assign = url => destinations.push(url);
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      hidden: true, setAttribute() {}, removeAttribute() {}, replaceChildren() {}, focus() {},
      remove() { elements.set(id, null); },
    });
    return elements.get(id);
  }
  const document = {
    baseURI: location.href, documentElement: { dataset: { gnRole: html.match(/data-gn-role="([^"]+)"/)[1] } },
    head: { appendChild() {} }, body: {}, addEventListener() {}, querySelectorAll: () => [],
    querySelector: element, getElementById: element, createElement: () => ({ setAttribute() {} }),
  };
  const ctx = createContext({
    URL, URLSearchParams, AbortController, location, document, localStorage: storage(), sessionStorage: storage(),
    GameTheme: { onChange() {} }, addEventListener() {}, setTimeout() {}, clearTimeout() {},
    setInterval(callback) { timers.push(callback); },
    fetch(url, options) {
      const { promise, resolve } = Promise.withResolvers();
      requests.push({ url, options, resolve });
      return promise;
    },
    qrcode() {
      let encoded;
      return { addData(text) { encoded = text; }, make() {}, createDataURL() { return encoded; } };
    },
  });
  ctx.window = ctx;
  for (const [, attributes, inline] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = attributes.match(/src="([^"?]+)/)?.[1];
    if (src && !src.startsWith('platform/js/')) continue;
    document.currentScript = { src: new URL(src || '', base).href, dataset: {}, getAttribute: () => 'platform' };
    runInContext(src ? read(src) : inline, ctx, { filename: src || 'index.html' });
  }
  return { ctx, group: ctx.GameGroup, element, requests, destinations, timers };
}

test('public home waits for a code without polling the original game or listing groups', () => {
  const { element, requests, timers } = portal();
  assert.equal(element('home').hidden, false);
  assert.equal(element('player'), null);
  assert.equal(element('legacyGroup').href, base + '?g=default');
  assert.equal(element('createGroup').href, base + 'system/#create');
  assert.equal(element('systemLogin').href, base + 'system/#login');
  assert.equal(element('hostAccess').href, base + 'system/');
  assert.equal(element('recentPanel').hidden, true);
  assert.equal(timers.length, 0);
  assert.equal(requests.length, 0);
});

test('an explicit link bypasses the public home and loads only its own game', () => {
  for (const [code, path] of [['default', '/api/platform/night'], ['AB12CD34', '/api/groups/ab12cd34/platform/night']]) {
    const { element, requests } = portal('?g=' + code);
    assert.equal(element('home'), null);
    assert.equal(element('player').hidden, false);
    assert.deepEqual(requests.map(r => r.url), [path]);
  }
  for (const code of ['', 'invalid', 'ab12cd34%2F']) {
    const { group, requests } = portal('?g=' + code);
    assert.equal(group.closed, true);
    assert.equal(requests.length, 0);
  }
});

test('links and QR codes preserve the deployment path without carrying credentials or another group', () => {
  const { group } = portal('?g=abcd1234&token=private#secret');
  assert.equal(group.root, base);
  assert.equal(group.joinQR(), base + '?g=abcd1234');
  for (const [role, path] of [['phone', ''], ['admin', 'admin/'], ['tv', 'tv/']]) {
    assert.equal(group.link('ab12cd34', role), base + path + '?g=ab12cd34');
    assert.equal(group.link('default', role), base + (path || '?g=default'));
  }
  assert.equal(portal('?g=default').group.joinQR(), base + '?g=default');
  assert.equal(group.url('system/#login'), base + 'system/#login');
  assert.equal(group.url('https://other.test/'), 'https://other.test/');
  assert.throws(() => group.link('bad&code', 'phone'));
  assert.throws(() => group.link('abcd1234', 'constructor'));
});

test('public form checks only the entered group and follows a verified local player link', async () => {
  const { element, requests, destinations } = portal();
  function submit(value) {
    element('groupCode').value = value;
    element('homeJoin').onsubmit({ preventDefault() {} });
  }
  submit('1234');
  submit('https://other.test/?g=abcd1234');
  assert.equal(requests.length, 0);
  for (const [status, code] of [[404], [403], [200, '1234abcd'], [200, 'abcd1234']]) {
    submit(code === 'abcd1234' ? base + '?g=ABCD1234&token=secret' : '  ABCD1234  ');
    const request = requests.shift();
    assert.equal(request.url, '/api/groups/abcd1234/platform/night');
    assert.equal(request.options.credentials, 'omit');
    request.resolve({ status, ok: status === 200, json: async () => ({ night: { group: { code } } }) });
    await setImmediate();
    assert.equal(element('joinGame').disabled, false);
    if (code !== 'abcd1234') {
      assert.ok(element('entryError').textContent);
      assert.deepEqual(destinations, []);
    }
  }
  assert.deepEqual(destinations, [base + '?g=abcd1234']);
});

test('recent groups are newest first, capped, deduplicated and removable without signing out', () => {
  const { group, ctx } = portal();
  const entries = Array.from({ length: 8 }, (_, i) => ({ code: 'party00' + i, name: 'Group ' + i }));
  ctx.localStorage.setItem('wwyf.admin', 'session');
  for (const entry of entries) group.remember(entry);
  assert.deepEqual(structuredClone(group.recent()), entries.slice(2).reverse());
  const renamed = { code: 'party004', name: 'Renamed' };
  group.remember(renamed);
  assert.deepEqual(structuredClone(group.recent()), [renamed, ...entries.slice(2).reverse().filter(e => e.code !== renamed.code)]);
  group.forget(renamed.code);
  assert.deepEqual(Array.from(group.recent(), e => e.code), ['party007', 'party006', 'party005', 'party003', 'party002']);
  group.clearRecent();
  assert.equal(group.recent().length, 0);
  assert.equal(ctx.localStorage.getItem('wwyf.admin'), 'session');
});

test('shortcuts ignore malformed storage, private host data, invalid group codes and credentials', () => {
  const { group, ctx: { localStorage } } = portal();
  const safe = { name: 'Friday', code: 'abcd1234' };
  localStorage.setItem('tl.created', JSON.stringify([safe]));
  localStorage.setItem(group.recentKey, '{');
  assert.equal(group.recent().length, 0);
  const invalid = [null, {}, { code: 'default', name: 'Legacy' }, { code: '../other', name: 'Bad' }, { code: 'abcd1234', name: ' ' }];
  const privateEntry = { ...safe, password: '0123', token: 'private' };
  localStorage.setItem(group.recentKey, JSON.stringify([...invalid, privateEntry]));
  assert.deepEqual(structuredClone(group.recent()), [safe]);
  group.clearRecent();
  for (const entry of invalid) group.remember(entry);
  group.remember(privateEntry);
  assert.deepEqual(JSON.parse(localStorage.getItem(group.recentKey)), [safe]);
});

test('system administration, projection and mismatched group data never populate public history', () => {
  const { ctx, group } = portal('?g=abcd1234');
  const current = { code: 'abcd1234', name: 'Group A' };
  ctx.sessionStorage.setItem('tl.system', 'system-session');
  group.show(current);
  ctx.sessionStorage.removeItem('tl.system');
  group.show({ code: '1234abcd', name: 'Group B' });
  for (const role of ['tv', 'app']) {
    ctx.document.documentElement.dataset.gnRole = role;
    group.show(current);
  }
  assert.equal(group.recent().length, 0);
  ctx.document.documentElement.dataset.gnRole = 'hub';
  group.show(current);
  assert.deepEqual(structuredClone(group.recent()), [current]);
});
