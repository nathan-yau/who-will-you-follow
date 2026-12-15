import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installMemoryStore } from './memory-store.mjs';

installMemoryStore();
const { default: handler } = await import('../netlify/functions/api.mjs');
const key = 'test.key:local-signing-only';

async function request(path, data, headers = {}, status = 200) {
  const res = await handler(new Request('https://local.test/api/' + path, {
    method: data === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(data),
  }), { ip: '127.0.0.1' });
  const result = await res.json();
  assert.equal(res.status, status, path + ': ' + (result.error || res.status));
  return result;
}

async function group(name) {
  const { group, token } = await request('system/groups', { name, password: 'Testing-' + name + '-42!' });
  let generation = 1;
  const host = { 'X-Admin-Token': token };
  const call = (path, data, headers = {}, status) => request('groups/' + group.code + '/' + path, data,
    { 'X-Group-Generation': String(generation), ...headers }, status);
  const select = game => call('platform/admin/night', { game }, host);
  const first = (await call('platform/admin/character-add', { name: '兔兔' }, host)).id;
  const second = (await call('platform/admin/character-add', { name: '小熊' }, host)).id;
  async function join(ns, characterId = first) {
    const { player, token } = await call('platform/join', { characterId });
    const phone = { 'X-Player-Id': player.id, 'X-Player-Token': token };
    await call(ns + '/join', { characterId }, phone);
    return phone;
  }
  const reset = async () => { await call('platform/admin/clear', {}, host); generation++; };
  return { call, select, join, host, reset, first, second };
}

const event = q => ({ s: 'phone1', q, k: q % 2 ? 'push' : 'dodge', w: 2, ts: Date.now() });

for (const [ns, game, state] of [['wwyf', 'who-will-you-follow', 'mini/state'], ['undercover', 'undercover', 'state']]) {
  test(ns + ' classic host owns the score sheet, controls presentation and hands off without doubling', async t => {
    process.env.ABLY_API_KEY = key;
    const g = await group('battle-' + ns);
    await g.select(game);
    const phone = await g.join(ns);
    const other = await g.join(ns, g.second);
    const id = phone['X-Player-Id'], second = other['X-Player-Id'];
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const { gameId, battle } = await api(state);
    const payload = { gameId, version: battle.version, epoch: battle.epoch };
    const control = async (action, options = {}) => {
      const { battle: result } = await api('admin/battle', { ...payload, action, ...options }, g.host);
      payload.version = result.version;
      return result;
    };
    const rows = [
      { id, characterId: g.first, name: '兔兔', score: 4, best: 3, active: 9, role: 'secret' },
      { id: second, characterId: g.second, name: '小熊', score: 4, perfect: 2, active: 3 },
    ];
    let seq = 0;
    const sync = (device, overrides, status) => api('admin/battle-sync',
      { ...payload, device, rows, seq: ++seq, ...overrides }, g.host, status);
    const a = 'host-one-device-id', b = 'host-two-device-id';
    await api('admin/battle', { ...payload, action: 'pause' }, phone, 401);
    await api('admin/battle-sync', { ...payload, rows }, phone, 401);
    await api('admin/battle', { ...payload, action: 'settings', settings: { items: 6 } }, g.host, 400);
    const one = await sync(a);
    assert.ok(one.primary && one.battle.ready);
    assert.deepEqual(one.battle.rows, [], 'first claim restores the server state');
    const agreed = (await sync(a)).battle;
    assert.deepEqual(agreed.rows.map(r => r.rank), [1, 1]);
    assert.ok(!JSON.stringify(agreed).includes('secret'));
    const mirror = await sync(b, { rows: [] });
    assert.ok(!mirror.primary);
    assert.deepEqual(mirror.battle.rows, agreed.rows);
    const me = await api('me', undefined, phone);
    assert.deepEqual(me.rt.battle.rows, agreed.rows);
    assert.ok(!JSON.stringify(me.rt.battle).includes(a));
    const stale = { ...payload, action: 'resume' };
    const paused = await control('pause');
    assert.equal(paused.mode, 'paused');
    await api('admin/battle', stale, g.host, 409);
    assert.deepEqual((await sync(a, { rows: [] })).battle.rows, agreed.rows);
    assert.equal(paused.sealing, true);
    const lastRows = rows.map(r => ({ ...r, score: 5 }));
    assert.equal((await sync(b, { seal: true, rows: lastRows })).battle.sealing, true);
    const final = (await sync(a, { seal: true, rows: lastRows })).battle;
    assert.equal(final.sealing, false);
    assert.equal(final.rows[0].score, 5);
    const show = await control('show', { kind: 'both' });
    assert.equal(show.sealing, false);
    assert.equal(show.show.step, 0);
    assert.equal(show.show.scenes[0].rank, 1);
    assert.deepEqual(show.show.scenes[0].ids.sort(), [id, second].sort());
    const frozen = await sync(a, { rows: [] });
    assert.deepEqual(frozen.battle.rows, final.rows);
    assert.equal((await control('next')).show.step, 1);
    assert.equal((await control('replay')).show.step, 0);
    const photo = await control('skip');
    assert.equal(photo.show.scenes[photo.show.step].type, 'photo');
    assert.equal((await control('resume')).mode, 'play');
    await api('admin/battle', { ...payload, action: 'show', kind: 'awards', prizes: ['假獎'] }, g.host, 400);
    const award = await control('show', { kind: 'awards', prizes: ['泡泡王'] });
    assert.equal(award.show.total, 2);
    await api('admin/battle', { ...payload, action: 'next' }, g.host, 409);
    assert.ok(award.show.scenes.every(s => s.type !== 'rank'));
    assert.equal(award.sealing, true);
    const sealed = (await sync(a, { seal: true, rows: lastRows })).battle;
    assert.equal(sealed.sealing, false);
    assert.equal(sealed.show.scenes[0].reason, '5 分');
    await control('resume');
    const rank = await control('show', { kind: 'rank' });
    assert.ok(rank.show.scenes.every(s => s.type !== 'award'));
    let future = Date.now() + 30000;
    t.mock.method(Date, 'now', () => future);
    const late = await api(state);
    assert.equal(late.battle.mode, 'show');
    assert.equal(late.battle.show.step, rank.show.total - 1);
    const takeover = await sync(b, { rows: [] });
    assert.ok(takeover.primary);
    assert.deepEqual(takeover.battle.rows, final.rows);
    assert.ok(!(await sync(a)).primary);
    await control('resume');
    const previous = payload.version;
    const reset = await control('reset');
    assert.deepEqual(reset.rows, []);
    assert.equal(reset.joined, 2);
    await sync(b, { version: previous }, 409);
    await control('settings', { settings: { items: 2, sound: 45, music: 20, fx: 'low', leaderboard: false } });
    await api('admin/realtime', { on: false }, g.host);
    assert.equal((await api('me', undefined, phone)).rt.battle.settings.items, 2);
    await sync(b);
    await control('show', { kind: 'awards', prizes: ['閃避大師'] });
    const selected = (await sync(b, { seal: true })).battle;
    assert.equal(selected.show.scenes[0].title, '閃避大師');
    assert.equal(selected.show.total, 2);
    await api('admin/howto', { action: 'enter' }, g.host);
    await sync(b, {}, 409);
    assert.ok(!(await api(state)).battle);
    await api('admin/howto', { action: 'exit' }, g.host);
    const returned = (await api(state)).battle;
    assert.equal(returned.mode, 'play');
    assert.deepEqual(returned.rows, selected.rows);
    payload.version = returned.version;
    await sync(b);
    await g.select(ns === 'wwyf' ? 'undercover' : 'who-will-you-follow');
    await sync(b, {}, 409);
    await g.select(game);
    const back = await api(state);
    assert.notEqual(back.battle.epoch, battle.epoch);
    assert.deepEqual(back.battle.rows, []);
    assert.equal(back.battle.settings.items, 2);
    await sync(b, { version: 0 }, 409);
  });

  test(ns + ' party modes have scoped scores, validated direction events and a shared admin lifecycle', async () => {
    const g = await group('party-' + ns);
    await g.select(game);
    const phone = await g.join(ns);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const { gameId, battle } = await api(state);
    assert.equal(battle.settings.mode, 'classic');
    let current = battle, seq = 0;
    const control = async (action, data = {}, status = 200, headers = g.host) => {
      const response = await api('admin/battle', {
        gameId, epoch: current.epoch, version: current.version, action, ...data,
      }, headers, status);
      if (status === 200) current = response.battle;
    };
    const sync = async (score, version = current.version, status = 200) => {
      const rows = [{ id: phone['X-Player-Id'], characterId: g.first, color: '#ffd533',
        name: '白兔', score, status: '<安全>', active: 5 }];
      const reply = await api('admin/battle-sync', {
        gameId, epoch: current.epoch, version, rows, seq: ++seq, device: 'verified-host-device',
        seal: current.sealing,
      }, g.host, status);
      if (status === 200) current = reply.battle;
    };
    await control('mode', { mode: 'tiles' }, 401, phone);
    await control('mode', { mode: 'unreleased' }, 400);
    await control('settings', { settings: { mode: 'tiles' } }, 400);
    await sync(0);
    await sync(9);
    let idx = 0;
    for (const mode of ['crown', 'soccer', 'paint', 'tiles', 'giant', 'adventure', 'infection']) {
      const old = current;
      await control('mode', { mode });
      assert.equal(current.serial, old.serial + 1);
      assert.equal(current.joined, 1);
      assert.equal(current.settings.mode, mode);
      assert.deepEqual(current.rows, []);
      await sync(99, old.version, 409);
      await sync(++idx);
      const view = (await api('me', undefined, phone)).rt.battle;
      assert.equal(view.settings.mode, mode);
      assert.equal(view.rows[0].score, idx);
      assert.equal(view.rows[0].status, '安全');
      assert.equal(view.rows[0].color, '#ffd533');
      assert.equal(view.sheets, undefined);
    }
    const pad = (data, status) => api('mini/act', { gameId, events: [data] }, phone, status);
    const stick = { ...event(1), m: 'infection', k: 'move', x: -80, y: 63, v: current.serial };
    for (const bad of [{ x: 101 }, { x: 1.2 }, { y: -101 }, { v: -1 }, { m: 'invalid' }]) {
      await pad({ ...stick, ...bad }, 400);
    }
    for (const [q, k] of ['move','a','b','find'].entries()) await pad({ ...stick, q: q + 1, k });
    const events = (await api('mini/inputs')).players[0].events;
    assert.deepEqual(events.map(e => e.k), ['move','a','b','find']);
    assert.ok(events.every(e => e.m === 'infection' && e.v === current.serial && e.x === -80 && e.y === 63));
    await control('mode', { mode: 'crown' });
    assert.equal(current.rows[0].score, 1);
    assert.equal(current.rows[0].status, '');
    await control('show', { kind: 'awards' });
    await sync(2);
    assert.equal(current.show.scenes[0].title, '持冠之王');
    await control('mode', { mode: 'soccer' }, 409);
    await control('resume');
    await control('reset');
    await control('mode', { mode: 'classic' });
    assert.equal(current.rows[0].score, 9);
    await control('mode', { mode: 'crown' });
    assert.deepEqual(current.rows, []);
    await control('mode', { mode: 'soccer' });
    assert.equal(current.rows[0].score, 2);
    await g.select(ns === 'wwyf' ? 'undercover' : 'who-will-you-follow');
    await g.select(game);
    const fresh = (await api(state)).battle;
    assert.equal(fresh.settings.mode, 'soccer');
    assert.deepEqual(fresh.rows, []);
  });

  test(ns + ' adventure settings reach TV and phone, actions stay scoped and the podium survives a mode switch', async () => {
    const g = await group('adventure-' + ns);
    await g.select(game);
    const phone = await g.join(ns);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const { gameId, battle } = await api(state);
    const payload = { gameId, epoch: battle.epoch, version: battle.version };
    async function control(action, data = {}, status = 200) {
      const result = await api('admin/battle', { ...payload, action, ...data }, g.host, status);
      if (status === 200) payload.version = result.battle.version;
      return result.battle;
    }
    const start = await control('mode', { mode: 'adventure' });
    const defaults = { prank: 'party', difficulty: 'normal', world: 'random', bossEvery: 3, phoneView: true, tvNames: 'all' };
    for (const [key, value] of Object.entries(defaults)) assert.equal(start.settings[key], value);
    for (const bad of [{ prank: 'friendly' }, { difficulty: 1 }, { world: 'elsewhere' }, { phoneView: 'false' },
      { tvNames: 'never' }, { tvNames: false }, { bossEvery: 1 }, { bossEvery: 2.5 }, { bossEvery: 6 }]) {
      await control('settings', { settings: bad }, 400);
    }
    const settings = { prank: 'coop', difficulty: 'hard', world: 'factory', bossEvery: 5, phoneView: false, tvNames: 'focus' };
    const saved = await control('settings', { settings });
    assert.equal(saved.serial, start.serial);
    assert.deepEqual(saved.settings, { ...start.settings, ...settings });
    assert.deepEqual((await api(state)).battle.settings, saved.settings);
    assert.deepEqual((await api('me', undefined, phone)).rt.battle.settings, saved.settings);
    const input = (events, status) => api('mini/act', { gameId, events }, phone, status);
    const keys = ['move', 'a', 'upA', 'b', 'upB', 'c', 'item', 'chat', 'chat', 'find'];
    const events = keys.map((k, i) => ({ ...event(i + 1), k, v: saved.serial, m: 'adventure',
      x: k === 'chat' ? (i === 7 ? 1 : 12) : -45, y: k === 'chat' ? 0 : 91 }));
    events[2].h=205;
    for (const bad of [{ x: 0 }, { x: 13 }, { x: 5.5 }, { y: 1 }, { v: null }, { k: 'push' }]) {
      await input([{ ...events[7], ...bad }], 400);
    }
    for (const k of ['upA', 'upB', 'c', 'chat', 'item']) await input([{ ...events[7], m: 'tiles', k }], 400);
    await input(events);
    await input(events);
    const received = (await api('mini/inputs')).players[0].events;
    assert.deepEqual(received.map(({ at, ...e }) => e), events);
    const sync = seq => api('admin/battle-sync', { ...payload, seq, device: 'adventure-primary-tv',
      rows: [{ id: phone['X-Player-Id'], name: '兔兔', characterId: g.first, score: 30, active: 6 }] }, g.host);
    await sync(1);
    await sync(2);
    await control('mode', { mode: 'tiles' });
    const restored = await control('mode', { mode: 'adventure' });
    assert.equal(restored.rows[0].score, 30);
    assert.deepEqual(restored.settings, saved.settings);
    const result = await control('show', { kind: 'both', prizes: ['泡泡王'] });
    assert.deepEqual(result.show.scenes.map(s => s.title), ['冠軍', '冒險之王', '暖場大合照']);
    assert.equal(result.show.scenes[1].reason, '30 分');
    await control('resume');
    await control('reset');
    assert.deepEqual((await api(state)).battle.rows, []);
    assert.deepEqual((await api('me', undefined, phone)).rt.battle.settings, saved.settings);
  });

  test(ns + ' player locate uses a separate input cooldown and read-only result channel', async () => {
    process.env.ABLY_API_KEY = key;
    const g = await group('find-' + ns);
    await g.select(game);
    const phone = await g.join(ns);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const { gameId } = await api(state);
    const tap = { ...event(1), k: 'find' };
    await api('mini/act', { gameId, events: [tap] }, phone);
    await api('mini/act', { gameId, events: [tap] }, phone);
    const history = await api('mini/inputs');
    assert.deepEqual(history.players[0].events.map(x => x.k), ['find']);
    const player = await api('rt-token?battle=1', undefined, phone);
    const signed = await api('rt-token?as=tv&battle=1', undefined, g.host);
    const viewer = await api('rt-token?as=tv&battle=1');
    assert.equal(viewer.results, undefined);
    assert.equal(signed.results, player.results);
    assert.deepEqual(JSON.parse(player.tokenRequest.capability),
      { [player.channel]: ['publish'], [player.results]: ['subscribe'] });
    assert.deepEqual(JSON.parse(signed.tokenRequest.capability),
      { [signed.channel]: ['subscribe'], [signed.results]: ['publish'] });
  });

  test(ns + ' accepts recent events once, independently from old counters, with or without a key', async t => {
    delete process.env.ABLY_API_KEY;
    const g = await group('events-' + ns);
    await g.select(game);
    const phone = await g.join(ns);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const tv = await api(state);
    const { gameId } = tv;
    assert.ok(tv.t);
    assert.ok((await api('me', undefined, phone)).t);
    assert.ok(!tv.rt);
    await api('rt-token?as=tv', undefined, {}, 503);
    await api('admin/warmup', undefined, {}, 401);
    const act = (events, status) => api('mini/act', { gameId, events }, phone, status);
    const inputs = async () => (await api('mini/inputs')).players[0];
    const events = [1, 2, 3, 4].map(event);
    await api('mini/act', { gameId, events }, {}, 404);
    await api('mini/act', { gameId: 'stale', events }, phone, 409);
    for (const bad of [{ s: '../' }, { q: -1 }, { q: 0 }, { k: 'no' }, { w: 'NaN' }, { ts: null }]) {
      await act([{ ...event(1), ...bad }], 400);
    }
    await act(Array.from({ length: 11 }, (_, q) => event(q)), 400);
    assert.equal(await inputs(), undefined);
    await act(events);
    const before = await inputs();
    assert.equal(before.id, phone['X-Player-Id']);
    assert.deepEqual([before.push, before.dodge], [0, 0]);
    assert.ok(before.events.every(e => e.at > 0));
    await act(events);
    assert.deepEqual(await inputs(), before);
    await act([events[3], event(5), event(5), { ...event(5), s: 'phone2' }]);
    assert.deepEqual((await inputs()).events.map(e => e.q), [1, 2, 3, 4, 5, 5]);
    await Promise.all([act([event(6), event(7)]), act([event(7), event(8)])]);
    const rolling = await inputs();
    assert.deepEqual(rolling.events.map(e => e.q).sort(), [1, 2, 3, 4, 5, 5, 6, 7, 8]);
    await act([event(9), event(10)]);
    const old = { push: 2, dodge: 1, seq: 100 };
    await api('mini/act', old, phone);
    await api('mini/act', old, phone);
    const latest = await inputs();
    assert.equal(latest.events.length, 10);
    assert.deepEqual([latest.push, latest.dodge], [2, 1]);
    const player = (await api(state)).players[0];
    assert.deepEqual(player.events, latest.events);
    assert.ok(!('role' in player || 'word' in player || 'token' in player));
    const future = Date.now() + 4100;
    t.mock.method(Date, 'now', () => future);
    assert.deepEqual((await inputs()).events, []);
    await api('admin/reset', {}, g.host);
    assert.notEqual((await api(state)).gameId, gameId);
    assert.deepEqual((await api('mini/inputs')).players, []);
  });

  test(ns + ' handles a burst of concurrent phone actions and overlapping HTTP retries', async () => {
    delete process.env.ABLY_API_KEY;
    const count = ns === 'wwyf' ? 20 : 30;
    const g = await group('burst-' + ns);
    await g.select(game);
    const { characters, host } = await g.call('platform/roster');
    const ids = characters.map(c => c.id).filter(id => id !== host).slice(0, count);
    while (ids.length < count) {
      const { id } = await g.call('platform/admin/character-add', { name: '暖場 ' + ids.length }, g.host);
      ids.push(id);
    }
    const phones = await Promise.all(ids.map(id => g.join(ns, id)));
    const { gameId, players } = await g.call(ns + '/' + state);
    assert.equal(players.length, count);
    const history = [1, 2, 3].map(event);
    await Promise.all(phones.flatMap(headers => [3, 1, 2].map(n =>
      g.call(ns + '/mini/act', { gameId, events: history.slice(0, n) }, headers))));
    const result = await g.call(ns + '/mini/inputs');
    assert.deepEqual(new Set(result.players.map(p => p.id)), new Set(phones.map(h => h['X-Player-Id'])));
    for (const p of result.players) assert.deepEqual(p.events.map(e => e.q), [1, 2, 3]);
  });

  async function checkHandover(t, g, api, phone) {
    const { gameId, battle } = await api(state);
    const me = async () => (await api('me', undefined, phone)).rt;
    const claim = device => api('admin/battle-sync',
      { gameId, epoch: battle.epoch, version: battle.version, device, seq: 1 }, g.host);
    const report = (device, data, headers = g.host) => api('rt-status', { gameId, device, ...data }, headers);
    const a = 'first-tv-host-device', b = 'other-tv-host-device';
    const owner = await claim(a);
    assert.ok(owner.primary);
    assert.ok(!(await claim(b)).primary);
    assert.ok((await report(a, { state: 'ably' })).ok);
    for (const [device, headers] of [[null, {}], [a, {}], [b, g.host], [owner.battle.leader, g.host]]) {
      assert.equal((await report(device, { state: 'poll' }, headers)).ok, false);
    }
    assert.ok((await me()).active);
    assert.ok((await api('rt-ready')).active);
    const local = (await api('admin/local', { on: true }, g.host)).rt.localRoom;
    assert.ok((await report(a, { state: 'ably', local })).ok);
    assert.equal((await me()).local, local);
    assert.ok(!JSON.stringify(await me()).includes(a));
    const afterLease = Date.now() + 7000;
    t.mock.method(Date, 'now', () => afterLease);
    assert.equal((await me()).local, undefined);
    assert.ok((await claim(b)).primary);
    assert.ok(!(await api('rt-ready')).active);
    assert.equal((await api('admin/warmup', undefined, g.host)).report, null);
    assert.ok(!(await report(a, { state: 'ably', local })).ok);
    assert.ok((await report(b, { state: 'ably', local })).ok);
    assert.equal((await me()).local, local);
  }

  test(ns + ' refreshes only the current authenticated warm-up room and invalidates old signaling', async t => {
    process.env.ABLY_API_KEY = key;
    const g = await group('refresh-' + ns);
    await g.select(game);
    const phone = await g.join(ns);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const before = await api('admin/local', { on: true }, g.host);
    const current = { gameId: before.gameId, room: before.rt.localRoom };
    const refresh = (body, headers, status) => api('admin/local-refresh', body, headers, status);
    await refresh(current, phone, 401);
    await refresh({ ...current, room: 'stale' }, g.host, 409);
    await refresh({ ...current, gameId: 'different' }, g.host, 409);
    await api('rt-status', { gameId: current.gameId, state: 'ably', local: current.room }, g.host);
    const next = await refresh(current, g.host);
    assert.ok(next.rt.localRoom && next.rt.localRoom !== current.room);
    assert.equal(next.rt.active, true);
    assert.equal(next.rt.localReady, false);
    assert.equal(next.gameId, current.gameId);
    assert.equal((await api(state)).local, next.rt.localRoom);
    assert.equal((await api('me', undefined, phone)).rt.local, undefined);
    await refresh(current, g.host, 409);
    await api('local-token?game=' + current.gameId + '&room=' + current.room, undefined, phone, 409);
    await api('rt-status', { gameId: current.gameId, state: 'ably', local: next.rt.localRoom }, g.host);
    assert.equal((await api('me', undefined, phone)).rt.local, next.rt.localRoom);
    await api('admin/local', { on: false }, g.host);
    await refresh({ ...current, room: next.rt.localRoom }, g.host, 409);
    await t.test('only the elected TV can advertise a transport while its lease is active',
      sub => checkHandover(sub, g, api, phone));
  });

  test(ns + ' private LAN signaling is opt-in, player-bound and separate from a public TV', async () => {
    process.env.ABLY_API_KEY = key;
    const g = await group('local-' + ns);
    await g.select(game);
    const phone = await g.join(ns), other = await g.join(ns, g.second);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const toggle = on => api('admin/local', { on }, g.host);
    const status = () => api('admin/warmup', undefined, g.host);
    const me = () => api('me', undefined, phone);
    assert.equal((await status()).rt.local, false);
    assert.equal((await me()).rt.prime, true);
    assert.equal((await api('rt-ready')).active, false);
    await api('admin/local', { on: true }, phone, 401);
    await api('admin/local', { on: 1 }, g.host, 400);
    await api('local-token', undefined, phone, 409);
    assert.equal((await toggle(true)).rt.local, true);
    const { gameId, local } = await api(state);
    assert.ok(local);
    const query = '?game=' + gameId + '&room=' + local;
    await api('admin/local-token' + query, undefined, phone, 401);
    await api('local-token' + query + '&as=tv', undefined, {}, 404);
    const tv = await api('admin/local-token' + query, undefined, g.host);
    const a = await api('local-token' + query, undefined, phone);
    const b = await api('local-token' + query, undefined, other);
    assert.notEqual(a.receive, b.receive);
    assert.equal(a.send, tv.receive);
    assert.equal(a.receive, tv.send + phone['X-Player-Id']);
    assert.equal(a.tokenRequest.clientId, phone['X-Player-Id']);
    assert.deepEqual(JSON.parse(a.tokenRequest.capability), { [a.receive]: ['subscribe'], [a.send]: ['publish'] });
    assert.deepEqual(JSON.parse(tv.tokenRequest.capability), { [tv.receive]: ['subscribe'], [tv.send + '*']: ['publish'] });
    const metrics = { paths: { rtc: { n: 3, timed: 2, frameN: 2, frame50: 7.4, totalN: 1, total95: 14, sdp: 'private' } },
      players: [{ id: phone['X-Player-Id'], via: 'rtc' }], localPeers: 1, skips: { cooldown: 2, stale: -1 } };
    const report = { state: 'ably', gameId, local, metrics };
    await api('rt-status', report);
    assert.equal((await status()).rt.localReady, false);
    assert.equal((await me()).rt.local, undefined);
    await api('rt-status', report, g.host);
    await api('rt-status', { gameId, state: 'poll' }); // secondary public display
    assert.equal((await api('rt-ready')).active, true);
    const ready = await status();
    assert.equal(ready.rt.localReady, true);
    assert.equal((await me()).rt.local, local);
    assert.equal(ready.report.metrics.localPeers, 1);
    assert.equal(ready.report.metrics.players[0].via, 'rtc');
    assert.equal(ready.report.metrics.paths.rtc.frame50, 7);
    assert.equal(ready.report.metrics.paths.rtc.total95, 14);
    assert.deepEqual(ready.report.metrics.skips, { cooldown: 2, popped: 0, stale: 0, overflow: 0, other: 0 });
    assert.ok(!JSON.stringify(ready.report).includes('private'));
    await api('admin/realtime', { on: false }, g.host);
    assert.equal((await status()).rt.local, true);
    assert.equal((await api(state)).local, undefined);
    await api('local-token' + query, undefined, phone, 409);
    await api('admin/realtime', { on: true }, g.host);
    await toggle(false);
    assert.equal((await me()).rt.local, undefined);
    await toggle(true);
    assert.notEqual((await api(state)).local, local);
    await api('admin/local-token' + query, undefined, g.host, 409);
    await api('admin/reset', {}, g.host);
    assert.equal((await status()).rt.local, true);
    assert.equal((await status()).rt.localReady, false);
    await g.reset();
    assert.equal((await status()).rt.local, true);
    assert.notEqual((await api(state)).local, local);
  });

  test(ns + ' reports TV readiness and restricted diagnostics only for a live waiting room', async t => {
    process.env.ABLY_API_KEY = key;
    const g = await group('status-' + ns);
    await g.select(game);
    const api = (path, ...args) => g.call(ns + '/' + path, ...args);
    const phone = await g.join(ns);
    const id = phone['X-Player-Id'];
    const { gameId, rt } = await api(state);
    assert.equal(rt, true);
    const admin = () => api('admin/warmup', undefined, g.host);
    const me = () => api('me', undefined, phone);
    const link = await api('rt-token', undefined, phone);
    const tv = await api('rt-token?as=tv');
    assert.equal(link.channel, tv.channel);
    assert.equal(link.tokenRequest.clientId, id);
    assert.deepEqual(JSON.parse(link.tokenRequest.capability), { [link.channel]: ['publish'] });
    assert.deepEqual(JSON.parse(tv.tokenRequest.capability), { [tv.channel]: ['subscribe'] });
    assert.equal((await me()).rt.active, false);
    const metrics = { fps: 60.2, players: [{ id, name: 'unsafe', via: 'both', n: 4, p50: 55, p95: 80, queue: null, skipped: -1 }] };
    await api('rt-status', { state: 'ably', gameId, metrics });
    assert.equal((await me()).rt.active, true);
    assert.ok(!JSON.stringify(await api(state)).includes('p50'));
    const status = await admin();
    assert.equal(status.rt.active, true);
    assert.equal(status.report.gameId, gameId);
    assert.deepEqual(status.report.metrics, { fps: 60, players: [{ id, via: 'both', n: 4, p50: 55, p95: 80, queue: null, skipped: 0 }] });
    assert.equal((await api('rt-status', { state: 'poll', gameId: 'old' })).ok, false);
    const future = Date.now() + 26_000;
    t.mock.method(Date, 'now', () => future);
    assert.equal((await admin()).report, null);
    assert.equal((await me()).rt.active, false);
    delete process.env.ABLY_API_KEY;
    await api('rt-status', { state: 'poll', gameId, reason: 'no_key', metrics });
    const fallback = await admin();
    assert.equal(fallback.rt.reason, 'no_key');
    assert.equal(fallback.report.metrics.players.length, 1);
    process.env.ABLY_API_KEY = key;
    await api('admin/howto', { action: 'enter' }, g.host);
    assert.notEqual((await admin()).phase, 'lobby');
    assert.equal((await admin()).report, null);
    await api('rt-token?as=tv', undefined, {}, 409);
    await api('mini/inputs', undefined, {}, 409);
    await api('mini/act', { gameId, events: [event(1)] }, phone, 409);
    await api('admin/howto', { action: 'exit' }, g.host);
    assert.equal((await admin()).phase, 'lobby');
  });
}

test('warm-up channels, preferences and stale input stay isolated across games, groups and activity generations', async () => {
  process.env.ABLY_API_KEY = key;
  const [a, b] = await Promise.all([group('warmup-A'), group('warmup-B')]);
  const channel = async (g, ns) => (await g.call(ns + '/rt-token?as=tv')).channel;
  const original = await channel(a, 'wwyf');
  await Promise.all([a.select('undercover'), b.select('undercover')]);
  const uc = await channel(a, 'undercover');
  assert.equal(new Set([original, uc, await channel(b, 'undercover')]).size, 3);
  await a.call('wwyf/rt-token?as=tv', undefined, {}, 409);
  const phone = await a.join('undercover');
  const { gameId } = await a.call('undercover/state');
  const tap = { gameId, events: [event(1)] };
  await a.call('undercover/mini/act', tap, phone);
  assert.equal((await a.call('undercover/mini/inputs')).players.length, 1);
  assert.deepEqual((await b.call('undercover/mini/inputs')).players, []);
  await a.call('undercover/admin/realtime', { on: false }, b.host, 401);
  await a.call('undercover/admin/realtime', { on: false }, a.host);
  await a.call('undercover/rt-token?as=tv', undefined, {}, 409);
  assert.equal((await b.call('undercover/state')).rt, true);
  await a.call('undercover/admin/reset', {}, a.host);
  assert.equal((await a.call('undercover/admin/warmup', undefined, a.host)).rt.on, false);
  await a.reset();
  assert.equal((await a.call('undercover/admin/warmup', undefined, a.host)).rt.on, false);
  assert.equal((await a.call('undercover/mini/act', tap, { ...phone, 'X-Group-Generation': '1' }, 409)).error, 'generation_changed');
  await a.call('undercover/admin/realtime', { on: true }, a.host);
  assert.notEqual(await channel(a, 'undercover'), uc);
  assert.deepEqual((await a.call('undercover/mini/inputs')).players, []);
  await a.select('who-will-you-follow');
  assert.equal((await a.call('wwyf/admin/warmup', undefined, a.host)).rt.on, true);
  assert.notEqual(await channel(a, 'wwyf'), original);
});

test('a second 20-player TV snapshot reuses ETags and sparse polling never scans the roster', async () => {
  const { withGroup } = await import('../netlify/lib/scope.mjs');
  return withGroup({ id: 'warmup-fixture', code: 'test0001' }, async () => {
    const { createWarmup } = await import('../netlify/lib/warmup.mjs');
    const { getStore } = await import('./memory-store.mjs');
    const backing = getStore({ name: 'warmup-read-count' });
    const reads = [], lists = [];
    const store = {
      list(opts) { lists.push(opts.prefix); return backing.list(opts); },
      get(key, options) { return backing.get(key, options); },
      getWithMetadata(key) { reads.push(key); return backing.getWithMetadata(key); },
    };
    const service = createWarmup({ game: 'who-will-you-follow', inLobby: meta => meta.phase === 'lobby' });
    await backing.setJSON('meta', { gameId: 'group1', phase: 'lobby' });
    for (let i = 0; i < 20; i++) await backing.setJSON('players/' + i, { id: String(i) });
    assert.equal((await service.snapshot(store)).players.length, 20);
    assert.equal(reads.length, 21);
    reads.length = 0;
    assert.equal((await service.snapshot(store)).players.length, 20);
    assert.equal(reads.length, 0);
    lists.length = 0;
    await backing.setJSON('mini/5', { gameId: 'group1', push: 3, t: Date.now() });
    const result = await service.routes['GET mini/inputs'](null, store);
    assert.deepEqual(lists, ['m']);
    assert.deepEqual(reads, ['mini/5']);
    assert.deepEqual(result.players, [{ id: '5', push: 3, dodge: 0, events: [] }]);
    reads.length = 0;
    await service.routes['GET mini/inputs'](null, store);
    assert.deepEqual(reads, [], 'unchanged active HTTP players reuse their ETag');
    await backing.delete('players/5');
    const after = await service.snapshot(store);
    assert.equal(after.players.length, 19);
    assert.ok(!after.players.some(p => p.id === '5'));
  });
});
