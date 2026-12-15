// Game and platform routes require /api/groups/<code>/. Only /api/system/
// runs outside a group. Retired routes must never dispatch against old stores.
import { groupByCode, systemRoute } from '../lib/groups.mjs';
import { withGroup, scope } from '../lib/scope.mjs';
import { cors, getNight, json, errorResponse } from '../lib/core.mjs';
import { resolveRoute, dispatch } from '../lib/lifecycle.mjs';

export const config = { path: '/api/*' };

export default async (req, context) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  try {
    const full = new URL(req.url).pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
    if (full.startsWith('system/')) return json(req, 200, await systemRoute(req, full.slice(7), context));
    const parts = full.split('/');
    // This also catches Netlify's /shared/characters/custom_* rewrite.
    if (parts[0] !== 'groups' || parts[1] === 'default')
      return json(req, 410, { error: 'group_retired', message: '此群組已移除，請返回首頁選擇群組。' });
    const group = await groupByCode(parts[1]);
    const route = resolveRoute(parts.slice(2).join('/'));
    if (!route) return json(req, 404, { error: 'not_found' });
    return await withGroup(group, async () => {
      // Pin every read/write (including in-flight game actions) to one generation.
      const night = await getNight(true);
      scope().generation = night.generation;
      if (req.method === 'POST' && route.path !== 'admin/login' &&
          req.headers.get('x-group-generation') !== String(night.generation)) {
        return json(req, 409, { error: 'generation_changed', message: '已開始新活動，請重新加入', night });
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
