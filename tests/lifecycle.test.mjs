import assert from 'node:assert/strict';
import { test } from 'node:test';
import registry from '../games/registry.json' with { type: 'json' };
import { getStore, installMemoryStore } from './memory-store.mjs';
import { signServer, verifyTicket } from '../netlify/lib/warmup-tickets.mjs';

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
    for (const path of ['rt-token?as=tv', 'rt-ready', 'local-token', 'mini/inputs', 'admin/local-token', 'mini/server-ticket?as=tv']) {
      const rejected = await action(path, undefined, path.startsWith('admin/') ? host : phone, 409);
      assert.equal(rejected.error, 'warmup_disabled');
      assert.equal(rejected.night.warmup, 'none');
    }
    await action('mini/act', { push: 1, seq: 2 }, phone, 409);
    await action('mini/server-sync', {}, {}, 409);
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

  test(ns + ' Hybrid uses isolated previews and only the server can commit game results', async () => {
    const { call, publish, host, base } = await create('混合 ' + ns);
    await publish({ game });
    const { id: characterId } = await call('platform/admin/character-add', { name: '小兔' }, host);
    const { player, token } = await call('platform/join', { characterId });
    const phone = { 'X-Player-Id': player.id, 'X-Player-Token': token };
    const api = (path, ...args) => call(ns + '/' + path, ...args);
    await api('join', {}, phone);
    const me = async () => (await api('me', undefined, phone)).rt;
    const admin = () => api('admin/warmup', undefined, host);
    let { gameId, battle } = await api(tv);
    const { epoch } = battle;
    const configure = async (settings, status = 200) => {
      const next = await api('admin/battle', { gameId, epoch, version: battle.version,
        action: 'settings', settings }, host, status);
      if (next.battle) battle = next.battle;
    };
    const commit = data => api('admin/battle-sync', data, host, 409);
    const checkpoint = (data, status) => api('mini/server-sync', data,
      signServer('/api/' + base + ns + '/mini/server-sync', 1, JSON.stringify(data)), status);
    const grant = () => api('rt-token?battle=1', undefined, phone);
    const prior = await grant();
    assert.equal(battle.settings.hybrid, false);
    await configure({ hybrid: true }, 400);
    await configure({ server: false, hybrid: true }, 400);
    await configure({ server: true, hybrid: 1 }, 400);
    const first = battle.serial;
    await configure({ hybrid: true, server: true });
    assert.equal(battle.serial, first + 1);
    assert.ok(battle.settings.server && battle.settings.hybrid);
    assert.equal((await api(tv)).rt, true);
    assert.equal((await me()).active, true, 'a public display can listen without a signed-in TV');
    assert.ok((await api('rt-ready')).active);
    assert.equal((await admin()).rt.active, false, 'no authenticated display has reported yet');

    const preview = await grant();
    assert.notEqual(preview.channel, prior.channel);
    assert.equal(preview.results, undefined);
    assert.equal(preview.tokenRequest.clientId, player.id);
    assert.deepEqual(JSON.parse(preview.tokenRequest.capability), { [preview.channel]: ['publish'] });
    for (const headers of [{}, host]) {
      const display = await api('rt-token?as=tv&battle=1', undefined, headers);
      assert.equal(display.channel, preview.channel);
      assert.equal(display.results, undefined);
      assert.deepEqual(JSON.parse(display.tokenRequest.capability), { [preview.channel]: ['subscribe'] });
    }
    await api('rt-token', undefined, {}, 404);
    assert.equal((await api('mini/act', { gameId, push: 1 }, phone, 409)).error, 'server_mode');
    assert.equal((await api('mini/inputs', undefined, {}, 409)).error, 'server_mode');
    const serial = battle.serial;
    assert.equal(verifyTicket((await api('mini/server-ticket', undefined, phone)).ticket).serial, serial);
    const room = { gameId, epoch, serial, seq: 1, device: 'hybrid-server-device' };
    await commit({ ...room, version: battle.version });
    assert.ok((await checkpoint(room)).primary);
    const rows = [{ id: player.id, characterId, score: 7 }];
    const update = { ...room, version: battle.version, seq: 2, rows };
    await checkpoint(update);
    await commit({ ...update, seq: 3, rows: [{ ...rows[0], score: 44 }] });
    assert.equal((await api(tv)).battle.rows[0].score, 7);

    const { rt: { localRoom: local } } = await api('admin/local', { on: true }, host);
    assert.ok(local);
    assert.equal((await api(tv)).local, local);
    const query = '?game=' + gameId + '&room=' + local;
    await api('admin/local-token' + query, undefined, phone, 401);
    const lan = await api('local-token' + query, undefined, phone);
    assert.equal(lan.send, (await api('admin/local-token' + query, undefined, host)).receive);
    assert.ok(lan.send.startsWith(preview.channel + ':local:'));
    const report = { gameId, epoch, serial, state: 'ably', local,
      metrics: { fps: 60, paths: { rtc: { n: 2, total50: 9 } }, localPeers: 1, private: 'redacted' } };
    assert.equal((await api('rt-status', report)).ok, false);
    assert.equal((await api('rt-status', { ...report, epoch: epoch + 1 }, host)).ok, false);
    assert.equal((await me()).local, undefined);
    assert.ok((await api('rt-status', report, host)).ok);
    assert.equal((await me()).local, local);
    const live = await admin();
    assert.ok(live.rt.localReady && live.rt.active);
    assert.equal(live.report.metrics.paths.rtc.total50, 9);
    assert.equal(live.report.metrics.localPeers, 1);
    assert.ok(!JSON.stringify(live.report).includes('redacted'));
    await api('admin/realtime', { on: false }, host);
    assert.equal((await api(tv)).rt, undefined);
    assert.equal((await me()).active, false);
    await api('rt-token?as=tv', undefined, {}, 409);
    await api('local-token' + query, undefined, phone, 409);
    assert.equal((await api('mini/server-ticket', undefined, phone)).serial, serial);
    await api('admin/realtime', { on: true }, host);

    await configure({ sound: 24 });
    assert.equal(battle.serial, serial);
    assert.ok(battle.ready && battle.settings.hybrid);
    await configure({ hybrid: false });
    assert.ok(battle.settings.server && !battle.settings.hybrid && !battle.ready);
    assert.equal(battle.serial, serial + 1);
    assert.equal(battle.rows[0].score, 7);
    await checkpoint(room, 409);
    assert.equal((await admin()).rt.reason, 'server');
    assert.ok((await checkpoint({ ...room, serial: battle.serial })).primary);
    await configure({ hybrid: true });
    assert.equal(battle.serial, serial + 2);
    assert.equal(battle.ready, false);
    assert.notEqual((await grant()).channel, preview.channel);
    assert.notEqual((await api('local-token' + query, undefined, phone)).send, lan.send);
    assert.equal((await api('rt-status', report, host)).ok, false);
    assert.equal((await admin()).report, null);
    assert.equal((await me()).local, undefined);

    // Rolling back via an old admin page must clear Hybrid explicitly.
    await configure({ server: false });
    assert.ok(!battle.settings.hybrid && !battle.settings.server);
    assert.equal(battle.serial, serial + 3);
    assert.equal((await admin()).report, null);
    assert.equal((await grant()).channel, prior.channel);
    await api('mini/act', { gameId, push: 1 }, phone);
    assert.equal((await api(tv)).players[0].push, 1);
  });

  test(ns + ' server mode scopes authority, tickets and checkpoints to the active room', async t => {
    const { call, publish, host, code, base } = await create('伺服器 ' + ns);
    await publish({ game });
    const { id: characterId } = await call('platform/admin/character-add', { name: '小兔' }, host);
    const { player, token } = await call('platform/join', { characterId });
    const phone = { 'X-Player-Id': player.id, 'X-Player-Token': token };
    const action = (path, ...args) => call(ns + '/' + path, ...args);
    await action('join', {}, phone);
    const { gameId, battle } = await action(tv);
    assert.equal(battle.settings.server, false);
    const epoch = battle.epoch, ticket = 'mini/server-ticket', sync = 'mini/server-sync';
    const path = '/api/' + base + ns + '/' + sync;
    const sign = data => signServer(path, 1, JSON.stringify(data));
    const server = (data, status) => action(sync, data, sign(data), status);
    const tvClaim = { gameId, epoch, device: 'original-tv-device', seq: 1, version: battle.version };
    const rows = [{ id: player.id, characterId, score: 9, role: 'secret' }];
    assert.ok((await action('admin/battle-sync', tvClaim, host)).primary);
    await action('admin/battle-sync', { ...tvClaim, seq: 2, rows }, host);
    await action(ticket, undefined, phone, 409);
    await server({ ...tvClaim, serial: battle.serial }, 409);
    let current = battle;
    const control = async (actionName, fields, status, headers = host) => {
      const data = { gameId, epoch, action: actionName, version: current.version, ...fields };
      const response = await action('admin/battle', data, headers, status);
      if (response.battle) current = response.battle;
      return response;
    };
    await control('settings', { settings: { server: 1 } }, 400);
    await control('settings', { settings: { server: true } }, 401, phone);
    await control('settings', { settings: { sound: 51 } });
    const on = await control('settings', { settings: { server: true } });
    assert.equal(current.settings.sound, 51);
    assert.equal(current.settings.server, true);
    assert.equal(current.rows[0].score, 9);
    assert.equal(current.serial, battle.serial + 1);
    assert.equal(current.version, battle.version + 2);
    assert.equal(current.ready, false);
    assert.equal(on.rt.reason, 'server');
    assert.equal((await action(tv)).rt, undefined);
    assert.equal((await action('me', undefined, phone)).rt.active, false);
    await action('rt-token?as=tv', undefined, {}, 409);
    await action('admin/battle-sync', tvClaim, host, 409);
    await action('admin/battle-sync', { ...tvClaim, version: current.version, server: true }, host, 409);
    await action(ticket, undefined, {}, 404);
    const { serial } = current;
    const guest = verifyTicket((await action(ticket + '?as=tv&id=' + player.id)).ticket);
    assert.equal(guest.role, 'tv');
    assert.equal(guest.id, '');
    const join = await action(ticket + '?role=tv&group=invalid', undefined, phone);
    const claims = verifyTicket(join.ticket);
    const expected = { group: code, generation: 1, game, api: ns, gameId, epoch, serial, mode: 'classic', role: 'phone', id: player.id };
    for (const [field, value] of Object.entries(expected)) assert.equal(claims[field], value, field);
    assert.ok(!JSON.stringify(claims).includes(token));
    const room = { gameId, epoch, serial, device: 'server-host-device', seq: 1 };
    const { SESSION_SECRET } = process.env;
    try {
      delete process.env.SESSION_SECRET;
      await action(ticket + '?as=tv', undefined, {}, 503);
      await action(sync, room, {}, 503);
    } finally { process.env.SESSION_SECRET = SESSION_SECRET; }
    await action(sync, room, host, 401);
    await action(sync, room, { ...phone, 'X-Warmup-Proof': join.ticket }, 401);
    await action(sync, room, signServer(path + 'x', 1, JSON.stringify(room)), 401);
    await action(sync, room, signServer(path, 2, JSON.stringify(room)), 409);
    await action(sync, { ...room, seq: 2 }, sign(room), 401);
    await server({ ...room, serial: serial - 1 }, 409);
    await server({ ...room, gameId: 'different' }, 409);
    await server({ ...room, epoch: epoch + 1 }, 409);
    await server({ ...room, rows }, 400);
    const start = await server(room);
    assert.ok(start.primary && start.battle.ready && Number.isFinite(start.t));
    assert.deepEqual(start.players, [{ id: player.id, characterId, joinedAt: start.players[0].joinedAt, name: '小兔', nickname: '' }]);
    assert.equal(start.battle.rows[0].score, 9);
    assert.ok(!(await server({ ...room, device: 'secondary-instance' })).primary);
    const save = { ...room, version: current.version, seq: 2, rows: [{ ...rows[0], score: 12 }] };
    const saved = await server(save);
    assert.equal(saved.battle.rows[0].score, 12);
    assert.equal(saved.battle.rows[0].role, undefined);
    assert.equal((await server({ ...save, rows: [] })).battle.rows[0].score, 12);
    await control('show', { kind: 'rank' });
    const late = await server({ ...save, seq: 3, rows: [] });
    assert.ok(late.stale && !late.primary && late.battle.sealing);
    assert.equal(late.battle.rows[0].score, 12);
    await control('settings', { settings: { server: false } }, 409);
    const final = await server({ ...save, version: current.version, seq: 4, seal: true, rows: [{ ...rows[0], score: 15 }] });
    assert.equal(final.battle.sealing, false);
    assert.equal(final.battle.rows[0].score, 15);
    await control('resume');
    await control('mode', { mode: 'adventure' });
    assert.equal(current.settings.server, true);
    assert.equal(current.ready, false);
    assert.equal(verifyTicket((await action(ticket, undefined, phone)).ticket).mode, 'adventure');
    await server(save, 409);
    assert.ok((await server({ ...room, serial: current.serial, device: 'adventure-host-device' })).primary);
    await control('mode', { mode: 'classic' });
    assert.equal(current.rows[0].score, 15);
    assert.ok((await server({ ...room, serial: current.serial, device: 'classic-host-device' })).primary);
    await control('settings', { settings: { server: false } });
    assert.equal(current.ready, false);
    assert.equal(current.settings.sound, 51);
    assert.equal(current.rows[0].score, 15);
    await server({ ...room, serial: current.serial }, 409);
    assert.ok((await action('admin/battle-sync', { ...tvClaim, version: current.version }, host)).primary);
    await control('settings', { settings: { server: true } });
    await publish({ game: ns === 'wwyf' ? 'undercover' : 'who-will-you-follow' });
    await action(ticket + '?as=tv', undefined, {}, 409);
    await server(room, 409);
    const other = await call((ns === 'wwyf' ? 'undercover' : 'wwyf') + '/admin/warmup', undefined, host);
    assert.equal(other.battle.settings.server, false);
    await publish({ game });
    const back = (await action(tv)).battle;
    assert.equal(back.settings.server, true);
    assert.notEqual(back.epoch, epoch);
    await server(room, 409);
    const proof = sign(room), future = Date.now() + 31000;
    t.mock.method(Date, 'now', () => future);
    assert.equal(verifyTicket(join.ticket), null);
    await action(sync, room, proof, 401);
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
