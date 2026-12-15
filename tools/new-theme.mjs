// Prepare a local work-in-progress. Only registered versions are available to hosts.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const id = process.argv[2] || '';
if (!/^[a-z][a-z0-9-]*$/.test(id)) {
  console.error('請使用英文小寫名稱，例如 npm run theme:new -- winter');
  process.exit(1);
}
const root = fileURLToPath(new URL('../shared/themes/', import.meta.url));
const dir = join(root, id);
const source = join(root, 'seaside', 'v1');
try { mkdirSync(dir); }
catch (e) {
  if (e.code !== 'EEXIST') throw e;
  console.error('主題資料夾已存在，沒有覆寫檔案。');
  process.exit(1);
}
const target = join(dir, 'v1');
for (const name of ['img', 'audio', 'fonts']) mkdirSync(join(target, name), { recursive: true });
const { requiredAssets } = JSON.parse(readFileSync(join(root, 'registry.json'), 'utf8'));
const { assets } = JSON.parse(readFileSync(join(source, 'pack.json'), 'utf8'));
const template = Object.fromEntries(requiredAssets.map(key => [key, assets[key]]));
writeFileSync(join(target, 'pack.json'), JSON.stringify({ assets: template }, null, 2) + '\n');
const css = readFileSync(join(source, 'theme.css'), 'utf8').replace(/^\/\*[\s\S]*?\*\//, '/* ' + id + ' — customize the layout, artwork and type in this folder. */');
writeFileSync(join(target, 'theme.css'), css);
copyFileSync(join(source, assets['font-tv']), join(target, assets['font-tv']));
const credit = readFileSync(join(source, 'fonts', 'README.md'), 'utf8');
writeFileSync(join(target, 'fonts', 'README.md'), credit.replace('themes/seaside/', 'themes/' + id + '/'));
console.log('已建立', target);
console.log('請在 img/ 及 audio/ 放入自己的素材，核對 pack.json 及 theme.css，然後加入 shared/themes/registry.json 的 themes 欄位。');
console.log(JSON.stringify({ [id]: { label: id, scheme: 'light', versions: ['v1'], iconStyle: 'meadow' } }, null, 2));
console.log('執行 npm run theme:check 檢查完整性。');
