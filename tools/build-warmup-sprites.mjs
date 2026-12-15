// Rebuild original game sprites: node tools/build-warmup-sprites.mjs [--adventure] [two-digit ID ...]
// Requires Playwright and a local Chromium browser. No network requests.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import catalog from '../shared/characters/icons/catalog.json' with {type:'json'};

const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?
  pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
const browser = await chromium.launch({headless:true, executablePath: process.env.CHROME_PATH || undefined});
try {
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path==='/icons/') return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if (!/^\/(?:character_\d\d\/(?:stale|running|hit)[12]|icons\/(?:meadow|seaside|pixel)\/\d\d)\.webp$/.test(path))
      return route.abort();
    return route.fulfill({path:resolve('shared/characters'+path)});
  });
  await page.goto('https://local.test/icons/');
  await page.addScriptTag({path:resolve('shared/components/bubble-battle/facing.js')});
  await page.addScriptTag({path:resolve('tools/warmup-rig.js')});
  for (const file of ['rig-meadow','rig-seaside','rig-pixel','poses'])
    await page.addScriptTag({path:resolve('shared/components/bubble-battle/' + file + '.js')});
  const adventure = process.argv.includes('--adventure');
  if (adventure) await page.addScriptTag({path:resolve('tools/adventure-poses.js')});
  const only = process.argv.slice(2).filter(s => s!=='--adventure');
  const icons = catalog.icons.filter(icon => !only.length || only.includes(icon.id));
  if (!icons.length || only.some(id => !icons.some(icon=>icon.id === id))) throw Error('Expected IDs 01 through 60.');
  for (const style of Object.keys(catalog.styles)) {
    const dir = resolve('shared/characters', adventure?'adventure-v1':'motion-v2', style);
    await mkdir(dir, {recursive:true});
    let bytes = 0;
    for (const icon of icons) {
      const base64 = await page.evaluate(async ([id, style, adventure]) => {
        const src = style==='meadow' && +id<=20 ?
          ['stale1','stale2','running1','running2','hit1','hit2'].map(n=>'../character_'+id+'/'+n+'.webp') :
          [style+'/'+id+'.webp'];
        if (adventure) src.length=1;
        const images=await Promise.all(src.map(async url=>{
          const im=new Image(); im.src=url; await im.decode(); return im;
        }));
        const sheet = window.GNBuildSheet(+id,style,images,adventure?window.GNAdventurePoses:null);
        const url = sheet.toDataURL('image/webp',style==='pixel'?1:.89);
        if(!url.startsWith('data:image/webp;')) throw Error('Missing WebP encoder');
        return url.split(',')[1];
      },[icon.id,style,adventure]);
      const data = Buffer.from(base64,'base64');
      await writeFile(resolve(dir,icon.id+'.webp'),data);
      bytes += data.length;
    }
    console.log(JSON.stringify({style, count:icons.length, bytes}));
  }
} finally { await browser.close(); }
