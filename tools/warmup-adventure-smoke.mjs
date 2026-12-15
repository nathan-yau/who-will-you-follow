// Run from the project root with node tools/warmup-adventure-smoke.mjs.
// Shares the offline API, mock Ably bus and 20-player fixture with the other
// browser smoke tests. The actors and rendering code are the real pages'.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Observe accepted inputs and short airborne states without adding a debug
// API to either TV host. Never set scores, positions or outcomes here.
export function observeTV() {
  let factory;
  Object.defineProperty(window, 'GNPartyTV', {
    configurable: true,
    get: () => factory,
    set(create) {
      factory = (options, mode, state) => {
        if (mode !== 'adventure') return create(options, mode, state);
        const probe = window.adventureProbe = { events: [], jumped: new Set() };
        const engine = create({
          ...options,
          onFrame(...args) {
            for (const p of Object.values(engine.bubbles)) {
              if (p.ground === -1 && p.vy < 0 && ['jump','leap'].includes(p.pose)) probe.jumped.add(p.id);
            }
            return options.onFrame(...args);
          },
        }, mode, state);
        probe.actors = engine.bubbles;
        const queue = engine.queueAction, configure = engine.configure;
        engine.queueAction = (player, key, time, sample, event) => {
          const ok = queue(player, key, time, sample, event);
          probe.events.push({ id: player.id, key, x: event.x, y: event.y, ok });
          return ok;
        };
        engine.configure = settings => {
          probe.settings = settings;
          return configure(settings);
        };
        return engine;
      };
    },
  });
}

async function visibleActors(page, field, characterId) {
  if (characterId) await page.evaluate(id => {
    // Count only the owner's match sprite, not another player's animation
    // or the small controller portrait. Restore the renderer after sampling.
    const motion = window.GNCharacterMotion;
    const source = new URL(GameAPI.charImg(id, 'stale1'), location.href).href;
    window.endOwnerSample = () => { window.GNCharacterMotion = motion; };
    function measure(ctx, image, opts, draw) {
      window.drawingOwnActor = ctx.canvas.id === 'bbAdventure' && image.src === source;
      try {
        const shown = draw();
        if (shown && window.drawingOwnActor) {
          const center = ctx.getTransform().transformPoint(new DOMPoint(opts.x, opts.y));
          window.ownerFraction = center.x / ctx.canvas.width;
        }
        return shown;
      } finally { window.drawingOwnActor = false; }
    }
    window.GNCharacterMotion = {
      ...motion,
      draw(ctx, image, opts) {
        return measure(ctx, image, opts, () => motion.draw(ctx, image, opts));
      },
      drawAdventure(ctx, image, pose, opts, ...timing) {
        return measure(ctx, image, opts, () => motion.drawAdventure(ctx, image, pose, opts, ...timing));
      },
    };
  }, characterId);
  await page.evaluate(mode => window.watchSprites(mode, ['idle', 'win', 'run', 'jump',
    ...window.GNCharacterMotion.adventureActions]), field);
  try {
    await page.waitForFunction(() => {
      const r = window.spriteReport();
      return r.changing > 0 && r.cells.length >= 2;
    });
  } catch {
    assert.fail(field + ' has no visible animation: ' + JSON.stringify(await page.evaluate(() => window.spriteReport())));
  } finally {
    if (characterId) await page.evaluate(() => window.endOwnerSample());
  }
  if (characterId) {
    const position = await page.evaluate(() => {
      const box = id => document.getElementById(id).getBoundingClientRect();
      const scene = box('bbAdventure');
      return { x: scene.left + scene.width * window.ownerFraction, left: Math.max(box('stick').right, box('bbItem').right),
        right: Math.min(...['actionA', 'actionB', 'actionC'].map(id => box(id).left)) };
    });
    assert.ok(position.x > position.left && position.x < position.right,
      'Own avatar is behind the thumb controls: ' + JSON.stringify(position));
  }
}

function world(page, visible, forced = false) {
  return page.waitForFunction(({ visible, forced }) => {
    const pad = document.querySelector('#pad.bbp-trail'), canvas = document.querySelector('#bbAdventure');
    const eye = document.querySelector('#bbEye');
    return pad && canvas && eye && eye.disabled === forced &&
      eye.getAttribute('aria-pressed') === String(visible) && pad.classList.contains('bbp-world') === visible &&
      Number(getComputedStyle(canvas).opacity) === Number(visible);
  }, { visible, forced });
}

export async function run({ tv, admin, phone, phone2, user, remote, pausedMotion, game, setTheme, checkPlaySurface }) {
  const both = callback => Promise.all([phone, phone2].map(callback));
  const click = id => admin.locator('#' + id + ':enabled').click();
  async function switchTo(mode) {
    await admin.selectOption('#battleMode', mode);
    await click('battleSwitch');
    const title = await admin.evaluate(m => GNPartyCatalog[m].title, mode);
    await admin.locator('#battleTitle').filter({ hasText: title }).waitFor();
    if (mode !== 'classic') {
      await tv.locator('canvas.gn-party-field[data-mode=' + mode + ']').waitFor();
      await both(page => page.locator('#bbTitle').filter({ hasText: title }).waitFor({ state: 'attached' }));
      assert.equal(await tv.locator('.gn-party-field').count(), 1);
    }
  }
  async function applySettings() {
    const saved = admin.waitForResponse(r => r.request().method() === 'POST' &&
      new URL(r.url()).pathname.endsWith('/admin/battle'));
    await click('battleApply');
    const response = await saved;
    assert.equal(response.status(), 200);
    return (await response.json()).battle;
  }
  function accepted(id, key) {
    return tv.waitForFunction(({ id, key }) => window.adventureProbe.events.some(e =>
      e.id === id && e.key === key && e.ok), { id, key });
  }

  await both(page => page.locator('#dash:enabled').waitFor());
  await switchTo('adventure');
  await tv.waitForFunction(() => Object.keys(window.adventureProbe.actors).length === 20);
  await both(async page => {
    await page.locator('#bbRotate:visible').waitFor();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator('#bbRotate').waitFor({ state: 'hidden' });
    await world(page, true);
    await page.locator('#actionA:enabled').waitFor();
  });
  await Promise.all([visibleActors(tv, 'adventure'), visibleActors(phone, 'personal', user.characterId),
    visibleActors(phone2, 'personal', remote.characterId)]);

  // Verify actual cached sprite sources on both surfaces, not just CSS.
  const pages=[tv,phone,phone2];
  for(const page of pages)await page.evaluate(()=>{
    const original=window.GNAdventureArt;
    window.GNAdventureArt=(c,s,v)=>{
      const p=s.players.find(p=>v.id?p.id===v.id:p.art);
      window.adventureDisplay={src:p?.art?.src, world:s.map.world, names:v.names, count:s.players.length};
      return original(c,s,v);
    };
  });
  for(const theme of ['seaside','pixel','meadow']){
    await setTheme(theme);
    await Promise.all(pages.map(page=>page.waitForFunction(style=>{
      const d=window.adventureDisplay;
      return document.documentElement.dataset.theme===style&&d?.count===20&&d.world==='forest'&&
        (d.src?.includes('/icons/'+style+'/') || (style==='meadow' && d.src?.includes('/character_')));
    },theme)));
    if(process.env.WARMUP_SCREEN_DIR){
      await Promise.all(pages.slice(0,2).map((page,i)=>page.screenshot({path:resolve(
        process.env.WARMUP_SCREEN_DIR,'theme-'+game+'-'+theme+'-'+(i?'phone':'tv')+'.png')})));
    }
  }
  assert.equal(await phone.evaluate(()=>window.adventureDisplay.names),'focus');
  if(checkPlaySurface)await checkPlaySurface(tv, phone, game, 'adventure');
  await phone.locator('#bbHelp').click();
  await phone.locator('#bbNamesOff').click();
  await phone.waitForFunction(()=>window.adventureDisplay.names==='off');
  await phone.locator('#bbNamesAll').click();
  await phone.waitForFunction(()=>window.adventureDisplay.names==='all');
  await phone.locator('#bbNamesFocus').click();
  await phone.locator('#bbClose').click();
  const id = user.id;
  const x = () => tv.evaluate(id => window.adventureProbe.actors[id].x, id);
  const start = await x();
  await phone.keyboard.down('ArrowLeft');
  await tv.waitForFunction(({ id, start }) => {
    const p = window.adventureProbe.actors[id];
    return p.facing === -1 && p.x < start - 3;
  }, { id, start });
  await phone.keyboard.up('ArrowLeft');
  const left = await x();
  await phone.keyboard.down('ArrowRight');
  await tv.waitForFunction(({ id, left }) => {
    const p = window.adventureProbe.actors[id];
    return p.facing === 1 && p.x > left + 3;
  }, { id, left });
  await phone.keyboard.up('ArrowRight');
  await tv.waitForFunction(id => window.adventureProbe.actors[id].ground >= 0, id);

  // The keyboard and pointer paths must both deliver their release edges.
  await phone.keyboard.down('j');
  await tv.waitForFunction(id => window.adventureProbe.jumped.has(id), id);
  await phone.keyboard.up('j');
  await accepted(id, 'upA');
  await phone.locator('#actionB').click({ delay: 220 });
  await accepted(id, 'upB');
  await phone.locator('#actionC').click();
  // C may legitimately find nobody close enough to pick up.
  await tv.waitForFunction(id => window.adventureProbe.events.some(e => e.id === id && e.key === 'c'), id);
  const keys = await tv.evaluate(id => window.adventureProbe.events
    .filter(e => e.id === id && e.key !== 'move' && e.ok).map(e => e.key), id);
  assert.deepEqual(keys.filter(k => k !== 'c'), ['a', 'upA', 'b', 'upB']);

  // One player can opt out and still speak, independently of the other one.
  await phone2.locator('#bbEye').click();
  await world(phone2, false);
  await world(phone, true);
  await phone2.locator('#bbChat').click();
  await phone2.locator('#bbQuickChat[open] #bbSay4').click();
  await accepted(remote.id, 'chat');
  assert.deepEqual(await tv.evaluate(id => window.adventureProbe.events
    .filter(e => e.id === id && e.key === 'chat').map(e => [e.x, e.y]), remote.id), [[4, 0]]);
  await phone2.locator('#bbEye').click();
  await world(phone2, true);
  // Keep control and score channels live while losing only scene frames.
  await phone2.setViewportSize({ width: 844, height: 280 });
  await phone2.evaluate(() => { window.dropScene = true; });
  await phone2.locator('#bbEye.bbp-waiting:visible').waitFor();
  await phone2.locator('#bbViewStatus:visible').waitFor();
  await world(phone, true);
  if (process.env.WARMUP_SCREEN_DIR) await phone2.screenshot({path:resolve(
    process.env.WARMUP_SCREEN_DIR, 'reconnecting-'+game+'.png')});
  await phone2.evaluate(() => { window.dropScene = false; });
  await world(phone2, true);
  await phone2.locator('#bbViewStatus').waitFor({state:'hidden'});
  await phone2.setViewportSize({ width: 844, height: 390 });

  // World and difficulty changes apply to the next zone. Check their saved
  // revision and the TV's settings without requiring an immediate map reset.
  await admin.selectOption('#battleWorld', 'candy');
  await admin.selectOption('#battleTvNames', 'focus');
  await admin.selectOption('#battleDifficulty', 'hard');
  await admin.uncheck('#battlePhoneView');
  const saved = await applySettings();
  assert.equal(saved.settings.phoneView, false);
  assert.equal(saved.settings.tvNames, 'focus');
  await tv.waitForFunction(()=>window.adventureDisplay.names==='focus');
  assert.equal(saved.settings.world, 'candy');
  assert.equal(saved.settings.difficulty, 'hard');
  await tv.waitForFunction(() => {
    const s = window.adventureProbe.settings;
    return s?.world === 'candy' && s.difficulty === 'hard' && !s.phoneView;
  });
  await both(page => world(page, false, true));
  await admin.check('#battlePhoneView');
  const restored = await applySettings();
  assert.ok(restored.version > saved.version && restored.settings.phoneView);
  await both(page => world(page, true));

  await click('battlePause');
  await tv.locator('.bb-curtain[data-scene=pause]:visible').waitFor();
  await both(page => page.locator('#actionA:disabled').waitFor({ state: 'attached' }));
  await pausedMotion(tv, 'adventure');
  await click('battlePause');
  await both(page => world(page, true));

  await admin.selectOption('#battleKind', 'awards');
  await admin.locator('#battlePrizes > summary').click();
  await admin.check('#battlePrize5');
  await click('battleShow');
  await tv.locator('.bb-curtain[data-scene=award]:visible .bb-showtitle').filter({ hasText: '活力之星' }).waitFor();
  await both(page => page.locator('#actionA:disabled').waitFor({ state: 'attached' }));
  await click('battleSkip');
  await tv.locator('.bb-curtain[data-scene=photo]:visible').waitFor();
  await click('battleReturn');
  await both(page => world(page, true));

  await switchTo('tiles');
  await both(async page => {
    await page.locator('#pad.bbp-trail').waitFor({ state: 'detached' });
    await page.locator('#actionC').waitFor({ state: 'hidden' });
    await page.locator('#actionA:enabled').waitFor();
  });
  await switchTo('classic');
  await tv.locator('.gn-party-field').waitFor({ state: 'detached' });
  await both(page => page.locator('#dash:visible:enabled').waitFor());
}

if (pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { runBrowserSmoke } = await import('./warmup-browser-smoke.mjs');
  await runBrowserSmoke({ observeTV, run });
}
