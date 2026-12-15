// Local smoke harness. Run from the app root. Files and APIs are fulfilled
// directly by Playwright. No real provider, backend, dev server or credentials.
import assert from 'node:assert/strict';
import { networkInterfaces } from 'node:os';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { access } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
const root = process.cwd();
const moduleUrl = path => pathToFileURL(resolve(root, path)).href;
let handler;
const origin = 'https://local.test';

// The TV and phones run on this machine. Only the host form receives the
// fixture address. Leave Chrome's ICE candidate and DNS policies untouched.
export const lanAddress = Object.values(networkInterfaces()).flat().find(n =>
  !n.internal && n.family === 'IPv4' && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(n.address)
)?.address;
const redact = value => String(value).replaceAll(lanAddress, '[LAN address]');
function checkPrivacy(...fields) {
  assert.ok(!JSON.stringify(fields).includes(lanAddress), 'Private TV address leaked into an API request');
}

async function api(path, body, headers = {}) {
  checkPrivacy(path, body, headers);
  const result = await handler(new Request(origin + '/api/' + path, {
    method: body == null ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: body == null ? undefined : JSON.stringify(body),
  }), { ip: '127.0.0.1' });
  const data = await result.json();
  assert.equal(result.status, 200, path + ' returned ' + result.status + ' ' + data.error);
  return data;
}

export function mockAbly() {
  class Realtime {
    constructor(options) {
      const listeners = [], channels = new Map();
      const conn = this.connection = {
        state: 'connecting',
        on: (event, fn) => listeners.push(typeof event === 'function' ? [null, event] : [event, fn]),
      };
      const notify = state => {
        conn.state = state;
        for (const [name, fn] of listeners) if (!name || name === state) fn({ current: state });
      };
      this.channels = { get: name => {
        if (channels.has(name)) return channels.get(name);
        const bus = new BroadcastChannel(name), callbacks = [];
        const channel = {
          attach: async () => {}, close: () => bus.close(),
          subscribe: async (event, fn) => callbacks.push(typeof event === 'function' ? [null, event] : [event, fn]),
          publish: async (event, data) => {
            if (window.failInput && data?.events) {
              window.trace.rejected++;
              throw new Error('simulated publish failure');
            }
            if (data?.events) window.trace.sent++;
            const message = { name: event, data, clientId: this.clientId, timestamp: Date.now() };
            if (data?.events) await new Promise(r => setTimeout(r, 80));
            // Exercise JSON wire values instead of BroadcastChannel's
            // structured clone (which would preserve non-JSON fields).
            bus.postMessage(JSON.parse(JSON.stringify(message)));
          },
        };
        bus.onmessage = e => {
          if (window.dropScene && e.data.data?.adventure === 1) return;
          for (const [name, fn] of callbacks) if (!name || name === e.data.name) fn(e.data);
        };
        channels.set(name, channel);
        return channel;
      }};
      this.close = () => { conn.state = 'closed'; channels.forEach(c => c.close()); };
      queueMicrotask(() => options.authCallback({}, (err, token) => {
        if (conn.state === 'closed') return;
        if (err) return notify('failed');
        this.clientId = token.clientId;
        notify('connected');
      }));
    }
  }
  window.Ably = { Realtime };
}

// Observe actual match blits. Leaderboards, texture warm-up, controller
// badges and unattached canvases must never stand in for animation on TV.
function observeMatch() {
  const clips = ['idle', 'run', 'dash', 'dodge', 'jump', 'kick', 'cast', 'hit', 'win', 'fall', 'guard'];
  const proto = CanvasRenderingContext2D.prototype, blit = proto.drawImage;
  const tile = new OffscreenCanvas(32, 32), sample = tile.getContext('2d', { willReadFrequently: true });
  let watch;
  window.watchSprites = (mode, actions) => {
    // Adventure clips may span more than one physical six-cell row.
    const cells = [];
    for (const [action, clip] of Object.entries(window.GNCharacterMotion?.adventureClips || {})) {
      clip.ends.forEach((_, frame) => { cells[clip.offset + frame] = { action, frame }; });
    }
    watch = { mode, actions, cells, actors: new Map(), poses: new Map(), observed: new Set() };
  };
  window.spriteReport = () => ({
    mode: watch.mode, requested: watch.actions, seen: [...watch.observed],
    changing: [...watch.actors.values()].filter(cells => cells.size > 1).length,
    cells: [...watch.poses.keys()],
  });

  // Normalize the actual destination to the same square as the atlas cell,
  // undoing any mirror, scaling or translation. Sample after the rest of
  // the field was painted, so a static icon covering the sprite fails too.
  function painted(canvas, transform, src, sx, sy, size) {
    const r = canvas.getBoundingClientRect();
    if (!canvas.isConnected || r.width < 8 || r.height < 8 || r.right < 0 || r.bottom < 0 ||
        r.left > innerWidth || r.top > innerHeight ||
        !canvas.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    function read(image, matrix, ...args) {
      sample.resetTransform(); sample.clearRect(0, 0, 32, 32);
      if (matrix) sample.setTransform(matrix);
      sample.drawImage(image, ...args);
      return sample.getImageData(0, 0, 32, 32).data;
    }
    const ref = read(src, null, sx, sy, size, size, 0, 0, 32, 32);
    const actual = read(canvas, transform.inverse(), 0, 0);
    let ink = 0, matched = 0;
    for (let i = 0; i < ref.length; i += 4) {
      if (ref[i + 3] < 200) continue;
      ink++;
      if (actual[i + 3] > 100 && Math.abs(actual[i] - ref[i]) + Math.abs(actual[i + 1] - ref[i + 1]) +
          Math.abs(actual[i + 2] - ref[i + 2]) < 120) matched++;
    }
    if (ink >= 55 && matched >= ink * .5) return { ref, actual };
  }

  // Require corresponding changes inside the artwork. A stationary picture
  // over a moving background, or repeated cells of identical art, cannot pass.
  function different(a, b) {
    let changes = 0;
    for (let i = 0; i < a.ref.length; i += 4) {
      if (Math.min(a.ref[i + 3], b.ref[i + 3]) < 200) continue;
      for (let j = i; j < i + 3; j++) {
        const source = b.ref[j] - a.ref[j], visible = b.actual[j] - a.actual[j];
        if (Math.abs(source) >= 30 && Math.sign(source) * visible >= 18) {
          if (++changes >= 4) return true;
          break;
        }
      }
    }
    return false;
  }

  proto.drawImage = function (src, sx, sy, sw, sh, dx, dy, dw, dh) {
    blit.apply(this, arguments);
    const w = watch, canvas = this.canvas;
    if (!w || arguments.length !== 9 || !canvas.isConnected || this.globalAlpha < .2 ||
        sw !== sh || sw <= 0 || sw * 6 !== (src.naturalWidth || src.width)) return;
    if (w.mode === 'personal' ? canvas.id !== 'bbAdventure' || !window.drawingOwnActor
      : w.mode === 'classic' ? !canvas.matches('.bb__spr canvas.bb-motion')
      : !canvas.classList.contains('gn-party-field') || canvas.dataset.mode !== w.mode) return;
    const rows = (src.naturalHeight || src.height) / sh;
    const column = sx / sw;
    const extra = rows === Math.ceil(w.cells.length / 6) && w.cells[sy / sh * 6 + column];
    const action = rows === clips.length ? clips[sy / sh] : extra?.action;
    if (!action || !Number.isInteger(column) || column < 0 || column >= 6) return;
    w.observed.add(action);
    if (w.actions && !w.actions.includes(action)) return;
    // An atlas is shared by one costume in this 20-player fixture. Comparing
    // different players would mistake staggered starting frames for motion.
    const actor = w.mode === 'classic' ? canvas : src;
    if (!w.actors.has(actor)) w.actors.set(actor, new Set());
    const cell = action + '/' + (extra ? extra.frame : column);
    w.actors.get(actor).add(cell);
    if (!w.actions || w.poses.size >= 3) return;
    // A player sampled after a resume may disappear into a hole.
    if (w.target && w.target !== actor && performance.now() - w.lastDraw > 950) {
      w.target = null; w.poses.clear();
    }
    if (w.target && w.target !== actor) return;
    w.lastDraw = performance.now();
    if (w.poses.has(cell)) return;
    const transform = this.getTransform().translate(dx, dy).scale(dw / 32, dh / 32);
    queueMicrotask(() => {
      if (w !== watch || (w.target && w.target !== actor)) return;
      const pose = painted(canvas, transform, src, sx, sy, sw);
      if (!pose || [...w.poses.values()].some(previous => !different(previous, pose))) return;
      w.target = actor;
      w.poses.set(cell, pose);
    });
  };
}

async function matchMotion(tv, mode, actions = ['idle'], trigger) {
  const idle = actions[0] === 'idle';
  await tv.evaluate(({ mode, actions }) => window.watchSprites(mode, actions), { mode, actions });
  if (trigger) await trigger();
  try {
    await tv.waitForFunction(idle => {
      const r = window.spriteReport();
      return r.cells.length >= (idle ? 3 : 2) && r.changing >= (idle ? 8 : 1);
    }, idle, { timeout: 6500 });
  } catch {
    assert.fail('Missing animated TV frames: ' + JSON.stringify(await tv.evaluate(() => window.spriteReport())));
  }
}

async function pausedMotion(tv, mode) {
  // No new pose even if the renderer continues redrawing the paused scene.
  await tv.evaluate(mode => window.watchSprites(mode, null), mode);
  await delay(720);
  const report = await tv.evaluate(() => window.spriteReport());
  assert.equal(report.changing, 0, 'Paused match advanced: ' + JSON.stringify(report));
}

// Check what is actually shown. The accessible labels and the host's live
// state remain available even when the presentation uses only icons.
export async function checkPlaySurface(tv, phone, game, mode) {
  await tv.locator('.tv-field.bb-playing').waitFor();
  assert.equal(await tv.locator([
    '.tv-stage [data-tl-name]:visible','.gn-party-hud:visible','.tv-banner__l:visible',
    '.tv-banner__r:visible','.gn-wait__banner:visible','.tv-qr figcaption:visible',
    '.gn-wait__qr figcaption:visible','.bb-leader strong:visible'
  ].join(',')).count(), 0, mode+' should leave the action unobscured');
  assert.ok(await tv.locator('.tv-qr img, .gn-wait__qr img').first().isVisible());
  const buttons=await phone.locator('.bbp-action:visible').evaluateAll(list=>list.map(btn=>{
    const icon=btn.querySelector('.bbp-glyph');
    return [btn.id,icon?.getBoundingClientRect().width,btn.querySelector('.bbp-voice')?.textContent];
  }));
  assert.ok(buttons.length>=2 && buttons.every(([,size,label])=>size>10&&label),
    mode+' controls need visible icons and accessible names '+JSON.stringify(buttons));
  if(process.env.WARMUP_SCREEN_DIR)await Promise.all([tv,phone].map((page,i)=>page.screenshot({
    path:resolve(process.env.WARMUP_SCREEN_DIR,mode+'-'+game+'-'+(i?'phone':'tv')+'.png')
  })));
}

async function gameSmoke(browser, ns, adventure) {
  const party = !!adventure || process.argv.includes('--party');
  const classic = party || process.argv.includes('--classic');
  if (!classic) assert.ok(lanAddress, 'This smoke test needs an active interface with a private IPv4 address.');
  const game = ns === 'wwyf' ? 'who-will-you-follow' : 'undercover';
  const context = await browser.newContext({ hasTouch: party, reducedMotion: 'no-preference',
    viewport: { width: 1200, height: 800 } });
  const fx = classic && game === 'undercover' ? 'low' : 'normal';
  const { group, token } = await api('system/groups', { name: 'test ' + ns, password: 'Local-test-' + ns + '-42!' });
  const scope = 'groups/' + group.code + '/';
  const gen = { 'X-Group-Generation': '1' };
  const host = { ...gen, 'X-Admin-Token': token };
  await api(scope + 'platform/admin/night', { game }, host);
  const fresh = await api(scope + 'platform/roster', null, gen);
  assert.deepEqual(fresh.characters.map(c => c.id), [fresh.host]);
  const add = name => api(scope + 'platform/admin/character-add', { name }, host);
  const firstAnimal = await add('白兔');
  const secondAnimal = await add('捲毛小狗');
  const account = await api(scope + 'platform/join', { characterId: firstAnimal.id, ...(classic && { nickname: '阿晴' }) }, gen);
  const user = { ...account.player, token: account.token, generation: 1 };
  await api(scope + ns + '/join', { characterId: user.characterId },
    { ...gen, 'X-Player-Id': user.id, 'X-Player-Token': user.token });
  const second = await api(scope + 'platform/join', { characterId: secondAnimal.id, ...(classic && { nickname: '阿晴' }) }, gen);
  const remote = { ...second.player, token: second.token, generation: 1 };
  await api(scope + ns + '/join', { characterId: remote.characterId },
    { ...gen, 'X-Player-Id': remote.id, 'X-Player-Token': remote.token });
  assert.notEqual(user.id, remote.id);
  if (classic) {
    const roster = await api(scope + 'platform/roster', null, gen);
    const others = roster.characters.map(c => c.id)
      .filter(id => ![roster.host, user.characterId, remote.characterId].includes(id)).slice(0, 18);
    while (others.length < 18) {
      const { id } = await api(scope + 'platform/admin/character-add', { name: '暖場 ' + others.length }, host);
      others.push(id);
    }
    for (const characterId of others) {
      const a = await api(scope + 'platform/join', { characterId }, gen);
      await api(scope + ns + '/join', { characterId }, { ...gen, 'X-Player-Id': a.player.id, 'X-Player-Token': a.token });
    }
  }
  const faults = [], localPosts = [], refreshPosts = [];
  let leaving = false, inputs = 0, admin, tv, phone, phone2, tvRoom, phoneRoom;
  const read = () => tv.evaluate(() => {
    const t = window.WWYF_TV || window.UC_TV;
    return { ready: t?.rt, stats: t?.warmup, trace: window.trace };
  });
  try {
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      try {
        if (url.hostname === 'cdn.ably.com') {
          return await route.fulfill({ contentType: 'application/javascript', body: '(' + mockAbly.toString() + ')()' });
        }
        if (url.origin !== origin) return await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
        if (url.pathname.startsWith('/api/')) {
          checkPrivacy(req.url(), req.headers(), req.postData());
          const response = await handler(new Request(url, {
            method: req.method(), headers: req.headers(), body: req.postData() ?? undefined,
          }), { ip: '127.0.0.1' });
          const data = await response.text();
          const staleSync = url.pathname.endsWith('/admin/battle-sync') &&
            response.status === 409 && JSON.parse(data).error === 'battle_changed';
          const lastPoll = leaving && url.pathname.endsWith('/mini/inputs') &&
            response.status === 409 && JSON.parse(data).error === 'started';
          if (!response.ok && !staleSync && !lastPoll) faults.push([url.pathname, response.status, data.slice(0, 120)]);
          if (url.pathname.endsWith('/mini/act')) inputs++;
          if (response.ok && url.pathname.endsWith('/local-token')) {
            const room = url.searchParams.get('room');
            if (url.pathname.endsWith('/admin/local-token')) tvRoom = room;
            else phoneRoom = room;
          }
          if (/\/admin\/local(?:-refresh)?$/.test(url.pathname)) {
            assert.equal(req.method(), 'POST');
            assert.equal(req.headers()['x-admin-token'], token);
            assert.equal(req.headers()['x-group-generation'], '1');
            const body = JSON.parse(req.postData());
            if (url.pathname.endsWith('/local-refresh')) refreshPosts.push(body);
            else localPosts.push(body.on);
          }
          return await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: data });
        }
        const asset = resolve(root, '.' + decodeURIComponent(url.pathname) + (url.pathname.endsWith('/') ? 'index.html' : ''));
        assert.ok(asset.startsWith(root + sep));
        try { await access(asset); } catch { return await route.fulfill({ status: 404, body: '' }); }
        await route.fulfill({ path: asset });
      } catch (err) {
        faults.push(['route', url.pathname, err.message]);
        await route.abort().catch(() => {});
      }
    });
    context.setDefaultTimeout(10_000);
    const open = async (kind, path, identity = null, unavailable = false) => {
      const page = await context.newPage();
      page.on('pageerror', e => faults.push([kind, e.message]));
      if ((classic && kind === 'tv') || (adventure && kind === 'phone')) await page.addInitScript(observeMatch);
      if (adventure && kind === 'tv') await page.addInitScript(adventure.observeTV);
      await page.addInitScript(({ kind, code, token, user, unavailable }) => {
        const prefix = 'tl.' + code + '.wwyf.';
        if (kind === 'phone') {
          // Same context for the broadcast bus, separate storage for each simulated phone.
          Object.defineProperty(window, 'localStorage', { value: window.sessionStorage });
          localStorage.setItem(prefix + 'player', JSON.stringify(user));
        } else localStorage.setItem(prefix + 'admin', token);
        window.trace = { sent: 0, rejected: 0, created: 0, closed: 0 };
        if (unavailable) {
          Object.defineProperty(window, 'RTCPeerConnection', { value: undefined });
          return;
        }
        const RTC = window.RTCPeerConnection;
        window.RTCPeerConnection = class extends RTC {
          constructor(config) {
            if (config?.iceServers?.length) throw new Error('External ICE forbidden in smoke test');
            super(config);
            window.trace.created++;
          }
          close() { if (this.signalingState !== 'closed') window.trace.closed++; super.close(); }
        };
      }, { kind, code: group.code, token: kind === 'phone' ? null : token, user: identity, unavailable });
      if (kind === 'phone') await page.setViewportSize({ width: 400, height: 840 });
      await page.goto(origin + path + '?g=' + group.code, { waitUntil: 'domcontentloaded' });
      return page;
    };
    admin = await open('admin', '/admin/');
    await admin.locator('#warmupPanel > summary').click();
    await admin.locator('#warmupLocalOff[aria-pressed=true]').waitFor();
    const toggle = async on => {
      const button = admin.locator(on ? '#warmupLocalOn' : '#warmupLocalOff');
      await button.click();
      await admin.waitForFunction(id => document.getElementById(id).getAttribute('aria-pressed') === 'true',
        on ? 'warmupLocalOn' : 'warmupLocalOff');
      const result = await api(scope + ns + '/admin/warmup', null, host);
      assert.equal(result.rt.local, on);
      return result.gameId;
    };
    // The host setting trims expensive scene effects. It is separate from
    // a viewer asking the browser to suppress motion for accessibility.
    if (fx === 'low') {
      const options = admin.locator('#battleOptions > summary');
      await options.click();
      await admin.selectOption('#battleFx', 'low');
      const saved = admin.waitForResponse(r => r.request().method() === 'POST' &&
        new URL(r.url()).pathname.endsWith('/admin/battle'));
      await admin.locator('#battleApply:enabled').click();
      const response = await saved;
      assert.equal((await response.json()).battle.settings.fx, 'low');
      await options.click();
    }
    tv = await open('tv', '/games/' + game + '/tv/');
    await tv.waitForFunction(() => (window.WWYF_TV || window.UC_TV)?.rt === 'ably');
    const phonePath = '/games/' + game + (ns === 'wwyf' ? '/lobby/' : '/phone/');
    if (adventure) {
      phone = await open('phone', phonePath, user);
      phone2 = await open('phone', phonePath, remote);
      await adventure.run({ tv, admin, phone, phone2, user, remote, pausedMotion, game, checkPlaySurface,
        setTheme: theme => api(scope + 'platform/admin/night', { theme: theme + '@v1' }, host) });
      assert.deepEqual(faults, []);
      console.log(JSON.stringify({ game, fx, players: 20, mode: 'adventure', phones: 2, ok: true }));
      return;
    }
    if (party) {
      const list = ['crown', 'soccer', 'paint', 'tiles', 'giant', 'infection'];
      const switchTo = async mode => {
        await admin.selectOption('#battleMode', mode);
        await admin.locator('#battleSwitch:enabled').click();
        const title = await admin.evaluate(m => GNPartyCatalog[m].title, mode);
        await admin.locator('#battleTitle').filter({ hasText: title }).waitFor();
        if (mode !== 'classic') {
          await tv.locator('canvas.gn-party-field[data-mode=' + mode + ']').waitFor();
          await phone.locator('#bbTitle').filter({ hasText: title }).waitFor();
          assert.equal(await tv.locator('canvas.gn-party-field').count(), 1);
        }
      };
      phone = await open('phone', phonePath, user);
      const wide = { width: 844, height: 390 };
      await phone.setViewportSize(wide);
      await phone.locator('#dash:enabled').waitFor();
      await phone.waitForFunction(() => document.querySelector('#bbScore').textContent === '0');
      await delay(180);
      const positions = await phone.evaluate(() => ['dodge', 'dash'].map(id => {
        const r = document.getElementById(id).getBoundingClientRect();
        return r.x + r.width / 2;
      }));
      assert.ok(positions[0] < wide.width / 3 && positions[1] > wide.width * 2 / 3, 'classic landscape thumb layout');
      await tv.waitForFunction(() => document.querySelectorAll('.bb__spr.has-motion canvas.bb-motion').length === 20);
      await tv.bringToFront();
      await matchMotion(tv, 'classic');
      await matchMotion(tv, 'classic', ['dodge'], () => phone.locator('#dodge:enabled').click());
      await checkPlaySurface(tv, phone, game, 'classic');
      for (const mode of list) {
        if (mode === 'soccer') await phone.setViewportSize({ width: 390, height: 844 });
        await switchTo(mode);
        if (mode === 'soccer') {
          await phone.locator('#bbRotate:visible').waitFor();
          assert.ok(await phone.locator('#actionA').isDisabled());
          await phone.setViewportSize(wide);
          await phone.locator('#bbRotate').waitFor({ state: 'hidden' });
        }
        await phone.locator('#actionA:visible:enabled').waitFor();
        await phone.locator('#stick:visible').waitFor();
        await phone.waitForFunction(() => document.querySelector('.gn-char-motion')?.previousElementSibling.style.opacity === '0');
        assert.equal(await phone.locator('.gn-char-motion').count(), 1);
        await tv.waitForFunction(() => document.querySelector('.gn-party-hud span')?.textContent);
        await checkPlaySurface(tv, phone, game, mode);
        await tv.bringToFront();
        await matchMotion(tv, mode);
        const player = () => tv.evaluate(id => (window.WWYF_TV || window.UC_TV).warmup.players.find(r => r.id === id), user.id);
        const before = (await player()).n;
        const facing = () => phone.locator('#find canvas.gn-char-motion').evaluate(canvas =>
          new DOMMatrixReadOnly(getComputedStyle(canvas).transform).a < 0 ? 'left' : 'right');
        await phone.keyboard.down('ArrowLeft');
        assert.equal(await facing(), 'left', mode + ' phone turns left');
        await phone.keyboard.up('ArrowLeft');
        await phone.keyboard.down('ArrowRight');
        assert.equal(await facing(), 'right', mode + ' phone turns right');
        await delay(260);
        const primary = async () => {
          await phone.locator('#actionA').click();
          await phone.keyboard.up('ArrowRight');
        };
        const skill = { crown: ['dash'], soccer: ['dash', 'kick'], paint: ['cast'], tiles: ['jump'] }[mode];
        if (skill) await matchMotion(tv, mode, skill, primary);
        else await primary();
        await phone.locator('#actionB').click();
        await tv.waitForFunction(({ id, before }) =>
          (window.WWYF_TV || window.UC_TV).warmup.players.some(r => r.id === id && r.n > before + 1),
          { id: user.id, before });
        await phone.waitForFunction(() => document.querySelector('#bbTeam').textContent &&
          document.querySelector('#bbTeam').textContent !== '準備中');
        if (mode === 'tiles') {
          await tv.bringToFront();
          // Actually run the falling-floor clock with the TV in the foreground.
          await tv.waitForFunction(() => /剩下 (?:1[0-9]|[1-9]) 人/.test(
            document.querySelector('.gn-party-hud span').textContent), null, { timeout: 23_000 });
          await admin.locator('#battlePause').click();
          await tv.locator('.bb-curtain[data-scene=pause]:visible').waitFor();
          await phone.locator('#actionA:disabled').waitFor();
          await pausedMotion(tv, mode);
          await admin.locator('#battlePause').click();
          await phone.locator('#actionA:enabled').waitFor();
          await matchMotion(tv, mode);
        }
        assert.deepEqual(faults, []);
      }
      await switchTo('classic');
      await tv.locator('canvas.gn-party-field').waitFor({ state: 'detached' });
      await tv.locator('.bb-name').first().waitFor();
      await phone.locator('#dash:visible:enabled').waitFor();
      await switchTo('soccer');
      leaving = true;
      await api(scope + ns + '/admin/howto', { action: 'enter' }, host);
      await tv.locator('canvas.gn-party-field').waitFor({ state: 'detached' });
      await phone.locator('#bbPortrait:visible').waitFor();
      await phone.setViewportSize({ width: 390, height: 844 });
      await phone.locator('#bbPortrait').waitFor({ state: 'detached' });
      assert.deepEqual(faults, []);
      console.log(JSON.stringify({ game, list, fx, players: 20, animated: true, landscape: true, ok: true }));
      return;
    }
    if (classic) {
      const scene = name => tv.locator('.bb-curtain[data-scene="' + name + '"]:visible').waitFor();
      const click = id => admin.locator('#' + id + ':enabled').click();
      phone = await open('phone', phonePath, user);
      await tv.bringToFront();
      await matchMotion(tv, 'classic');
      await matchMotion(tv, 'classic', ['jump'], () => phone.locator('#find:enabled').click());
      await tv.locator('.bb-found').first().waitFor();
      await tv.waitForFunction(() => document.querySelectorAll('.bb-name').length === 20);
      await tv.locator('.bb-name').filter({ hasText: '阿晴・白兔' }).waitFor();
      await tv.locator('.bb-name').filter({ hasText: '阿晴・捲毛小狗' }).waitFor();
      await phone.waitForFunction(() => document.querySelector('#bbScore').textContent === '0');
      for (let i = 0; i < 8; i++) {
        await phone.locator('#dash:enabled').click();
        await delay(660);
        if (Number(await phone.locator('#bbScore').textContent()) > 0) break;
      }
      await tv.locator('.bb-leader canvas.gn-char-motion').first().waitFor();
      const points = Number(await phone.locator('#bbScore').textContent());
      assert.ok(points > 0);
      await click('battlePause');
      await scene('pause');
      await phone.locator('#dash:disabled').waitFor();
      await pausedMotion(tv, 'classic');
      await click('battlePause');
      await phone.locator('#dash:enabled').waitFor();
      await matchMotion(tv, 'classic');
      const mirror = await open('mirror', '/games/' + game + '/tv/');
      await mirror.locator('.bb-leader').first().waitFor();
      await admin.locator('#battlePrizes > summary').click();
      await admin.locator('#battlePrize0').check();
      await click('battleShow');
      await scene('rank');
      await phone.locator('#dash:disabled').waitFor({ timeout: 1200 });
      await click('battleNext');
      await scene('award');
      await phone.locator('#bbStatus').filter({ hasText: '泡泡王' }).waitFor({ timeout: 1200 });
      await mirror.locator('.bb-curtain[data-scene="award"]:visible').waitFor();
      await tv.locator('.bb-medallion canvas.gn-char-motion').first().waitFor();
      assert.equal(await tv.locator('.bb-leader canvas.gn-char-motion').count(), 0);
      assert.equal(await tv.locator('.bb-showtitle').textContent(), '泡泡王');
      assert.equal(await mirror.locator('.bb-honour__label').innerText(), await tv.locator('.bb-honour__label').innerText());
      await click('battleSkip');
      await scene('photo');
      await mirror.locator('.bb-curtain[data-scene="photo"]:visible').waitFor();
      await mirror.close();
      await click('battleReplay');
      await scene('rank');
      await click('battleReturn');
      await phone.locator('#dash:enabled').waitFor();
      assert.ok(Number(await phone.locator('#bbScore').textContent()) >= points);
      await click('battleReset');
      await click('doAction');
      await phone.waitForFunction(() => document.querySelector('#bbScore').textContent === '0');
      leaving = true;
      await api(scope + ns + '/admin/howto', { action: 'enter' }, host);
      await phone.locator('#dash').waitFor({ state: 'hidden' });
      await tv.locator('.bb-name').first().waitFor({ state: 'hidden' });
      assert.deepEqual(faults, []);
      console.log(JSON.stringify({ game, classic, fx, players: 20, animated: true, points, ok: true }));
      return;
    }
    const gameId = await toggle(true);
    [phone,phone2] = await Promise.all([open('phone', phonePath, user), open('phone', phonePath, remote, true)]);
    const phones = [phone,phone2];
    await Promise.all(phones.map(p => p.locator('#dash:enabled').waitFor()));
    assert.equal(await phone2.evaluate(() => typeof window.RTCPeerConnection), 'undefined');
    // Initial mDNS negotiation may work or stall depending on the machine.
    // Either way the host can rotate the room without reloading any page.
    await Promise.all([tv, phone].map(p =>
      p.waitForFunction(() => window.trace.created > 0, null, { timeout: 17_000 })));
    const room = phoneRoom;
    assert.ok(room && room === tvRoom, 'Phone and TV must start in the same room');
    const attempts = await phone.evaluate(() => window.trace.created);
    await admin.locator('#warmupLanPanel > summary').click();
    const beforeProbe = await admin.evaluate(() => window.trace.created);
    await admin.locator('#warmupLanDetect').click();
    await admin.waitForFunction(before => window.trace.created > before &&
      document.querySelector('#warmupLanDetect:enabled') !== null, beforeProbe);
    const probe = await admin.evaluate(() => window.trace);
    assert.equal(probe.created, probe.closed, 'Detection must release its temporary connection');
    assert.equal(refreshPosts.length, 0, 'Detection alone must not rotate the room');

    // Paste a synthetic ipconfig excerpt without accessing the system clipboard.
    const field = admin.locator('#warmupLanAddress');
    await field.fill('');
    const parsed = await field.evaluate((input, address) => {
      const gateway = address.replace(/\d+$/, address.endsWith('.1') ? '254' : '1');
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', [
        '   IPv4 Address. . . . . . . . . . . : ' + address,
        '   Default Gateway . . . . . . . . . : ' + gateway,
      ].join('\r\n'));
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
      return input.value === address;
    }, lanAddress);
    assert.ok(parsed, 'Paste should select the IPv4 address and ignore the gateway');
    assert.equal(refreshPosts.length, 0, 'Pasting must not rotate the room before saving');
    await admin.locator('#warmupLanSave').click();
    await phone.waitForFunction(before => window.trace.created > before, attempts, { timeout: 17_000 });
    assert.deepEqual(refreshPosts, [{ gameId, room }]);
    assert.ok(phoneRoom && phoneRoom !== room && phoneRoom === tvRoom, 'Both peers must receive a new room');
    await tv.waitForFunction(() => {
      const m = (window.WWYF_TV || window.UC_TV).warmup;
      return m.localPeers === 1 && m.players.length === 2;
    }, null, { timeout: 17_000 });
    const check = async count => {
      const {ready, stats} = await read();
      assert.equal(ready, 'ably');
      assert.equal(stats.localPeers, 1);
      assert.equal(stats.players.length, 2);
      for (const [id, via] of [[user.id, 'rtc'], [remote.id,'rt']]) {
        const player = stats.players.find(row => row.id === id);
        assert.equal(player.via, via);
        assert.equal(player.n, count);
        assert.equal(stats.paths[via].n,count);
      }
      assert.equal(stats.paths.http.n, 0);
      assert.equal(inputs, 0);
      return { paths: stats.paths, peers: stats.localPeers, skips: stats.skips };
    };
    const dashBoth = async count => {
      await Promise.all(phones.map(p => p.locator('#dash').click()));
      await tv.waitForFunction(count => {
        const m = (window.WWYF_TV || window.UC_TV).warmup;
        return m.paths.rtc.n >= count && m.paths.rt.n >= count;
      }, count, { timeout: 4000 });
      await delay(650);
      return check(count);
    };
    await delay(400);
    const first = await dashBoth(1);
    await delay(4100);
    await check(1);
    const secondRound = await dashBoth(2);
    await admin.waitForFunction(() => /\b1\b/.test(document.getElementById('warmupPeers').textContent));
    await check(2);
    const {rt} = await api(scope + ns + '/admin/warmup', null, host);
    assert.equal(rt.local, true);
    assert.equal(rt.active, true);
    const traces = await Promise.all(phones.map(p => p.evaluate(() => window.trace)));
    assert.equal(traces[0].sent, 2);
    assert.equal(traces[0].rejected, 0);
    assert.equal(traces[0].created - traces[0].closed, 1, 'Only the current phone connection should remain');
    assert.deepEqual(traces[1], {sent:2,rejected:0,created:0,closed:0});
    await toggle(false);
    await tv.waitForFunction(() => (window.WWYF_TV || window.UC_TV).warmup.localPeers === 0);
    await phone.waitForFunction(() => window.trace.created === window.trace.closed);
    assert.deepEqual(localPosts, [true, false]);
    await phone.evaluate(() => { window.failInput = true; });
    await phone.locator('#dodge').click();
    await tv.waitForFunction(() => (window.WWYF_TV || window.UC_TV).warmup.paths.http.n === 1);
    assert.equal(inputs, 1);
    assert.equal(refreshPosts.length, 1);
    assert.deepEqual(faults, []);
    console.log(JSON.stringify({ game, localPosts, refreshes: refreshPosts.length, attempts: traces[0].created,
      peers: secondRound.peers, first: first.paths.rtc.n,
      rtc: secondRound.paths.rtc.n, ably: secondRound.paths.rt.n, http: inputs, ok: true }));
  } catch (e) {
    console.error(game, redact(e.message), redact(JSON.stringify({
      faults, localPosts, inputs, tv: tv && await read().catch(() => null),
      phone: phone && await phone.evaluate(() => window.trace).catch(() => null),
      phone2: phone2 && await phone2.evaluate(() => window.trace).catch(() => null),
      ui: admin && await admin.locator('#warmupPanel').innerText({ timeout: 500 }).catch(() => null),
    })));
    process.exitCode = 1;
  } finally { await context.close(); }
}

export async function runBrowserSmoke(adventure) {
  // Importing the mock transport from the WebSocket smoke test must not
  // replace its storage hooks or rotate its signing credentials.
  const { installMemoryStore } = await import(moduleUrl('tests/memory-store.mjs'));
  installMemoryStore();
  process.env.ABLY_API_KEY = 'test.key:local-smoke-only';
  handler = (await import(moduleUrl('netlify/functions/api.mjs'))).default;
  const { chromium } = await import(process.env.PLAYWRIGHT_PATH ? moduleUrl(process.env.PLAYWRIGHT_PATH) : 'playwright');
  const browser = await chromium.launch({ headless: true, timeout: 15_000,
    executablePath: process.env.CHROME_PATH || undefined });
  const limit = adventure || process.argv.includes('--party') ? 100_000 : 60_000;
  let deadline;
  try {
    await Promise.race([Promise.all(['wwyf', 'undercover'].map(ns => gameSmoke(browser, ns, adventure))),
      new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Smoke test timeout')), limit); })]);
  } finally {
    clearTimeout(deadline);
    await browser.close();
  }
}

if (pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await runBrowserSmoke(process.argv.includes('--adventure') ? await import('./warmup-adventure-smoke.mjs') : null);
}
