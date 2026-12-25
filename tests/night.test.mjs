import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import catalog from '../shared/themes/registry.json' with { type: 'json' };
import { getStore, installMemoryStore } from './memory-store.mjs';

installMemoryStore();
const { default: handler } = await import('../netlify/functions/api.mjs');
// Existing named groups may still have the smaller preset and a custom roster.
const created = await handler(new Request('https://local.test/api/system/groups', {
  method: 'POST', body: JSON.stringify({ name: 'Night tests', password: '0968' }),
}), { ip: '127.0.0.1' });
const { group, token } = await created.json();
const directory = getStore({ name: 'tl-directory' });
const key = 'groups/' + group.code;
const record = await directory.get(key);
delete record.rosterPreset;
await directory.setJSON(key, record);
const { withGroup, scope } = await import('../netlify/lib/scope.mjs');
const { platformStore } = await import('../netlify/lib/core.mjs');
let generation = 1;
const store = () => withGroup(record, () => { scope().generation = generation; return platformStore(); });
const seed = () => store().setJSON('roster', {
  renamed: { character_02: '成員甲', character_03: '成員乙' },
  taglines: { character_02: '測試簡介', character_03: '另一個簡介' },
});
await seed();
const request = (path, data, headers) => handler(new Request('https://local.test/api/groups/' + group.code + '/' + path, {
  method: data === undefined ? 'GET' : 'POST', body: JSON.stringify(data),
  headers: { 'X-Group-Generation': String(generation), ...headers },
}), { ip: '127.0.0.1' });

async function call(path, data, headers, status = 200) {
  const res = await request(path, data, headers);
  const result = await res.json();
  assert.equal(res.status, status, path + ' returned ' + res.status + ' ' + (result.error || ''));
  if (res.ok && path === 'platform/admin/clear') generation = result.night.generation;
  return result;
}

const host = { 'X-Admin-Token': token };
const auth = session => ({ 'X-Player-Id': (session.member || session.player).id, 'X-Player-Token': session.token });
const select = async options => (await call('platform/admin/night', options, host)).night;
const teams = session => call('platform/teams', undefined, session && auth(session));
const teamCharacter = (teamEpoch, characterId) => ({ game: 'big-tv', joinMode: 'team', teamEpoch, characterId });
const config = names => call('bigtv/admin/config', { teams: names }, host);

afterEach(async () => {
  await seed();
  await call('platform/admin/clear', {}, host);
  await select({ game: 'big-tv', joinMode: 'none', theme: 'meadow@v1' });
  await select({ game: 'who-will-you-follow' });
});

test('migrated character names and taglines survive edits, resets and other groups', async () => {
  const read = async () => (await call('platform/roster')).characters.find(c => c.id === 'character_02');
  const first = await read();
  assert.equal(first.name, '成員甲');
  assert.equal(first.tagline, '測試簡介');
  await call('platform/admin/character-rename', { id: first.id, name: '新名字' }, host);
  await call('platform/admin/clear', {}, host);
  const after = await read();
  assert.equal(after.name, '新名字');
  assert.equal(after.tagline, first.tagline);
  assert.equal(after.iconId, first.iconId);
  const { group: second } = await (await handler(new Request('https://local.test/api/system/groups', {
    method: 'POST', body: JSON.stringify({ name: 'Other', password: '0968' }),
  }), { ip: '127.0.0.1' })).json();
  const fallback = await (await handler(new Request('https://local.test/api/groups/' + second.code + '/platform/roster'))).json();
  assert.ok(fallback.characters.every(c => !c.tagline && c.name !== first.name));
});

test('fresh and legacy nights use the shared meadow theme and compatible entry modes', async () => {
  const { night } = await call('platform/night');
  assert.equal(night.theme, 'meadow@v1');
  assert.equal(night.joinMode, 'individual');
  assert.equal(night.modes['big-tv'], 'none');
  await store().setJSON('night', { generation, active: 'undercover', theme: 'neon@v1', at: 123 });
  const legacy = (await call('platform/night')).night;
  assert.equal(legacy.active, 'undercover');
  assert.equal(legacy.theme, 'meadow@v1');
  assert.equal(legacy.revision, 0);
});

test('theme-only changes notify existing pages and survive game switches', async () => {
  const previous = (await call('platform/night')).night;
  const changed = await select({ theme: 'seaside@v1', expectedRevision: previous.revision });
  assert.equal(previous.scheme, 'light');
  assert.equal(changed.scheme, 'light');
  assert.equal(changed.theme, 'seaside@v1');
  assert.equal(changed.active, previous.active);
  assert.equal(changed.revision, previous.revision + 1);
  const tv = await request('wwyf/mini/state', undefined, { origin: 'https://nathan-yau.github.io' });
  assert.equal(tv.headers.get('X-Night'), previous.active);
  assert.equal(tv.headers.get('X-Night-Revision'), String(changed.revision));
  assert.match(tv.headers.get('Access-Control-Expose-Headers'), /X-Night-Revision/);
  assert.equal((await select({ game: 'undercover' })).theme, 'seaside@v1');
  assert.equal((await select({ game: 'big-tv' })).theme, 'seaside@v1');
  await call('platform/teams', undefined, undefined, 409);
});

test('rejected host changes leave the saved settings intact', async () => {
  const current = (await call('platform/night')).night;
  await call('platform/admin/night', { theme: 'seaside@v1' }, undefined, 401);
  for (const [input, error] of [
    [{ game: 'photo-pick' }, 'bad_game'],
    [{ theme: 'missing@v1' }, 'bad_theme'],
    [{ theme: 'neon@v1' }, 'bad_theme'],
    [{ game: 'undercover', joinMode: 'captain' }, 'bad_mode'],
    [{ game: 'big-tv', joinMode: 'individual' }, 'bad_mode'],
  ]) assert.equal((await call('platform/admin/night', input, host, 400)).error, error);
  const stale = await call('platform/admin/night', { theme: 'seaside@v1', expectedRevision: current.revision - 1 }, host, 409);
  assert.equal(stale.error, 'stale_night');
  assert.deepEqual((await call('platform/night')).night, current);
});

test('Big TV can start without registrations in every mode and skip blocks stale join requests', async () => {
  const previous = await select({ game: 'big-tv', joinMode: 'team' });
  for (const joinMode of ['none', 'team', 'captain']) {
    const n = await select({ joinMode });
    if (joinMode === 'none') {
      await call('platform/team/join', { teamEpoch: previous.teamEpoch, teamIndex: 0 }, undefined, 409);
      await call('platform/join', teamCharacter(previous.teamEpoch, 'character_02'), undefined, 409);
      await call('platform/teams', undefined, undefined, 409);
    } else {
      assert.equal((await call('platform/admin/teams', undefined, host)).members.length, 0);
    }
    assert.equal((await call('platform/admin/players', undefined, host)).players.length, 0);
    await call('bigtv/admin/start', { lead: 0 }, host);
    assert.equal((await call('bigtv/state')).phase, 'play');
    await call('bigtv/admin/reset', {}, host);
    assert.equal((await call('platform/night')).night.joinMode, n.joinMode);
  }
});

test('each team member must choose an available shared character before joining', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  await config(['Red', 'Blue']);
  const pick = teamCharacter(teamEpoch, 'character_02');
  const join = { teamEpoch, teamIndex: 0 };
  for (const invalid of [
    { characterId: pick.characterId }, { ...pick, game: 'undercover' },
    { ...pick, joinMode: 'individual' }, { ...pick, teamEpoch: 'old' },
  ]) assert.equal((await call('platform/join', invalid, undefined, 409)).error, 'night_changed');
  await call('platform/join', { ...pick, characterId: 'character_01' }, undefined, 400);
  assert.equal((await call('platform/team/join', { ...join, name: '成員甲' }, undefined, 401)).error, 'not_joined');
  const firstPlayer = await call('platform/join', pick);
  assert.equal((await call('platform/join', pick, undefined, 409)).error, 'taken');
  const before = await teams(firstPlayer);
  assert.equal(before.character.id, pick.characterId);
  assert.equal(before.character.name, '成員甲');
  assert.equal(before.me, null);
  assert.equal(before.teams[0].count, 0);
  await call('platform/team/join', { ...join, teamIndex: 2 }, auth(firstPlayer), 400);
  await call('platform/team/join', join, auth({ ...firstPlayer, token: 'invalid' }), 401);
  assert.equal((await teams({ ...firstPlayer, token: 'invalid' })).character, null);
  for (const joinMode of ['none', 'captain']) {
    const next = await select({ joinMode });
    await call('platform/join', teamCharacter(next.teamEpoch, 'character_03'), undefined, 409);
  }
});

test('team membership uses the shared identity, counts each player once and keeps names private', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  await config(['Red', 'Blue']);
  const firstPlayer = await call('platform/join', teamCharacter(teamEpoch, 'character_02'));
  const secondPlayer = await call('platform/join', teamCharacter(teamEpoch, 'character_03'));
  const join = { teamEpoch, teamIndex: 0 };
  const first = await call('platform/team/join', { ...join, characterId: 'character_03', name: 'Wrong' }, auth(firstPlayer));
  assert.deepEqual(first.member, { id: firstPlayer.player.id, teamIndex: 0, name: '成員甲', characterId: 'character_02' });
  assert.ok(!('token' in first));
  assert.deepEqual((await call('platform/team/join', join, auth(firstPlayer))).member, first.member);
  const second = await call('platform/team/join', join, auth(secondPlayer));
  const publicView = await teams();
  assert.equal(publicView.teams[0].count, 2);
  assert.equal(publicView.me, null);
  assert.equal(publicView.character, null);
  assert.ok(!('members' in publicView));
  assert.equal((await call('platform/lobby')).joined, 2);
  await call('platform/admin/teams', undefined, undefined, 401);
  await call('platform/admin/team-kick', { teamEpoch, id: secondPlayer.player.id }, auth(firstPlayer), 401);
  const roster = await call('platform/admin/teams', undefined, host);
  assert.deepEqual(roster.members, [first.member, second.member]);
  const moved = await call('platform/team/join', { ...join, teamIndex: 1 }, auth(firstPlayer));
  assert.deepEqual(moved.member, { ...first.member, teamIndex: 1 });
  assert.deepEqual((await teams(firstPlayer)).me, moved.member);
  assert.deepEqual((await teams()).teams.map(t => t.count), [1, 1]);
  await call('platform/team/leave', { teamEpoch }, auth(firstPlayer));
  assert.equal((await teams(firstPlayer)).me, null);
  await call('platform/admin/team-kick', { teamEpoch, id: secondPlayer.player.id }, host);
  assert.equal((await teams(secondPlayer)).me, null);
  assert.deepEqual((await teams()).teams.map(t => t.count), [0, 0]);
  for (const player of [firstPlayer, secondPlayer]) {
    assert.equal((await teams(player)).character.id, player.player.characterId);
    assert.equal((await call('platform/team/join', join, auth(player))).member.id, player.player.id);
  }
});

test('teams use current character names and artwork, including host-added characters', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  const { id, roster } = await call('platform/admin/character-add', { name: '小兔' }, host);
  const iconId = roster.find(c => c.id === id).iconId;
  const session = await call('platform/join', teamCharacter(teamEpoch, id));
  assert.deepEqual((await teams(session)).character, { id, name: '小兔', iconId, custom: true, v: 1 });
  const { member } = await call('platform/team/join', { teamEpoch, teamIndex: 0 }, auth(session));
  assert.equal(member.name, '小兔');
  await call('platform/admin/character-rename', { id, name: '小白兔' }, host);
  assert.equal((await teams(session)).me.name, '小白兔');
  assert.equal((await call('platform/admin/teams', undefined, host)).members[0].name, '小白兔');
  await call('platform/admin/character-remove', { id }, host);
  assert.equal((await teams(session)).character.name, '小白兔');
});

test('returning players keep a team through character changes until removed from the platform', async () => {
  const session = await call('platform/join', { characterId: 'character_02', nickname: 'Custom nickname' });
  const headers = auth(session);
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  const join = { teamEpoch, teamIndex: 0 };
  const { member } = await call('platform/team/join', join, headers);
  assert.equal(member.name, '成員甲');
  await call('platform/join', teamCharacter(teamEpoch, 'character_03'), headers);
  assert.deepEqual((await teams(session)).me, { ...member, name: '成員乙', characterId: 'character_03' });
  await select({ game: 'undercover' });
  await call('platform/join', { characterId: 'character_04' }, headers);
  await select({ game: 'big-tv' });
  assert.deepEqual((await teams(session)).me, { ...member, name: '企鵝', characterId: 'character_04' });
  await select({ game: 'undercover' });
  await call('platform/admin/kick', { playerId: session.player.id }, host);
  await select({ game: 'big-tv' });
  assert.equal((await teams(session)).character, null);
  assert.equal((await teams()).teams[0].count, 0);
  await call('platform/team/join', join, headers, 401);
  const replacement = await call('platform/join', teamCharacter(teamEpoch, 'character_04'));
  assert.equal((await teams(replacement)).me, null);
});

test('legacy nickname-only registrations never claim the character with that name', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  await config(['Red', 'Blue']);
  const key = 'teams/' + teamEpoch + '/big-tv';
  await store().setJSON(key, {
    members: [{ id: 'old-id', tokenHash: 'legacy', name: '成員甲', teamIndex: 0 }],
  });
  assert.equal((await teams()).teams[0].count, 0);
  const firstPlayer = await call('platform/join', teamCharacter(teamEpoch, 'character_02'));
  assert.equal((await teams(firstPlayer)).me, null);
  const { member } = await call('platform/team/join', { teamEpoch, teamIndex: 1 }, auth(firstPlayer));
  const admin = await call('platform/admin/teams', undefined, host);
  assert.deepEqual(admin.members, [member]);
  assert.deepEqual(admin.teams.map(t => t.count), [0, 1]);
});

test('every registered theme can be selected without resetting the captain or team', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'captain' });
  await config(['Red', 'Blue']);
  const captain = await call('platform/team/join', { teamEpoch, teamIndex: 1 });
  for (const [name, entry] of Object.entries(catalog.themes)) {
    for (const version of entry.versions) {
      const theme = name + '@' + version;
      await select({ theme });
      const { night } = await call('platform/night');
      assert.equal(night.theme, theme);
      assert.equal(night.scheme, entry.scheme);
      assert.equal(night.teamEpoch, teamEpoch);
      assert.equal(night.joinMode, 'captain');
      assert.deepEqual((await teams(captain)).me, captain.member);
    }
  }
});

test('captain claims are atomic and a losing switch keeps the original team', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'captain' });
  await config(['Red', 'Blue']);
  const claim = { teamEpoch, teamIndex: 0 };
  const race = await Promise.all(Array.from({ length: 8 }, () => request('platform/team/join', claim)));
  assert.equal(race.filter(r => r.ok).length, 1);
  for (const r of race.filter(r => !r.ok)) {
    assert.equal(r.status, 409);
    assert.equal((await r.json()).error, 'taken');
  }
  const other = await call('platform/team/join', { teamEpoch, teamIndex: 1 });
  await call('platform/team/join', claim, auth(other), 409);
  assert.equal((await teams(other)).me.teamIndex, 1);
  await config(['Red', 'Azure']);
  assert.equal((await teams(other)).teams[1].name, 'Azure');
  assert.deepEqual((await teams(other)).me, other.member);
  assert.equal((await call('platform/lobby')).joined, 0);
  await call('platform/admin/clear', {}, host);
  assert.equal((await teams(other)).me, null);
});

test('removing and re-adding a team does not revive its previous captain', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'captain' });
  await config(['A', 'B', 'C']);
  const claim = { teamEpoch, teamIndex: 2 };
  const former = await call('platform/team/join', claim);
  await config(['A', 'B']);
  await config(['A', 'B', 'C']);
  assert.equal((await teams(former)).me, null);
  await call('platform/team/join', claim);
});

test('switching entry mode retires the team but preserves the character until the night resets', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  const input = { teamEpoch, teamIndex: 0 };
  const pick = teamCharacter(teamEpoch, 'character_02');
  const firstPlayer = await call('platform/join', pick);
  const { member } = await call('platform/team/join', input, auth(firstPlayer));
  assert.equal((await select({ theme: 'seaside@v1' })).teamEpoch, teamEpoch);
  assert.deepEqual((await teams(firstPlayer)).me, member);
  await select({ game: 'undercover' });
  await call('platform/team/join', input, auth(firstPlayer), 409);
  await call('undercover/join', { characterId: pick.characterId }, auth(firstPlayer));
  assert.equal((await select({ game: 'big-tv' })).joinMode, 'team');
  assert.deepEqual((await teams(firstPlayer)).me, member);
  const next = await select({ joinMode: 'captain' });
  assert.notEqual(next.teamEpoch, teamEpoch);
  assert.equal((await teams(firstPlayer)).me, null);
  assert.equal((await call('platform/team/join', input, undefined, 409)).error, 'stale_team');
  const captain = await call('platform/team/join', { ...input, teamEpoch: next.teamEpoch });
  const again = await select({ joinMode: 'team' });
  assert.equal((await teams(firstPlayer)).character.id, pick.characterId);
  assert.equal((await teams(firstPlayer)).me, null);
  await call('platform/join', pick, auth(firstPlayer), 409);
  await call('platform/team/join', input, auth(firstPlayer), 409);
  await call('platform/team/join', { ...input, teamEpoch: again.teamEpoch }, auth(captain), 401);
  await call('platform/team/join', { ...input, teamEpoch: again.teamEpoch }, auth(firstPlayer));
  const reset = await call('platform/admin/clear', {}, host);
  assert.notEqual(reset.night.teamEpoch, again.teamEpoch);
  assert.equal((await teams(firstPlayer)).character, null);
  assert.equal((await teams()).teams[0].count, 0);
});

test('a shared character survives re-entry and game switches, then a kick frees every game', async () => {
  const input = { characterId: 'character_02' };
  await call('platform/join', { characterId: 'character_01' }, undefined, 400);
  const player = await call('platform/join', input);
  const headers = auth(player);
  await call('platform/join', input, undefined, 409);
  await call('wwyf/join', input, headers);
  await select({ game: 'big-tv', joinMode: 'team' });
  assert.equal((await call('platform/me', undefined, headers)).player.id, player.player.id);
  await select({ game: 'undercover' });
  await call('undercover/join', input, headers);
  const again = await call('platform/join', input, headers);
  assert.equal(again.rejoined, true);
  assert.equal(again.player.id, player.player.id);
  await select({ game: 'who-will-you-follow' });
  assert.equal((await call('wwyf/join', input, headers)).player.id, player.player.id);
  await call('platform/admin/kick', { playerId: player.player.id }, host);
  for (const scope of ['platform', 'wwyf', 'undercover']) await call(scope + '/me', undefined, headers, 404);
  const replacement = await call('platform/join', input);
  await call('wwyf/join', input, auth(replacement));
  await select({ game: 'undercover' });
  await call('undercover/join', input, auth(replacement));
});

test('direct WWYF joins use the shared account and keep private game progress through a theme change', async () => {
  const input = { characterId: 'character_03' };
  const session = await call('wwyf/join', input);
  const headers = auth(session);
  assert.equal((await call('platform/me', undefined, headers)).player.id, session.player.id);
  await call('wwyf/admin/role', { playerId: session.player.id, role: '真正領袖' }, host);
  await call('wwyf/admin/reveal-stage', { on: true }, host);
  await call('wwyf/reveal-ack', {}, headers);
  const before = await call('wwyf/me', undefined, headers);
  await select({ theme: 'seaside@v1' });
  await call('wwyf/join', input, headers);
  const after = await call('wwyf/me', undefined, headers);
  assert.equal(after.gameId, before.gameId);
  assert.equal(after.role, '真正領袖');
  assert.equal(after.seen, true);
  assert.ok(!('role' in (await call('wwyf/mini/state')).players[0]));
  await call('wwyf/admin/kick', { playerId: session.player.id }, host);
  await call('platform/me', undefined, headers, 404);
});

test('a character change updates existing game rosters before another player takes the old character', async () => {
  const old = { characterId: 'character_02' }, next = { characterId: 'character_03' };
  const first = auth(await call('platform/join', old));
  await call('wwyf/join', old, first);
  await select({ game: 'undercover' });
  await call('platform/join', next, first);
  assert.equal((await call('undercover/state')).joined, 0);
  await call('undercover/join', next, first);
  await call('platform/join', { ...next, nickname: 'New name' }, first);
  assert.equal((await call('undercover/state')).players[0].nickname, 'New name');
  const second = auth(await call('platform/join', old));
  await select({ game: 'who-will-you-follow' });
  // The original phone is offline and never rejoins this game.
  await call('wwyf/join', old, second);
  const { players } = await call('wwyf/mini/state');
  assert.deepEqual(players.map(p => p.characterId).sort(), [old.characterId, next.characterId]);
  assert.equal(players.find(p => p.characterId === next.characterId).nickname, 'New name');
});

test('waiting-game actions follow the active game and a theme change keeps an undercover deal', async () => {
  const input = { characterId: 'character_02' };
  const phone = auth(await call('platform/join', input));
  await call('wwyf/join', input, phone);
  const tap = { push: 1, seq: 1 };
  await call('wwyf/mini/act', tap, phone);
  await select({ game: 'undercover' });
  assert.equal((await call('wwyf/mini/act', tap, phone, 409)).night.active, 'undercover');
  await call('undercover/join', input, phone);
  await call('undercover/mini/act', tap, phone);
  for (const characterId of ['character_03', 'character_04']) {
    const session = await call('platform/join', { characterId });
    await call('undercover/join', { characterId }, auth(session));
  }
  await call('undercover/admin/deal', {}, host);
  const deal = await call('undercover/me', undefined, phone);
  assert.ok(deal.word);
  assert.ok(!('role' in deal));
  await select({ theme: 'seaside@v1' });
  await select({ game: 'big-tv', joinMode: 'captain' });
  await select({ game: 'undercover' });
  await call('undercover/join', input, phone);
  assert.deepEqual(await call('undercover/me', undefined, phone), deal);
  const publicState = await call('undercover/state');
  assert.ok(!publicState.players.some(p => 'word' in p || 'role' in p));
});

const rosterStore = store();
const readRoster = () => call('platform/admin/roster', undefined, host);
const editCharacter = (action, data, status = 200) => call('platform/admin/character-' + action, data, host, status);
const iconMap = chars => Object.fromEntries(chars.map(c => [c.id, c.iconId]));

test('icon styles and assignments are host-only and no character endpoint accepts an uploaded image', async () => {
  const start = await readRoster();
  assert.equal(start.iconStyle, 'auto');
  assert.equal(start.iconRevision, 0);
  for (const c of start.characters) assert.equal(c.iconId, c.id.slice('character_'.length));
  assert.ok(!start.characters.some(c => c.iconId === '14'));
  for (const action of ['add', 'style', 'icon']) await call('platform/admin/character-' + action, {}, undefined, 401);
  const upload = { name: '小兔', image: 'data:image/webp;base64,AAAA' };
  assert.equal((await editCharacter('add', upload, 400)).error, 'uploads_disabled');
  await editCharacter('image', upload, 404);
  await editCharacter('style', { iconStyle: 'invalid', expectedRevision: 0 }, 400);
  await editCharacter('icon', { id: start.host, iconId: '../other', expectedRevision: 0 }, 400);
  await editCharacter('icon', { id: 'absent', iconId: '14', expectedRevision: 0 }, 404);
  assert.deepEqual(await readRoster(), start);
  for await (const page of rosterStore.list({ prefix: 'charimg/' })) assert.deepEqual(page.blobs, []);
});

test('simultaneous additions draw distinct unused icons and stay assigned while hidden', async () => {
  const before = await readRoster();
  const adds = await Promise.all(Array.from({ length: 5 }, (_, i) => editCharacter('add', { name: '新角色 ' + i })));
  const after = await readRoster();
  assert.equal(after.iconRevision, adds.length);
  assert.equal(after.characters.length, before.characters.length + adds.length);
  assert.equal(new Set(after.characters.map(c => c.iconId)).size, after.characters.length);
  const { id } = adds[0];
  const icon = iconMap(after.characters)[id];
  assert.match(icon, /^(14|2[1-9]|[345][0-9]|60)$/);
  const hidden = await editCharacter('remove', { id });
  assert.equal(iconMap(hidden.roster)[id], icon);
  assert.ok(!(await call('platform/roster')).characters.some(c => c.id === id));
  assert.equal(iconMap((await call('platform/roster?all=1')).characters)[id], icon);
  const extra = await editCharacter('add', { name: '下一個' });
  assert.notEqual(iconMap(extra.roster)[extra.id], icon);
  const restored = await editCharacter('restore', { id });
  assert.equal(iconMap(restored.roster)[id], icon);
});

test('an icon swap is atomic, protects against stale actions and keeps the player on their team', async () => {
  const { teamEpoch } = await select({ game: 'big-tv', joinMode: 'team' });
  const id = 'character_02';
  const player = await call('platform/join', teamCharacter(teamEpoch, id));
  const { member } = await call('platform/team/join', { teamIndex: 0, teamEpoch }, auth(player));
  const edits = await Promise.all(['01', '03'].map(iconId => request('platform/admin/character-icon',
    { id, iconId, expectedRevision: 0 }, host)));
  assert.deepEqual(edits.map(r => r.status).sort(), [200, 409]);
  assert.equal((await edits.find(r => !r.ok).json()).error, 'stale_roster');
  const changed = await edits.find(r => r.ok).json();
  const icons = iconMap(changed.roster);
  assert.equal(icons['character_' + icons[id]], '02');
  assert.equal((await teams(player)).character.iconId, icons[id]);
  assert.deepEqual((await teams(player)).me, member);
  const free = await editCharacter('icon', { id, iconId: '14', expectedRevision: changed.iconRevision });
  assert.equal(iconMap(free.roster)[id], '14');
  assert.equal(new Set(free.roster.map(c => c.iconId)).size, free.roster.length);
  assert.equal((await editCharacter('style', { iconStyle: 'pixel', expectedRevision: 0 }, 409)).error, 'stale_roster');
  let revision = free.iconRevision;
  for (const iconStyle of ['seaside', 'meadow', 'pixel', 'christmas', 'auto']) {
    const result = await editCharacter('style', { iconStyle, expectedRevision: revision });
    assert.equal(result.iconRevision, ++revision);
    const publicRoster = await call('platform/roster');
    assert.equal(publicRoster.iconStyle, iconStyle);
    assert.deepEqual(iconMap(publicRoster.characters), iconMap(free.roster));
  }
  assert.deepEqual((await teams(player)).me, member);
});

test('legacy slots are deterministic, excess custom profiles are retained and the last slot is assigned once', async () => {
  const added = Array.from({ length: 40 }, (_, i) => ({ id: 'custom_old' + i, name: 'Legacy ' + i, v: 3 }));
  await rosterStore.setJSON('roster', { added, removed: [added[0].id], renamed: { character_01: 'Host' } });
  const original = await readRoster();
  assert.equal(original.characters.length, 59);
  assert.equal(iconMap(original.characters)[added[0].id], '14');
  assert.equal(original.characters.find(c => c.id === original.host).name, 'Host');
  const results = await Promise.all(['A', 'B'].map(name => request('platform/admin/character-add', { name }, host)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await results.find(r => !r.ok).json()).error, 'icons_full');
  const full = await readRoster();
  assert.equal(new Set(full.characters.map(c => c.iconId)).size, 60);
  for (const c of original.characters) assert.equal(iconMap(full.characters)[c.id], c.iconId);

  const legacy = { id: 'custom_extra', name: '舊角色', v: 4 };
  await rosterStore.setJSON('roster', { added: [...added, { id: 'custom_last', name: 'Last' }, legacy] });
  const renamed = await editCharacter('rename', { id: legacy.id, name: '保留角色' });
  assert.equal(renamed.roster.length, 61);
  assert.equal(iconMap(renamed.roster)[legacy.id], null);
  await editCharacter('icon', { id: legacy.id, iconId: '01', expectedRevision: renamed.iconRevision }, 409);
  assert.equal((await call('platform/join', { characterId: legacy.id })).player.characterId, legacy.id);
});
