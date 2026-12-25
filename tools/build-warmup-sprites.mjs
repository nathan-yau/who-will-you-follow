// Rebuild original game sprites: node tools/build-warmup-sprites.mjs [--adventure] [--style=christmas] [--costumes] [two-digit ID ...]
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
    if (!/^\/(?:character_\d\d\/(?:stale|running|hit)[12]|icons\/(?:meadow|seaside|pixel|christmas)\/\d\d)\.webp$/.test(path))
      return route.abort();
    return route.fulfill({path:resolve('shared/characters'+path)});
  });
  await page.goto('https://local.test/icons/');
  await page.addScriptTag({path:resolve('shared/components/bubble-battle/facing.js')});
  await page.addScriptTag({path:resolve('tools/warmup-rig.js')});
  for (const file of ['rig-meadow','rig-seaside','rig-pixel','poses'])
    await page.addScriptTag({path:resolve('shared/components/bubble-battle/' + file + '.js')});
  if (process.argv.includes('--costumes')) {
    // Export the paired icon and landmark tables. No costume rendering is
    // done on players' phones, even while the character style is changing.
    const dir = resolve('shared/characters/icons/christmas');
    await mkdir(dir, {recursive:true});
    await page.addScriptTag({path:resolve('tools/christmas-costume.js')});
    const anchors=[null];
    for (const {id} of catalog.icons) {
      const {base64,points}=await page.evaluate(async id=>{
        const image=new Image();
        image.src=+id<=20?'../character_'+id+'/stale1.webp':'meadow/'+id+'.webp';
        await image.decode();
        const {icon,landmarks}=window.buildChristmasCostume(+id,image);
        return {base64:icon.toDataURL('image/webp',.96).split(',')[1],points:landmarks};
      },id);
      await writeFile(resolve(dir,id+'.webp'),Buffer.from(base64,'base64'));
      anchors.push(points);
    }
    await writeFile(resolve('tools/rig-christmas.js'),
      '// Generated from the meadow rig by build-warmup-sprites.mjs --costumes.\nwindow.GNRigChristmas = [\n  '+
      anchors.map(a=>JSON.stringify(a)).join(',\n  ')+'\n];\n');
  }
  await page.addScriptTag({path:resolve('tools/rig-christmas.js')});
  const filter = process.argv.find(s=>s.startsWith('--style='))?.slice(8);
  if (filter && !Object.hasOwn(catalog.styles,filter)) throw Error('Unknown character style');
  const adventure = process.argv.includes('--adventure');
  if (adventure) await page.addScriptTag({path:resolve('tools/adventure-poses.js')});
  const only = process.argv.slice(2).filter(s => s!=='--adventure' && s!=='--costumes' && !s.startsWith('--style='));
  const icons = catalog.icons.filter(icon => !only.length || only.includes(icon.id));
  if (!icons.length || only.some(id => !icons.some(icon=>icon.id === id))) throw Error('Expected IDs 01 through 60.');
  for (const style of filter ? [filter] : Object.keys(catalog.styles)) {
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
