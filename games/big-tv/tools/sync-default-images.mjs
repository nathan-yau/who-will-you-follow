// node games/big-tv/tools/sync-default-images.mjs
// Scans games/big-tv/data/img/<question id>.webp and writes data/default-images.json: { "<id>": "<8-char content hash>" }.
// The server reads that list (it cannot scan the folder at run time); the hash becomes ?v=<hash> on the picture URL, so a
// replaced picture is fetched again while an unchanged one stays cached for a year (see netlify.toml).
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const root = process.argv[2] ? path.resolve(process.argv[2]) : dir;
const img = path.join(root, 'img'), out = {};
for (const f of fs.existsSync(img) ? fs.readdirSync(img).sort() : []) {
  const m = /^([A-Za-z0-9_-]+)\.webp$/.exec(f); if (!m) continue;
  out[m[1]] = createHash('sha256').update(fs.readFileSync(path.join(img, f))).digest('hex').slice(0, 8);
}
fs.writeFileSync(path.join(root, 'default-images.json'), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length + ' default pictures listed');
