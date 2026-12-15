// Real loopback WebSockets + both real browser surfaces, isolated from Netlify.
import { installMemoryStore } from '../tests/memory-store.mjs';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import assert from 'node:assert/strict';
installMemoryStore();
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ? pathToFileURL(process.env.PLAYWRIGHT_PATH) : 'playwright');
const { default:server } = await import('../netlify/server/index.mjs');
const { default:api } = await import('../netlify/functions/api.mjs');
const probe = server.listeners('request')[0];
const stuck = [], trace = [];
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
  await context.route('**/*',r=>r.request().url().startsWith(origin+'/') ? r.continue() : r.abort());
  async function open(role,index=0){
    const page=await context.newPage();
    page.setDefaultTimeout(12500);
    page.on('pageerror',e=>{stuck.push([role,e.message]);console.warn('page',role,e.message);});
    await page.addInitScript(({code,user,token})=>{
      Object.defineProperty(window,'localStorage',{value:window.sessionStorage});
      const prefix='tl.'+code+'.wwyf.';
      if (user) localStorage.setItem(prefix+'player',JSON.stringify(user));
      if (token) localStorage.setItem(prefix+'admin',token);
      const Native=window.WebSocket;
      window.WebSocket=class extends Native {
        constructor(...args){
          super(...args);
          window.wsProbe=this;window.liveFrames=0;window.liveMode='';
          this.addEventListener('message',e=>{
            const m=JSON.parse(e.data);
            if(m.type==='scene'||m.type==='frame')window.liveFrames++;
            if(m.type==='scene'&&m.body.own?.[2])window.lastAck=m.body.own[2];
            if(m.type==='battle'){window.serverCount=m.body.rows.length;window.liveMode=m.body.settings.mode;}
          });
        }
      };
    },{code:group.code,token:role==='admin'?token:null,user:role==='phone'?people[index].player:null});
    if(role==='phone')await page.setViewportSize({width:844,height:390});
    const path=role==='admin'?'/admin/':'/games/'+game+'/'+(role==='tv'?'tv':ns==='wwyf'?'lobby':'phone')+'/';
    await page.goto(origin+path+'?g='+group.code,{waitUntil:'domcontentloaded'});
    return page;
  }
  const admin=await open('admin');
  await admin.locator('#warmupPanel > summary').click();
  await admin.locator('#battleServer:enabled').waitFor();
  assert.equal(await admin.isChecked('#battleServer'),false);
  async function toggle(on){
    await admin.locator('#battleServer').setChecked(on);
    const sent=admin.waitForResponse(r=>r.url().endsWith('/admin/battle') && r.request().method()==='POST');
    await admin.locator('#battleApply:enabled').click();
    assert.equal((await (await sent).json()).battle.settings.server,on);
  }
  await toggle(true);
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
      assert.equal((await current()).settings.server,true);
      assert.deepEqual(stuck,[]);
    }
  }
  await tv.close();
  const old=await phone.evaluate(()=>window.liveFrames);
  await phone.waitForFunction(n=>window.liveFrames>n+5,old);
  await phone.evaluate(()=>{window.previous=window.wsProbe;window.wsProbe.close();});
  await phone.waitForFunction(()=>window.wsProbe!==window.previous&&window.liveFrames>=4);
  await phone.locator('#pad.bbp-world').waitFor();
  assert.equal(trace.filter(p=>/battle-sync|mini\/inputs|rt-token|mini\/act|rt-status/.test(p)).length,0);
  for(const client of clients)client.socket.close();
  await toggle(false);
  await phone.waitForFunction(()=>document.querySelector('#bbViewStatus')?.textContent.includes('主持人'));
  assert.equal((await current()).settings.server,false);
  await context.close();
  assert.deepEqual(stuck,[]);
  console.log(JSON.stringify({game,players:20,acks:clients.length,noTV:true,lateTV:true,reconnect:true,returnedToTV:true}));
}
try{
  for(const ns of ['wwyf','undercover'])await run(ns);
}finally{
  await browser.close();
  server.close();
}
