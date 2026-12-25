// Offline QA for the decoded adventure-v1 sheets. Same browser configuration
// as build-warmup-sprites.mjs. No server, downloads or project writes.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import catalog from '../shared/characters/icons/catalog.json' with {type:'json'};

const actions = ['duck','push','carry','toss','carried','slide','drop','charge','bubble','tumble','climb','land','walk','rescue','use','wave','escape','sprint','brake','leap','jog','peek','balance','fear','slam','highfive','float','burst','transform'];
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?
  pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || undefined});
try {
  const page = await browser.newPage({offline:true});
  await page.addScriptTag({path:resolve('tools/adventure-poses.js')});
  await page.addScriptTag({path:resolve('shared/components/bubble-battle/motion.js')});
  await page.addScriptTag({path:resolve('shared/components/bubble-battle/adventure-reactions.js')});
  assert.deepEqual(await page.evaluate(()=>Object.keys(window.GNAdventurePoses.keys)),actions);
  const clips=await page.evaluate(()=>window.GNCharacterMotion.adventureClips);
  assert.deepEqual(Object.keys(clips),actions);
  const counts=await page.evaluate(()=>Object.values(window.GNAdventurePoses.keys).map(keys=>keys.length));
  let total=0;
  for(const [i,name] of actions.entries()){
    assert.equal(clips[name].offset,total,name);
    assert.equal(clips[name].ends.length,counts[i],name);
    total+=counts[i];
  }
  // Worn items have no individual WebP files. Exercise both actual canvas
  // layers and ensure each style works even with motion or effects reduced.
  const equipment=await page.evaluate(styles=>{
    const {power}=window.GNAdventureReactions;
    const tile=document.createElement('canvas');
    tile.width=tile.height=120;
    const ctx=tile.getContext('2d',{willReadFrequently:true});
    function render(style,id,at,still,low,facing){
      ctx.clearRect(0,0,120,120);
      const p={power:id,pose:'burst',anim:0,art:{src:'/shared/characters/icons/'+style+'/01.webp'}};
      const opts={x:60,y:60,size:84,facing};
      for(const front of [false,true])power(ctx,p,at,opts,low,still,front);
      if(!ctx.getTransform().isIdentity||!ctx.imageSmoothingEnabled)throw Error('Leaked outfit transform');
      const a=ctx.getImageData(0,0,120,120).data;
      let count=0,hash=0;
      for(let i=3;i<a.length;i+=4){
        if(a[i]<16)continue;
        const x=i>>>2;
        if(x<120||x>=119*120||x%120===0||x%120===119)throw Error('Equipment exceeded margin '+style+'/'+id);
        count++;
        hash=Math.imul(hash^x^a[i],16777619);
      }
      if(count<36)throw Error('Missing equipment '+id);
      return hash;
    }
    let tested=0;
    for(const style of styles){
      const seen=new Set();
      for(let id=6;id<=13;id++){
        const first=render(style,id,0,false,false,1);
        if(seen.has(first))throw Error('Repeated equipment shape '+id);
        seen.add(first);
        if(first===render(style,id,.23,false,false,1))throw Error('Unanimated item '+id);
        if(render(style,id,0,true,true,-1)!==render(style,id,.23,true,true,-1))
          throw Error('Reduced item moved '+id);
        tested++;
      }
    }
    return tested;
  },Object.keys(catalog.styles));
  const results=new Set();
  const problems=[];
  let minDelta=Infinity, minArea=Infinity;
  for(const style of Object.keys(catalog.styles)){
    for(const {id} of catalog.icons){
      const file=style+'/'+id+'.webp';
      const sheet=await readFile(resolve('shared/characters/adventure-v1',file));
      results.add(createHash('sha256').update(sheet).digest('hex'));
      const report=await page.evaluate(async ({url,size,clips,total})=>{
        const image=new Image();
        image.src=url;
        await image.decode();
        const issues=[];
        if(image.naturalWidth!==6*size || image.naturalHeight!==Math.ceil(total/6)*size)
          return {issues:['invalid atlas dimensions']};
        const canvas=document.createElement('canvas');
        canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        let delta=1,area=1;
        for(const [action,clip] of Object.entries(clips)){
          const frames=[];
          for(let f=0;f<clip.ends.length;f++){
            const slot=clip.offset+f;
            const {data}=ctx.getImageData(slot%6*size,Math.floor(slot/6)*size,size,size);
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
      },{url:'data:image/webp;base64,'+sheet.toString('base64'),size:style==='pixel'?48:64,clips,total});
      minDelta=Math.min(minDelta,report.delta);minArea=Math.min(minArea,report.area);
      for(const issue of report.issues)problems.push(file+' '+issue);
    }
  }
  console.log({atlases:results.size,clips:results.size*actions.length,frames:results.size*total,equipment,minDelta,minArea});
  assert.equal(results.size,Object.keys(catalog.styles).length*catalog.icons.length);
  assert.equal(problems.length,0,problems.slice(0,20).join('\n'));
} finally {
  await browser.close();
}
