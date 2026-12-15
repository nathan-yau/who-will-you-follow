// Group credentials stay server-side in the private directory, separate from player data.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 };
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('base64url');
  const hash = await derive(password, salt, 32, options);
  return { version: 1, salt, digest: hash.toString('base64url') };
}
export async function matchesPassword(password, record) {
  if (record?.version !== 1 || typeof password !== 'string' || password.length > 64) return false;
  const actual = await derive(password, record.salt, 32, options);
  return timingSafeEqual(actual, Buffer.from(record.digest, 'base64url'));
}
