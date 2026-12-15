import { test } from 'node:test';
import assert from 'node:assert/strict';
import { on, once } from 'node:events';
import { WebSocket } from 'ws';
import { installMemoryStore } from './memory-store.mjs';

installMemoryStore();
const { default: api } = await import('../netlify/functions/api.mjs');
const { default: server } = await import('../netlify/server/index.mjs');

// Use the real route, credentials, engine and TCP sockets. Only Blob storage is in memory.
async function request(path, data, headers) {
  const res = await api(new Request('https://local.test/api/' + path, {
    method: data === undefined ? 'GET' : 'POST', body: JSON.stringify(data),
    headers: { 'X-Group-Generation': '1', ...headers },
  }), { ip: '127.0.0.1' });
  const result = await res.json();
  assert.equal(res.status, 200, path + ': ' + (result.error || res.status));
  return result;
}

test('adventure runs without a TV, survives a viewer leaving and keeps Hybrid previews separate from phone inputs',
  { timeout: 25000 }, async t => {
    const clients = [];
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
      for (const ws of clients) ws.terminate();
      await new Promise(resolve => server.close(resolve));
    });
    const host = '127.0.0.1:' + server.address().port;
    const origin = 'http://' + host;
    const health = await fetch(origin + '/warmup-live');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true, protocol: 1 });

    const { group, token } = await request('system/groups', { name: '冒險測試', password: '1234' });
    const admin = { 'X-Admin-Token': token };
    const call = (path, ...args) => request('groups/' + group.code + '/' + path, ...args);
    await call('platform/admin/night', { game: 'who-will-you-follow' }, admin);
    const game = (path, ...args) => call('wwyf/' + path, ...args);
    let { battle } = await game('mini/state');
    const { gameId, epoch } = battle;
    async function control(action, options) {
      ({ battle } = await game('admin/battle', { gameId, epoch, version: battle.version, action, ...options }, admin));
    }
    await control('mode', { mode: 'adventure' });
    await control('settings', { settings: { server: true, phoneView: true } });
    const { serial } = battle;
    async function player(name) {
      const { id: characterId } = await call('platform/admin/character-add', { name }, admin);
      const { token, player } = await call('platform/join', { characterId });
      const headers = { 'X-Player-Id': player.id, 'X-Player-Token': token };
      await game('join', { characterId }, headers);
      return game('mini/server-ticket', undefined, headers);
    }
    const a = await player('白兔'), b = await player('小熊');
    assert.equal((await game('mini/state')).battle.ready, false);

    async function connect(ticket, tv = false) {
      const ws = new WebSocket('ws://' + host + '/warmup-live', { origin });
      clients.push(ws);
      const messages = on(ws, 'message', { close: ['close'] });
      const closed = once(ws, 'close').then(([code]) => code);
      await once(ws, 'open');
      const send = payload => ws.send(JSON.stringify(payload));
      send({ ticket });
      async function read(type, match = () => true) {
        for (;;) {
          const { done, value } = await messages.next();
          assert.ok(!done, 'socket closed while waiting for ' + type);
          const message = JSON.parse(value[0]);
          assert.notEqual(message.type, tv ? 'scene' : 'frame');
          if (message.type === type && match(message.body)) return message.body;
        }
      }
      return { read, send, closed, close: () => ws.close(1000) };
    }
    function move(s, q, x, version = battle.version) {
      return { v: 2, g: gameId, serial, version,
        events: [{ s, q, k: 'move', m: 'adventure', v: serial, x, y: 0, w: 0, ts: Date.now() }] };
    }
    const first = await connect(a.ticket);
    const second = await connect(b.ticket);
    const start = await first.read('battle');
    const other = await second.read('battle');
    assert.ok(start.ready && start.leader && start.leader === other.leader);
    assert.deepEqual(new Set(start.rows.map(r => r.id)), new Set([a.id, b.id]));
    assert.equal(await (await connect(a.ticket)).closed, 4001, 'a ticket cannot be replayed');
    assert.equal(await (await connect(b.ticket + 'x')).closed, 4001, 'invalid signature');

    const actor = (scene, id) => scene.actors.find(row => row[0] === id);
    const initial = await first.read('scene');
    const x = actor(initial, a.id)[5];
    first.send(move('one', 1, 100));
    second.send(move('two', 1, 0));
    const moved = await first.read('scene', d => d.own?.[2]?.[1] === 1 && actor(d, a.id)[5] > x);
    const seen = await second.read('scene', d => d.q >= moved.q && d.own?.[2]?.[1] === 1);
    for (const [scene, id, session] of [[moved, a.id, 'one'], [seen, b.id, 'two']]) {
      assert.equal(scene.leader, start.leader);
      assert.equal(scene.actors[scene.own[0]][0], id);
      assert.deepEqual(scene.own[2].slice(0, 2), [session, 1]);
      assert.ok(Array.isArray(scene.own[1]) && Array.isArray(scene.own[3]));
      assert.ok(!('ack' in scene || 'motion' in scene || 'coins' in scene));
      assert.ok(actor(scene, a.id)[5] > x, 'both phones see the movement');
    }
    first.send(move('one', 2, 0));
    const stopped = await first.read('scene', d => d.own?.[2]?.[1] === 2 && actor(d, a.id)[7] === 0);
    const viewer = await connect((await game('mini/server-ticket?as=tv')).ticket, true);
    assert.equal((await viewer.read('battle')).leader, start.leader);
    const frame = await viewer.read('frame');
    assert.equal(frame.mode, 'adventure');
    assert.equal(Math.round(actor(frame, a.id)[1]), actor(stopped, a.id)[5]);
    viewer.send({ ...move('fake', 99, -100), id: a.id });
    await viewer.read('frame', d => d.t >= frame.t + 150);
    const held = await first.read('scene', d => d.t >= frame.t + 150);
    assert.deepEqual(held.own[2].slice(0, 2), ['one', 2]);
    assert.equal(actor(held, a.id)[5], actor(stopped, a.id)[5]);
    viewer.close();
    assert.equal(await viewer.closed, 1000);
    first.send(move('one', 3, 100));
    const after = await first.read('scene', d => d.own?.[2]?.[1] === 3 && actor(d, a.id)[5] > actor(held, a.id)[5]);
    assert.equal(after.leader, start.leader);

    await control('pause');
    const pause = await first.read('battle', d => d.mode === 'paused' && !d.sealing);
    assert.equal(pause.version, battle.version);
    assert.equal(pause.rows.length, 2);
    assert.ok(pause.rows.find(r => r.id === a.id).active > 0);
    first.send(move('one', 4, -100));
    await control('settings', { settings: { sound: 17 } });
    const changed = await second.read('battle', d => d.version === battle.version);
    assert.equal(changed.settings.sound, 17);
    assert.equal(changed.mode, 'paused');
    await control('resume');
    const resumed = await first.read('battle', d => d.mode === 'play' && d.version === battle.version);
    assert.equal(resumed.leader, start.leader);
    first.send(move('one', 5, 100, pause.version));
    first.send(move('one', 4, 100));
    const active = await first.read('scene', d => d.version === resumed.version && d.own?.[2]?.[1] === 4);
    assert.ok(actor(active, a.id)[7] >= 0, 'paused and stale-version inputs did not overtake the fresh input');
    await control('settings', { settings: { server: false } });
    assert.deepEqual(await Promise.all([first.closed, second.closed]), [4009, 4009]);
    assert.equal((await game('mini/state')).battle.ready, false);

    // Hybrid is still one simulation. A preview relay contains neither
    // the private controller session nor its arbitrary client-provided id.
    await control('settings', { settings: { server:true, hybrid:true } });
    const hybrid = await player('小鹿');
    const phone = await connect(hybrid.ticket);
    const tv = await connect((await game('mini/server-ticket?as=tv')).ticket, true);
    await phone.read('battle');
    await tv.read('battle');
    const atRest = await tv.read('frame', f => !!actor(f,hybrid.id));
    const before = actor(atRest,hybrid.id)[1];
    const input = move('internal123',1,100);
    input.serial = battle.serial;
    Object.assign(input.events[0],{v:battle.serial,hint:'fresh1',id:a.id});
    phone.send(input); phone.send(input);
    const preview = await tv.read('preview');
    assert.deepEqual(preview,{id:hybrid.id,event:{k:'move',x:100,y:0,hint:'fresh1'}});
    const confirmed = await tv.read('frame', f=>actor(f,hybrid.id)?.[1]>before);
    assert.deepEqual(confirmed.hints,[[hybrid.id,['fresh1']]]);
    assert.ok(!JSON.stringify(confirmed).includes('internal123'));
    const personal = await phone.read('scene', d=>d.own?.[2]?.[1]===1);
    assert.equal(personal.own[2][0],'internal123');
    assert.ok(!JSON.stringify(personal).includes('fresh1'));
    // A preview cannot make a display a host or cause an echo to a player.
    tv.send({...input, id:hybrid.id, events:[{...input.events[0],q:2,x:-100,hint:'fake2'}]});
    const later = await tv.read('frame', f=>f.t>=confirmed.t+300);
    assert.ok(!later.hints);
    assert.equal((await phone.read('scene', d=>d.t>=later.t)).own[2][1],1);
    await control('settings',{settings:{server:true,hybrid:false}});
    assert.deepEqual(await Promise.all([phone.closed,tv.closed]),[4009,4009]);
    assert.equal((await game('mini/state')).battle.settings.hybrid,false);
  });
