// One Netlify Function. New groups prefix all game and platform routes with
// /api/groups/<code>/. The group directory only exists under /api/system/.
import { groupByCode, systemRoute } from '../lib/groups.mjs';
import { DEFAULT_GROUP, withGroup, scope } from '../lib/scope.mjs';
import { cors, getNight, json, errorResponse } from '../lib/core.mjs';
import { resolveRoute, dispatch } from '../lib/lifecycle.mjs';

export const config = { path: '/api/*' };

export default async (req, context) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  try {
    const pathname = new URL(req.url).pathname;
    // Netlify preserves the original URL on the legacy custom-art rewrite.
    const art = pathname.match(/^\/shared\/characters\/(custom_[A-Za-z0-9_-]{1,20})\/([^/]+)$/);
    if (art && (req.method === 'GET' || req.method === 'HEAD'))
      return await dispatch(req, context, { path: 'char-img/' + art[1] + '/' + art[2] });

    const full = pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
    if (full.startsWith('system/')) return json(req, 200, await systemRoute(req, full.slice(7), context));
    const parts = full.split('/');
    const named = parts[0] === 'groups';
    const group = named ? await groupByCode(parts[1]) : DEFAULT_GROUP;
    const route = resolveRoute(named ? parts.slice(2).join('/') : full, !named);
    if (!route) return json(req, 404, { error: 'not_found' });
    return await withGroup(group, async () => {
      if (!group.legacy) {
        // Pin every read/write (including in-flight game actions) to one generation.
        const night = await getNight(true);
        scope().generation = night.generation;
        if (req.method === 'POST' && route.path !== 'admin/login' &&
            req.headers.get('x-group-generation') !== String(night.generation)) {
          return json(req, 409, { error: 'generation_changed', message: '已開始新活動，請重新加入', night });
        }
      }
      const res = await dispatch(req, context, route).catch(e => errorResponse(req, e));
      if (route.game) {
        // Even a rejected action can tell a stale phone or TV to switch games.
        const night = await getNight(false);
        res.headers.set('X-Night', night.active);
        res.headers.set('X-Night-Revision', String(night.revision));
      }
      return res;
    });
  } catch (e) {
    return errorResponse(req, e);
  }
};
