// Node 24 test fixture. Call before dynamically importing the real API router.
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';

const stores = new Map();
let version = 0;

export function installMemoryStore() {
  process.env.ADMIN_PASSWORD = randomUUID();
  process.env.SYSTEM_ADMIN_PASSWORD = randomUUID();
  process.env.SESSION_SECRET = randomUUID();
  delete process.env.ABLY_API_KEY;
  return registerHooks({
    resolve(specifier, context, next) {
      if (specifier === '@netlify/blobs') return { url: import.meta.url, shortCircuit: true };
      return next(specifier, context);
    },
  });
}

// Only the JSON, conditional-write and paginated-list operations used by the games.
export function getStore({ name }) {
  if (!stores.has(name)) stores.set(name, new Map());
  const data = stores.get(name);
  return {
    async get(key) { return structuredClone(data.get(key)?.data ?? null); },
    async getWithMetadata(key) { return structuredClone(data.get(key) ?? null); },
    async setJSON(key, value, { onlyIfNew, onlyIfMatch } = {}) {
      if ((onlyIfNew && data.has(key)) || (onlyIfMatch && data.get(key)?.etag !== onlyIfMatch)) {
        return { modified: false };
      }
      const etag = String(++version);
      data.set(key, { data: structuredClone(value), etag });
      return { modified: true, etag };
    },
    async delete(key) { data.delete(key); },
    async *list({ prefix = '' }) {
      const keys = [...data.keys()].filter(key => key.startsWith(prefix)).sort();
      yield { blobs: keys.map(key => ({ key, etag: data.get(key).etag })) };
    },
  };
}
