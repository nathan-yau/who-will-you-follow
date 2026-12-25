import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { installMemoryStore } from './memory-store.mjs';
import '../games/gift-draw/js/rules.js';

installMemoryStore();
const { default: api } = await import('../netlify/functions/api.mjs');
const R = globalThis.GiftRules;
const configure = (start, end, exclude) => ({ type:'configure', start, end, exclude });
const draw = { type:'draw' }, cancel = { type:'void' }, reset = { type:'reset' };
const invalid = { code:'invalid_gift_draw', status:400 };

test('gift numbers validate interval limits and accept exclusions with Chinese punctuation and ranges', () => {
  const start = R.lobby();
  assert.equal(R.remaining(start).length, 30);
  assert.equal(R.remaining(R.step(start, configure(9000,9999))).length, 1000);
  const custom = R.step(start, configure(1,10,'８ – ９，4、5 6-6；8'));
  assert.deepEqual(custom.exclude, [4,5,6,8,9]);
  assert.deepEqual(R.remaining(custom), [1,2,3,7,10]);
  assert.deepEqual(start, R.lobby());
  for (const args of [[0,1], [2,1], [2.3,3], [1,1001], [9999,10000], ['1',4], [1,2,[]],
    [2,4,'1'], [2,4,'4-5'], [2,4,'4-3'], [1,4,'1-4'], [1,4,'3.5'], [1,4,'3-'], [1,4,'--']]) {
    assert.throws(() => R.step(start, configure(...args)), invalid);
  }
  assert.throws(() => R.step(start, cancel), invalid);
  assert.throws(() => R.step(start, { type:'force' }), invalid);
});

test('gift number draw samples a complete bucket and ignores client-supplied results', () => {
  const samples = [0xffffffff, 5];
  const context = { crypto: { getRandomValues(arr) { arr[0] = samples.shift(); } } };
  vm.runInNewContext(readFileSync(new URL('../games/gift-draw/js/rules.js', import.meta.url),'utf8'),context);
  const state = R.step(R.lobby(), configure(1,4,'2'));
  const result = context.GiftRules.step(state, { ...draw, number:1 });
  assert.equal(result.history[0].number, 4);
  assert.equal(samples.length, 0);
});

test('gift draw is immutable, consumes each eligible number once and keeps voids out until reset', () => {
  const ready = R.step(R.lobby(), configure(51,100,'54 60-65'));
  const pool = R.remaining(ready);
  const winner = R.step(ready, draw);
  let round = R.step(winner, cancel);
  assert.deepEqual(ready.history, []);
  assert.equal(winner.history[0].voided, false);
  assert.equal(round.history[0].voided, true);
  assert.throws(() => R.step(round, cancel), invalid);
  assert.throws(() => R.step(round, configure(1,3)), invalid);
  for (let i = 1; i < pool.length; i++) round = R.step(round, draw);
  assert.deepEqual(round.history.map(h => h.number).sort((a,b)=>a-b), pool);
  assert.deepEqual(R.remaining(round), []);
  assert.throws(() => R.step(round, draw), invalid);
  assert.deepEqual(R.step(round, reset), { ...ready, revision:round.revision + 1 });
  const only = R.step(R.step(R.lobby(), configure(9999,9999)), draw);
  assert.deepEqual(only.history, [{ number:9999, voided:false }]);
  assert.deepEqual(R.remaining(R.step(only, cancel)), []);
});

test('gift draw restore rejects corrupted or contradictory offline history', () => {
  const ready = R.step(R.lobby(), configure(5,8,'6'));
  const round = R.step(R.step(ready, draw), cancel);
  const saved = JSON.parse(JSON.stringify(round));
  const restored = R.restore(saved);
  assert.deepEqual(restored, round);
  saved.history[0].voided = false;
  assert.deepEqual(restored, round);
  for (const bad of [{ exclude:[6,6] }, { exclude:[6,9] }, { exclude:[5,6,7,8], history:[] },
    { history:[...round.history,...round.history] }, { history:[{ number:6, voided:false }] },
    { history:[{ number:8, voided:'no' }] }, { revision:-1 }, { end:4 }]) {
    assert.throws(() => R.restore({ ...round, ...bad }), invalid);
  }
});

async function call(path, data, headers) {
  const response = await api(new Request('https://local.test/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers:{ 'X-Group-Generation':'1', ...headers }, body:JSON.stringify(data),
  }), { ip:'127.0.0.1' });
  return { status:response.status, data:await response.json() };
}
async function group(name) {
  const result = await call('system/groups', { name, password:'1225' });
  assert.equal(result.status,200);
  const host = { 'X-Admin-Token':result.data.token };
  const request = (path, data, headers) => call('groups/' + result.data.group.code + '/' + path, data, headers);
  const publish = game => request('platform/admin/night', { game }, host);
  const { data, status } = await publish('gift-draw');
  assert.equal(status,200);
  assert.equal(data.night.joinMode,'none');
  assert.equal(data.night.warmup,'none');
  return {
    host, request, publish,
    action: (command, revision, headers = host) => request('gift-draw/admin/action', { ...command, revision }, headers),
    screen: () => request('gift-draw/state')
  };
}

test('gift draw TV and host agree after concurrent submissions, with exactly one committed draw', async () => {
  const g = await group('抽獎甲');
  assert.equal((await g.request('gift-draw/admin/state')).status,401);
  assert.equal((await g.action(draw,0,{})).status,401);
  assert.deepEqual((await g.screen()).data,R.lobby());
  assert.equal((await g.action(configure(2,1),0)).status,400);
  assert.equal((await g.action(configure(1,2),0)).status,200);
  const replies = await Promise.all([g.action(draw,1), g.action(draw,1)]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const result = replies.find(r=>r.status===200).data;
  assert.equal(result.history.length,1);
  assert.deepEqual((await g.screen()).data,result);
  assert.deepEqual((await g.request('gift-draw/admin/state',undefined,g.host)).data,result);
  assert.equal((await g.action(configure(1,3),2)).status,400);
  assert.equal((await g.action(cancel,2)).data.history[0].voided,true);
  assert.equal((await g.action(draw,2)).status,409);
  const final = await g.action(draw,3);
  assert.equal(final.status,200);
  assert.notEqual(final.data.history[1].number,result.history[0].number);
  assert.equal((await g.action(draw,4)).status,400);
  assert.deepEqual((await g.action(reset,4)).data,{ ...R.lobby(), end:2, revision:5 });
});

test('gift draw isolates groups, survives switching games and starts a fresh pool on a new activity', async () => {
  const a = await group('抽獎乙'), b = await group('抽獎丙');
  assert.equal((await a.action(draw,0,b.host)).status,401);
  assert.equal((await a.action(configure(15,15),0)).status,200);
  const win = await a.action(draw,1);
  assert.equal(win.data.history[0].number,15);
  assert.equal((await a.publish('majority')).status,200);
  assert.equal((await a.publish('gift-draw')).status,200);
  assert.deepEqual((await a.screen()).data,win.data);
  assert.deepEqual((await b.screen()).data,R.lobby());
  const other = await b.action(draw,0);
  assert.equal((await a.request('platform/admin/clear',{},a.host)).status,200);
  assert.deepEqual((await a.screen()).data,R.lobby());
  assert.equal((await a.action(draw,0)).data.error,'generation_changed');
  assert.deepEqual((await b.screen()).data,other.data);
});
