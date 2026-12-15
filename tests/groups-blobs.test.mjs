// Optional integration test. Use the installed SDK's local server with the same
// strong-consistency endpoint as a Function. No deployed site or keys required.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BlobsServer } from '@netlify/blobs/server';
import { setEnvironmentContext, getStore } from '@netlify/blobs';

test('local Blobs persists group settings, scopes list prefixes, and retires only one activity', async t => {
  const token = randomUUID();
  const temp = mkdtempDisposableSync(join(tmpdir(), 'tl-blobs-'));
  const server = new BlobsServer({ directory: temp.path, token });
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await server.stop();
    temp.remove();
  });
  const { address } = await server.start();
  const url = new URL(address);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
  setEnvironmentContext({ siteID: randomUUID(), token, apiURL: address, edgeURL: address, uncachedEdgeURL: address });
  globalThis.fetch = (input, ...args) => {
    assert.equal(new URL(input.url || input).origin, url.origin);
    return originalFetch(input, ...args);
  };
  process.env.SYSTEM_ADMIN_PASSWORD = randomUUID();
  process.env.SESSION_SECRET = randomUUID();
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ABLY_API_KEY;
  const { default: handler } = await import('../netlify/functions/api.mjs');
  async function call(path, data, session, generation = 1) {
    const headers = { 'X-Group-Generation': String(generation) };
    if (session) headers['X-Admin-Token'] = session;
    const response = await handler(new Request('https://local.test/api/' + path, {
      method: data === undefined ? 'GET' : 'POST', body: JSON.stringify(data), headers,
    }), { ip: '127.0.0.1' });
    const result = await response.json();
    assert.equal(response.status, 200, path + ' ' + result.error);
    return result;
  }
  async function create(name) {
    const password = randomUUID();
    const { group } = await call('system/groups', { name, password });
    const prefix = 'groups/' + group.code + '/';
    const login = await call(prefix + 'platform/admin/login', { password });
    return (path, body, generation) => call(prefix + path, body, login.token, generation);
  }
  const a = await create('測試甲'), b = await create('測試乙');
  const master = (await call('system/login', { password: process.env.SYSTEM_ADMIN_PASSWORD })).token;
  const directory = (await call('system/groups', undefined, master)).groups;
  assert.equal(directory.length, 2);
  assert.ok(directory.every(g => !g.legacy && g.code !== 'default'));
  const store = getStore({ name: 'tl-wwyf-platform', consistency: 'strong' });
  const live = async () => (await store.list({ prefix: 'groups/' })).blobs.filter(b => b.key.includes('/live/'));
  const before = await live();
  const { groups } = await call('system/joinable');
  assert.deepEqual(groups.map(g => g.name).sort(), ['測試甲', '測試乙'].sort());
  assert.deepEqual(groups.map(g => g.code).sort(), directory.map(g => g.code).sort());
  assert.deepEqual(await live(), before);
  const [first, second] = await Promise.all([a, b].map(async g => {
    const { characters, host } = await g('platform/roster');
    assert.equal(host, 'character_01');
    assert.deepEqual(characters.map(c => [c.id, c.name, c.iconId]), [[host, '主持人', '01']]);
    const { id } = await g('platform/admin/character-add', { name: '玩家' });
    await g('platform/join', { characterId: id });
    return id;
  }));
  assert.notEqual(first, second);
  assert.equal((await live()).length, 6);
  assert.equal((await a('platform/lobby')).joined, 1);
  const lobby = await a('wwyf/admin/warmup');
  const cmd = { gameId: lobby.gameId, epoch: lobby.battle.epoch, version: lobby.battle.version };
  const display = { ...cmd, device: randomUUID() };
  assert.ok((await a('wwyf/admin/battle-sync', { ...display, seq: 1 })).primary);
  const other = await a('wwyf/admin/battle-sync', { ...display, device: randomUUID(), seq: 2 });
  assert.equal(other.primary, false);
  await a('wwyf/admin/battle', { ...cmd, action: 'settings', settings: { items: 2 } });
  assert.equal((await a('wwyf/admin/warmup')).battle.settings.items, 2);
  assert.equal((await b('wwyf/admin/warmup')).battle.settings.items, 5);
  await a('platform/admin/night', { game: 'big-tv', theme: 'seaside@v1' });
  await a('platform/admin/character-rename', { id: first, name: '小魚' });
  await a('bigtv/admin/adjust', { team: 0, delta: 3 });
  assert.equal((await a('bigtv/admin/state')).totals[0], 3);
  assert.equal((await b('bigtv/admin/state')).totals[0], 0);
  assert.equal((await a('platform/admin/clear', {})).night.generation, 2);
  assert.equal((await live()).length, 3);
  assert.equal((await a('platform/lobby')).joined, 0);
  assert.equal((await a('platform/night')).night.theme, 'seaside@v1');
  const roster = await a('platform/roster');
  assert.equal(roster.host, 'character_01');
  assert.equal(roster.characters.length, 2);
  assert.equal(roster.characters.find(c => c.id === first).name, '小魚');
  const otherRoster = (await b('platform/roster')).characters;
  assert.equal(otherRoster.find(c => c.id === second).name, '玩家');
  assert.ok(!otherRoster.some(c => c.id === first));
  assert.equal((await b('platform/lobby')).joined, 1);
  await a('platform/admin/night', { game: 'undercover' }, 2);
  await a('platform/join', { characterId: first }, 2);
  assert.equal((await a('platform/lobby')).joined, 1);
});
