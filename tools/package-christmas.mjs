// A file:// bundle. Do not copy server code, local albums or the rest of the site.
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const entry = 'games/photo-slides/index.html';
const page = await readFile(resolve(root,entry),'utf8');
const projectorArt = {
  'cute-christmas': ['tv.svg','phone.svg'],
  aurora: ['tv.svg','phone.svg'],
  watercolor: ['tv.webp','phone.webp','lettering.webp','forest.webp','santa.webp','gift.webp']
};
const files = new Set([
  entry, 'games/photo-slides/assets/preview.js', 'docs/christmas-party.md', 'shared/themes/christmas/v1/fonts/huninn-subset.woff2',
  'shared/themes/christmas/v1/fonts/README.md', 'shared/themes/christmas/v1/fonts/OFL.txt',
  'shared/themes/christmas/v1/audio/bgm.mp3', 'shared/themes/christmas/v1/CREDITS.md',
  'shared/themes/watercolor/v1/fonts/README.md', 'shared/themes/watercolor/v1/fonts/OFL.txt',
  ...Object.entries(projectorArt).flatMap(([theme,images])=>
    ['projector.js','party.css',...images.map(file=>'img/'+file),'audio/bgm.mp3','audio/CREDITS.md','CREDITS.md']
      .map(f=>'shared/themes/'+theme+'/v1/'+f))
]);
for (const [,src] of page.matchAll(/<(?:link|script)\b[^>]*\s(?:href|src)="([^"?]+)(?:\?[^"]*)?"/g)) {
  const path = relative(root,resolve(root,dirname(entry),src));
  if (path.startsWith('..') || isAbsolute(path) || !/\.(css|js)$/.test(path)) throw Error('Unexpected resource '+src);
  files.add(path);
}
if (!process.argv[2]) throw Error('Specify a new output directory for the offline bundle');
const out = resolve(process.argv[2]);
await mkdir(out); // A fresh folder cannot accidentally include private files.
for (const file of files) {
  const target = resolve(out,file);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(resolve(root,file),target);
}
const start = path => '<!doctype html><html lang="zh-Hant"><meta charset="utf-8">'+
  '<meta http-equiv="refresh" content="0;url='+path+'"><title>Christmas Together</title>'+
  '<a href="'+path+'">開始放映 · Christmas Together</a></html>\n';
await writeFile(resolve(out,'Christmas Together.html'),start(entry));
await writeFile(resolve(out,'Majority Rules.html'),start(entry+'?show=majority&amp;look=watercolor'));
await writeFile(resolve(out,'Christmas Gift Draw.html'),start(entry+'?show=gifts'));
await writeFile(resolve(out,'Preview.html'),start(entry+'?show=preview'));
await writeFile(resolve(out,'Cute Christmas.html'),start(entry+'?look=cute-christmas'));
await writeFile(resolve(out,'Aurora Christmas.html'),start(entry+'?look=aurora'));
await writeFile(resolve(out,'Watercolor Christmas.html'),start(entry+'?look=watercolor&amp;style=watercolor'));
for (const [name,style] of [['Luxury Christmas','christmas'],['Japanese Scrapbook','cute-christmas'],['Cinematic Winter','aurora'],['Watercolor Christmas','watercolor']]) {
  await writeFile(resolve(out,'Preview - '+name+'.html'),start(entry+'?show=preview&amp;style='+style));
}
console.log('Offline projector ready in',out);
