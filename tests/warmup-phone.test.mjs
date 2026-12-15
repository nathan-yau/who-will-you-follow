import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

function phone(touch = false) {
  const elements = {}, animations = [];
  function node() {
    const attrs = new Map(), listeners = new Map(), classes = new Set();
    return {
      classList: {
        add(key) { classes.add(key); }, remove(...keys) { keys.forEach(k => classes.delete(k)); },
        toggle(key, on) { if (on) classes.add(key); else classes.delete(key); },
        contains(key) { return classes.has(key); },
      }, style: {setProperty(key,value){ this[key]=value; }},
      children: [],
      appendChild(child) { this.children.push(child); },
      append(value) { this.textContent = value; },
      replaceChildren() { this.children.length = 0; },
      addEventListener(type, fn) { listeners.set(type, fn); },
      click() { listeners.get('click')({ target: this }); },
      showModal() { this.open = true; }, close() { this.open = false; },
      setAttribute(key, value) { attrs.set(key, value); },
      getAttribute(key) { return attrs.get(key); },
      toggleAttribute(key, on) { this[key] = on; },
      querySelectorAll() { return [node(), node()]; },
    };
  }
  const root = { ...node(), querySelector(id) { return elements[id.slice(1)] ||= node(); } };
  const ctx = { document:{createElement: node,getElementById:()=>root}, performance:{now:()=>1000}, window: { innerWidth: 390, innerHeight: 844 }, navigator: { maxTouchPoints: touch ? 5 : 0 } };
  ctx.window.GNCharacterMotion = {
    attach(image, options) {
      assert.equal(image, elements.bbAvatar);
      assert.equal(options.size, 128);
      return {
        play(action, loop) { animations.push([action, loop]); },
        stop() { animations.push(['stop']); }, still(value) { animations.push(['still', value]); },
      };
    },
  };
  runInNewContext(read('shared/components/bubble-battle/catalog.js'), ctx);
  runInNewContext(read('shared/components/bubble-battle/phone.js'), ctx);
  const hud = ctx.window.GNBattlePhone(root, { avatar: id => id, name: () => 'Bunny' });
  function render(battle, row = { id: 'me', name: '阿晴・白兔', score: 5, rank: 2 }, nickname = '') {
    hud.render({ battle: { ...battle, rows: row ? [row] : [] }, row,
      player: { id: 'me', characterId: 'rabbit', nickname }, now: 1000, charges: [true, true] });
  }
  return { elements, render, hud, ctx, root, animations };
}

test('server connection notices never send players to find a TV and clear on reconnect', () => {
  const { hud, elements: el } = phone(true);
  const render = (mode, serverState) => hud.render({
    battle: { settings: { mode, server: true }, mode: 'play', rows: [] },
    player: { id: 'me', characterId: 'rabbit' }, now: 1000, charges: [true, true], serverState,
  });
  for (const mode of ['classic', 'adventure', 'tiles']) {
    render(mode, 'down');
    assert.equal(el.bbViewStatus.hidden, false);
    assert.match(el.bbViewStatus.textContent, /重試/);
    assert.doesNotMatch(el.bbViewStatus.textContent, /TV/);
    render(mode, 'ready');
    assert.equal(el.bbViewStatus.hidden, true);
  }
});

test('both phone hosts load adventure artwork and view before the shared controller', () => {
  for (const file of ['games/undercover/phone/index.html', 'games/who-will-you-follow/lobby/index.html']) {
    const scripts = Array.from(read(file).matchAll(/bubble-battle\/([\w-]+)\.js/g), m => m[1]);
    assert.deepEqual(scripts.slice(-5), ['adventure', 'adventure-backdrop', 'adventure-art', 'adventure-view', 'phone']);
    assert.ok(scripts.includes('motion'));
    assert.deepEqual(scripts.slice(-7,-5),['adventure-world','adventure-reactions']);
  }
});

test('adventure waits for landscape and a fresh scene, keeps personal controls when the view is off', () => {
  const { elements: el, hud, render, ctx, root } = phone(true);
  const syncs = [], packets = [], inputs = [];
  let init = 0, stop = 0, info, mode;
  ctx.window.GNAdventureView = (canvas, avatar, report) => {
    assert.equal(canvas, el.bbAdventure);
    assert.equal(avatar('rabbit'), 'rabbit');
    init++; info = report;
    return {
      showNames(value) { mode=value; },
      sync(b, id, show) { syncs.push([b.settings.mode, id, show]); },
      receive(p) { packets.push(p); }, input(...args) { inputs.push(args); }, stop() { stop++; },
    };
  };
  const adventure = { mode: 'play', settings: { mode: 'adventure', prank: 'coop' } };
  render(adventure);
  assert.equal(el.bbRotate.hidden, false);
  assert.match(el.bbRotateMode.textContent, /冒險/);
  assert.match(el.bbCarry.textContent, /拋我上去/);
  assert.deepEqual(syncs.at(-1), ['adventure', 'me', false]);
  ctx.window.innerWidth = 920;
  render(adventure);
  assert.deepEqual(syncs.at(-1), ['adventure', 'me', true]);
  assert.equal(el.bbNameChoice.hidden,false);
  assert.equal(mode,'focus');
  el.bbNamesAll.click();
  assert.equal(mode,'all');
  el.bbNamesOff.click();
  assert.equal(mode,'off');
  assert.equal(el.bbNamesAll.getAttribute('aria-pressed'),'false');
  assert.equal(el.bbNamesOff.getAttribute('aria-pressed'),'true');
  assert.equal(root.classList.contains('bbp-world'), false);
  const live = { ready: true, world: '雨林', item: '飛靴', held: true, charge: .5 };
  assert.equal(el.bbViewStatus.hidden,false);
  assert.match(el.bbViewStatus.textContent,/主持人/);
  assert.equal(el.bbEye.classList.contains('bbp-waiting'),true);
  adventure.leader = 'primary';
  render(adventure);
  assert.match(el.bbViewStatus.textContent,/連接遊戲畫面/);
  info(live);
  assert.equal(el.bbEye.classList.contains('bbp-waiting'),false);
  assert.equal(el.bbViewStatus.hidden,true);
  assert.equal(root.classList.contains('bbp-world'), true);
  assert.equal(el.bbB.textContent, '出擊');
  assert.equal(el.bbC.textContent, '放低');
  assert.equal(el.bbCharge.style.strokeDashoffset, '50');
  assert.equal(hud.readyB(1000),false,'cannot push while carrying');
  info({...live,held:false});
  hud.waitB(1000);
  assert.equal(hud.readyB(1180),false);
  assert.equal(hud.readyB(1559),false);
  assert.equal(hud.readyB(1560),true);
  info({...live,boss:true,action:'護盾',warning:true});
  assert.equal(el.bbB.textContent,'護盾');
  info(live);
  hud.direction(0, 90);
  assert.equal(el.bbC.textContent, '放低');
  hud.direction(0, -90);
  assert.equal(el.bbC.textContent, '拋出');
  hud.direction(-90, 0);
  assert.equal(el.bbC.textContent, '拋出');
  el.bbEye.click();
  assert.equal(root.classList.contains('bbp-world'), false);
  assert.equal(el.bbEye.getAttribute('aria-pressed'), 'false');
  assert.equal(el.bbItem.hidden, false);
  assert.equal(el.bbItemName.textContent, '飛靴');
  render(adventure);
  assert.equal(syncs.at(-1)[2], false);
  info({ ...live, chat: 4 });
  assert.equal(el.bbContext.textContent, '拋我上去！');
  el.bbEye.click();
  assert.equal(root.classList.contains('bbp-world'), false);
  info(live);
  assert.equal(root.classList.contains('bbp-world'), true);
  info({ ready: false });
  assert.equal(root.classList.contains('bbp-world'), false);
  assert.equal(el.bbViewStatus.hidden,false);
  assert.match(el.bbViewStatus.textContent,/重新連接/);
  info(live);
  assert.equal(root.classList.contains('bbp-world'), true);
  render({ ...adventure, settings: { mode: 'adventure', prank: 'party', phoneView: false } });
  assert.equal(root.classList.contains('bbp-world'), false);
  assert.equal(el.bbEye.disabled, true);
  assert.equal(el.bbViewStatus.hidden,true);
  assert.equal(el.bbNameChoice.hidden,true);
  assert.equal(el.bbB.textContent, '推人');
  assert.equal(syncs.at(-1)[2], false);
  hud.onScene({ adventure: 1 });
  hud.onInput('a', 10, 20);
  assert.deepEqual(packets, [{ adventure: 1 }]);
  assert.deepEqual(inputs, [['a', 10, 20]]);
  info({ ...live, bubble: true });
  assert.equal(el.bbA.textContent, '飄近');
  assert.equal(el.bbB.textContent, '求救');
  assert.ok(el.actionC.hidden && el.bbItem.hidden);
  info({ ...live, carried: true });
  assert.match(el.bbA.textContent, /掙脫/);
  assert.ok(el.actionC.hidden && el.bbItem.hidden);
  info({ ...live, boss: true });
  assert.equal(el.bbB.textContent, '出擊');
  assert.ok(el.actionC.hidden);
  render({ mode: 'play', settings: { mode: 'tiles' } });
  hud.onScene({ adventure: 1 });
  assert.equal(packets.length, 1);
  assert.equal(stop, 1);
  assert.equal(init, 1);
  assert.ok(el.bbItem.hidden);
  assert.equal(el.bbB.textContent, '衝刺');
});

test('controller-only fallback uses TV status, exposes all quick chats and closes on pause', () => {
  const { hud, render, elements: el } = phone();
  const adventure = { mode: 'play', settings: { mode: 'adventure', prank: 'chaos' } };
  render(adventure, { status: '拿住磁石' });
  assert.equal(el.bbEye.disabled, true);
  assert.equal(el.bbItem.hidden, false);
  assert.equal(el.bbItemName.textContent, '磁石');
  render(adventure, { status: '抱緊隊友' });
  assert.equal(el.bbItem.hidden, true);
  assert.equal(el.bbC.textContent, '放低');
  const messages = [];
  hud.setChatHandler(n => messages.push(n));
  for (let i = 1; i <= 12; i++) {
    el.bbChat.click();
    el['bbSay' + i].click();
    assert.equal(el.bbQuickChat.open, false);
  }
  assert.deepEqual(messages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  el.bbChat.click();
  render({ ...adventure, mode: 'paused' });
  assert.equal(el.bbQuickChat.open, false);
  assert.equal(el.bbStatus.textContent, '暖場暫停');
});

test('wordless controls use the real aim, three confirmed escape steps and the active power ring', () => {
  const { hud, render, elements: el, ctx } = phone();
  let scene;
  ctx.window.GNAdventureView = (_canvas,_avatar,report) => { scene = report; return { sync(){}, stop(){} }; };
  ctx.window.GNAdventure = { items:{6:'羽毛斗篷',11:'雷電鞋'} };
  render({mode:'play',settings:{mode:'adventure',phoneView:false}});
  const live = {ready:true,held:true,canLift:false};
  const glyph = key => el['bbIcon'+key].getAttribute('data-icon');
  scene(live);
  assert.equal(glyph('C'),'put');
  hud.direction(-70,0);
  assert.equal(glyph('C'),'toss');
  assert.ok(el.bbIconC.classList.contains('bbp-mirror'));
  hud.direction(70,0);
  assert.ok(!el.bbIconC.classList.contains('bbp-mirror'));
  hud.direction(0,-80);
  assert.equal(glyph('C'),'lob');
  for(let n=0;n<3;n++){
    scene({ready:true,carried:true,escape:n});
    assert.equal(el.bbEscape.getAttribute('data-count'),String(n));
    assert.equal(glyph('A'),'escape');
    assert.ok(el.actionB.hidden && el.actionC.hidden);
  }
  scene({ready:true,item:'冰晶',power:6,powerTenths:60,jump:'再按滑翔',canLift:true});
  assert.equal(glyph('A'),'feather');
  assert.equal(glyph('C'),'hands');
  assert.equal(glyph('Item'),'ice');
  assert.ok(el.bbEscape.hidden && !el.actionB.hidden && !el.actionC.hidden);
  assert.equal(el.bbPowerTime.style.strokeDashoffset,'25');
  scene({ready:true,power:11,powerTenths:40,jump:'再按衝刺'});
  assert.equal(glyph('A'),'dash');
  assert.equal(el.bbPowerTime.style.strokeDashoffset,'50');
  scene({ready:true,boss:true,action:'開掣'});
  assert.equal(glyph('B'),'press');
  assert.ok(el.bbPower.hidden);
  el.bbHelp.click();
  assert.equal(el.bbLegend.children[1].textContent,'B 開掣');
  render({mode:'play',settings:{mode:'paint'}});
  assert.equal(glyph('A'),'spray');
  assert.equal(glyph('B'),'roll');
});

test('avatar loops are stable across snapshots, stop on exit and resume after reset', () => {
  const { hud, render, animations, elements: el } = phone();
  const play = { mode: 'play', settings: { mode: 'tiles' } };
  render(play); render(play);
  hud.direction(100, 0); hud.direction(90, 20); render(play);
  hud.feedback(el.actionA, true, 'a');
  hud.feedback(el.actionB, false, 'b');
  hud.direction(0, 0);
  render(play, { status: '掉落 · 下輪再來' });
  render(play, { status: '掉落 · 下輪再來' });
  el.bbMotion.click(); el.bbMotion.click();
  hud.reset(); render(play);
  assert.deepEqual(animations, [
    ['idle', true], ['run', true], ['jump', false], ['idle', true], ['fall', false],
    ['still', true], ['still', false], ['stop'], ['idle', true],
  ]);
});

test('possession changes both soccer icons and motions, and each mode supplies appropriate action feedback', () => {
  const { hud, render, animations, elements: el } = phone();
  const inputs = [
    ['soccer', '紅隊 → 衝刺截球', 'dash', 'dodge'],
    ['soccer', '紅隊 → 帶球 · 射門或傳球', 'kick', 'kick'],
    ['paint', '藍隊', 'cast', 'dodge'], ['crown', '持冠', 'dash', 'dodge'],
    ['giant', '挑戰者', 'dash', 'guard'], ['giant', '王 6/12', 'dash', 'cast'],
    ['infection', '倖存者', 'dash', 'guard'], ['infection', '感染者 · 到綠站', 'dash', 'cast'],
  ];
  let soccer;
  for (const [mode, status, first, second] of inputs) {
    render({ mode: 'play', settings: { mode } }, { status });
    hud.feedback(el.actionA, true, 'a'); hud.feedback(el.actionB, true, 'b');
    assert.deepEqual(animations.slice(-2), [[first, false], [second, false]]);
    if (mode === 'soccer') {
      const icons = [el.bbIconA.innerHTML, el.bbIconB.innerHTML];
      if (!soccer) {
        assert.deepEqual([el.bbA.textContent, el.bbB.textContent], ['衝刺', '閃避']);
        soccer = icons;
      } else {
        assert.deepEqual([el.bbA.textContent, el.bbB.textContent], ['射門', '傳球']);
        assert.ok(icons.every((markup, i) => markup !== soccer[i]));
      }
    }
  }
  render({ mode: 'play' });
  hud.feedback(el.dash, true, 'dash'); hud.feedback(el.dodge, true, 'dodge');
  render({ mode: 'play' }, { popUntil: 1200 });
  render({ mode: 'play' }, { popUntil: 1200 });
  assert.deepEqual(animations.slice(-3), [['dash', false], ['dodge', false], ['hit', false]]);
});

test('settings close on pause so a player cannot miss a ceremony', () => {
  const { render, elements: el } = phone();
  render({ mode: 'play' });
  el.bbHelp.click();
  assert.equal(el.bbSettings.open, true);
  render({ mode: 'paused' });
  assert.equal(el.bbSettings.open, false);
});

test('all six party games use their own labels, player colour and public status, only touch soccer needs rotation', () => {
  const { hud, render, elements: el, ctx } = phone(true);
  for (const mode of ['crown', 'soccer', 'paint', 'tiles', 'giant', 'infection']) {
    const def = ctx.window.GNPartyCatalog[mode];
    const status = mode === 'soccer' ? '紅隊 → 帶球' : '紅隊';
    render({ mode: 'play', settings: { mode } }, { name: '阿晴', status, color: '#ff6a73', score: 9 });
    assert.equal(el.bbTitle.textContent, def.title);
    assert.equal(el.bbA.textContent, def.a);
    assert.equal(el.bbB.textContent, mode === 'giant' || mode === 'infection' ? '護盾' : def.b);
    assert.equal(el.bbTeam.textContent, status);
    assert.equal(el.bbColor.style.backgroundColor, '#ff6a73');
    assert.equal(String(el.bbScore.textContent), '9');
    assert.equal(el.bbName.textContent, '阿晴');
    assert.equal(hud.needsTurn(mode), mode === 'soccer');
    assert.equal(el.bbRotate.hidden, mode !== 'soccer');
  }
  render({ mode: 'paused', settings: { mode: 'soccer' } });
  assert.equal(el.bbRotate.hidden, true);
  assert.equal(el.bbStatus.textContent, '暖場暫停');
  ctx.window.innerWidth = 920;
  render({ mode: 'play', settings: { mode: 'soccer' } });
  assert.equal(el.bbRotate.hidden, true);
  assert.equal(phone(false).hud.needsTurn('soccer'), false);
});

test('a portrait hint is requested on direct landscape exits only and consumed once on the destination', () => {
  const { ctx, root, hud } = phone(true);
  const data = new Map(), hints = [];
  ctx.GameGroup = ctx.window.GameGroup = { key: key => key };
  ctx.sessionStorage = {
    setItem: (key, value) => data.set(key, value), getItem: key => data.get(key), removeItem: key => data.delete(key),
  };
  ctx.document = {
    getElementById: () => null, body: { appendChild: el => hints.push(el) },
    createElement: () => ({ querySelector: () => ({ addEventListener() {} }) }),
  };
  ctx.setTimeout = ctx.window.addEventListener = () => {};
  hud.exit(true);
  assert.equal(data.size, 0, 'portrait needs no hint');
  ctx.window.innerWidth = 920;
  root.hidden = true;
  hud.exit(true);
  assert.equal(data.size, 0, 'a quiet lobby or another round needs no hint');
  root.hidden = false;
  hud.exit(true);
  assert.equal(data.size, 1);
  const source = read('shared/components/bubble-battle/phone.js');
  runInNewContext(source, ctx);
  assert.equal(data.size, 0);
  runInNewContext(source, ctx);
  assert.equal(hints.length, 1);
});

test('ceremony only reveals the personal result once announced, including ties, replay and the final photo', () => {
  const { elements: el, render, animations } = phone();
  const scenes = [
    { type: 'rank', title: '季軍', ids: ['third'] },
    { type: 'rank', title: '亞軍', ids: ['me', 'friend'] },
    { type: 'award', title: '連擊王', reason: '連續擊破 4 人', ids: ['me'] },
    { type: 'photo', title: '暖場大合照', ids: ['me', 'friend', 'third'] },
  ];
  const show = step => ({ mode: 'show', show: { kind: 'both', scenes, step } });
  render(show(0));
  assert.doesNotMatch(el.bbNote.textContent, /名|擊破/);
  assert.equal(el.bbMedal.hidden, true);
  render(show(1));
  render(show(1));
  assert.deepEqual(animations, [['idle', true], ['win', false]]);
  assert.equal(el.bbNote.textContent, '第 2 名');
  for (const i of [2, 3]) {
    render(show(i));
    assert.equal(el.bbStatus.textContent, '連擊王');
    assert.equal(el.bbNote.textContent, '第 2 名 · 連續擊破 4 人');
    assert.equal(el.bbMedal.hidden, false);
  }
  render(show(0));
  assert.equal(el.bbMedal.hidden, true);
  render({ ...show(2), sealing: true });
  assert.equal(el.bbStatus.textContent, '暖場暫停');
  render({ mode: 'show', show: { kind: 'awards', scenes: scenes.slice(2), step: 1 } });
  assert.equal(el.bbNote.textContent, '連續擊破 4 人');
  render(show(3), null);
  assert.equal(el.bbMedal.hidden, true);
  assert.equal(el.bbScore.textContent, '–');
});

test('the personal HUD uses text, falls back to the roster and expires TV effects locally', () => {
  const { elements: el, render } = phone();
  const play = { mode: 'play' };
  render(play, null);
  assert.equal(el.bbName.textContent, 'Bunny');
  render(play, null, '阿晴');
  assert.equal(el.bbName.textContent, '阿晴');
  render(play, { name: '<b>test</b>', popUntil: 1750 });
  assert.equal(el.bbName.textContent, '<b>test</b>');
  assert.equal(el.bbStatus.textContent, '復活中');
  assert.equal(el.bbTime.textContent, '0.8 秒');
  render(play, { safeUntil: 2200 });
  assert.equal(el.bbStatus.textContent, '復活保護');
  render(play, { item: 'star', itemUntil: 1800 });
  assert.equal(el.bbStatus.textContent, '幸運星');
  render(play, { item: 'star', itemUntil: 999 });
  assert.equal(el.bbTime.textContent, '');
  assert.equal(el.bbStatus.textContent, '');
  assert.match(el.bbRules.textContent, /右掣/);
});

test('the picker sends optional names only for individual registration and permits explicit clearing', async () => {
  const calls = [], night = { joinMode: 'individual', active: 'undercover' };
  const ctx = { window: {}, GameNight: { current: night }, GameAPI: {
    playerHeaders: () => ({}), setPlayer() {},
    platform: async (method, path, body) => { calls.push(body); return { player: { id: 'me', characterId: 'rabbit' } }; },
  } };
  runInNewContext(read('platform/js/entry.js'), ctx);
  const { choose } = ctx.window.GameEntry;
  await choose(night, 'rabbit', '阿晴');
  await choose(night, 'rabbit', '');
  await choose(night, 'rabbit');
  night.joinMode = 'team';
  await choose(night, 'rabbit', 'ignored');
  assert.equal(calls[0].nickname, '阿晴');
  assert.equal(calls[1].nickname, '');
  assert.equal(Object.hasOwn(calls[2], 'nickname'), false);
  assert.equal(Object.hasOwn(calls[3], 'nickname'), false);
});
