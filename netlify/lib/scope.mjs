// A request always owns one immutable routing identity. No process-wide "active group".
// The original deployment retains its stores. New groups share a prefixed
// platform store and one prefixed store per registered game.
import { AsyncLocalStorage } from 'node:async_hooks';
import { getStore } from '@netlify/blobs';
import registry from '../../games/registry.json' with { type: 'json' };

const activityStores = ['wwyf-platform', ...registry.games.map(game => game.store)];

const requests = new AsyncLocalStorage();
export const DEFAULT_GROUP = Object.freeze({
  id: 'default', code: 'default', name: '原有群組', legacy: true, generation: 0, authVersion: 0,
});
export const scope = () => requests.getStore() || DEFAULT_GROUP;
export function withGroup(group, fn) {
  return requests.run({ ...group, generation: group.legacy ? 0 : 1 }, fn);
}

const raw = name => getStore({ name, consistency: 'strong' });
export const directory = () => raw('tl-directory');
const livePrefix = (id, generation) => 'groups/' + id + '/live/' + generation + '/';

export function scopedStore(name, persistentKeys = []) {
  const { legacy, id, generation } = scope();
  if (legacy) return raw(name);
  const store = raw('tl-' + name);
  const settings = 'groups/' + id + '/settings/';
  const live = livePrefix(id, generation);
  function prefixFor(key) {
    return persistentKeys.some(k => k.endsWith('/') ? key.startsWith(k) : key === k) ? settings : live;
  }
  function validate(key) {
    if (typeof key !== 'string' || /[\\%\x00-\x1f]|(?:^|\/)\.{1,2}(?:\/|$)/.test(key))
      throw Object.assign(new Error('無效的資料識別碼'), { status: 400, code: 'bad_key' });
  }
  const full = key => { validate(key); return prefixFor(key) + key; };
  return {
    get: (key, options) => store.get(full(key), options),
    getWithMetadata: (key, options) => store.getWithMetadata(full(key), options),
    setJSON: (key, data, options) => store.setJSON(full(key), data, options),
    delete: key => store.delete(full(key)),
    // Some game queries deliberately use a partial prefix, e.g. "m" for both
    // "meta" and "mini/". Callers must see exactly the same relative keys.
    async *list({ prefix = '', ...options } = {}) {
      validate(prefix);
      const roots = new Set([prefixFor(prefix)]);
      if (persistentKeys.some(k => k.startsWith(prefix))) roots.add(settings);
      for (const root of roots) {
        for await (const page of store.list({ ...options, prefix: root + prefix, paginate: true })) {
          const blobs = page.blobs.filter(b => b.key.startsWith(root + prefix))
            .map(b => ({ ...b, key: b.key.slice(root.length) }));
          yield { blobs };
        }
      }
    },
  };
}

// First rotate the live generation atomically. Deleting an old generation is
// best-effort housekeeping and cannot reach settings or any other group's data.
export async function retireGeneration(id, generation) {
  const prefix = livePrefix(id, generation);
  await Promise.all(activityStores.map(async name => {
    const store = raw('tl-' + name);
    for await (const page of store.list({ prefix, paginate: true })) {
      const retired = page.blobs.filter(b => b.key.startsWith(prefix));
      for (let i = 0; i < retired.length; i += 10) {
        await Promise.all(retired.slice(i, i + 10).map(b => store.delete(b.key)));
      }
    }
  }));
}
