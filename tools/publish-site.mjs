// Publish browser assets only. The Functions and Server bundlers consume
// netlify/ independently; neither backend belongs in the public web root.
import { cp, mkdir, lstat, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'dist');
const entries = ['index.html', '_redirects', 'admin', 'characters', 'games', 'platform', 'shared', 'system', 'tv'];
const publicPaths = new Set();
const manifest = join(root, '.netlify', 'site-assets.json');
const previous = new Set(await readFile(manifest, 'utf8').then(JSON.parse).catch(err => {
  if (err.code === 'ENOENT') return [];
  throw err;
}));
await mkdir(out, {recursive:true});
if ((await lstat(out)).isSymbolicLink()) throw new Error('Unexpected publish directory link');
const existing = await readdir(out, {recursive:true, withFileTypes:true});
if (existing.some(file => file.isSymbolicLink())) throw new Error('Unexpected link in publish directory');
for (const entry of entries) {
  await cp(join(root, entry), join(out, entry), {
    recursive:true,
    async filter(src) {
      if (['server', 'tools'].includes(basename(src)) || (await lstat(src)).isSymbolicLink()) return false;
      if (basename(src).startsWith('.') || /\.(?:mjs|py|env|toml)$/i.test(src)) return false;
      publicPaths.add(relative(root,src));
      return true;
    },
  });
}
// Previously generated files that are no longer part of the site must
// not be served again, for example after an entry page is retired.
for (const file of existing) {
  const path = join(file.parentPath, file.name);
  const rel = relative(out,path);
  if (!file.isFile() || publicPaths.has(rel)) continue;
  if (!previous.has(rel)) throw new Error('Unexpected file in dist: ' + rel);
  await unlink(path);
}
await mkdir(join(root, '.netlify'), {recursive:true});
await writeFile(manifest, JSON.stringify([...publicPaths]));
