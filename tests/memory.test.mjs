import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installMemoryStore } from './memory-store.mjs';
installMemoryStore();
const { default: api } = await import('../netlify/functions/api.mjs');
const sample = { teams: ['雪人','馴鹿'], questions: [
  { prompt:'哪張相？', en:'Which photo?', options:['A','B'], answer:1, photo:2, choices:[1,2], extras:[3],
    crop:[25,65,2.1], file:'private.jpg', name:'private.jpg' },
  { prompt:'在哪裏？', options:['A','B','C'], answer:0 }
] };
async function group(mode) {
  let base = '';
  const call = async (path, data, headers = {}, status = 200) => {
    const response = await api(new Request('https://test.local/api/' + base + path, {
      method: data === undefined ? 'GET' : 'POST', body: JSON.stringify(data),
      headers: { 'X-Group-Generation':'1', ...headers }
    }), {ip:'127.0.0.1'});
    const out = await response.json();
    assert.equal(response.status, status, path + ' ' + out.error);
    return out;
  };
  const { token, group } = await call('system/groups',{ name:'照片小組', password:'0123' });
  base = 'groups/' + group.code + '/';
  const host = { 'X-Admin-Token': token };
  const { night } = await call('platform/admin/night',{game:'memory',joinMode:mode},host);
  const admin = (key, data, status) => call('memory/admin/' + key, data, host, status);
  const start = async () => {
    const init = await admin('state');
    const saved = await admin('config', {...init,...sample});
    assert.equal(JSON.stringify(saved).includes('private.jpg'), false);
    return admin('start', saved);
  };
  let n = 0;
  const member = async teamIndex => {
    const teamEpoch = night.teamEpoch;
    let auth = {};
    if (mode === 'team') {
      const { id } = await call('platform/admin/character-add', { name:'隊員' + (++n) },host);
      const {player, token} = await call('platform/join', { game:'memory',characterId:id,joinMode:mode,teamEpoch });
      auth = {'X-Player-Id':player.id,'X-Player-Token':token};
    }
    const data = await call('platform/team/join', {teamIndex, teamEpoch}, auth);
    if (mode === 'captain') auth = {'X-Player-Id':data.member.id,'X-Player-Token':data.token};
    return auth;
  };
  return {host,call,admin,start,member};
}

test('memory local-photo protocol, projection, manual scores, final result and reset', async () => {
  const g = await group('none');
  const game = await g.start();
  const tv = await g.call('memory/state');
  assert.equal(tv.phase,'question');
  assert.equal(tv.current.answer,undefined);
  assert.equal(tv.questions,undefined);
  assert.deepEqual(tv.current.crop,[25,65,2.1]);
  assert.equal(tv.current.extras,undefined);
  await g.call('memory/admin/reveal',game,{},401);
  await g.call('memory/answer',game,{},409);
  const reveal = await g.admin('reveal', game);
  assert.equal(reveal.current.answer,1);
  assert.deepEqual(reveal.current.extras,[3]);
  await g.admin('reveal',game,409);
  const second = await g.admin('photo',{...reveal,page:1});
  assert.equal(second.page,1);
  const win = await g.admin('award',{...second,team:0});
  assert.deepEqual(win.scores,[1,0]);
  const next = await g.admin('next',win);
  assert.equal(next.page,0);
  const final = await g.admin('next',await g.admin('reveal',next));
  assert.deepEqual(final.scores,[1,0]);
  assert.equal(final.phase,'final');
  assert.equal((await g.admin('reset',final)).phase,'lobby');
  await g.call('platform/admin/clear',{},g.host);
  const fresh = await g.admin('state');
  assert.equal(fresh.total,2);
  assert.deepEqual(fresh.scores,[0,0]);
});
test('captain only, no answer hints on phone, no stale or cross-group submissions',async () => {
  const g = await group('captain'), other = await group('captain');
  const game = await g.start();
  assert.equal((await other.admin('state')).total,0);
  const captain = await g.member(1);
  const me = await g.call('memory/me',undefined,captain);
  assert.deepEqual(Object.keys(me.current).sort(),['en','options','prompt']);
  await other.call('memory/me',undefined,captain,401);
  const yes = {...me,choice:1};
  await g.call('memory/answer',yes,{},401);
  await g.call('memory/answer',{...me,choice:2},captain,400);
  assert.equal((await g.call('memory/answer',yes,captain)).choice,1);
  await g.call('memory/answer',yes,captain,409);
  const reveal = await g.admin('reveal',game);
  assert.deepEqual(reveal.scores,[0,1]);
  await g.admin('award',{...reveal,team:0},409);
  await g.admin('next',reveal);
  await g.call('memory/answer',yes,captain,409);
});
test('one device per person scores once per team, tied votes give no point',async()=>{
  const g = await group('team');
  const game = await g.start();
  const votes = [];
  for (const [team,choice] of [[0,1],[0,1],[0,0],[1,1],[1,0]]) votes.push([await g.member(team),choice]);
  await Promise.all(votes.map(([auth,choice])=>g.call('memory/answer',{...game,choice},auth)));
  const reveal = await g.admin('reveal',game);
  assert.deepEqual(reveal.scores,[1,0]);
  assert.deepEqual(reveal.voted,[3,2]);
});
test('invalid question sets are rejected, and a new mode clears open votes',async()=>{
  const g = await group('captain');
  const initial = await g.admin('state');
  for (const change of [{answer:4},{photo:'private.jpg'},{choices:[2,1]},{options:['A']},{crop:[10,10,20]}]) {
    await g.admin('config',{...initial, questions:[{...sample.questions[0],...change}]},400);
  }
  const game = await g.start(), auth = await g.member(1);
  await g.call('memory/answer',{...game,choice:1},auth);
  await g.call('platform/admin/night',{game:'memory',joinMode:'team'},g.host);
  await g.admin('reveal',game,409);
  const state = await g.admin('state');
  assert.equal(state.count,0);
  assert.deepEqual((await g.admin('reveal',state)).scores,[0,0]);
});
