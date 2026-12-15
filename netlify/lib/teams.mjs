// Each player uses a platform character. Captain-only play has a separate team credential.
// Team indices belong to the game. Names come from its current configuration.
import { timingSafeEqual } from 'node:crypto';
import { platformStore, platformPlayer, body, cleanNick, fail, listKeys, now, rid, sha, update } from './core.mjs';
import { roster } from './characters.mjs';

const MAX_MEMBERS = 128;
const rosterKey = (night) => `teams/${night.teamEpoch}/${night.active}`;
const stale = () => fail(409, 'stale_team', '隊伍設定已更改，請重新選擇');

// Mode changes and a new night rotate the epoch. Only clean up the previous one.
export async function clearTeams(teamEpoch) {
  if (!teamEpoch) return;
  const s = platformStore();
  const keys = await listKeys(s, 'teams/' + teamEpoch + '/');
  await Promise.all(keys.map((key) => s.delete(key)));
}

// Drop removed slots permanently, so adding teams later cannot revive old captains.
export async function pruneTeams(night, teamCount) {
  if (!night.teamEpoch || !Number.isInteger(teamCount) || teamCount < 0) return;
  await update(platformStore(), rosterKey(night), (r) => {
    const members = r.members.filter((m) => m.teamIndex < teamCount);
    if (members.length !== r.members.length) return { members };
  });
}

function captainFrom(req, members) {
  const id = req.headers.get('x-player-id'), token = req.headers.get('x-player-token');
  if (!id || !token) return null;
  const m = members.find((p) => p.id === id);
  return m && timingSafeEqual(Buffer.from(m.tokenHash), Buffer.from(sha(token))) ? m : null;
}

// Several tables of players can join at the same instant. If the platform's
// optimistic retries collide, spread the next attempts out across phones.
async function editRoster(s, key, change) {
  for (let attempt = 0; ; attempt++) {
    try { return await update(s, key, change, true); }
    catch (e) {
      if (e.code !== 'busy' || attempt >= 2) throw e;
      await new Promise((resolve) => setTimeout(resolve, Math.random() * (attempt + 1) * 200));
    }
  }
}

// Keep the chosen team while the player changes characters in any game.
// Removing a platform player also removes their team entries, even if inactive.
export async function syncTeamCharacter(s, night, id, characterId) {
  if (!night.teamEpoch) return;
  const games = Object.keys(night.modes).filter((game) => night.modes[game] === 'team');
  await Promise.all(games.map((active) => update(s, rosterKey({ ...night, active }), (record) => {
    const member = record.members.find((m) => m.id === id && m.characterId);
    if (!member || member.characterId === characterId) return;
    if (!characterId) return { members: record.members.filter((m) => m !== member) };
    member.characterId = characterId;
    return record;
  })));
}

// The platform router verifies admin privileges before passing admin/* requests.
export async function teamRoute(req, path, { night, teams }) {
  const { joinMode: mode, teamEpoch } = night;
  if (!teamEpoch || !['team', 'captain'].includes(mode) || !Array.isArray(teams) || !teams.length) stale();
  const s = platformStore(), key = rosterKey(night);
  const captain = mode === 'captain';
  const validTeam = (index) => Number.isInteger(index) && index >= 0 && index < teams.length;
  // Legacy nickname-only signups have no character. Ignore them rather than
  // associating them with a platform player based on a display name.
  const membersOf = (record) => (record?.members || []).filter((m) =>
    validTeam(m.teamIndex) && (captain ? m.tokenHash : m.characterId));
  const player = !captain && !path.startsWith('admin/') ? await platformPlayer(req) : null;
  // Resolve names once per roster, including characters hidden after signup.
  // A host rename applies to existing members without rewriting each entry.
  const characters = !captain && (player || path === 'admin/teams')
    ? new Map((await roster(s, true)).characters.map((c) => [c.id, c])) : null;
  const character = player ? characters.get(player.characterId) : null;
  function publicMember({ id, teamIndex, name, characterId }) {
    if (captain) return { id, teamIndex, name };
    return { id, teamIndex, characterId, name: characters.get(characterId)?.name || '角色' };
  }
  function identify(members) {
    if (captain) return captainFrom(req, members);
    return player && members.find((m) => m.id === player.id);
  }

  if (req.method === 'GET' && (path === 'teams' || path === 'admin/teams')) {
    const members = membersOf(await s.get(key, { type: 'json' }));
    const me = identify(members);
    const out = {
      mode, teamEpoch, me: me ? publicMember(me) : null,
      teams: teams.map((name, index) => ({ index, name, count: members.filter((m) => m.teamIndex === index).length })),
    };
    if (path === 'admin/teams') out.members = members.map(publicMember);
    else if (!captain) {
      out.character = character ? { id: character.id, name: character.name, iconId: character.iconId, custom: character.custom, v: character.v || 1 } : null;
      if (player) await s.setJSON('seen/' + player.id, { t: now() });
    }
    return out;
  }

  const join = path === 'team/join', kick = path === 'admin/team-kick';
  if (req.method !== 'POST' || !(join || kick || path === 'team/leave')) fail(404, 'not_found');
  const b = await body(req);
  if (b.teamEpoch !== teamEpoch && (!captain || join || kick || b.teamEpoch !== undefined)) stale();
  if (!captain && !kick && !character) fail(401, 'not_joined', '請先選擇角色');
  if (join && !validTeam(b.teamIndex)) fail(400, 'bad_team', '請選擇現有隊伍');

  const returningCaptain = captain && (req.headers.has('x-player-id') || req.headers.has('x-player-token'));
  let id = player?.id, token;
  if (captain && join) {
    id = returningCaptain ? req.headers.get('x-player-id') : rid();
    token = returningCaptain ? req.headers.get('x-player-token') : rid(24);
  }
  // Moving to another team and releasing the old slot are one ETag-guarded write.
  const record = await editRoster(s, key, (r) => {
    const members = membersOf(r);
    const current = kick ? members.find((m) => m.id === b.id) : identify(members);
    if (kick && !current) fail(404, 'no_player', '找不到此玩家');
    if (!current && (!join || returningCaptain)) fail(401, 'not_joined', '請重新加入隊伍');
    if (!join) return { members: members.filter((m) => m !== current) };

    if (captain && members.some((m) => m.teamIndex === b.teamIndex && m !== current)) {
      fail(409, 'taken', '這隊已有隊長，請選擇其他隊伍');
    }
    const entry = captain
      ? { id, teamIndex: b.teamIndex, tokenHash: sha(token), name: cleanNick(b.name) || '隊長' }
      : { id, teamIndex: b.teamIndex, characterId: player.characterId };
    if (current) {
      if (current.teamIndex === entry.teamIndex && current.name === entry.name &&
          current.characterId === entry.characterId && members.length === r.members.length) return;
      members[members.indexOf(current)] = entry;
    } else {
      if (members.length >= MAX_MEMBERS) fail(409, 'full', '報名人數已滿，請聯絡主持人');
      members.push(entry);
    }
    return { members };
  });
  if (!join) return { ok: true };
  if (!captain) {
    // The character and membership live in separate records. A concurrent
    // kick or character change may finish before our first membership write.
    const latest = await platformPlayer(req);
    if (latest?.characterId !== player.characterId) {
      await syncTeamCharacter(s, night, id, latest?.characterId);
      if (!latest) fail(401, 'not_joined', '請先選擇角色');
      stale();
    }
  }
  const member = publicMember(record.members.find((m) => m.id === id));
  return captain ? { member, token } : { member };
}
