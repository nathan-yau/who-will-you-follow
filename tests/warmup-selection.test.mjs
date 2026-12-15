import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../platform/js/warmup.js', import.meta.url), 'utf8');
const bubble = 'bubble-battle@v2';
const lobby = { gameId: 'round', phase: 'lobby', players: [{ id: '1', characterId: 'amy' }] };

function element(tag) {
  return {
    tag, children: [], dataset: {}, style: { setProperty(k, v) { this[k] = v; } },
    classList: { toggle(k, v) { this[k] = v; } },
    appendChild(el) { this.children.push(el); },
    append(...els) { this.children.push(...els); },
    replaceChildren() { this.children = []; },
    querySelectorAll(tag) {
      return this.children.flatMap(el => el.tag === tag ? [el] : el.querySelectorAll(tag));
    }
  };
}
function setup(role) {
  const events = [], field = element('div');
  let change, roster;
  function controller() {
    events.push('created');
    return {
      engine: {}, transport: 'live', metrics: () => 'live',
      update: (state, sent) => events.push(['update', state.gameId, sent]),
      stop: () => events.push('stop'),
      act: kind => { events.push(kind); return true; }
    };
  }
  const ctx = {
    window: {}, GNPad: controller, GNWarmupTV: controller, document: { createElement: element },
    GameNight: { game: 'game', onChange(fn) { change = fn; } },
    WWYF: { onRoster(fn) { roster = fn; } }
  };
  runInNewContext(source, ctx);
  const options = {
    bubLayer: { parentElement: field }, img: id => id + '.png',
    dash: {}, dodge: {}, onVisibility(active, quiet) { this.quiet = quiet; }
  };
  return {
    view: ctx.window.GNWarmup[role](options), options, field, events,
    select(warmup, active = 'game') { change({ active, warmup }); },
    rename(name) { roster({ characters: [{ id: 'amy', name }] }, true); }
  };
}

test('phone waits for the group setting, stops at once and never replays old inputs', () => {
  const { view, options, events, select } = setup('phone');
  view.update(lobby, 123);
  assert.deepEqual(events, []);
  assert.ok(options.dash.hidden && options.dodge.hidden);
  select(bubble);
  assert.deepEqual(events, ['created', ['update', 'round', 123]]);
  assert.ok(!options.dash.hidden && !options.dodge.hidden);
  assert.equal(view.act('dash'), true);
  select('none');
  assert.ok(options.dash.hidden && options.dodge.hidden && options.quiet);
  assert.equal(view.act('dash'), false);
  view.update(lobby, 456);
  select(bubble);
  assert.deepEqual(events, ['created', ['update', 'round', 123], 'dash', 'stop']);
  view.update({ ...lobby, gameId: 'next' }, 789);
  select(bubble); // Unrelated theme/roster updates must not restart the transport.
  assert.equal(view.transport, 'live');
  select(bubble, 'other-game');
  view.update(lobby, 999);
  assert.equal(view.transport, 'off');
  assert.deepEqual(events.slice(4), [['update', 'next', 789], 'stop']);
});

test('quiet TV shows character names without constructing a game engine or transport', () => {
  const { view, field, events, select, rename } = setup('tv');
  select('none');
  view.update(lobby, 42);
  assert.equal(view.engine, null);
  assert.equal(view.transport, 'off');
  assert.equal(view.metrics(), null);
  assert.equal(field.classList['is-quiet'], true);
  const list = field.children[0], card = list.children[0];
  assert.equal(card.children[0].src, 'amy.png');
  rename('Amy');
  assert.equal(card.children[1].textContent, 'Amy');
  view.update(lobby, 43);
  assert.equal(list.children[0], card);
  rename('New name');
  assert.equal(card.children[1].textContent, 'New name');
  view.update({ ...lobby, players: [] }, 44);
  assert.equal(list.children.length, 0);
  view.update({ ...lobby, phase: 'started' }, 45);
  assert.equal(field.classList['is-quiet'], false);
  assert.deepEqual(events, []);
});

test('live TV drops its transport during instructions, game start and disabled warm-up', () => {
  const { view, field, events, select } = setup('tv');
  select(bubble);
  view.update(lobby, 1);
  assert.ok(view.engine);
  view.update({ ...lobby, screen: 'howto' }, 2);
  assert.equal(view.engine, null);
  view.update(lobby, 3);
  select('none');
  assert.equal(view.engine, null);
  assert.equal(field.classList['is-quiet'], true);
  assert.equal(field.children[0].children.length, 1);
  select('future-activity');
  assert.equal(view.transport, 'off');
  select(bubble);
  assert.equal(field.classList['is-quiet'], false);
  view.update(lobby, 4);
  view.update({ ...lobby, phase: 'started' }, 5);
  assert.deepEqual(events, [
    'created', ['update', 'round', 1], 'stop', ['update', 'round', 3], 'stop', ['update', 'round', 4], 'stop'
  ]);
});
