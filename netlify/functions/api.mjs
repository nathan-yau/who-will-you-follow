// The one Netlify Function: routes /api/<namespace>/* to the platform or a game backend.
//   /api/platform/*     game night, shared player identity, shared character roster  (netlify/lib/platform.mjs)
//   /api/wwyf/*         Who Will You Follow?                                         (games/who-will-you-follow/server/api.mjs)
//   /api/undercover/*   在座各位都係_ _ (誰是臥底)                                    (games/undercover/server/api.mjs)
//   /api/bigtv/*        大電視 (TV + host only, no phones)                          (games/big-tv/server/api.mjs)
//   /api/<other>        legacy Who Will You Follow paths (before the platform) — kept so old pages / tools keep working
// Every game response carries X-Night: <active game id>, so pages notice a game switch without extra requests.
import { cors, getNight } from '../lib/core.mjs';
import * as platform from '../lib/platform.mjs';
import * as wwyf from '../../games/who-will-you-follow/server/api.mjs';
import * as undercover from '../../games/undercover/server/api.mjs';
import * as bigtv from '../../games/big-tv/server/api.mjs';

export const config = { path: '/api/*' };
const GAMES = { wwyf, undercover, bigtv };

export default async (req, context) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  // Host-added character art: _redirects rewrites /shared/characters/custom_* to this function, but the function is
  // invoked with the ORIGINAL request URL (not the rewrite target), so route that path to the platform char-img handler.
  const customArt = new URL(req.url).pathname.match(/^\/shared\/characters\/(custom_[A-Za-z0-9_-]{1,20})\/([^/]+)$/);
  if (customArt && (req.method === 'GET' || req.method === 'HEAD')) return platform.handle(req, 'char-img/' + customArt[1] + '/' + customArt[2], context);
  const full = new URL(req.url).pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const i = full.indexOf('/'), ns = i < 0 ? full : full.slice(0, i), rest = i < 0 ? '' : full.slice(i + 1);
  if (ns === 'platform') {
    const res = await platform.handle(req, rest, context);
    // 新的一晚: every game drops its players too (otherwise old claims would block the same characters tonight)
    if (req.method === 'POST' && rest === 'admin/clear' && res.status === 200) {
      for (const g of Object.values(GAMES)) if (g.clearNight) await g.clearNight();
    }
    return res;
  }
  const game = GAMES[ns];
  const res = game ? await game.handle(req, rest, context) : await wwyf.handle(req, full, context);
  try {
    res.headers.set('X-Night', (await getNight(false)).active);
    if (res.headers.get('Access-Control-Allow-Origin')) res.headers.set('Access-Control-Expose-Headers', 'X-Night');
  } catch {}
  return res;
};
