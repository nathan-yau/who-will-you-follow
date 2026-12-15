// Bind registered backends once. All values returned by game hooks still use
// the requesting group's scope, including calls into an inactive game.
import registry from '../../games/registry.json' with { type: 'json' };
import { GAMES } from './game-modules.mjs';
import { gameById, getNight } from './core.mjs';
import { scope, retireGeneration } from './scope.mjs';
import { pruneTeams } from './teams.mjs';
import * as platform from './platform.mjs';

const games = new Map();
for (const game of registry.games) {
  const backend = GAMES[game.api];
  const required = ['handle', 'clearNight'];
  if (game.joinModes.includes('individual')) required.push('refreshParticipant', 'removeParticipant');
  if (game.joinModes.some(mode => mode === 'team' || mode === 'captain')) required.push('teamNames');
  for (const hook of required) {
    if (typeof backend?.[hook] !== 'function') throw new Error(game.id + ' must implement ' + hook);
  }
  games.set(game.api, { id: game.id, backend });
}

const lifecycle = {
  refreshParticipant: player => Promise.all(Object.values(GAMES).map(g => g.refreshParticipant?.(player))),
  removeParticipant: id => Promise.all(Object.values(GAMES).map(g => g.removeParticipant?.(id))),
  teamNames: id => GAMES[gameById(id).api].teamNames?.(),
};

async function resetGames(context) {
  const { legacy, id, generation } = scope();
  if (legacy) {
    // Old stores have no live-generation prefix. Use each game's original reset.
    for (const game of Object.values(GAMES)) await game.clearNight();
    return;
  }
  // The platform has already atomically advanced this group's generation.
  const cleanup = retireGeneration(id, generation).catch(() => console.warn('Old activity cleanup incomplete'));
  if (context?.waitUntil) context.waitUntil(cleanup);
  else await cleanup;
}

export function resolveRoute(full, legacy) {
  const i = full.indexOf('/');
  const ns = i < 0 ? full : full.slice(0, i);
  const path = i < 0 ? '' : full.slice(i + 1);
  if (ns === 'platform') return { path };
  const game = games.get(ns);
  if (game) return { game, path };
  // The original pre-platform game also accepts /api/join, /api/admin/… etc.
  // An explicit /groups/<code>/ address must always supply a valid namespace.
  if (legacy && games.has('wwyf')) return { game: games.get('wwyf'), path: full };
  return null;
}

export async function dispatch(req, context, { game, path }) {
  const post = req.method === 'POST';
  // Shared host sessions and character claims have one owner across all games.
  if (!game || (post && (path === 'admin/login' || (path === 'admin/kick' && game.backend.removeParticipant)))) {
    const result = await platform.handle(req, path, context, lifecycle);
    if (post && path === 'admin/clear' && result.ok) await resetGames(context);
    return result;
  }
  const result = await game.backend.handle(req, path, context);
  if (game.backend.teamNames && post && path === 'admin/config' && result.ok) {
    const night = await getNight(true);
    if (night.teamEpoch) await pruneTeams({ ...night, active: game.id }, (await game.backend.teamNames()).length);
  }
  return result;
}
