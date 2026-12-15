import assert from 'node:assert/strict';
import { test } from 'node:test';
import catalog from '../shared/characters/icons/catalog.json' with { type: 'json' };
import { installMemoryStore } from './memory-store.mjs';

installMemoryStore();
process.env.ABLY_API_KEY = 'test.key:test-secret'; // signing is entirely local
const { default: handler } = await import('../netlify/functions/api.mjs');

async function request(path, data, headers = {}, status) {
  const req = new Request('https://local.test/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
  });
  const res = await handler(req, { ip: '127.0.0.1' });
  const isJson = res.headers.get('Content-Type')?.includes('application/json');
  const result = isJson ? await res.json() : res;
  const message = [path, res.status, result.error, result.message].filter(Boolean).join(' ');
  if (status) assert.equal(res.status, status, message);
  else assert.ok(res.ok, message);
  return result;
}

async function createGroup(name) {
  const { group, token } = await request('system/groups', { name, password: 'Testing-' + name + '-42!' });
  const prefix = 'groups/' + group.code + '/';
  let generation = 1;
  const call = (path, data, options = {}) => request(prefix + path, data, {
    ...(path.includes('/admin/') && { 'X-Admin-Token': token }),
    ...(data !== undefined && { 'X-Group-Generation': String(options.generation ?? generation) }),
    ...options.headers,
  }, options.status);
  const reset = async () => {
    await call('platform/admin/clear', {});
    generation++;
  };
  const select = game => call('platform/admin/night', { game });
  const add = async name => (await call('platform/admin/character-add', { name })).id;
  const join = async (game, characterId) => {
    const { player, token } = await call('platform/join', { characterId });
    const headers = { 'X-Player-Id': player.id, 'X-Player-Token': token };
    await call(game + '/join', { characterId }, { headers });
    return { headers, id: player.id };
  };
  return { call, reset, select, add, join, host: { 'X-Admin-Token': token } };
}

test('a host-only group can add 59 players, fill the lobby and retain roster changes across activities', async () => {
  const g = await createGroup('Full roster');
  const warmup = async () => (await g.call('wwyf/admin/warmup')).battle;
  const initial = await warmup();
  assert.equal(initial.capacity, 0);
  assert.equal(initial.joined, 0);
  const ids = [];
  for (let i = 1; i <= 59; i++) ids.push(await g.add('玩家 ' + i));
  const { characters, host, iconRevision } = await g.call('platform/roster');
  assert.equal(host, 'character_01');
  assert.deepEqual(characters.map(c => c.id), [host, ...ids]);
  assert.deepEqual(characters.map(c => c.iconId).sort(), catalog.icons.map(c => c.id).sort());
  assert.equal(characters[0].iconId, '01');
  await g.call('platform/join', { characterId: host }, { status: 400 });
  await Promise.all(ids.map(id => g.join('wwyf', id)));
  const full = await warmup();
  assert.equal(full.joined, 59);
  assert.equal(full.capacity, 59);
  assert.deepEqual((await g.call('wwyf/mini/state')).players.map(p => p.characterId).sort(), [...ids].sort());
  const id = ids[0];
  const [firstIcon, lastIcon] = [characters[1].iconId, characters.at(-1).iconId];
  await g.call('platform/admin/character-icon', { id, iconId: lastIcon, expectedRevision: iconRevision });
  await g.call('platform/admin/character-rename', { id, name: '第一位' });
  await g.call('platform/admin/character-remove', { id });
  const rejected = await g.call('platform/admin/character-add', { name: '額外名額' }, { status: 409 });
  assert.equal(rejected.error, 'icons_full');
  await g.reset();
  const empty = await warmup();
  assert.equal(empty.joined, 0);
  assert.equal(empty.capacity, 58);
  await g.call('platform/join', { characterId: id }, { status: 400 });
  await g.call('platform/admin/character-restore', { id });
  const restored = (await g.call('platform/roster')).characters;
  assert.equal(restored[0].name, '主持人');
  assert.equal(restored[1].name, '第一位');
  assert.equal(restored[1].iconId, lastIcon);
  assert.equal(restored.at(-1).iconId, firstIcon);
  assert.equal((await warmup()).capacity, 59);
  await g.join('wwyf', id);
});

test('WWYF simultaneous TVs, phones, role counts, clues and realtime capabilities stay with the group', async () => {
  const groups = await Promise.all([createGroup('WW-one'), createGroup('WW-two')]);
  const [a, b] = groups;
  const phones = await Promise.all(groups.map(async (g, i) => {
    await g.select('who-will-you-follow');
    await g.call('wwyf/admin/config', { roles: { '真正領袖': 1, '假領袖': i } });
    await g.call('wwyf/admin/content', { r2: { mystery: 'clue-' + i } });
    const phone = await g.join('wwyf', await g.add('玩家'));
    await g.call('wwyf/mini/act', { push: i + 1, seq: 1 }, phone);
    return phone;
  }));
  assert.notEqual(phones[0].id, phones[1].id);
  await b.call('wwyf/me', undefined, { headers: phones[0].headers, status: 404 });
  for (const game of ['wwyf', 'undercover', 'bigtv']) {
    await b.call(game + '/admin/state', undefined, { headers: a.host, status: 401 });
  }
  const channels = await Promise.all(groups.map(async (g, i) => {
    const state = await g.call('wwyf/mini/state');
    assert.deepEqual(state.players.map(p => [p.id, p.push]), [[phones[i].id, i + 1]]);
    const tv = await g.call('wwyf/rt-token?as=tv');
    const player = await g.call('wwyf/rt-token', undefined, phones[i]);
    assert.equal(tv.channel, player.channel);
    assert.equal(player.tokenRequest.clientId, phones[i].id);
    assert.deepEqual(JSON.parse(tv.tokenRequest.capability), { [tv.channel]: ['subscribe'] });
    assert.deepEqual(JSON.parse(player.tokenRequest.capability), { [tv.channel]: ['publish'] });
    await g.call('wwyf/admin/reveal-stage', { on: true });
    await g.call('wwyf/admin/screen', { screen: 'r2' });
    return tv.channel;
  }));
  assert.notEqual(channels[0], channels[1]);
  // Interleave repeated polls within the warm-cache TTL.
  await Promise.all(Array.from({ length: 6 }, async (_, n) => {
    const i = n % 2, g = groups[i];
    const [tv, me] = await Promise.all([g.call('wwyf/mini/state'), g.call('wwyf/me', undefined, phones[i])]);
    assert.equal(tv.leaders.length, i + 1);
    assert.equal(me.round.leaders.length, i + 1);
    assert.equal(me.round.mystery, 'clue-' + i);
  }));
  await a.reset();
  assert.equal((await a.call('wwyf/mini/state')).joined, 0);
  assert.equal((await a.call('wwyf/admin/state')).leaderSlots, 1);
  assert.equal((await a.call('wwyf/admin/content')).content.r2.mystery.all, 'clue-0');
  assert.notEqual((await a.call('wwyf/rt-token?as=tv')).channel, channels[0]);
  assert.equal((await b.call('wwyf/me', undefined, phones[1])).round.mystery, 'clue-1');
});

test('Undercover keeps word pairs per group and only clears the selected group’s live deal', async () => {
  const groups = await Promise.all([createGroup('UC-one'), createGroup('UC-two')]);
  const [a, b] = groups;
  const games = await Promise.all(groups.map(async (g, i) => {
    await g.select('undercover');
    await g.call('undercover/admin/config', { civWord: 'civ-' + i, ucWord: 'spy-' + i });
    for (const name of ['小兔', '小狗', '小貓']) await g.join('undercover', await g.add(name));
    await g.call('undercover/admin/deal', {});
    const state = await g.call('undercover/admin/state');
    assert.deepEqual(state.players.map(p => p.word).sort(), ['civ-' + i, 'civ-' + i, 'spy-' + i]);
    assert.equal((await g.call('undercover/state')).phase, 'play');
    return state.meta.gameId;
  }));
  await a.reset();
  const fresh = await a.call('undercover/admin/state');
  assert.notEqual(fresh.meta.gameId, games[0]);
  assert.equal(fresh.meta.phase, 'lobby');
  assert.equal(fresh.players.length, 0);
  assert.equal(fresh.config.civWord, 'civ-0');
  const live = await b.call('undercover/admin/state');
  assert.equal(live.meta.gameId, games[1]);
  assert.equal(live.players.length, 3);
  assert.equal(live.meta.phase, 'play');
});

test('Big TV shares the seed, isolates custom banks and pictures, and resets turns and scores only', async () => {
  const [a, b] = await Promise.all([createGroup('TV-one'), createGroup('TV-two')]);
  await Promise.all([a.select('big-tv'), b.select('big-tv')]);
  const bank = g => g.call('bigtv/admin/questions');
  const state = g => g.call('bigtv/admin/state');
  const seed = await bank(b);
  assert.ok(seed.qs.length > 0);
  assert.deepEqual((await bank(a)).qs, seed.qs);
  const teams = ['Alpha', 'Beta', 'Gamma'];
  await a.call('bigtv/admin/config', { teams, team: 2, seconds: 45 });
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const { q } = await a.call('bigtv/admin/question-add', { text: 'local question', image });
  const photo = 'bigtv/img/' + q.img;
  await b.call(photo, undefined, { status: 404 });
  assert.deepEqual((await bank(b)).qs, seed.qs);
  await b.call('bigtv/admin/db-restore', { confirm: true });
  await a.call('bigtv/admin/adjust', { team: 2, delta: 5 });
  await a.call('bigtv/admin/start', { lead: 0 });
  const playing = await state(a);
  assert.equal(playing.turn.team, 2);
  assert.equal(playing.totals[2], 5);
  assert.ok(playing.usedN > 0);
  assert.equal((await state(b)).phase, 'lobby');
  await a.reset();
  await a.call('bigtv/admin/adjust', { team: 1, delta: 5 }, { generation: 1, status: 409 });
  const fresh = await state(a);
  assert.notEqual(fresh.gameId, playing.gameId);
  assert.equal(fresh.phase, 'lobby');
  assert.equal(fresh.setup.team, 0);
  assert.deepEqual(fresh.totals, [0, 0, 0]);
  assert.equal(fresh.usedN, 0);
  assert.deepEqual(fresh.teams, teams);
  assert.equal(fresh.config.seconds, 45);
  assert.ok((await bank(a)).qs.some(item => item.id === q.id && item.img === q.img));
  const pic = await a.call(photo);
  assert.equal(Buffer.from(await pic.arrayBuffer()).toString('base64'), image.split(',')[1]);
  assert.match(pic.headers.get('Cache-Control'), /no-store/);
  await a.call('bigtv/admin/skip-turn', {});
  assert.equal((await state(a)).config.team, 1);
  await a.call('bigtv/admin/start', { lead: 0 });
  await a.call('bigtv/admin/end', {});
  await a.call('bigtv/admin/next', {});
  assert.equal((await state(a)).config.team, 2);
  await a.call('bigtv/admin/reset', {});
  assert.equal((await state(a)).config.team, 0);
});
