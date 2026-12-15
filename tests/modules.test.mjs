import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { generate } from '../tools/register-games.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const script = name => read('platform/js/' + name + '.js');

test('browser registry and static server imports match the source manifests', () => {
  for (const [path, content] of Object.entries(generate())) assert.equal(read(path), content, 'Run npm run build for ' + path);
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'game-catalog-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(file, content = '') {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  mkdirSync(join(root, 'shared', 'components'), { recursive: true });
  function game(id, overrides) {
    const path = 'games/' + id + '/';
    const entry = { admin: 'admin/', tv: 'tv/', phone: 'phone/' };
    for (const page of Object.values(entry)) put(path + page + 'index.html');
    put(path + 'title.html');
    put(path + 'server/api.mjs', 'export const handle = () => {};');
    put(path + 'manifest.json', JSON.stringify({
      id, api: id, name: id, shortName: id, entry, joinModes: ['individual'],
      store: 'game-' + id, players: { best: '4' }, durationMin: 5, ...overrides
    }));
  }
  game('one', { default: true });
  return { root, game };
}

test('adding one game folder updates both catalogs without central route edits', t => {
  const { root, game } = fixture(t);
  game('four', { order: 1, api: 'quiz', joinModes: ['none', 'captain'] });
  const generated = generate(root);
  const catalog = JSON.parse(generated['games/registry.json']);
  assert.deepEqual(catalog.games.map(g => g.id), ['four', 'one']);
  assert.equal(catalog.default, 'one');
  assert.deepEqual(catalog.games[0].joinModes, ['none', 'captain']);
  assert.match(generated['netlify/lib/game-modules.mjs'], /game0 from '\.\.\/\.\.\/games\/four\/server\/api\.mjs'/);
  assert.match(generated['netlify/lib/game-modules.mjs'], /'quiz': game0/);
});

test('build rejects conflicting identifiers, absent screens and unsupported capabilities', t => {
  const { root, game } = fixture(t);
  for (const [override, error] of [
    [{ api: 'one' }, /Duplicate game api/], [{ store: 'game-one' }, /Duplicate game store/],
    [{ api: 'system' }, /Invalid API/], [{ default: true }, /one default/],
    [{ joinModes: ['group'] }, /Invalid join/], [{ joinModes: ['team', 'team'] }, /Invalid join/],
    [{ waitingScreen: 'unknown@v1' }, /Incompatible warm-up/],
    [{ entry: { admin: 'absent/' } }, /Missing entry/], [{ title: 'admin' }, /Missing entry/]
  ]) {
    game('two', override);
    assert.throws(() => generate(root), error);
  }
});

function entryContext(props = {}) {
  const context = { ...props, window: {} };
  runInNewContext(script('entry'), context);
  return context.window.GameEntry;
}

test('the same entry policy handles resume, team registration, captains and no-phone play', () => {
  const entry = entryContext();
  const player = { id: 'p' };
  for (const [mode, fresh, returning, reselect] of [
    ['individual', 'characters', 'resume', 'characters'], ['team', 'characters', 'teams', 'characters'],
    ['captain', 'teams', 'teams', 'teams'], ['none', 'notice', 'notice', 'notice']
  ]) {
    assert.equal(entry.firstStep(mode), fresh);
    assert.equal(entry.firstStep(mode, player), returning);
    assert.equal(entry.firstStep(mode, player, true), reselect);
  }
  assert.equal(entry.clears('team', 'captain'), true);
  assert.equal(entry.clears('none', 'team'), false);
  const night = { active: 'one', joinMode: 'team', generation: 2, teamEpoch: 1 };
  assert.equal(entry.changed(night, { ...night, theme: 'other', warmup: 'none' }), false);
  assert.equal(entry.changed(night, { ...night, teamEpoch: 2 }), true);
  assert.equal(entry.changed(night, { ...night, generation: 3 }), true);
});

test('a delayed character claim cannot replace identity after an activity switch', async () => {
  const night = { active: 'one', joinMode: 'team', generation: 2, teamEpoch: 4 };
  const GameNight = { current: night };
  const entry = entryContext({ GameNight, GameAPI: {
    playerHeaders: () => ({}),
    async platform(method, path, body) {
      assert.equal(path, '/join');
      assert.equal(body.teamEpoch, 4);
      GameNight.current = { ...night, generation: 3 };
      return { player: { id: 'stale' } };
    },
    setPlayer() { assert.fail('stale identity'); }
  } });
  await assert.rejects(entry.choose(night, 'character_01'), { code: 'night_changed' });
});

test('one shared sync catches a revision announced mid-request and isolates optional listeners', async () => {
  const requests = [], seen = [], errors = [];
  let publish;
  const window = {
    addEventListener() {}, URL, console: { error: e => errors.push(e) }, setInterval() {},
    document: { currentScript: { src: 'https://local.test/platform/js/night.js', dataset: {} },
      documentElement: { dataset: { gnRole: 'hub' } }, addEventListener() {} },
    GameTheme: { apply() {} }, GameGroup: { show() {} }, GameCatalog: {},
    GameAPI: { platform: () => new Promise(resolve => requests.push(resolve)), onNight: fn => { publish = fn; } }
  };
  window.window = window;
  runInNewContext(script('night'), window);
  const client = window.GameNight;
  const unsubscribe = client.onChange(() => { throw Error('optional panel'); });
  client.onChange(n => seen.push(n.revision));
  client.refresh();
  for (const v of [2, 4, 3]) publish('one', v);
  assert.equal(requests.length, 1);
  requests[0]({ night: { revision: 1, active: 'one' } });
  await client.ready;
  assert.equal(requests.length, 2);
  unsubscribe();
  requests[1]({ night: { revision: 4, active: 'one' } });
  await client.refresh();
  publish('one', 3, { revision: 3, active: 'one' });
  assert.deepEqual(seen, [1, 4]);
  assert.equal(requests.length, 2);
  assert.equal(errors.length, 1);
});
