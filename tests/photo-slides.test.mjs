import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

function load(script, globals = {}) {
  globals.window = globals;
  vm.runInNewContext(readFileSync(new URL('../' + script, import.meta.url), 'utf8'), globals);
  return globals;
}
const plannerPath = 'games/photo-slides/js/planner.js';
const { SlidePlanner: planner } = load(plannerPath);
const arity = { opening:[1], full:[1], split:[2], float:[2,3], film:[4,5], portraits:[3],
  wall:[5,6,7,8], spotlight:[1], chapter:[1], closing:[1] };
const options = { layout:'auto', chapters:false, captions:true };
const pictures = slides => Array.from(slides).flatMap(s=>s.items);
const layouts = slides => Array.from(slides, s=>s.layout);
const landscape = { width:1920, height:1080 };
const portrait = { width:900, height:1400 };

test('dinner loop uses each real file once, without crossing events or adding samples', () => {
  for (let count=0; count<70; count++) {
    const rows = Array.from({length:count},(_,i)=>({
      id:i+1, event:i%19===18?'b':'a', date:'2026', ...(i%13<4 ? portrait : landscape)
    }));
    for (const layout of ['auto','single']) {
      const slides = planner.plan(rows, {...options,layout});
      assert.deepEqual(pictures(slides), rows);
      for (const slide of slides) {
        assert.ok(!slide.preview);
        assert.ok(slide.items.every(row=>row.event===slide.title));
        assert.ok(arity[slide.layout].includes(slide.items.length));
        if (layout==='single') assert.equal(slide.items.length,1);
      }
    }
  }
});

test('smart layout preserves phone triptychs and panoramas, and pairs mixed orientations', () => {
  const panorama = {width:4000,height:1000};
  const rows = [landscape,portrait,portrait,portrait,panorama,landscape,portrait];
  assert.deepEqual(layouts(planner.plan(rows)), ['full','portraits','spotlight','split']);
  assert.deepEqual(layouts(planner.plan(rows,{layout:'single'})),
    ['full','spotlight','spotlight','spotlight','spotlight','full','spotlight']);
  const album = Array(16).fill(landscape);
  const sequence = ['full','split','float','film','spotlight','wall'];
  assert.deepEqual(layouts(planner.plan(album)), sequence);
  const phones = planner.plan(Array(18).fill(portrait));
  assert.ok(phones.some(s=>s.layout==='portraits') && phones.some(s=>s.layout==='spotlight'));
});

test('only sufficiently large, named or dated events get chapters, and captions can be suppressed', () => {
  const rows = ['旅行','旅行','旅行','','','','','聚餐'].map((event,i)=>({
    event, id:i+1, date:i===7?'':'2026 · 0'+(i<3?'6':i===6?'8':'7')+' · 0'+(i+1)
  }));
  const show = planner.plan(rows,{chapters:true,bookends:true});
  assert.equal(show[0].layout,'opening');
  assert.equal(show.at(-1).layout,'closing');
  const chapters = show.filter(s=>s.layout==='chapter');
  assert.deepEqual(Array.from(chapters,s=>s.title),['旅行','2026 年 7 月']);
  assert.ok(chapters.every(s=>!s.date));
  const body = show.filter(s=>!['opening','closing','chapter'].includes(s.layout));
  assert.deepEqual(pictures(body),rows);
  assert.ok(body.every(s=>s.items.every(r=>r.date.slice(0,9)===s.items[0].date.slice(0,9))));
  assert.ok(body.some(s=>s.items.length>1 && !s.date));
  const clean = planner.plan(rows,{chapters:true,captions:false});
  assert.ok(clean.every(s=>!s.title&&!s.date&&s.layout!=='chapter'));
  assert.deepEqual(layouts(clean),layouts(body));
  assert.equal(planner.plan([],{bookends:true}).length,0);
});

test('automatic timing allows more reading time for collages, with a fixed pace override', () => {
  const album = Array(18).fill(landscape);
  for (const seconds of ['6','7','8']) {
    const adaptive = planner.plan(album,{seconds,adaptive:true});
    assert.ok(adaptive.every(s=>s.items.length===1 ? s.duration===Number(seconds)*1000 :
      s.duration>=9000 && s.duration<=12000));
    assert.ok(adaptive.at(-1).duration>adaptive[1].duration);
    const fixed = planner.plan(album,{seconds,adaptive:false,bookends:true});
    assert.ok(fixed.every(s=>s.duration===Number(seconds)*1000));
  }
});

function fakeImages() {
  const active = new Map(), pending = new Map(), loaded = [];
  const { SlidePlanner } = load(plannerPath,{
    URL:{
      createObjectURL(file) {
        const uri = 'blob:'+file.id;
        active.set(uri,file);
        loaded.push(file.id);
        return uri;
      },
      revokeObjectURL(uri) { active.delete(uri); }
    },
    Image:class {
      set src(uri) {
        const file = active.get(uri);
        pending.set(file.id,()=>{
          this.naturalWidth = file.width;
          this.naturalHeight = file.height;
          if (!file.width) this.onerror();
          else this.onload();
        });
      }
    }
  });
  async function finish(id) {
    pending.get(id)();
    pending.delete(id);
    await new Promise(resolve=>setImmediate(resolve));
  }
  return { SlidePlanner, active, finish, loaded };
}

test('file preparation limits concurrent reads, skips a bad file and releases temporary URLs', async () => {
  const { SlidePlanner, active, finish, loaded } = fakeImages();
  const rows = [landscape,{},portrait,portrait,portrait].map((size,i)=>({id:i+1,file:{id:i+1,...size}}));
  const progress = [];
  const result = SlidePlanner.prepare(rows,options,(done,total)=>progress.push([done,total]));
  assert.deepEqual(loaded,[1,2]);
  for (const id of [2,3,4,5,1]) {
    await finish(id);
    assert.ok(active.size<=2);
  }
  const slides = await result;
  assert.deepEqual(layouts(slides),['full','portraits']);
  assert.deepEqual(pictures(slides).map(r=>r.id),[1,3,4,5]);
  assert.deepEqual(progress,[[1,5],[2,5],[3,5],[4,5],[5,5]]);
  assert.equal(active.size,0);
  assert.ok(rows.every(r=>!r.width && !r.height));
  await SlidePlanner.prepare(rows.filter(r=>r.id!==2),options);
  assert.deepEqual(loaded,[1,2,3,4,5]);
});

test('cancelling album preparation drops in-flight results and stops requesting files', async () => {
  const { SlidePlanner, active, finish, loaded } = fakeImages();
  const rows = Array.from({length:20},(_,id)=>({id,file:{id,...landscape}}));
  let stopped = false;
  const result = SlidePlanner.prepare(rows,options,()=>assert.fail('stale progress'),()=>stopped);
  stopped = true;
  await finish(0);
  await finish(1);
  assert.equal((await result).length,0);
  assert.deepEqual(loaded,[0,1]);
  assert.equal(active.size,0);
});

test('the preview offers all ten layouts and is kept apart from real photo planning', () => {
  const { PhotoDeck:deck } = load('games/photo-slides/js/deck.js', { SlidePlanner:planner, ChristmasArt:{} });
  const photos = [landscape,portrait];
  for (const style of ['christmas','cute-christmas','aurora','watercolor']) {
    const demo = deck.demo(style);
    assert.deepEqual(layouts(demo).sort(),Object.keys(arity).sort());
    assert.ok(demo.every(s=>s.style===style && s.preview && arity[s.layout].includes(s.items.length)));
    const real = deck.plan(photos,{...options,style});
    assert.deepEqual(pictures(real),photos);
    assert.ok(real.every(s=>s.style===style && !s.preview));
  }
});

function fakeAlbum() {
  const urls = [], revoked = [], fields = [{},{webkitdirectory:true},{}], buttons = {};
  const dialog = {
    setAttribute(){}, close(){}, showModal(){},
    querySelector(sel){ return buttons[sel] ||= {}; },
    querySelectorAll(sel){ return sel==='input'?fields:[]; }
  };
  const {PhotoLibrary:library} = load('shared/photos/library.js', {
    document:{createElement:()=>dialog, body:{appendChild(){}}},
    location:{protocol:'file:'}, confirm:()=>true, crypto:webcrypto, TextEncoder,
    URL:{createObjectURL(file){urls.push(file);return 'blob:'+urls.length;},revokeObjectURL(url){revoked.push(url);}}
  });
  async function choose(files) {
    library.pick();
    const changed = new Promise(resolve=>{
      const off=library.onChange(()=>{off();resolve();});
    });
    fields[1].files=files; fields[1].onchange();
    await changed;
  }
  return {library,choose,revoked};
}
test('local album sorts naturally, reuses stable IDs, releases old URLs and keeps filenames out of questions',async () => {
  const {library,choose,revoked} = fakeAlbum();
  await library.ready;
  const photos = [11,1,2,10,9,3,6,7,4,5].map(i=>({
    name:'private-'+i+'.jpg',size:i,lastModified:42,webkitRelativePath:'album/2026-07-12 私人旅行/private-'+i+'.jpg'
  }));
  await choose([...photos,{name:'.hidden.jpg'},{name:'notes.txt'}]);
  assert.equal(library.count,10);
  assert.equal(library.get(2).name,'private-2.jpg');
  assert.equal(library.get(1).event,'私人旅行');
  assert.equal(library.get(1).date,'2026 · 07 · 12');
  assert.equal(library.url(1),library.url(1));
  const id = library.album;
  const questions = library.questions();
  assert.equal(new Set(questions.map(q=>q.photo)).size,8);
  assert.doesNotMatch(JSON.stringify(questions),/private|私人|2026|blob:|jpg/);
  for (const q of questions) {
    assert.equal(q.choices[q.answer],q.photo);
    assert.equal(new Set(q.choices).size,4);
    assert.ok(q.extras.every(i=>!q.choices.includes(i)));
  }
  await choose(photos.reverse());
  assert.equal(library.album,id);
  assert.deepEqual(revoked,['blob:1']);
  await choose(photos.slice(0,2));
  assert.notEqual(library.album,id);
  assert.equal(library.questions()[0].choices.length,2);
  await choose(photos.slice(0,1));
  assert.equal(library.questions().length,0);
});
