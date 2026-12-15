// Offline QA for the decoded adventure-v1 sheets. Same browser configuration
// as build-warmup-sprites.mjs. No server, downloads or project writes.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import catalog from '../shared/characters/icons/catalog.json' with {type:'json'};

const actions = ['duck','push','carry','toss','carried','slide','drop','charge','bubble','tumble','climb','land','walk','rescue','use','wave','escape'];
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?
  pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || undefined});
try {
  const page = await browser.newPage({offline:true});
  await page.addScriptTag({path:resolve('tools/adventure-poses.js')});
  assert.deepEqual(await page.evaluate(()=>Object.keys(window.GNAdventurePoses.keys)),actions);
  const results=new Set();
  const problems=[];
  let minDelta=Infinity, minArea=Infinity;
  for(const style of ['meadow','seaside','pixel']){
    for(const {id} of catalog.icons){
      const file=style+'/'+id+'.webp';
      const sheet=await readFile(resolve('shared/characters/adventure-v1',file));
      results.add(createHash('sha256').update(sheet).digest('hex'));
      const report=await page.evaluate(async ({url,size,actions})=>{
        const image=new Image();
        image.src=url;
        await image.decode();
        const issues=[];
        if(image.naturalWidth!==6*size || image.naturalHeight!==actions.length*size)
          return {issues:['invalid atlas dimensions']};
        const canvas=document.createElement('canvas');
        canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        let delta=1,area=1;
        for(const [row,action] of actions.entries()){
          const frames=[];
          for(let f=0;f<6;f++){
            const {data}=ctx.getImageData(f*size,row*size,size,size);
            const label=action+'['+f+']';
            let fill=0,edge=0;
            for(let i=3;i<data.length;i+=4){
              if(data[i]<24)continue;
              const x=(i>>>2)%size,y=Math.floor((i>>>2)/size);
              if(!x||!y||x===size-1||y===size-1)edge++;
              fill++;
            }
            const ratio=fill/(size*size);
            area=Math.min(area,ratio);
            if(ratio<.045)issues.push(label+' too little visible area '+ratio);
            if(edge)issues.push(label+' touches '+edge+' edge pixels');
            for(const [k,prev] of frames.entries()){
              let changed=0;
              for(let i=3;i<data.length;i+=4){
                if(Math.abs(data[i]-prev[i])>=48 ||
                    (data[i]>=100&&prev[i]>=100&&
                    Math.abs(data[i-3]-prev[i-3])+Math.abs(data[i-2]-prev[i-2])+Math.abs(data[i-1]-prev[i-1])>78))
                  changed++;
              }
              const ratio=changed/(size*size);
              delta=Math.min(delta,ratio);
              if(ratio<.002)issues.push(label+' too close to '+k);
            }
            frames.push(data);
          }
        }
        return {issues,area,delta};
      },{url:'data:image/webp;base64,'+sheet.toString('base64'),size:style==='pixel'?48:72,actions});
      minDelta=Math.min(minDelta,report.delta);minArea=Math.min(minArea,report.area);
      for(const issue of report.issues)problems.push(file+' '+issue);
    }
  }
  console.log({atlases:results.size,clips:results.size*actions.length,frames:results.size*actions.length*6,minDelta,minArea});
  assert.equal(results.size,180);
  assert.equal(problems.length,0,problems.slice(0,20).join('\n'));
} finally {
  await browser.close();
}
