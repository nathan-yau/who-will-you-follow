import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installMemoryStore, getStore } from './memory-store.mjs';

installMemoryStore();
const { default: api } = await import('../netlify/functions/api.mjs');
const password = 'local-test-password';
const admin = token => ({ 'X-Admin-Token': token });
async function request(path, data, headers = {}, status = 200, ip = '::1') {
  const response = await api(new Request('https://local.test/api/' + path, {
    method: data === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(data),
  }), { ip });
  const reply = await response.json();
  assert.equal(response.status, status, path + ' ' + (reply.error || ''));
  return reply;
}
async function create(name, groupPassword = password) {
  const result = await request('system/groups', { name, password: groupPassword, role: 'system', code: 'default' });
  const code = result.group.code;
  const call = (path, body, headers = {}, status = 200, generation = 1) =>
    request('groups/' + code + '/' + path, body, { 'X-Group-Generation': String(generation), ...headers }, status);
  return { ...result, code, call, host: admin(result.token) };
}
// Older named groups have no preset stamp, even if the host never edited the roster.
async function existingGroup(name) {
  const g = await create(name);
  const store = getStore({ name: 'tl-directory' }), key = 'groups/' + g.code;
  const record = await store.get(key);
  delete record.rosterPreset;
  await store.setJSON(key, record);
  return g;
}
const master = admin((await request('system/login', { password: process.env.SYSTEM_ADMIN_PASSWORD })).token);
// Simulate an unexpired session signed before retirement, without logging into the old group.
const { issueAdminToken } = await import('../netlify/lib/core.mjs');
const retired = admin(issueAdminToken({ id: 'default', authVersion: 0 }).token);

test('retired paths never dispatch or expose the former group, even with an active system session', async () => {
  const store = getStore({ name: 'wwyf-platform' });
  const old = { renamed: { character_02: 'Old fixture' } };
  await store.setJSON('roster', old);
  for (const prefix of ['', 'groups/default/']) {
    for (const path of ['platform/night', 'platform/roster?all=1', 'wwyf/mini/state', 'undercover/state',
      'bigtv/admin/state', 'platform/char-img/custom_abc/stale1.webp', 'platform/admin/players']) {
      const response = await request(prefix + path, undefined, master, 410);
      assert.equal(response.error, 'group_retired');
      assert.equal(response.characters, undefined);
    }
    await request(prefix + 'platform/admin/login', { password }, {}, 410);
    await request(prefix + 'platform/admin/character-rename', { id: 'character_02', name: 'Bad' }, master, 410);
    await request(prefix + 'platform/admin/clear', {}, retired, 410);
  }
  await request('admin/login', { password }, {}, 410);
  await request('join', { characterId: 'character_02' }, {}, 410);
  for (const method of ['GET', 'HEAD']) {
    const res = await api(new Request('https://local.test/shared/characters/custom_abc/stale1.webp', { method }));
    assert.equal(res.status, 410);
  }
  assert.deepEqual(await store.get('roster'), old);
  await request('system/update', { code: 'default', disabled: false }, master, 404);
  assert.deepEqual(await request('system/groups', undefined, master), { groups: [] });
  assert.deepEqual(await request('system/joinable'), { groups: [] });
});

test('public creation validates inputs, assigns unique codes, and keeps credential material private', async () => {
  for (const data of [{ name: '', password }, { name: 'a'.repeat(33), password }, { name: 'Test', password: ' pass    ' }])
    await request('system/groups', data, {}, 400);
  const [a, b] = await Promise.all([create(' 台灣 '), create('台灣')]);
  assert.match(a.code, /^[a-z0-9]{8}$/);
  assert.notEqual(a.code, b.code);
  const { characters, host } = await a.call('platform/roster');
  assert.equal(host, 'character_01');
  assert.deepEqual(characters.map(c => [c.id, c.iconId, c.name]), [[host, '01', '主持人']]);
  assert.deepEqual((await a.call('platform/admin/roster', undefined, a.host)).characters.map(c => c.id), [host]);
  await a.call('platform/join', { characterId: host }, {}, 400);
  await a.call('platform/join', { characterId: 'character_02' }, {}, 400);
  await a.call('platform/admin/character-remove', { id: host }, a.host, 400);
  await a.call('platform/admin/character-add', { name: '未授權' }, b.host, 401);
  assert.equal((await a.call('platform/lobby')).joined, 0);
  assert.equal((await a.call('wwyf/admin/warmup', undefined, a.host)).battle.capacity, 0);
  assert.equal(a.group.name, '台灣');
  const store = getStore({ name: 'tl-directory' });
  const records = await Promise.all([a, b].map(g => store.get('groups/' + g.code)));
  assert.notEqual(records[0].credential.digest, records[1].credential.digest);
  assert.ok(!JSON.stringify(records).includes(password));
  const { groups } = await request('system/groups', undefined, master);
  assert.ok(groups.every(group => !group.legacy && group.code !== 'default'));
  assert.ok(groups.some(group => group.code === a.code));
  const published = JSON.stringify([a.group, groups, await a.call('platform/night')]);
  assert.doesNotMatch(published, /password|credential|authVersion|digest|salt/i);
  for (const record of records) assert.ok(!published.includes(record.id));
  await request('system/groups', undefined, {}, 401);
  await request('system/groups', undefined, a.host, 401);
  await request('system/update', { code: b.code, disabled: true }, a.host, 401);
  await request('system/groups', undefined, retired, 401);
  await a.call('system/groups', undefined, master, 404);
  await request('groups/nope/platform/night', undefined, {}, 404);
  await request('groups/zzzzzzzz/platform/night', undefined, {}, 404);
  await request('groups//' + 'platform/night', undefined, {}, 404);
});

test('the public picker lists only enabled named groups, including duplicate names', async () => {
  const make = async () => (await request('system/groups', { name: '同名組', password }, {}, 200, 'picker')).group.code;
  const [a, b] = await Promise.all([make(), make()]);
  const list = async () => {
    const { groups } = await request('system/groups', undefined, master);
    const expected = groups.filter(g => !g.disabled).map(({ code, name }) => ({ code, name }));
    const result = await request('system/joinable');
    const byCode = (x, y) => x.code.localeCompare(y.code);
    result.groups.sort(byCode);
    assert.deepEqual(result, { groups: expected.sort(byCode) });
    return new Map(result.groups.map(g => [g.code, g.name]));
  };
  const all = await list();
  assert.equal(all.has('default'), false);
  assert.equal(all.get(a), '同名組');
  assert.equal(all.get(b), '同名組');
  await request('system/update', { code: a, name: '新名稱' }, master);
  assert.equal((await list()).get(a), '新名稱');
  await request('system/update', { code: a, disabled: true }, master);
  assert.equal((await list()).has(a), false);
  await request('system/update', { code: a, disabled: false }, master);
  assert.equal((await list()).get(a), '新名稱');
  await request('system/joinable', {}, {}, 401);
  await request('system/groups', undefined, {}, 401);
});

test('existing groups keep their 19 original characters, reserved host and custom characters', async () => {
  const g = await existingGroup('舊組');
  const { characters, host } = await g.call('platform/roster');
  assert.equal(host, 'character_01');
  assert.equal(characters.length, 19);
  assert.equal((await g.call('wwyf/admin/warmup', undefined, g.host)).battle.capacity, 18);
  assert.ok(!characters.some(c => c.id === 'character_14'));
  await g.call('platform/join', { characterId: host }, {}, 400);
  const { id } = await g.call('platform/admin/character-add', { name: '老朋友' }, g.host);
  await g.call('platform/admin/character-rename', { id: 'character_02', name: '白白' }, g.host);
  await g.call('platform/admin/character-remove', { id: 'character_03' }, g.host);
  const before = await g.call('platform/roster');
  assert.equal(before.characters.find(c => c.id === id).name, '老朋友');
  assert.equal(before.characters[1].name, '白白');
  assert.ok(!before.characters.some(c => c.id === 'character_03'));
  await g.call('platform/admin/clear', {}, g.host);
  assert.deepEqual(await g.call('platform/roster'), before);
});

test('only a system session manages all named groups and retired tokens cannot access them', async () => {
  const a = await create('甲組'), b = await create('乙組');
  await b.call('platform/admin/clear', {}, a.host, 401);
  await b.call('platform/admin/players', undefined, retired, 401);
  await request('platform/admin/players', undefined, b.host, 410);
  await request('platform/admin/players', undefined, master, 410);
  await a.call('platform/admin/night', { theme: 'seaside@v1' }, master);
  await b.call('platform/admin/night', { theme: 'pixel@v1' }, master);
  for (const g of [a, b]) for (const game of ['wwyf', 'undercover', 'bigtv'])
    await g.call(game + '/admin/state', undefined, master);
  assert.equal((await a.call('platform/night')).night.theme, 'seaside@v1');
  assert.equal((await b.call('platform/night')).night.theme, 'pixel@v1');
  assert.equal((await request('platform/night', undefined, {}, 410)).night, undefined);
  await request('system/update', { code: a.code, name: '已更名' }, master);
  assert.equal((await a.call('platform/night')).night.group.name, '已更名');
  await a.call('platform/admin/players', undefined, a.host);
  await request('system/update', { code: a.code, disabled: true }, master);
  for (const path of ['platform/night', 'wwyf/mini/state', 'bigtv/admin/state'])
    assert.equal((await a.call(path, undefined, a.host, 403)).error, 'group_disabled');
  await b.call('platform/admin/players', undefined, b.host);
  await request('system/update', { code: a.code, disabled: false }, master);
  await a.call('platform/admin/players', undefined, a.host, 401);
  await a.call('platform/admin/players', undefined, master);
  assert.equal((await a.call('platform/night')).night.theme, 'seaside@v1');
});

test('password changes require the current password, revoke sessions and allow system recovery', async () => {
  const a = await create('會場');
  const login = await a.call('platform/admin/login', { password });
  const data = { password: 'second-password' };
  await a.call('platform/admin/password', data, a.host, 400);
  const changed = await a.call('platform/admin/password', { ...data, currentPassword: password }, a.host);
  for (const previous of [a.host, admin(login.token)]) await a.call('platform/admin/players', undefined, previous, 401);
  await a.call('platform/admin/players', undefined, admin(changed.token));
  await a.call('platform/admin/login', { password }, {}, 401);
  const second = await a.call('platform/admin/login', data);
  await request('system/update', { code: a.code, password: 'recovered-password' }, master);
  await a.call('platform/admin/players', undefined, admin(second.token), 401);
  await a.call('platform/admin/login', { password: 'recovered-password' });
  await a.call('platform/admin/players', undefined, master);
  await request('system/login', { password: 'recovered-password' }, {}, 401);
  await a.call('platform/admin/login', { password: process.env.SYSTEM_ADMIN_PASSWORD }, {}, 401);
});

test('four-digit PINs preserve leading zeros across creation, group change and system reset', async () => {
  const group = await create('PIN 測試', '0017');
  const login = (password, status) => group.call('platform/admin/login', { password }, {}, status);
  const first = await login('0017');
  await Promise.all([
    login('17', 401),
    request('system/login', { password: '0017' }, {}, 401),
    request('system/groups', undefined, admin(first.token), 401),
  ]);
  await group.call('platform/admin/password', { currentPassword: '0017', password: '0000' }, admin(first.token));
  await group.call('platform/admin/players', undefined, group.host, 401);
  const second = await login('0000');
  await request('system/update', { code: group.code, password: '0420' }, master);
  await group.call('platform/admin/players', undefined, admin(second.token), 401);
  const recovered = await login('0420');
  await group.call('platform/admin/password', { currentPassword: '0420', password: 'a'.repeat(64) }, admin(recovered.token));
  await login('a'.repeat(64));
  await request('system/update', { code: group.code, password: 'abcdefgh' }, master);
  await login('abcdefgh');
});

test('short group passwords must be exactly four ASCII digits, supplied as a string', async () => {
  for (const value of ['123', '12345', '1234567', '12a4', '１２３４', ' 1234 ', 1234, 'x'.repeat(65)]) {
    const reply = await request('system/groups', { name: 'PIN 驗證', password: value }, {}, 400, 'pin-test');
    assert.equal(reply.error, 'bad_password');
  }
  const group = await create('PIN 驗證');
  await group.call('platform/admin/password', { currentPassword: password, password: '12a4' }, group.host, 400);
  await request('system/update', { code: group.code, password: '123' }, master, 400);
  await group.call('platform/admin/login', { password });
});

test('simultaneous team registration and activity rollover keep claims, roles, teams and settings separate', async () => {
  const [a, b] = await Promise.all([create('藍'), create('紅')]);
  const join = async (g, theme) => {
    const { night } = await g.call('platform/admin/night', { game: 'big-tv', joinMode: 'team', theme }, g.host);
    const { id: characterId, iconRevision } = await g.call('platform/admin/character-add', { name: '隊員' }, g.host);
    await g.call('platform/admin/character-icon', { id: characterId, iconId: '02', expectedRevision: iconRevision }, g.host);
    const identity = { characterId, game: 'big-tv', joinMode: 'team', teamEpoch: night.teamEpoch };
    await g.call('platform/admin/character-rename', { id: characterId, name: g.group.name }, g.host);
    const p = await g.call('platform/join', identity);
    await g.call('platform/join', identity, {}, 409);
    const auth = { 'X-Player-Id': p.player.id, 'X-Player-Token': p.token };
    await g.call('platform/team/join', { teamIndex: 0, teamEpoch: night.teamEpoch }, auth);
    return auth;
  };
  const [blue, red] = await Promise.all([join(a, 'seaside@v1'), join(b, 'pixel@v1')]);
  await b.call('platform/me', undefined, blue, 404);
  const result = await a.call('platform/admin/clear', {}, a.host);
  assert.equal(result.night.generation, 2);
  assert.equal(result.night.joinMode, 'team');
  assert.equal(result.night.theme, 'seaside@v1');
  await request('groups/' + a.code + '/platform/admin/clear', {}, a.host, 409);
  await a.call('platform/admin/night', { game: 'undercover' }, a.host, 409);
  await a.call('platform/admin/character-add', { name: 'Late' }, a.host, 409);
  await a.call('platform/admin/night', { game: 'undercover' }, a.host, 200, 2);
  await a.call('platform/me', undefined, blue, 404);
  await b.call('platform/me', undefined, red);
  assert.equal((await a.call('platform/lobby')).joined, 0);
  assert.equal((await b.call('platform/lobby')).joined, 1);
  assert.equal((await b.call('platform/admin/teams', undefined, b.host)).members.length, 1);
  assert.equal((await b.call('platform/night')).night.active, 'big-tv');
  for (const group of [a, b]) {
    const roster = (await group.call('platform/roster')).characters;
    assert.equal(roster.length, 2);
    assert.equal(roster[1].name, group.group.name);
    assert.equal(roster[1].iconId, '02');
  }
  assert.equal((await request('platform/roster', undefined, {}, 410)).characters, undefined);
});

test('creation quota is per IP and a missing system password cannot elevate a host or a retired session', async () => {
  const store = getStore({ name: 'tl-directory' });
  const { sha } = await import('../netlify/lib/core.mjs');
  const named = await request('system/groups', { name: '限額測試', password }, {}, 200, 'allowed');
  const host = admin(named.token);
  await store.setJSON('create/' + sha('limited'), { start: Date.now(), count: 20 });
  await request('system/groups', { name: 'max', password }, {}, 429, 'limited');
  const systemPassword = process.env.SYSTEM_ADMIN_PASSWORD;
  try {
    process.env.SYSTEM_ADMIN_PASSWORD = 'changed';
    await request('system/groups', undefined, master, 401);
    delete process.env.SYSTEM_ADMIN_PASSWORD;
    await request('system/login', { password }, {}, 503);
    await request('system/groups', undefined, master, 401);
    await request('system/groups', undefined, host, 401);
    await request('system/groups', undefined, retired, 401);
    await request('platform/admin/players', undefined, retired, 410);
    await request('groups/' + named.group.code + '/platform/admin/players', undefined, host);
  } finally { process.env.SYSTEM_ADMIN_PASSWORD = systemPassword; }
});

test('ten existing groups can claim the same twelve characters and start new activities independently', async () => {
  const groups = [];
  for (let i = 0; i < 10; i++) groups.push(await existingGroup('同樂場 ' + (i + 1)));
  const ids = Array.from({ length: 12 }, (_, i) => 'character_' + String(i + 2).padStart(2, '0'));
  await Promise.all(groups.flatMap((g, i) => ids.map(characterId =>
    g.call('platform/join', { characterId, nickname: '組' + i }))));
  const players = async g => (await g.call('platform/admin/players', undefined, g.host)).players;
  const playersByGroup = await Promise.all(groups.map(players));
  const all = new Set(playersByGroup.flat().map(player => player.id));
  assert.equal(all.size, 120);
  for (const [i, roster] of playersByGroup.entries()) {
    assert.deepEqual(roster.map(p => p.characterId).sort(), ids);
    assert.ok(roster.every(p => p.nickname === '組' + i));
  }
  await Promise.all(groups.map(async (g, i) => {
    if (i % 2) await g.call('platform/admin/clear', {}, g.host);
    else await g.call('platform/admin/night', { game: 'undercover' }, g.host);
  }));
  await Promise.all(groups.map(async (g, i) => {
    const { night, joined } = await g.call('platform/lobby');
    assert.equal(night.generation, i % 2 ? 2 : 1);
    assert.equal(joined, i % 2 ? 0 : 12);
    assert.equal(night.group.name, g.group.name);
    assert.equal(night.active, i % 2 ? 'who-will-you-follow' : 'undercover');
  }));
});
