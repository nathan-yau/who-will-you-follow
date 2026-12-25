import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { installMemoryStore } from './memory-store.mjs';
import '../games/majority/js/rules.js';

installMemoryStore();
const { default: api } = await import('../netlify/functions/api.mjs');
const R = globalThis.MajorityRules;

async function call(path, data, headers = {}, expected = 200) {
  const response = await api(new Request('https://local.test/api/' + path, {
    method: data === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(data),
  }), { ip: '127.0.0.1' });
  const result = await response.json();
  const allowed = Array.isArray(expected) ? expected : [expected];
  assert.ok(allowed.includes(response.status), path + ': ' + (result.message || response.status));
  return result;
}

async function create(name) {
  const { token, group } = await call('system/groups', { name, password: '1225' });
  const path = 'groups/' + group.code + '/';
  const headers = { 'X-Admin-Token': token, 'X-Group-Generation': '1' };
  const admin = (endpoint, body, status) => call(path + 'majority/admin/' + endpoint, body, headers, status);
  const publish = game => call(path + 'platform/admin/night', { game }, headers);
  const { night } = await publish('majority');
  assert.equal(night.joinMode, 'none');
  assert.equal(night.warmup, 'none');
  return { path, headers, admin, publish, screen: () => call(path + 'majority/state') };
}

const invalid = { code: 'invalid_majority', status: 400 };
const bank = { revision: 0, questions: R.defaults };
const next = { type: 'next' }, prev = { type: 'prev' }, countdown = { type: 'countdown' };
const undo = { type: 'undo' }, reveal = side => ({ type: 'reveal', side });

test('the projector and group default bank follow the 19 questions in slide order, with A on the left', () => {
  const rows = R.validate(R.defaults);
  assert.deepEqual(rows, R.defaults);
  assert.deepEqual(rows.map(q => [q.a, q.b]), [
    ['薑餅人', '朱古力'], ['秋天', '夏天'],
    ['平安夜', '聖誕早上'], ['唔使做家務', '唔使返工／返學'], ['一個星期冇網', '一個星期唔准食肉'],
    ['洗碗', '摺衫'], ['狗', '貓'], ['唔使排隊', '食嘢免費'], ['同獅子困喺房5分鐘', '同100隻曱甴困喺房5分鐘'],
    ['班戟', '窩夫'], ['咖啡', '茶'], ['識飛', '隱形'], ['雪糕', '薯條'], ['彩色', '暖白色'],
    ['芝士', '意式辣肉腸'], ['驚喜禮物', '自己揀嘅禮物'],
    ['樹屋', '城堡'], ['唱歌', '跳舞'], ['食嘢', '玩遊戲'],
  ]);
  assert.deepEqual([rows[3].aEn, rows[3].bEn], ['No housework', 'No work/school']);
  assert.deepEqual([rows[8].aEn, rows[8].bEn], [
    'Stuck in the room with the lion for 5 minutes', 'Stuck in the room with 100 cockroaches for 5 minutes',
  ]);
});

test('custom banks validate section order, required rounds and bilingual fields, including old untagged banks', () => {
  const [warmup, , round] = R.defaults, bonus = R.defaults.at(-1);
  const legacy = { ...round };
  delete legacy.kind;
  const oldBank = { questions: [legacy], revision: 5 };
  assert.deepEqual(R.validate(oldBank.questions), [round]);
  assert.ok(!('kind' in legacy));
  const rules = R.step(R.lobby(), oldBank, next);
  const stage = R.project(R.step(rules, oldBank, next), oldBank);
  assert.equal(stage.kind, 'round');
  assert.equal(stage.number, 1);
  assert.deepEqual(stage.counts, { warmup: 0, round: 1, bonus: 0 });
  assert.equal(R.validate(Array(R.maxQuestions).fill(round)).length, R.maxQuestions);
  for (const questions of [null, [], [null], Array(R.maxQuestions + 1).fill(round),
    [warmup, bonus], [round, warmup], [round, bonus, round], [{ ...round, kind: 'invalid' }],
    [{ ...round, a: '  ' }], [{ ...round, en: 'bad\ntext' }], [{ ...round, bEn: 'x'.repeat(R.fields.bEn + 1) }],
    [{ ...round, a: round.b }], [{ ...round, bEn: round.aEn.toUpperCase() }]]) {
    assert.throws(() => R.validate(questions), invalid);
  }
});

test('the projector runs two warm-ups, fourteen rounds and three bonuses, then ends with no individual scoring', () => {
  let state = R.lobby(), now = 10000;
  const project = () => R.project(state, bank, now);
  const apply = action => {
    Object.freeze(state.results);
    Object.freeze(state);
    state = R.step(state, bank, action, now);
    return project();
  };
  const reject = action => assert.throws(() => apply(action), invalid);
  assert.equal(project().phase, 'intro');
  for (const action of [prev, reveal('A'), countdown, undo]) reject(action);
  assert.equal(apply(next).phase, 'rules');
  assert.deepEqual(project().counts, { warmup: 2, round: 14, bonus: 3 });
  for (const action of [reveal('A'), countdown, undo]) reject(action);
  assert.equal(apply(prev).phase, 'intro');
  apply(next);
  const history = [];
  for (let i = 0; i < 19; i++) {
    const view = apply(next);
    assert.equal(view.phase, 'question');
    assert.equal(view.index, i);
    assert.deepEqual(view.question, R.defaults[i]);
    assert.equal(view.kind, i < 2 ? 'warmup' : i < 16 ? 'round' : 'bonus');
    assert.equal(view.number, i < 2 ? i + 1 : i < 16 ? i - 1 : i - 15);
    for (const action of [next, reveal('A'), undo]) reject(action);
    assert.equal(apply(countdown).remainingMs, 3000);
    now += 2999;
    assert.equal(project().phase, 'countdown');
    assert.equal(project().remainingMs, 1);
    for (const action of [next, countdown, reveal('A')]) reject(action);
    now++;
    assert.equal(project().phase, 'locked');
    for (const action of [next, countdown, reveal('C')]) reject(action);
    const side = ['A', 'B', 'T'][i % 3];
    const result = apply(reveal(side));
    assert.equal(result.phase, 'result');
    assert.equal(result.result, side);
    history.push(side);
    assert.deepEqual(result.results, history);
    assert.notEqual(result.results, state.results);
    reject(reveal('T'));
    if (i === 0) {
      assert.equal(apply(prev).phase, 'rules');
      reject(prev); // A visit to the rules must not discard earlier results.
      assert.equal(apply(next).result, side);
    }
  }
  const final = apply(next);
  assert.equal(final.phase, 'final');
  assert.equal(final.question, null);
  assert.deepEqual(final.results, history);
  assert.ok(!('scores' in final));
  for (const action of [next, undo, countdown, reveal('B')]) reject(action);

  assert.equal(apply(prev).result, 'A');
  assert.equal(apply(prev).result, 'T');
  reject(undo); // Earlier outcomes have already determined who is still playing.
  assert.equal(apply(next).phase, 'result');
  assert.equal(apply(undo).phase, 'locked');
  assert.deepEqual(state.results, history.slice(0, -1));
  assert.equal(apply(reveal('T')).result, 'T');
  assert.equal(apply(next).phase, 'final');
  assert.deepEqual(R.step(state, bank, { type: 'reset' }), R.lobby(state.revision + 1));
});

test('the TV and offline board label warm-ups, elimination, ties and the shared victory', () => {
  const window = { MajorityRules: R };
  runInNewContext(readFileSync(new URL('../games/majority/js/show.js', import.meta.url), 'utf8'), { window });
  const show = window.MajorityShow;
  const labels = {};
  function node(selector) {
    return labels[selector] ??= { classList: { add() {} }, querySelector: child => node(selector + ' ' + child) };
  }
  const board = { querySelector: node };
  function render(index, result) {
    const results = Array(index).fill('A');
    if (result) results.push(result);
    const view = R.project({ index, results, deck: R.defaults, revision: 1 }, bank);
    show.render(board, view);
    return board.innerHTML;
  }
  const sides = () => ['A', 'B'].map(key => labels['.mj-' + key + ' .mj-dir'].textContent);
  assert.match(render(0, 'A'), /WARM-UP 01/);
  assert.deepEqual(sides(), ['繼續 · STAY', '繼續 · STAY']);
  assert.match(render(2, 'B'), /ROUND 01/);
  assert.deepEqual(sides(), ['出局 · OUT', '晉級 · IN']);
  assert.match(render(16, 'T'), /BONUS 01/);
  assert.deepEqual(sides(), ['晉級 · IN', '晉級 · IN']);
  assert.match(render(19), /Everyone still in the game wins/);
});

test('only the host can operate the board and public state exposes just the current question', async () => {
  const group = await create('走位甲');
  const guest = { 'X-Group-Generation': '1' };
  const start = { type: 'next', revision: 0, bankRevision: 0 };
  await call(group.path + 'majority/admin/state', undefined, guest, 401);
  await call(group.path + 'majority/admin/action', start, guest, 401);
  await call(group.path + 'majority/admin/config', { revision: 0, questions: R.defaults }, guest, 401);
  const intro = await group.screen();
  assert.equal(intro.phase, 'intro');
  const rules = await group.admin('action', start);
  assert.equal(rules.stage.phase, 'rules');
  assert.deepEqual(rules.bank.questions, R.defaults);
  await group.admin('action', start, 409);
  const current = await group.admin('action', { type: 'next', revision: 1 });
  const slide = await group.screen();
  assert.deepEqual(slide, current.stage);
  assert.deepEqual(slide.question, R.defaults[0]);
  for (const stage of [intro, rules.stage, slide]) {
    for (const key of ['bank', 'deck', 'players', 'scores']) assert.ok(!(key in stage));
    assert.ok(!JSON.stringify(stage).includes(R.defaults[1].en));
    if (stage !== slide) assert.equal(stage.question, null);
  }
});

test('the group deadline includes TV lead time and racing hosts can commit just one outcome', async t => {
  const group = await create('走位倒數');
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  await group.admin('action', { type: 'next', revision: 0, bankRevision: 0 });
  await group.admin('action', { type: 'next', revision: 1 });
  await group.admin('action', { ...reveal('A'), revision: 2 }, 400);
  const started = await group.admin('action', { ...countdown, revision: 2 });
  assert.equal(started.stage.remainingMs, 4200);
  now += 4199;
  assert.equal((await group.screen()).phase, 'countdown');
  await group.admin('action', { ...reveal('A'), revision: 3, deadline: 1 }, 400);
  now++;
  assert.equal((await group.screen()).phase, 'locked');
  await group.admin('action', { ...reveal('C'), revision: 3 }, 400);
  const responses = await Promise.all(['A', 'B'].map(side =>
    group.admin('action', { ...reveal(side), revision: 3 }, [200, 409])));
  assert.equal(responses.filter(r => r.error === 'stale_majority').length, 1);
  const winner = responses.find(r => r.stage).stage;
  assert.equal(winner.revision, 4);
  assert.deepEqual(winner.results, [winner.result]);
  assert.deepEqual(await group.screen(), winner);
  await group.admin('action', { ...reveal('T'), revision: 3 }, 409);
  const corrected = await group.admin('action', { type: 'undo', revision: 4 });
  assert.equal(corrected.stage.phase, 'locked');
  await group.admin('action', { ...reveal('T'), revision: 5 });
  assert.deepEqual((await group.screen()).results, ['T']);
});

test('banks are isolated by group, frozen from the rules page and preserved when clearing an activity', async () => {
  const a = await create('走位乙'), b = await create('走位丙');
  const custom = { ...R.defaults[2], zh: '你想幾時拆禮物？' };
  await call(a.path + 'majority/admin/config', { revision: 0, questions: [custom] }, b.headers, 401);
  for (const questions of [[], [R.defaults[0]], [custom, R.defaults[0]], [{ ...custom, a: custom.b }]]) {
    await a.admin('config', { questions, revision: 0 }, 400);
  }
  await a.admin('action', { type: 'next', revision: 0, bankRevision: 0 });
  const updated = await a.admin('config', { revision: 0, questions: [custom] });
  assert.equal(updated.changed, true);
  assert.equal(updated.stage.total, 19);
  await a.admin('action', { type: 'next', revision: 1 });
  assert.deepEqual((await a.screen()).question, R.defaults[0]);
  await a.admin('config', { revision: 0, questions: R.defaults }, 409);
  await a.publish('big-tv');
  await a.publish('majority');
  assert.equal((await a.screen()).phase, 'question');
  await a.admin('action', { type: 'reset', revision: 2 });
  await a.admin('action', { type: 'next', revision: 3, bankRevision: 0 }, 409);
  await a.admin('action', { type: 'next', revision: 3, bankRevision: 1 });
  await a.admin('action', { type: 'next', revision: 4 });
  assert.deepEqual((await a.screen()).question, custom);
  const other = await b.admin('state');
  assert.equal(other.stage.phase, 'intro');
  assert.deepEqual(other.bank.questions, R.defaults);
  await call(a.path + 'platform/admin/clear', {}, a.headers);
  const reset = await a.admin('state');
  assert.equal(reset.stage.phase, 'intro');
  assert.equal(reset.stage.total, 1);
  assert.deepEqual(reset.bank.questions, [custom]);
});
