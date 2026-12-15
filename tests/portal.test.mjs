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
function portal(query = '', entry) {
  const elements = new Map(), requests = [], destinations = [], timers = [];
  const location = new URL(query, base);
  location.assign = url => destinations.push(url);
  location.replace = url => destinations.push(url);
  const history = { replaceState(_state, _title, path) { location.href = new URL(path, location).href; } };
  function node() {
    const parts = new Map();
    return {
      children: [], hidden: true, setAttribute() {}, removeAttribute() {}, focus() {},
      value: '', classList: { toggle() {} }, querySelectorAll: () => [],
      closest: () => node(),
      replaceChildren() { this.children = []; },
      append(child) { this.children.push(child); },
      querySelector(key) { if (!parts.has(key)) parts.set(key, node()); return parts.get(key); },
      showModal() { this.open = true; },
      close() { this.open = false; this.onclose?.(); },
    };
  }
  function element(id) {
    if (!elements.has(id)) elements.set(id, { ...node(), remove() { elements.set(id, null); } });
    return elements.get(id);
  }
  const document = {
    baseURI: location.href, documentElement: { dataset: { gnRole: entry || html.match(/data-gn-role="([^"]+)"/)[1] } },
    head: { appendChild() {} }, body: {}, addEventListener() {}, querySelectorAll: () => [],
    querySelector: key => key === 'dialog[open]' ? null : element(key), getElementById: element, createElement: node,
  };
  const ctx = createContext({
    URL, URLSearchParams, AbortController, location, history, document, localStorage: storage(), sessionStorage: storage(),
    GameTheme: { onChange() {}, iconStyle: () => 'meadow' }, addEventListener() {}, setTimeout() {}, clearTimeout() {},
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
    if (entry && !['platform/js/group.js', 'platform/js/api.js'].includes(src)) continue;
    if (src && !src.startsWith('platform/js/')) continue;
    document.currentScript = { src: new URL(src || '', base).href, dataset: {}, getAttribute: () => 'platform' };
    runInContext(src ? read(src) : inline, ctx, { filename: src || 'index.html' });
  }
  return { ctx, group: ctx.GameGroup, element, requests, destinations, timers };
}

function systemPage(session = '') {
  const page = portal('system/', 'system');
  if (session) page.ctx.sessionStorage.setItem('tl.system', session);
  for (const source of ['platform/js/avatars.js', 'system/app.js']) {
    runInContext(read(source), page.ctx, { filename: source });
  }
  page.submit = role => page.element('entry').onsubmit({ preventDefault() {}, submitter: { value: role } });
  return page;
}

test('system picker searches independently of admin data and waits for a role before navigating', async () => {
  const { element, requests, destinations, submit } = systemPage();
  assert.equal(requests.length, 0);
  element('browseGroups').onclick();
  const list = requests.shift();
  assert.equal(list.url, '/api/system/joinable');
  assert.equal(list.options.credentials, 'omit');
  assert.equal(list.options.headers, undefined);
  list.resolve({ ok: true, json: async () => ({ groups: [
    { code: 'same0001', name: '同名組' }, { code: 'same0002', name: '同名組' },
    { code: 'retired1', name: '停用', disabled: true }, { code: 'default', name: '舊組' },
  ] }) });
  await setImmediate();
  const rows = () => element('joinableGroups').children.map(li => li.children[0]);
  assert.equal(rows().length, 2);
  const search = element('groupSearch');
  search.value = '同名'; search.oninput();
  assert.deepEqual(rows().map(row => row.querySelector('small').textContent), ['same0001', 'same0002']);
  search.value = 'SAME0002'; search.oninput();
  assert.equal(rows().length, 1);
  rows()[0].onclick();
  assert.equal(element('groupCode').value, 'same0002');
  assert.equal(element('groupChoice').textContent, '同名組');
  assert.deepEqual(destinations, []);
  assert.equal(requests.length, 0);
  for (const [role, path] of [['phone', ''], ['tv', 'tv/'], ['admin', 'admin/']]) {
    const pending = submit(role);
    const check = requests.shift();
    assert.equal(check.url, '/api/groups/same0002/platform/night');
    assert.equal(check.options.credentials, 'omit');
    assert.equal(check.options.headers, undefined);
    check.resolve({ ok: true, json: async () => ({ night: { group: { code: 'same0002' } } }) });
    await pending;
    assert.equal(destinations.shift(), base + path + '?g=same0002');
  }
});

test('system picker retries safely, checks pasted links and does not follow a disabled group', async () => {
  const { element, requests, destinations, submit } = systemPage();
  element('browseGroups').onclick();
  requests.shift().resolve({ ok: false, status: 503 });
  await setImmediate();
  assert.match(element('pickerStatus').textContent, /未能載入/);
  const reload = element('reloadGroups').onclick();
  requests.shift().resolve({ ok: true, json: async () => ({ groups: [] }) });
  await reload;
  assert.match(element('pickerStatus').textContent, /暫時沒有/);
  element('groupPicker').close();
  element('groupCode').value = 'https://other.test/?g=abc12345';
  await submit('phone');
  assert.equal(requests.length, 0);
  element('groupCode').value = base + '?g=ABC12345&token=secret';
  const first = submit('admin');
  const check = requests.shift();
  assert.equal(check.url, '/api/groups/abc12345/platform/night');
  check.resolve({ ok: false, status: 403 });
  await first;
  assert.match(element('entryError').textContent, /停用/);
  assert.deepEqual(destinations, []);
  element('groupCode').value = '  ABC12345  ';
  const second = submit('tv');
  requests.shift().resolve({ ok: true, json: async () => ({ night: { group: { code: 'abc12345' } } }) });
  await second;
  assert.deepEqual(destinations, [base + 'tv/?g=abc12345']);
});

test('signed-in system admins retain their protected directory and cannot trigger the public picker', () => {
  const { element, requests } = systemPage('master');
  assert.equal(element('entry').hidden, true);
  element('browseGroups').onclick();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/system/groups');
  assert.equal(requests[0].options.headers['X-Admin-Token'], 'master');
});

test('public home waits for user input without polling a game or preloading the picker', () => {
  const { element, requests, timers } = portal();
  assert.equal(element('home').hidden, false);
  assert.equal(element('player'), null);
  assert.doesNotMatch(element('home').innerHTML, /legacyGroup|原有群組/);
  assert.equal(element('createGroup').href, base + 'system/#create');
  assert.equal(element('systemLogin').href, base + 'system/#login');
  assert.equal(element('hostAccess').href, base + 'system/');
  assert.equal(element('recentPanel').hidden, true);
  assert.equal(timers.length, 0);
  assert.equal(requests.length, 0);
});

test('group picker filters names and codes locally, then verifies the selected group before entering', async () => {
  const { element, requests, destinations } = portal();
  const rows = () => element('joinableGroups').children.map(li => li.children[0]);
  const find = value => { element('groupSearch').value = value; element('groupSearch').oninput(); };
  element('browseGroups').onclick();
  const request = requests.shift();
  assert.equal(request.url, '/api/system/joinable');
  assert.equal(request.options.credentials, 'omit');
  assert.equal(request.options.headers, undefined);
  request.resolve({ ok: true, json: async () => ({ groups: [
    { name: '原有群組', code: 'default' }, { name: '週末', code: 'weekend1' },
    { name: '週末', code: 'weekend2' }, { name: '無效', code: 'bad&code' },
  ] }) });
  await setImmediate();
  assert.equal(rows().length, 2);
  find('週末');
  assert.deepEqual(rows().map(row => row.querySelector('small').textContent), ['weekend1', 'weekend2']);
  find('不存在');
  assert.equal(rows().length, 0);
  find(' END2 ');
  assert.equal(rows().length, 1);
  assert.equal(requests.length, 0);
  rows()[0].onclick();
  const verify = requests.shift();
  assert.equal(verify.url, '/api/groups/weekend2/platform/night');
  verify.resolve({ status: 403 });
  await setImmediate();
  assert.equal(rows().length, 0);
  assert.match(element('pickerStatus').textContent, /停用/);
  assert.deepEqual(destinations, []);
  find('週末');
  rows()[0].onclick();
  requests.shift().resolve({ ok: true, json: async () => ({ night: { group: { code: 'weekend1' } } }) });
  await setImmediate();
  assert.deepEqual(destinations, [base + '?g=weekend1']);
});

test('picker closes safely during a fetch, retries errors and ignores a retired group', async () => {
  const { element, requests, destinations } = portal();
  element('browseGroups').onclick();
  const stale = requests.shift();
  element('closePicker').onclick();
  assert.ok(stale.options.signal.aborted);
  element('browseGroups').onclick();
  requests.shift().resolve({ ok: false, status: 503 });
  await setImmediate();
  assert.equal(element('reloadGroups').disabled, false);
  assert.match(element('pickerStatus').textContent, /未能載入/);
  element('reloadGroups').onclick();
  requests.shift().resolve({ ok: true, json: async () => ({ groups: [{ code: 'default', name: '原有群組' }] }) });
  await setImmediate();
  stale.resolve({ ok: true, json: async () => ({ groups: [{ code: 'old12345', name: 'Old' }] }) });
  await setImmediate();
  assert.equal(element('joinableGroups').children.length, 0);
  assert.deepEqual(destinations, []);
});

test('retired root invitations open a clean home without loading a game', () => {
  for (const query of ['?g=default', '?g=DEFAULT&token=private#old']) {
    const { element, ctx, group, requests } = portal(query);
    assert.equal(ctx.location.href, base);
    assert.equal(element('home').hidden, false);
    assert.equal(group.scoped, false);
    assert.equal(requests.length, 0);
  }
});

test('old bookmarks require a group choice and cannot send stale player or host credentials', async () => {
  for (const [role, path, target] of [
    ['picker', 'characters/', ''], ['phone', 'games/undercover/phone/', ''],
    ['admin', 'admin/', 'system/'], ['admin', 'games/big-tv/admin/', 'system/'],
    ['tv-shell', 'tv/', 'system/'], ['tv', 'games/who-will-you-follow/tv/', 'system/'],
  ]) {
    for (const suffix of ['', '?g=default&token=private#old']) {
      const { ctx, group, destinations, requests } = portal(path + suffix, role);
      assert.equal(group.closed, true);
      assert.deepEqual(destinations, [base + target]);
      ctx.localStorage.setItem('wwyf.admin', 'old');
      ctx.localStorage.setItem('wwyf.player', JSON.stringify({ id: 'old', token: 'old' }));
      ctx.sessionStorage.setItem('tl.system', 'system');
      assert.equal(group.adminToken(), '');
      assert.equal(ctx.GameAPI.getPlayer(), null);
      await assert.rejects(ctx.GameAPI.platform('GET', '/night'));
      assert.equal(requests.length, 0);
    }
    const { group, destinations } = portal(path + '?g=AB12CD34', role);
    assert.equal(group.closed, false);
    assert.equal(group.apiRoot(), '/api/groups/ab12cd34');
    assert.equal(group.key('wwyf.admin'), 'tl.ab12cd34.wwyf.admin');
    assert.deepEqual(destinations, []);
    assert.equal(portal(path + '?g=', role).group.closed, true);
  }
  for (const [role, path] of [['system', 'system/'], ['system', 'system/?g=ab12cd34'], ['app', 'games/photo-pick/']]) {
    const { group, destinations } = portal(path, role);
    assert.equal(group.closed, false);
    assert.equal(group.scoped, false);
    assert.deepEqual(destinations, []);
  }
});

test('an explicit link bypasses the public home and loads only its own game', () => {
  const { element, requests } = portal('?g=AB12CD34');
  assert.equal(element('home'), null);
  assert.equal(element('player').hidden, false);
  assert.deepEqual(requests.map(r => r.url), ['/api/groups/ab12cd34/platform/night']);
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
    assert.throws(() => group.link('default', role));
  }
  assert.throws(() => portal('?g=default').group.joinQR());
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
