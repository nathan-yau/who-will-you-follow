import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const markup = read('admin/index.html');
const source = read('platform/js/warmup-admin.js');
const lanSource = read('platform/js/warmup-lan.js');

// Exercise the production report panel with a controlled refresh and no network.
function host(confirm = () => assert.fail('unexpected confirmation')) {
  function element() {
    return {
      hidden: false, children: [], focus() {}, classList: { toggle() {} },
      addEventListener(key, fn) { this[key] = fn; },
      setAttribute(key, value) { this[key] = value; },
      getAttribute(key) { return this[key]; },
      replaceChildren(fragment) { this.children = fragment?.children || []; },
      appendChild(child) { this.children.push(child); },
      insertCell() { const td = element(); this.children.push(td); return td; },
    };
  }
  const ids = Object.fromEntries([...markup.matchAll(/ id="([^"]+)"/g)].map(m => [m[1], element()]));
  const store = new Map();
  const ctx = {
    window: {}, GameGroup: { adminToken: () => 'test', key: k => 'test.' + k },
    GameCatalog: { destination: (game, role) => '/' + game.api + '/' + role + '/?g=test' },
    localStorage: {
      getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k),
    },
    document: { ...element(), getElementById: id => ids[id], createElement: element, createDocumentFragment: element },
    WWYF: {}, setTimeout() {}, clearTimeout() {},
  };
  runInNewContext(read('shared/components/bubble-battle/catalog.js'), ctx);
  runInNewContext(lanSource, ctx);
  runInNewContext(source, ctx);
  const view = ctx.window.WarmupAdmin.mount(() => '小兔', () => assert.fail('unexpected logout'), confirm);
  view.setGame({ api: 'wwyf', name: '遊戲', waitingScreen: 'bubble-battle@v2' });
  ids.warmupPanel.open = true;
  const writes = [];
  async function show(metrics, gameId = 'new', rt = { on: true, active: true, hasKey: true }, phase = 'lobby') {
    ctx.WWYF.requestNs = async (api, method, path, data) => {
      if (method === 'POST' && path === '/admin/local-refresh') {
        writes.push([api, path, { ...data }]);
        rt.localRoom += '-rotated';
      } else if (method === 'POST') {
        writes.push([api, path, data.on]);
        rt[path === '/admin/local' ? 'local' : 'on'] = data.on;
      }
      return { phase, gameId: 'new', rt, report: { gameId, metrics } };
    };
    ids.warmupPanel.toggle();
    await new Promise(setImmediate);
    assert.equal(ids.warmupReport.hidden, false);
  }
  return { ids, show, writes, store, ctx, view };
}

const lanEnabled = () => ({ on: true, hasKey: true, local: true, localRoom: 'room' });

// The host must render the server's snapshot. A click does not locally advance
// the animation, change the score or call any main-game action.
async function battleHost(confirm) {
  const h = host(confirm);
  const calls = [];
  const battle = {
    version: 3, epoch: 7, mode: 'play', joined: 20, active: 17, capacity: 24, ready: true,
    settings: { items: 5, leaderboard: true, fx: 'normal', music: 0, sound: 35 },
  };
  const state = { battle, gameId: 'a', phase: 'lobby', rt: { on: true } };
  h.ctx.WWYF.requestNs = async (api, method, path, body, headers) => {
    const payload = body && JSON.parse(JSON.stringify(body));
    calls.push({ api, method, path, payload, token: headers['X-Admin-Token'] });
    if (method === 'POST' && payload.version !== battle.version) throw { status: 409 };
    return structuredClone(state);
  };
  async function poll() {
    h.view.sync();
    await new Promise(setImmediate);
  }
  await poll();
  return { ...h, poll, state, battle, calls, last: () => calls.at(-1).payload };
}

test('warm-up attendance, TV readiness and group links follow the active game and lobby', async () => {
  const { ids, view, poll, state, battle, calls } = await battleHost();
  assert.equal(ids.battleJoined.textContent, '20');
  assert.equal(ids.battleActive.textContent, '17');
  assert.equal(ids.battleCapacity.textContent, '24');
  assert.equal(ids.battleCapacityHint.textContent, '');
  assert.equal(ids.battleMain.href, '/wwyf/admin/?g=test#live');
  assert.equal(ids.battleTV.href, '/wwyf/tv/?g=test');
  assert.equal(ids.battleNoTV.hidden, true);
  assert.match(markup, /id="battleAddCharacter" data-host-go="characters"/);
  battle.ready = false;
  battle.capacity = 18;
  await poll();
  assert.match(ids.battleCapacityHint.textContent, /24/);
  assert.equal(ids.battleNoTV.hidden, false);
  assert.equal(ids.battleShow.disabled, true);
  battle.ready = true;
  battle.rows = [];
  await poll();
  assert.equal(ids.battleShow.disabled, true);
  state.phase = 'howto';
  delete state.battle;
  await poll();
  assert.equal(ids.battleHost.hidden, true);
  assert.equal(ids.battlePause.disabled, true);
  view.setGame({ api: 'undercover', waitingScreen: 'bubble-battle@v2' });
  assert.equal(ids.battleMain.href, '/undercover/admin/?g=test#live');
  view.setGame(null);
  assert.equal(ids.warmupPanel.hidden, true);
  await ids.battleShow.onclick();
  await ids.battlePause.onclick();
  assert.equal(calls.some(c => c.method === 'POST'), false);
});

test('settings preserve a draft across polls, allow 0 items and independent volume, and submit only edits', async () => {
  const { ids, poll, battle, calls, last } = await battleHost();
  assert.equal(ids.battleMusicLevel.textContent, '靜音');
  assert.equal(ids.battleSoundLevel.textContent, '35%');
  assert.equal(ids.battleApply.disabled, true);
  ids.battleItems.value = '0';
  ids.battleItems.onchange();
  ids.battleSound.value = '0';
  ids.battleSound.oninput();
  ids.battleLeaderboard.checked = false;
  ids.battleLeaderboard.onchange();
  ids.battleFx.value = 'low';
  ids.battleFx.onchange();
  battle.settings.music = 80;
  battle.version++;
  await poll();
  assert.equal(ids.battleMusicLevel.textContent, '80%');
  assert.equal(ids.battleItems.value, '0');
  assert.equal(ids.battleSoundLevel.textContent, '靜音');
  assert.equal(ids.battleApply.disabled, false);
  assert.equal(calls.some(c => c.method === 'POST'), false);
  await ids.battleForm.onsubmit({ preventDefault() {} });
  assert.deepEqual(calls.at(-1), {
    api: 'wwyf', method: 'POST', path: '/admin/battle', token: 'test',
    payload: { gameId: 'a', epoch: 7, version: 4, action: 'settings',
      settings: { items: 0, sound: 0, leaderboard: false, fx: 'low' } },
  });
  Object.assign(battle.settings, last().settings);
  await poll();
  assert.equal(ids.battleApply.disabled, true);
  assert.match(ids.battleOptionSummary.textContent, /已關閉/);
  ids.battleItems.value = '5';
  ids.battleItems.oninput();
  ids.battleUndo.onclick();
  assert.equal(ids.battleItems.value, '0');
  assert.equal(ids.battleApply.disabled, true);
  ids.battleMusic.value = '100';
  ids.battleMusic.oninput();
  battle.epoch++;
  await poll();
  assert.equal(ids.battleMusic.value, '80');
  assert.equal(ids.battleApply.disabled, true);
});

test('server mode probes the deployment only on apply, retains drafts on failure and can always switch back', async () => {
  const { ids, ctx, poll, state, battle, calls, last } = await battleHost();
  const probes = [];
  let protocol = 0;
  ctx.fetch = async (route, options) => {
    probes.push([route, options.cache, options.credentials]);
    return { ok: true, json: async () => ({ ok: true, protocol }) };
  };
  const apply = () => ids.battleForm.onsubmit({ preventDefault() {} });
  assert.equal(ids.battleServer.checked, false);
  ids.battleServer.checked = true;
  ids.battleServer.onchange();
  await poll();
  assert.deepEqual(probes, []);
  assert.equal(ids.battleServer.checked, true);
  await apply();
  assert.deepEqual(probes, [['/warmup-live', 'no-store', 'omit']]);
  assert.equal(calls.some(c => c.method === 'POST'), false);
  assert.equal(ids.battleServerStatus.hidden, false);
  assert.match(ids.battleServerStatus.textContent, /未套用/);
  assert.equal(ids.battleApply.disabled, false);
  protocol = 1;
  await apply();
  assert.deepEqual(last(), { gameId: 'a', epoch: 7, version: 3, action: 'settings', settings: { server: true, hybrid: false } });
  Object.assign(battle.settings, last().settings);
  battle.joined = 0; battle.ready = false;
  state.rt = { ...lanEnabled(), active: true, localReady: true };
  state.report = { gameId: 'a', metrics: { fps: 60, players: [{ id: 'p1', via: 'rtc' }] } };
  await poll();
  assert.match(ids.battleState.textContent, /待命/);
  assert.match(ids.warmupReason.textContent, /毋須主 TV/);
  for (const id of ['battleNoTV', 'warmupAbly', 'warmupLocal', 'warmupLanPanel', 'warmupDiagnostics', 'battleServerStatus']) {
    assert.equal(ids[id].hidden, true, id);
  }
  assert.equal(ids.warmupFPS.textContent, '');
  assert.equal(ids.warmupOn.disabled, true);
  battle.joined = 1;
  await poll();
  assert.match(ids.battleState.textContent, /等待伺服器/);
  battle.ready = true;
  await poll();
  assert.match(ids.warmupTV.textContent, /伺服器已連線/);
  ids.battleTVHost.checked = true;
  ids.battleTVHost.onchange();
  await apply();
  assert.equal(probes.length, 2);
  assert.deepEqual(last().settings, { server: false, hybrid: false });
  Object.assign(battle.settings, last().settings);
  await poll();
  assert.equal(ids.warmupAbly.hidden, false);
  assert.equal(ids.warmupLocal.hidden, false);
  assert.equal(ids.warmupOn.disabled, false);
});

test('host choice survives refresh as a unit, including switching between both server modes', async () => {
  const { ids, ctx, battle, poll, calls, last } = await battleHost();
  const hosts = [ids.battleTVHost, ids.battleServer, ids.battleHybrid];
  const select = el => { el.checked = true; el.onchange(); };
  const apply = () => ids.battleForm.onsubmit({ preventDefault() {} });
  assert.equal(markup.match(/type="radio" name="battleHost"/g).length, 3);
  assert.deepEqual(hosts.map(h => h.checked), [true, false, false]);
  battle.settings.server = true; // Previous version, no hybrid flag.
  await poll();
  assert.deepEqual(hosts.map(h => h.checked), [false, true, false]);
  select(ids.battleHybrid);
  assert.equal(ids.battleHostChange.hidden, false);
  assert.match(ids.battleServerHint.textContent, /混合模式.*Netlify.*Ably/);
  ids.battleUndo.onclick();
  assert.deepEqual(hosts.map(h => h.checked), [false, true, false]);
  assert.equal(ids.battleHostChange.hidden, true);
  select(ids.battleHybrid);
  battle.sealing = true;
  await poll();
  assert.ok(hosts.every(h => h.disabled));
  assert.equal(ids.battleApply.disabled, true);
  battle.sealing = false;
  battle.version++;
  await poll();
  assert.deepEqual(hosts.map(h => h.checked), [false, false, true]);
  assert.equal(calls.some(c => c.method === 'POST'), false);
  let probes = 0;
  ctx.fetch = async () => ({ ok: ++probes > 1, json: async () => ({ ok: true, protocol: 1 }) });
  await apply();
  assert.equal(calls.some(c => c.method === 'POST'), false);
  assert.equal(ids.battleServerStatus.hidden, false);
  assert.equal(ids.battleHybrid.checked, true);
  await apply();
  assert.deepEqual(last(), { gameId: 'a', epoch: 7, version: 4, action: 'settings', settings: { server: true, hybrid: true } });
  Object.assign(battle.settings, last().settings);
  await poll();
  assert.equal(ids.battleHostChange.hidden, true);
  assert.equal(ids.battleApply.disabled, true);
  assert.match(ids.battleOptionSummary.textContent, /Hybrid/);
  ids.battleMusic.value = '50';
  ids.battleMusic.oninput();
  await apply();
  assert.equal(probes, 2);
  assert.deepEqual(last().settings, { music: 50 });
  ids.battleUndo.onclick();
  select(ids.battleServer);
  await apply();
  assert.equal(probes, 3);
  assert.deepEqual(last().settings, { server: true, hybrid: false });
  select(ids.battleTVHost);
  await apply();
  assert.deepEqual(last().settings, { server: false, hybrid: false });
  assert.equal(probes, 3);
});

test('Hybrid uses server readiness, opt-in direct connection and signed-in TV preview metrics', async () => {
  const { ids, battle, state, poll } = await battleHost();
  Object.assign(battle.settings, { server: true, hybrid: true });
  state.rt = { ...lanEnabled(), active: true, localReady: true };
  state.report = { gameId: 'a', metrics: { fps: 57.9, localPeers: 2, players: [{ id: 'p1', via: 'rtc' }],
    paths: { rtc: { n: 3, totalN: 1, total50: 34, total95: 34 }, rt: { n: 1 }, http: { n: 0 } } } };
  await poll();
  assert.match(ids.battleState.textContent, /Hybrid.*伺服器已連線/);
  assert.match(ids.warmupReason.textContent, /Ably.*Netlify/);
  assert.equal(ids.warmupFPS.textContent, '58 FPS');
  assert.equal(ids.warmupPeers.textContent, '已直連 2 部手機');
  for (const key of ['warmupAbly', 'warmupLocal', 'warmupLanPanel', 'warmupDiagnostics', 'warmupHybridMetrics']) {
    assert.equal(ids[key].hidden, false, key);
  }
  assert.match(ids.warmupTimingTables.innerHTML, /WebRTC.*收到 3 次.*Ably.*收到 1 次/);
  assert.doesNotMatch(ids.warmupTimingTables.innerHTML, /HTTP/);
  battle.ready = false;
  state.rt = { ...lanEnabled(), active: false, reason: 'no_tv' };
  state.report.gameId = 'previous';
  await poll();
  assert.match(ids.warmupTV.textContent, /等待伺服器/);
  assert.equal(ids.battleNoTV.hidden, true);
  assert.match(ids.warmupReason.textContent, /毋須主 TV/);
  assert.equal(ids.warmupFPS.textContent, '');
  assert.equal(ids.warmupDiagnostics.hidden, true);
  battle.ready = true;
  state.rt.on = false;
  await poll();
  assert.equal(ids.warmupLanPanel.hidden, true);
  assert.equal(ids.warmupLocalOn['aria-pressed'], 'true');
  assert.match(ids.warmupReason.textContent, /已關閉.*伺服器畫面/);
  assert.equal(ids.warmupOn.disabled, false);
  state.rt.on = true;
  state.rt.hasKey = false;
  await poll();
  assert.match(ids.warmupReason.textContent, /金鑰/);
  assert.doesNotMatch(ids.warmupReason.textContent, /輪詢/);
});

test('a late deployment probe cannot activate another game', async () => {
  const { ids, ctx, view, calls } = await battleHost();
  const probe = Promise.withResolvers();
  ctx.fetch = () => probe.promise;
  ids.battleServer.checked = true;
  ids.battleServer.onchange();
  const pending = ids.battleForm.onsubmit({ preventDefault() {} });
  view.setGame(null);
  probe.resolve({ ok: true, json: async () => ({ ok: true, protocol: 1 }) });
  await pending;
  assert.equal(calls.some(c => c.method === 'POST'), false);
});

test('pause, resume, confirmed reset and stale commands respect the server revision', async () => {
  let approved = false;
  const { ids, poll, battle, calls, last } = await battleHost(() => approved);
  await ids.battleReset.onclick();
  assert.equal(last(), null);
  approved = true;
  await ids.battleReset.onclick();
  assert.equal(last().action, 'reset');
  await ids.battlePause.onclick();
  assert.equal(last().action, 'pause');
  battle.mode = 'paused';
  await poll();
  assert.match(ids.battlePause.textContent, /繼續/);
  await ids.battlePause.onclick();
  assert.equal(last().action, 'resume');
  battle.version++;
  battle.mode = 'play';
  const before = calls.length;
  await ids.battlePause.onclick();
  assert.deepEqual(calls.slice(before).map(c => c.path), ['/admin/battle', '/admin/warmup']);
  assert.match(ids.warmupMsg.textContent, /最新資料/);
  assert.match(ids.battlePause.textContent, /暫停/);
});

test('a previous lobby confirmation cannot reset a new lobby', async () => {
  let approve;
  const { ids, poll, state, calls } = await battleHost(() => new Promise(r => { approve = r; }));
  const waiting = ids.battleReset.onclick();
  state.gameId = 'b';
  await poll();
  approve(true);
  await waiting;
  assert.equal(calls.some(c => c.method === 'POST'), false);
});

test('mode selection survives refresh, waits for apply and only shows applicable settings', async () => {
  const { ids, battle, poll, last } = await battleHost();
  assert.equal(ids.battleMode.value, 'classic');
  ids.battleMode.value = 'soccer';
  ids.battleMode.onchange();
  await poll();
  assert.equal(ids.battleMode.value, 'soccer');
  assert.match(ids.battleModeHint.textContent, /橫放/);
  assert.equal(last(), null);
  await ids.battleSwitch.onclick();
  assert.deepEqual(last(), { gameId: 'a', epoch: 7, version: 3, action: 'mode', mode: 'soccer' });
  battle.settings.mode = 'soccer';
  await poll();
  assert.equal(ids.battleTitle.textContent, '泡泡足球');
  assert.equal(ids.battleSwitch.disabled, true);
  assert.equal(ids.battleItemsLabel.hidden, true);
  assert.equal(ids.battleClassic1.hidden, true);
  battle.mode = 'show';
  battle.show = { kind: 'rank', step: 0, total: 2 };
  await poll();
  assert.equal(ids.battleModePanel.hidden, true);
});

test('adventure controls keep typed drafts while polling and drop them on leaving the mode', async () => {
  const { ids, battle, poll, last, ctx } = await battleHost();
  const mode = ctx.window.GNPartyCatalog.adventure;
  assert.deepEqual([mode.title, mode.a, mode.b, mode.c, mode.landscape], ['動物大冒險', '跳躍', '推人', '抱起', true]);
  assert.equal(ids.battleAdventure.hidden, true);
  assert.equal(ids.battlePhoneView.disabled, true);
  ids.battleMode.value = 'adventure';
  ids.battleMode.onchange();
  await ids.battleSwitch.onclick();
  assert.equal(last().mode, 'adventure');
  Object.assign(battle.settings, { mode: 'adventure', phoneView: true, prank: 'party', tvNames: 'all',
    difficulty: 'normal', bossEvery: 3, world: 'random' });
  battle.version++;
  await poll();
  assert.equal(ids.battleTitle.textContent, '動物大冒險');
  assert.equal(ids.battleBest.textContent, '冒險之王');
  assert.equal(ids.battleAdventure.hidden, false);
  assert.equal(ids.battleOptions.open, true);
  assert.equal(ids.battlePhoneView.checked, true);
  assert.equal(ids.battleItems.disabled, true);
  const draft = { phoneView: false, tvNames: 'focus', prank: 'chaos', difficulty: 'easy', world: 'sky', bossEvery: 2 };
  for (const [key, value] of Object.entries(draft)) {
    const field = ids['battle' + key[0].toUpperCase() + key.slice(1)];
    assert.equal(field.disabled, false);
    if (typeof value === 'boolean') field.checked = value;
    else field.value = String(value);
    field.onchange();
  }
  await poll();
  assert.equal(ids.battlePhoneView.checked, false);
  assert.equal(ids.battleWorld.value, 'sky');
  await ids.battleForm.onsubmit({ preventDefault() {} });
  assert.deepEqual(last(), { gameId: 'a', epoch: 7, version: 4, action: 'settings', settings: draft });
  ids.battleUndo.onclick();
  assert.equal(ids.battleBossEvery.value, '3');
  assert.equal(ids.battleTvNames.value, 'all');
  assert.equal(ids.battlePhoneView.checked, true);
  ids.battleWorld.value = 'snow';
  ids.battleWorld.onchange();
  battle.settings.mode = 'paint';
  battle.version++;
  await poll();
  assert.equal(ids.battleAdventure.hidden, true);
  assert.equal(ids.battleApply.disabled, true);
  assert.equal(ids.battleWorld.disabled, true);
});

test('the host can pick up to three special awards, ignored for rank-only playback', async () => {
  const { ids, last } = await battleHost();
  for (const [i, name] of ['泡泡王', '閃避大師', '連擊王'].entries()) {
    const field = ids['battlePrize' + i];
    field.value = name;
    field.checked = true;
    field.onchange();
  }
  assert.equal(ids.battlePrize3.disabled, true);
  await ids.battleShow.onclick();
  assert.deepEqual(last().prizes, ['泡泡王', '閃避大師', '連擊王']);
  ids.battleKind.value = 'rank';
  ids.battleKind.onchange();
  assert.ok(ids.battlePrizes.hidden);
  await ids.battleShow.onclick();
  assert.ok(!last().prizes);
});

test('ranking choices only pause on explicit play and the last frame keeps return and replay available', async () => {
  const { ids, battle, poll, calls, last } = await battleHost();
  for (const kind of ['rank', 'awards', 'both']) {
    ids.battleKind.value = kind;
    await poll();
    assert.equal(ids.battleKind.value, kind);
    assert.equal(last(), null);
    await ids.battleShow.onclick();
    assert.deepEqual(last(), { gameId: 'a', epoch: 7, version: 3, action: 'show', kind });
  }
  battle.mode = 'show';
  battle.show = { kind: 'awards', step: 0, total: 3 };
  await poll();
  assert.equal(ids.battlePlay.hidden, true);
  assert.equal(ids.battlePlayback.hidden, false);
  assert.match(ids.battleStep.textContent, /獎項.*1 \/ 3/);
  await ids.battleNext.onclick();
  assert.equal(last().action, 'next');
  await ids.battleSkip.onclick();
  assert.equal(last().action, 'skip');
  battle.show.step = 2;
  await poll();
  assert.match(ids.battleStep.textContent, /大合照/);
  assert.equal(ids.battleNext.disabled, true);
  assert.equal(ids.battleSkip.disabled, true);
  await ids.battleReplay.onclick();
  assert.equal(last().action, 'replay');
  await ids.battleReturn.onclick();
  assert.equal(last().action, 'resume');
  assert.ok(calls.every(c => ['/admin/warmup', '/admin/battle'].includes(c.path)));
});

test('one-click private IPv4 detection fills only the draft and never rotates the room', async () => {
  const { ids, show, writes, store, ctx } = host();
  await show({ players: [] }, 'new', lanEnabled());
  const detect = ids.warmupLanDetect, field = ids.warmupLanAddress;
  ctx.window.GNWarmupLAN.detect = async () => ({ addresses: ['10.0.0.42'], mdns: true });
  await detect.onclick();
  assert.equal(field.value, '10.0.0.42');
  assert.equal(detect.disabled, false);
  assert.equal(ids.warmupLanSave.disabled, false);
  assert.equal(ids.warmupLanChoices.hidden, true);
  assert.match(ids.warmupLanStatus.textContent, /已填入/);
  assert.equal(store.size, 0);
  assert.deepEqual(writes, []);
});

test('masked and unavailable addresses preserve the draft, a deliberate paste ignores gateways', async () => {
  const { ids, show, writes, store, ctx } = host();
  await show({ players: [] }, 'new', lanEnabled());
  const field = ids.warmupLanAddress;
  field.value = '192.168.1.8';
  field.oninput();
  ctx.window.GNWarmupLAN.detect = async () => ({ addresses: [], mdns: true });
  await ids.warmupLanDetect.onclick();
  assert.match(ids.warmupLanStatus.textContent, /\.local.*ipconfig/);
  assert.equal(field.value, '192.168.1.8');
  ctx.window.GNWarmupLAN.detect = async () => { throw new Error('unavailable'); };
  await ids.warmupLanDetect.onclick();
  assert.match(ids.warmupLanStatus.textContent, /未能自動/);
  let prevented = 0;
  const paste = text => field.onpaste({
    preventDefault() { prevented++; },
    clipboardData: { getData(type) { assert.equal(type, 'text/plain'); return text; } },
  });
  paste('Default Gateway : 192.168.1.1');
  assert.equal(field.value, '192.168.1.8');
  paste('IPv4 位址 : 192.168.1.24\r\nDefault Gateway : 192.168.1.1');
  assert.equal(prevented, 2);
  assert.equal(field.value, '192.168.1.24');
  assert.equal(store.size, 0);
  assert.deepEqual(writes, []);
});

test('multiple network adapters require an explicit choice or edit before saving', async () => {
  const { ids, show, writes, ctx } = host();
  const rt = lanEnabled();
  await show({ players: [] }, 'new', rt);
  const field = ids.warmupLanAddress, choices = ids.warmupLanChoices;
  field.value = '192.168.1.8';
  field.oninput();
  ctx.window.GNWarmupLAN.detect = async () => ({ addresses: ['10.0.0.5', '192.168.1.9'] });
  await ids.warmupLanDetect.onclick();
  assert.equal(field.value, '192.168.1.8');
  assert.equal(choices.hidden, false);
  assert.equal(choices.children.length, 2);
  await show({ players: [] }, 'new', rt);
  assert.equal(ids.warmupLanSave.disabled, true);
  await ids.warmupLanForm.onsubmit({ preventDefault() {} });
  assert.deepEqual(writes, []);
  choices.children[1].onclick();
  assert.equal(field.value, '192.168.1.9');
  assert.equal(choices.hidden, true);
  assert.equal(ids.warmupLanSave.disabled, false);
});

test('late detection cannot replace a manual edit, a newer result or a new lobby', async () => {
  const { ids, show, ctx } = host();
  const rt = lanEnabled();
  await show({ players: [] }, 'new', rt);
  const field = ids.warmupLanAddress, detect = ids.warmupLanDetect;
  const probes = [];
  ctx.window.GNWarmupLAN.detect = () => new Promise(resolve => probes.push(resolve));
  const first = detect.onclick();
  assert.equal(detect.disabled, true);
  field.value = '192.168.1.8';
  field.oninput();
  const next = detect.onclick();
  probes[0]({ addresses: ['10.0.0.1'] });
  await first;
  assert.equal(field.value, '192.168.1.8');
  assert.equal(detect.disabled, true);
  probes[1]({ addresses: ['10.0.0.3'] });
  await next;
  assert.equal(field.value, '10.0.0.3');
  const third = detect.onclick();
  await show({ players: [] }, 'new', { ...rt, localRoom: 'new' });
  probes[2]({ addresses: ['10.0.0.4'] });
  await third;
  assert.equal(field.value, '');
  assert.equal(detect.disabled, false);
});

test('TV address stays in the browser and uses the refreshed room for save and clear', async () => {
  const { ids, show, writes, store, ctx } = host();
  const rt = { on: true, hasKey: true, local: true, localRoom: 'room' };
  const address = ids.warmupLanAddress, submit = () => ids.warmupLanForm.onsubmit({ preventDefault() {} });
  await show({ players: [] }, 'new', rt);
  assert.equal(ids.warmupLanPanel.hidden, false);
  address.value = '203.0.113.70';
  await submit();
  assert.equal(address['aria-invalid'], 'true');
  assert.equal(writes.length, 0);
  address.value = '192.168.4.21';
  address.oninput();
  await show({ players: [] }, 'new', rt);
  assert.equal(address.value, '192.168.4.21');
  await submit();
  assert.deepEqual(writes, [['wwyf', '/admin/local-refresh', { gameId: 'new', room: 'room' }]]);
  assert.equal(ctx.window.GNWarmupLAN.read('new', 'room-rotated'), '192.168.4.21');
  assert.equal(ctx.window.GNWarmupLAN.read('new', 'room'), '');
  assert.equal(ids.warmupLanClear.disabled, false);
  await ids.warmupLanClear.onclick();
  assert.deepEqual(writes[1], ['wwyf', '/admin/local-refresh', { gameId: 'new', room: 'room-rotated' }]);
  assert.equal(store.size, 0);
  assert.equal(address.value, '');
  assert.match(ids.warmupLanStatus.textContent, /已清除/);
});

test('the optional address editor handles unavailable storage and only appears for an enabled lobby', async () => {
  const { ids, show, store, ctx } = host();
  const rt = { on: true, hasKey: true, local: true, localRoom: 'room' };
  for (const flag of ['local', 'on', 'hasKey', 'localRoom']) {
    await show({ players: [] }, 'new', { ...rt, [flag]: false });
    assert.equal(ids.warmupLanPanel.hidden, true);
  }
  await show({ players: [] }, 'new', rt, 'started');
  assert.equal(ids.warmupLanPanel.hidden, true);
  await show({ players: [] }, 'new', rt);
  ctx.localStorage.setItem = () => { throw new Error('storage disabled'); };
  ids.warmupLanAddress.value = '10.0.0.9';
  await ids.warmupLanForm.onsubmit({ preventDefault() {} });
  assert.equal(store.size, 0);
  assert.match(ids.warmupLanStatus.textContent, /未能儲存/);
  assert.equal(ids.warmupLanAddress.value, '10.0.0.9');
  assert.equal(ids.warmupLanSave.disabled, false);
  store.set('test.warmup.tvAddress', JSON.stringify({ gameId: 'new', room: rt.localRoom, ip: '10.0.0.9', expires: Date.now() + 10000 }));
  await ids.warmupLocalOff.onclick();
  assert.equal(ids.warmupLanPanel.hidden, true);
  assert.equal(ids.warmupLanAddress.value, '');
  assert.equal(store.size, 0);
});

test('local preference is independent of Ably availability and live peers differ from recent input counts', async () => {
  const { ids, show, writes } = host();
  await show({ players: [] }, 'new', { on: false, active: false, hasKey: true });
  assert.equal(ids.warmupLocalOff['aria-pressed'], 'true');
  await ids.warmupLocalOn.onclick();
  assert.equal(ids.warmupLocalOn['aria-pressed'], 'true');
  assert.equal(ids.warmupOff['aria-pressed'], 'true');
  assert.match(ids.warmupLocalHint.textContent, /開啟即時連線/);
  await ids.warmupOn.onclick();
  assert.deepEqual(writes, [['wwyf', '/admin/local', true], ['wwyf', '/admin/realtime', true]]);
  assert.match(ids.warmupLocalHint.textContent, /已登入此群組總控制台/);
  await show({ players: [] }, 'new', { on: true, local: true, hasKey: false });
  assert.match(ids.warmupLocalHint.textContent, /金鑰/);
  await show({
    localPeers: 2, players: [{ id: 'one', via: 'rtc' }, { id: 'two', via: 'idle' }],
    paths: { rtc: { n: 2, totalN: 2, total50: 12, total95: 19 } },
  }, 'new', { on: true, active: true, local: true, localReady: true, hasKey: true });
  assert.match(ids.warmupLocalHint.textContent, /各自嘗試直連/);
  assert.match(ids.warmupTimingTables.innerHTML, /WebRTC.*收到 2 次/);
  assert.equal(ids.warmupPeers.textContent, '已直連 2 部手機');
  assert.match(ids.warmupPaths.textContent, /直連 1.*無操作 1/);
});

test('host reports separate path percentiles, sample counts, skips and player names', async () => {
  const { ids, show } = host();
  await show({
    players: [{ id: 'one', via: 'both', n: 6 }],
    paths: {
      rt: { n: 5, timed: 4, p50: 29, p95: 74, frameN: 3, frame50: 11, frame95: 19, totalN: 2, total50: 43, total95: 79 },
      http: { n: 1, timed: 0, p50: null, p95: null, frameN: 1, frame50: 8, frame95: 8, totalN: 0 },
    },
    skips: { cooldown: 1, popped: 1, stale: 0, overflow: 0, other: 0 },
  });
  const rows = ids.warmupTimingTables.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(rows, /Ably.*收到 5 次.*按掣至首幀 2 43 79.*按掣至接收 4 29 74.*接收至首幀 3 11 19/);
  assert.match(rows, /HTTP.*收到 1 次.*按掣至首幀 0 — —.*接收至首幀 1 8 8/);
  assert.match(ids.warmupSkipReasons.innerHTML, /等待復活<\/dt><dd>1/);
  assert.equal(ids.warmupRows.children[0].children[0].textContent, '小兔');
});

test('empty, older-format and out-of-game reports do not invent or reuse measurements', async () => {
  const { ids, show } = host();
  await show({ players: [], paths: { rt: { n: 0 }, http: { n: 0 } } });
  assert.doesNotMatch(ids.warmupTimingTables.innerHTML, /<table/);
  await show({ players: [{ id: 'one', via: 'idle', n: 0 }] });
  assert.equal(ids.warmupTiming.hidden, true);
  assert.equal(ids.warmupSkipped.hidden, true);
  assert.equal(ids.warmupPhones.hidden, false);
  await show({ players: [], paths: { rt: { n: 2 } }, skips: { popped: 2 } }, 'previous');
  assert.equal(ids.warmupTimingTables.innerHTML, '');
  assert.equal(ids.warmupSkipReasons.innerHTML, '');
  assert.equal(ids.warmupPhones.hidden, true);
});

test('LAN addresses are private IPv4 only, isolated by group, game and room, and expire', t => {
  const { ctx, store } = host();
  const lan = ctx.window.GNWarmupLAN;
  for (const ip of ['192.168.1.7', '10.5.10.98', '172.16.0.45', '172.31.255.3']) assert.equal(lan.valid(ip), true);
  for (const ip of ['127.0.0.1', '203.0.113.7', '192.168.1.256', '192.168.1.0', '10.0.0.255', '192.168.1.4:90',
    '192.168.01.7', '172.15.0.1', '172.32.0.2', 'example.local', '10.0.0.1\r\n', '::1', '192.168.0.1/foo', null]) {
    assert.equal(lan.valid(ip), false);
    assert.throws(() => lan.save('g', 'r', ip));
  }
  let now = 5;
  ctx.Date = { now: () => now };
  lan.save('g', 'r', '10.1.0.20');
  assert.equal(lan.read('g', 'different'), '');
  assert.equal(lan.read('other', 'r'), '');
  const key = ctx.GameGroup.key;
  ctx.GameGroup.key = k => 'separate.' + k;
  assert.equal(lan.read('g', 'r'), '');
  ctx.GameGroup.key = key;
  assert.equal(lan.read('g', 'r'), '10.1.0.20');
  now += 4 * 3600 * 1000;
  assert.equal(lan.read('g', 'r'), '');
  assert.equal(store.size, 0);
});

test('the report panel follows the manifest capability and closes when warm-up stops', () => {
  const { ids, view, ctx } = host();
  const requests = [];
  ctx.WWYF.requestNs = async (api, method, path) => { requests.push([api, method, path]); };
  view.setGame({ api: 'future-game', name: '新遊戲', waitingScreen: 'bubble-battle@v2' });
  assert.equal(ids.warmupPanel.hidden, false);
  assert.match(ids.warmupGame.textContent, /新遊戲/);
  assert.deepEqual(requests, [['future-game', 'GET', '/admin/warmup']]);
  view.setGame(null);
  assert.equal(ids.warmupPanel.hidden, true);
  assert.equal(ids.warmupPanel.open, false);
  view.setGame({ api: 'wwyf', name: '遊戲', waitingScreen: null });
  assert.equal(ids.warmupPanel.hidden, true);
});
