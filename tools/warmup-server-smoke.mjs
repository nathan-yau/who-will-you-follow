// Real loopback WebSockets + both real browser surfaces, isolated from Netlify.
// --hybrid adds a local Ably bus. --rtc also connects one real LAN peer
// while the other phone uses Ably only. --all-modes exercises every field.
import { installMemoryStore } from '../tests/memory-store.mjs';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import assert from 'node:assert/strict';
import { lanAddress, mockAbly } from './warmup-browser-smoke.mjs';
const rtc = process.argv.includes('--rtc');
const hybrid = rtc || process.argv.includes('--hybrid');
if (rtc) assert.ok(lanAddress,'--rtc requires a private IPv4 interface');
installMemoryStore();
if(hybrid) process.env.ABLY_API_KEY='test.key:local-smoke-only';
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ? pathToFileURL(process.env.PLAYWRIGHT_PATH) : 'playwright');
const { default:server } = await import('../netlify/server/index.mjs');
const { default:api } = await import('../netlify/functions/api.mjs');
const probe = server.listeners('request')[0];
const stuck = [], trace = [], sockets = new Set();
const media = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml'};
server.removeListener('request', probe);
server.on('request', async (req,res) => {
  try {
    const url = new URL(req.url, origin);
    if (url.pathname === '/warmup-live') return probe(req,res);
    if (url.pathname.startsWith('/api/')) {
      trace.push(url.pathname.split('/').slice(4).join('/'));
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const response = await api(new Request(url,{method:req.method, headers:req.headers,
        body:chunks.length ? Buffer.concat(chunks) : undefined}),{ip:'127.0.0.1'});
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const file = resolve('.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
    assert.ok(file.startsWith(process.cwd()+sep));
    const data=await readFile(file);
    res.writeHead(200,{'content-type':media[file.slice(file.lastIndexOf('.'))] || 'application/octet-stream'});
    res.end(data);
  } catch(err) { if(err.code!=='ENOENT') stuck.push(err.message); res.writeHead(404).end(); }
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
async function call(path, body, headers) {
  const r=await api(new Request(origin+'/api/'+path,{method:body ? 'POST':'GET',
    headers:{'content-type':'application/json','X-Group-Generation':'1',...headers},
    body:body?JSON.stringify(body):undefined}),{ip:'127.0.0.1'});
  const data=await r.json();
  assert.equal(r.status,200,path+' '+data.error);
  return data;
}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
async function run(ns){
  const game=ns==='wwyf'?'who-will-you-follow':'undercover';
  const {group,token}=await call('system/groups',{name:'週五同樂會',password:'test-only-2026'});
  const root='groups/'+group.code+'/';
  const host={'X-Admin-Token':token};
  const change = data=>call(root+ns+'/admin/battle', data, host);
  const current = async()=> (await call(root+ns+'/admin/warmup',null,host)).battle;
  await call(root+'platform/admin/night',{game},host);
  const people=[];
  for(let i=0;i<20;i++){
    const {id}=await call(root+'platform/admin/character-add',{name:'玩家 '+(i+1)},host);
    const a=await call(root+'platform/join',{characterId:id});
    const headers={'X-Player-Id':a.player.id,'X-Player-Token':a.token};
    await call(root+ns+'/join',{characterId:id},headers);
    people.push({player:{...a.player,token:a.token,generation:1},headers});
  }
  const before=await current();
  assert.equal(before.settings.server,false);
  await change({gameId:before.gameId,epoch:before.epoch,version:before.version,action:'mode',mode:'adventure'});
  const context=await browser.newContext({hasTouch:true,viewport:{width:1200,height:840}});
  await context.route('**/*',r=>{
    const url=r.request().url();
    if(hybrid&&url==='https://cdn.ably.com/lib/ably.min-2.js')
      return r.fulfill({contentType:'application/javascript',body:'('+mockAbly.toString()+')()'});
    return url.startsWith(origin+'/') ? r.continue() : r.abort();
  });
  async function open(role,index=0){
    const page=await context.newPage();
    page.setDefaultTimeout(12500);
    page.on('pageerror',e=>{stuck.push([role,e.message]);console.warn('page',role,e.message);});
    if(role==='tv')page.on('response',response=>{
      const path=new URL(response.url()).pathname;
      if(response.request().method()==='GET'||!path.startsWith('/api/'))return;
      if(!hybrid||!path.endsWith('/rt-status')||!response.ok())
        stuck.push(['unexpected TV write or rejected status',path.split('/').pop(),response.status()]);
    });
    await page.addInitScript(({code,user,token,observe,noRTC})=>{
      if (!token) Object.defineProperty(window,'localStorage',{value:window.sessionStorage});
      const prefix='tl.'+code+'.wwyf.';
      if (user) localStorage.setItem(prefix+'player',JSON.stringify(user));
      if (token) localStorage.setItem(prefix+'admin',token);
      if(noRTC) Object.defineProperty(window,'RTCPeerConnection',{value:undefined});
      window.trace={sent:0,rejected:0};
      window.confirmed=[];
      // Hold only a phone's upstream messages, never the TV, server clock,
      // Ably bus or WebRTC. Releasing the queue transmits the original bytes.
      window.heldWS=[];
      window.flushWS=()=>{
        window.holdInput=false;
        for(const [ws,data] of window.heldWS.splice(0))ws.send(data);
      };
      if(observe){
        window.jumpHints=[];window.heights={};window.paintedModes=[];
        let hybridFactory,draw;
        Object.defineProperty(window,'GNHybridTV',{get:()=>hybridFactory,set:create=>{
          hybridFactory=options=>{
            const view=create({...options,onFrame:sample=>{
              if(!window.paintedModes.includes(options.mode))window.paintedModes.push(options.mode);
              options.onFrame(sample);
            }}),input=view.input;
            view.input=(id,e,via,sample)=>{
              const accepted=input(id,e,via,sample);
              if(e.k==='a') window.jumpHints.push({id,hint:e.hint,via,accepted,before:window.heights[id]});
              return accepted;
            };
            return view;
          };
        }});
        Object.defineProperty(window,'GNAdventureArt',{get:()=>draw,set:renderer=>{
          draw=(ctx,scene,view)=>{
            const result=renderer(ctx,scene,view);
            if(ctx.canvas.isConnected)for(const p of scene.players){
              window.heights[p.id]=p.y;
              for(const e of window.jumpHints)
                if(e.id===p.id&&e.accepted&&p.pose==='leap'&&p.y<e.before-1)e.painted=true;
            }
            return result;
          };
        }});
      }
      const Native=window.WebSocket;
      window.WebSocket=class extends Native {
        send(data){
          if(window.holdInput&&JSON.parse(data).events){window.heldWS.push([this,data]);return;}
          super.send(data);
        }
        constructor(...args){
          super(...args);
          window.wsProbe=this;window.liveFrames=0;window.liveMode='';
          this.addEventListener('message',e=>{
            const m=JSON.parse(e.data);
            if(m.type==='scene'||m.type==='frame')window.liveFrames++;
            if(observe&&m.type==='frame')for(const [,hints] of m.body.hints||[])
              for(const h of hints)if(!window.confirmed.includes(h))window.confirmed.push(h);
            if(m.type==='scene'&&m.body.own?.[2])window.lastAck=m.body.own[2];
            if(m.type==='battle'){window.serverCount=m.body.rows.length;window.liveMode=m.body.settings.mode;}
          });
        }
      };
    },{code:group.code,token:role==='admin'||(role==='tv'&&hybrid)?token:null,
      user:role==='phone'?people[index].player:null,observe:hybrid&&role==='tv',noRTC:rtc&&role==='phone'&&index===1});
    if(role==='phone')await page.setViewportSize({width:844,height:390});
    const path=role==='admin'?'/admin/':'/games/'+game+'/'+(role==='tv'?'tv':ns==='wwyf'?'lobby':'phone')+'/';
    await page.goto(origin+path+'?g='+group.code,{waitUntil:'domcontentloaded'});
    return page;
  }
  const admin=await open('admin');
  await admin.locator('#warmupPanel > summary').click();
  await admin.locator('#battleTVHost:enabled').waitFor();
  assert.equal(await admin.isChecked('#battleTVHost'),true);
  async function toggle(on){
    await admin.locator(on?(hybrid?'#battleHybrid':'#battleServer'):'#battleTVHost').check();
    const sent=admin.waitForResponse(r=>r.url().endsWith('/admin/battle') && r.request().method()==='POST');
    await admin.locator('#battleApply:enabled').click();
    const settings=(await (await sent).json()).battle.settings;
    assert.equal(settings.server,on);
    assert.equal(!!settings.hybrid,on&&hybrid);
  }
  await toggle(true);
  if(rtc){
    await admin.locator('#warmupLocalOn').click();
    await admin.locator('#warmupLocalOn[aria-pressed=true]').waitFor();
    await admin.locator('#warmupLanPanel > summary').click();
    await admin.locator('#warmupLanAddress').fill(lanAddress);
    const saved=admin.waitForResponse(r=>r.url().endsWith('/admin/local-refresh')&&r.request().method()==='POST');
    await admin.locator('#warmupLanSave:enabled').click();
    assert.ok((await saved).ok());
  }
  trace.length=0;
  const phone=await open('phone'), p2=await open('phone',1);
  await phone.locator('#pad.bbp-world').waitFor();
  await p2.locator('#pad.bbp-world').waitFor();
  await phone.waitForFunction(()=>window.serverCount===20);
  await phone.keyboard.down('ArrowRight'); await sleep(230);await phone.keyboard.up('ArrowRight');
  await phone.waitForFunction(()=>window.lastAck?.[1]>=2);
  const active=await current();
  assert.ok(active.ready);
  assert.equal(active.joined,20);
  const clients=await Promise.all(people.slice(2).map(async ({headers},i)=>{
    const {ticket}=await call(root+ns+'/mini/server-ticket',null,headers);
    const socket=new WebSocket(origin.replace('http','ws')+'/warmup-live',{origin});
    sockets.add(socket);socket.on('close',()=>sockets.delete(socket));
    socket.on('error',e=>stuck.push(e.message));
    await once(socket,'open');
    socket.send(JSON.stringify({ticket}));
    const [data]=await once(socket,'message');
    assert.equal(JSON.parse(data).type,'battle');
    const member={socket, frames:0, ack:0, q:0};
    socket.on('message',raw=>{
      const m=JSON.parse(raw);
      if(m.type==='scene'){member.frames++;member.ack=m.body.own[2]?.[1]||0;}
    });
    member.move=x=>socket.send(JSON.stringify({v:2,g:active.gameId,serial:active.serial,version:active.version,
      events:[{s:'local'+i,k:'move',v:active.serial,m:'adventure',ts:Date.now(),x,y:0,w:0,q:++member.q}]}));
    return member;
  }));
  for(const direction of [80,75,50,-100,-80,0]){
    for(const player of clients)player.move(direction);
    await sleep(110);
  }
  await sleep(200);
  assert.ok(clients.every(x=>x.frames>=3 && x.ack===6),JSON.stringify(clients.map(m=>[m.frames,m.ack])));
  const tv=await open('tv');
  await tv.waitForFunction(()=>window.liveFrames>3);
  await tv.locator('.gn-party-field[data-mode=adventure]').waitFor();
  const previews=[];
  if(hybrid){
    if(rtc)await tv.waitForFunction(()=>(window.WWYF_TV||window.UC_TV).warmup.localPeers===1,null,{timeout:18000});
    // Loopback WebSockets usually beat the mock Ably bus. Hold one jump
    // upstream to prove a real TV canvas can show it before the server has
    // seen the input, then verify server reconciliation and deduplication.
    async function previewJump(page,id,via){
      await tv.waitForFunction(id=>Number.isFinite(window.heights[id]),id);
      const sent=await page.evaluate(()=>window.trace.sent);
      await page.keyboard.press('ArrowDown',{delay:80});
      await page.waitForFunction(n=>window.trace.sent>n,sent);
      await sleep(220);
      await page.evaluate(()=>{window.holdInput=true;});
      await page.keyboard.down('j');
      const event=await page.evaluate(()=>window.heldWS.map(([,data])=>JSON.parse(data).events.at(-1)).find(e=>e.k==='a'));
      assert.ok(event?.hint);
      const {hint,q}=event;
      await tv.waitForFunction(h=>window.jumpHints.some(e=>e.hint===h&&e.painted),hint,{timeout:3000});
      assert.equal(await tv.evaluate(h=>window.confirmed.includes(h),hint),false);
      await page.evaluate(()=>window.flushWS());
      await page.keyboard.up('j');
      await page.waitForFunction(seq=>window.lastAck?.[1]>=seq,q);
      await tv.waitForFunction(h=>window.confirmed.includes(h),hint);
      await sleep(150);
      assert.deepEqual(await tv.evaluate(h=>window.jumpHints.filter(e=>e.hint===h&&e.accepted)
        .map(e=>[e.id,e.via]),hint),[[id,via]]);
      previews.push(via);
    }
    await previewJump(phone,people[0].player.id,rtc?'rtc':'rt');
    if(rtc)await previewJump(p2,people[1].player.id,'rt');
    // Simulated provider failure must leave server commands unaffected.
    const prior=await p2.evaluate(()=>{window.failInput=true;return window.lastAck?.[1]||0;});
    await p2.keyboard.press('ArrowLeft',{delay:80});
    await p2.waitForFunction(q=>window.trace.rejected>0&&window.lastAck?.[1]>q,prior);
    await p2.evaluate(()=>{window.failInput=false;});
  }
  const screen=async(page,tag)=>{if(process.env.WARMUP_SCREEN_DIR)await page.screenshot({path:join(process.env.WARMUP_SCREEN_DIR,'server-'+ns+'-'+tag+'.png')});};
  await screen(phone,'phone');
  await screen(tv,'tv');
  await admin.locator('#battleServer').scrollIntoViewIfNeeded();
  await screen(admin,'admin');
  if(process.argv.includes('--all-modes')){
    for(const client of clients)client.socket.close();
    for(const mode of ['classic','soccer','paint','tiles','giant','infection','crown','adventure']){
      await admin.selectOption('#battleMode',mode);
      await admin.locator('#battleSwitch:enabled').click();
      await tv.waitForFunction(m=>window.liveMode===m && window.liveFrames>2,mode);
      await phone.waitForFunction(m=>window.liveMode===m,mode);
      if(mode==='classic')await tv.waitForFunction(()=>[...document.querySelectorAll('.bb')].filter(e=>e.style.transform.startsWith('translate')).length>=20);
      else await tv.locator('.gn-party-field[data-mode='+mode+']').waitFor();
      await phone.locator(mode==='classic'?'#dash:enabled':'#actionA:enabled').click();
      const {settings}=await current();
      assert.equal(settings.server,true);
      assert.equal(!!settings.hybrid,hybrid);
      if(hybrid)await tv.waitForFunction(m=>window.paintedModes.includes(m),mode);
      assert.deepEqual(stuck,[]);
    }
  }
  await tv.close();
  const old=await phone.evaluate(()=>window.liveFrames);
  await phone.waitForFunction(n=>window.liveFrames>n+5,old);
  await phone.evaluate(()=>{window.previous=window.wsProbe;window.wsProbe.close();});
  await phone.waitForFunction(()=>window.wsProbe!==window.previous&&window.liveFrames>=4);
  await phone.locator('#pad.bbp-world').waitFor();
  assert.deepEqual(trace.filter(p=>/battle-sync|mini\/inputs|mini\/act/.test(p)),[]);
  for(const route of ['rt-token','rt-status'])assert.equal(trace.some(p=>p.endsWith('/'+route)),hybrid,route);
  for(const client of clients)client.socket.close();
  await toggle(false);
  await phone.waitForFunction(()=>document.querySelector('#bbViewStatus')?.textContent.includes('主持人'));
  assert.equal((await current()).settings.server,false);
  await context.close();
  assert.deepEqual(stuck,[]);
  console.log(JSON.stringify({game,players:20,acks:clients.length,hybrid,previews,noTV:true,lateTV:true,reconnect:true,returnedToTV:true}));
}
try{
  for(const ns of ['wwyf','undercover'])await run(ns);
}finally{
  for(const socket of sockets)socket.terminate();
  await browser.close();
  server.close();
}
