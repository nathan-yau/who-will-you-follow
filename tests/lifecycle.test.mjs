import assert from 'node:assert/strict';
import { test } from 'node:test';
import registry from '../games/registry.json' with { type: 'json' };
import { getStore, installMemoryStore } from './memory-store.mjs';

installMemoryStore();
process.env.ABLY_API_KEY = 'test.key:local-signing-only';
const { default: api } = await import('../netlify/functions/api.mjs');
const { GAMES } = await import('../netlify/lib/game-modules.mjs');
const { resolveNight } = await import('../netlify/lib/core.mjs');

async function request(path, body, headers = {}, status = 200) {
  const res = await api(new Request('https://local.test/api/' + path, {
    method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body),
  }), { ip: '127.0.0.1' });
  const result = await res.json();
  assert.equal(res.status, status, path + ' ' + (result.error || res.status));
  return { result, headers: res.headers };
}
async function create(name) {
  const { result: { group, token } } = await request('system/groups', { name, password: '0357' });
  const host = { 'X-Admin-Token': token };
  const base = 'groups/' + group.code + '/';
  const call = async (path, data, headers, status) => (await request(base + path, data, {
    'X-Group-Generation': '1', ...headers,
  }, status)).result;
  const publish = async (data, status) => (await call('platform/admin/night', data, host, status)).night;
  return { base, host, publish, call, code: group.code };
}

test('manifest defaults repair outdated warm-up selections and every registered game uses the common admin protocol', async () => {
  assert.deepEqual(Object.keys(GAMES).sort(), registry.games.map(g => g.api).sort());
  const g = await create('目錄');
  for (const { id, api: ns, waitingScreen } of registry.games) {
    const expected = waitingScreen || 'none';
    assert.equal(resolveNight({ active: id, warmups: { [id]: 'obsolete' } }).warmup, expected);
    const night = await g.publish({ game: id });
    assert.equal(night.warmup, expected);
    assert.equal(night.warmups[id], expected);
    const { result: { token } } = await request(g.base + ns + '/admin/login', { password: '0357' });
    const { headers } = await request(g.base + ns + '/admin/state', undefined, { 'X-Admin-Token': token });
    assert.equal(headers.get('X-Night'), id);
    assert.equal(headers.get('X-Night-Revision'), String(night.revision));
    const denied = await request(g.base + ns + '/admin/state', undefined, {}, 401);
    assert.equal(denied.headers.get('X-Night'), id);
  }
  for (const invalid of ['unknown', 'constructor', '__proto__', 'system', 'groups']) {
    await request(g.base + invalid + '/admin/login', { password: '0357' }, g.host, 404);
  }
  await request(g.base + 'admin/login', { password: '0357' }, {}, 404);
});

test('a named group keeps the host’s warm-up selection when clearing or changing games', async () => {
  const g = await create('暖場設定');
  await g.publish({ game: 'who-will-you-follow', warmup: 'none' });
  const { night } = await g.call('platform/admin/clear', {}, g.host);
  assert.equal(night.generation, 2);
  assert.equal(night.warmup, 'none');
  const host = { ...g.host, 'X-Group-Generation': String(night.generation) };
  const publish = async data => (await g.call('platform/admin/night', data, host)).night;
  assert.equal((await publish({ game: 'undercover' })).warmup, 'bubble-battle@v2');
  assert.equal((await publish({ game: 'who-will-you-follow' })).warmup, 'none');
  const disabled = await g.call('wwyf/mini/act', {}, { 'X-Group-Generation': String(night.generation) }, 409);
  assert.equal(disabled.error, 'warmup_disabled');
});

test('warm-ups belong to one game in one group, preserve team registrations and survive activity changes', async () => {
  const [a, b] = await Promise.all([create('甲'), create('乙')]);
  const setup = await a.publish({ game: 'big-tv', joinMode: 'captain', warmup: 'none' });
  await a.call('platform/team/join', { teamIndex: 0, teamEpoch: setup.teamEpoch });
  await a.publish({ game: 'big-tv', warmup: 'bubble-battle@v2' }, 400);
  const quiet = await a.publish({ game: 'undercover', warmup: 'none', expectedRevision: setup.revision });
  assert.equal(quiet.teamEpoch, setup.teamEpoch);
  await a.publish({ warmup: 'bubble-battle@v2', expectedRevision: setup.revision }, 409);
  await a.publish({ warmup: null }, 400);
  await a.call('platform/admin/night', { warmup: 'bubble-battle@v2' }, b.host, 401);
  assert.equal((await a.publish({ theme: 'pixel@v1' })).warmup, 'none');
  assert.equal((await a.publish({ game: 'who-will-you-follow' })).warmup, 'bubble-battle@v2');
  assert.equal((await b.publish({ game: 'undercover' })).warmup, 'bubble-battle@v2');
  await a.publish({ game: 'big-tv' });
  assert.equal((await a.call('platform/admin/teams', undefined, a.host)).members.length, 1);
  assert.equal((await a.publish({ game: 'undercover' })).warmup, 'none');
  const reset = await a.call('platform/admin/clear', {}, a.host);
  assert.equal(reset.night.warmup, 'none');
  assert.equal(reset.night.generation, 2);
  assert.equal((await b.call('platform/night')).night.warmup, 'bubble-battle@v2');
});

for (const [ns, game, tv] of [
  ['wwyf', 'who-will-you-follow', 'mini/state'],
  ['undercover', 'undercover', 'state'],
]) {
  test(ns + ' disables live transports and input without clearing the lobby, changing the game or erasing LAN preferences', async () => {
    const { call, publish, host } = await create(ns);
    await publish({ game });
    const { id } = await call('platform/admin/character-add', { name: '小兔' }, host);
    const { player, token } = await call('platform/join', { characterId: id });
    const phone = { 'X-Player-Id': player.id, 'X-Player-Token': token };
    const action = (path, data, headers, status) => call(ns + '/' + path, data, headers, status);
    await action('join', {}, phone);
    const { gameId } = await action(tv);
    await action('admin/local', { on: true }, host);
    await action('mini/act', { push: 1, seq: 1 }, phone);
    assert.equal((await action(tv)).players[0].push, 1);
    await publish({ warmup: 'none' });

    const idle = await action(tv);
    assert.equal(idle.gameId, gameId);
    assert.equal(idle.joined, 1);
    assert.equal(idle.players[0].id, player.id);
    assert.equal(idle.players[0].push, 0);
    assert.equal(idle.rt, undefined);
    assert.equal(idle.local, undefined);
    const me = await action('me', undefined, phone);
    assert.equal(me.player.characterId, player.characterId);
    assert.equal(me.rt, undefined);
    for (const path of ['rt-token?as=tv', 'rt-ready', 'local-token', 'mini/inputs', 'admin/local-token']) {
      const rejected = await action(path, undefined, path.startsWith('admin/') ? host : phone, 409);
      assert.equal(rejected.error, 'warmup_disabled');
      assert.equal(rejected.night.warmup, 'none');
    }
    await action('mini/act', { push: 1, seq: 2 }, phone, 409);
    await action('admin/local-refresh', {}, host, 409);
    await action('admin/local-token', undefined, {}, 401);
    assert.equal((await action('admin/warmup', undefined, host)).rt.local, true);
    await publish({ warmup: 'bubble-battle@v2' });
    assert.equal((await action(tv)).rt, true);
    assert.equal((await action('me', undefined, phone)).gameId, gameId);
    await action('mini/act', { push: 1, seq: 2 }, phone);
    await publish({ game: 'big-tv' });
    await action('admin/realtime', { on: false }, host);
    assert.equal((await action('admin/warmup', undefined, host)).rt.on, false);
    assert.equal((await action('vote', {}, phone, 409)).error, 'night_changed');
  });
}

test('retirement sweeps live keys in each registered store, preserving persistent and other-group data', async () => {
  const group = await create('儲存區');
  const { id } = await getStore({ name: 'tl-directory' }).get('groups/' + group.code);
  const stores = registry.games.map(g => getStore({ name: 'tl-' + g.store }));
  const old = 'groups/' + id + '/live/1/probe';
  const keep = ['groups/' + id + '/settings/probe', 'groups/' + id + '/live/10/probe', 'groups/other/live/1/probe'];
  for (const store of stores) for (const key of [old, ...keep]) await store.setJSON(key, { check: true });
  await group.call('platform/admin/clear', {}, group.host);
  for (const store of stores) {
    assert.equal(await store.get(old), null);
    for (const key of keep) assert.equal((await store.get(key)).check, true);
  }
});
