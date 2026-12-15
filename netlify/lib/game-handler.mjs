// Shared server adapter. A game owns its routes, state and rules. The platform
// controls access, activity boundaries and the transport available in its lobby.
import { gameById, getNight, json, verifyAdmin } from './core.mjs';
import { scopedStore } from './scope.mjs';
import { createWarmup } from './warmup.mjs';

export function gameStore(id, persistentKeys) {
  const { store } = gameById(id);
  // Resolve the request's group and live generation at use time.
  return () => scopedStore(store, persistentKeys);
}

function enabled(night, id) {
  return night.active === id && night.warmup !== 'none';
}

// The existing engine still owns physics, event order, LAN negotiation,
// transport fallback and TV diagnostics. Disabling the warm-up changes no
// transport preferences, roster, game IDs or assignments.
export function gameWarmup(options) {
  const service = createWarmup(options);
  const active = async () => enabled(await getNight(false), options.game);
  return {
    routes: service.routes,
    admin: service.admin,
    async leave(store, meta) {
      // A checkpoint outage must not prevent the host from starting instructions.
      try { await service.battle.leave(store, meta); }
      catch (err) { console.warn('Unable to close warm-up ceremony', err.message); }
    },
    async phone(store, meta) {
      if (await active()) return service.phone(store, meta);
    },
    async snapshot(store) {
      const [snapshot, on] = await Promise.all([service.snapshot(store), active()]);
      const battle = on && options.inLobby(snapshot.meta) ? await service.battle.read(store, snapshot.meta) : undefined;
      const legacy = on && !battle?.settings.server;
      return {
        ...snapshot,
        battle,
        actions: legacy ? snapshot.actions : new Map(),
        // A Hybrid viewer can subscribe to previews. It must not recover
        // any saved HTTP input or publish results as a TV authority.
        realtime: on && service.wanted(snapshot.meta, battle),
      };
    },
  };
}

// Admins may inspect an inactive game or prepare settings before switching.
// Inputs, new connections and local negotiation belong to the active warm-up.
const liveWarmup = new Set([
  'POST mini/act', 'GET mini/inputs', 'GET rt-token', 'GET rt-ready', 'POST rt-status',
  'GET local-token', 'GET admin/local-token', 'POST admin/local-refresh',
  'GET mini/server-ticket', 'POST mini/server-sync',
  'POST admin/battle', 'POST admin/battle-sync',
]);

export function createGameHandler({ id, routes, store, getMeta, initOnRead = false }) {
  return async function handle(req, path, context) {
    const key = req.method + ' ' + path;
    const route = routes[key];
    if (!route) return json(req, 404, { error: 'not_found', message: '找不到此 API' });
    const admin = path.startsWith('admin/');
    if (admin) verifyAdmin(req);
    const warmup = liveWarmup.has(key);
    if (warmup || (!admin && req.method === 'POST')) {
      const night = await getNight(false);
      if (night.active !== id)
        return json(req, 409, { error: 'night_changed', message: '遊戲已切換', night });
      if (warmup && !enabled(night, id))
        return json(req, 409, { error: 'warmup_disabled', message: '此遊戲的暖場已關閉', night });
    }
    const s = store();
    if (admin && (initOnRead || req.method === 'POST')) await getMeta(s);
    return json(req, 200, await route(req, s, context));
  };
}
