import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';

const source = readFileSync(new URL('../shared/components/waiting/local-rtc.js', import.meta.url), 'utf8');
const lanSource = readFileSync(new URL('../platform/js/warmup-lan.js', import.meta.url), 'utf8');
const candidate = 'a=candidate:1 1 udp 2122260223 abc-123.local 54321 typ host';
const sdp = [
  'v=0', 'o=- 123 2 IN IP4 127.0.0.1', 's=-', 't=0 0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  candidate, 'a=end-of-candidates', '',
].join('\r\n');
const packet = { v: 2, g: 'game', events: [{ s: 'phone', k: 'push', q: 1, ts: 1234, w: 0 }] };

function channel() {
  return {
    readyState: 'connecting', label: 'warmup', ordered: false, maxRetransmits: 0, bufferedAmount: 0, sent: [],
    send(text) { this.sent.push(text); },
    open() { this.readyState = 'open'; this.onopen(); },
    close() { this.readyState = 'closed'; this.onclose?.(); },
  };
}

function setup(t, localSdp = sdp) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const signals = [], peers = [], messages = [], allowed = new Set(['p1', 'p2']);
  class Peer {
    constructor(options) {
      peers.push(this);
      this.options = structuredClone(options);
      this.iceGatheringState = 'complete';
    }
    createDataChannel(label, opts) { return this.dc = { ...channel(), label, ...opts }; }
    async createOffer() { return { type: 'offer', sdp: localSdp }; }
    async createAnswer() { return { type: 'answer', sdp: localSdp }; }
    async setLocalDescription(desc) { this.localDescription = desc; }
    async setRemoteDescription(desc) { this.remoteDescription = desc; }
    async addIceCandidate(info) { (this.candidates ||= []).push(structuredClone(info)); }
    close() { this.closed = true; }
  }
  function signal(options) {
    const handle = { ...options, sent: [], closed: false,
      async send(target, data) { this.sent.push({ target, data: structuredClone(data) }); },
      close() { this.closed = true; },
    };
    signals.push(handle);
    return handle;
  }
  const window = { crypto, RTCPeerConnection: Peer, WWYF_RT: { signal } };
  const GameGroup = window.GameGroup = { key: k => k, adminToken: () => 'signed-in-host' };
  const store = new Map();
  const localStorage = { getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  runInNewContext(lanSource, { window, GameGroup, localStorage });
  runInNewContext(source, { window, performance: { now: Date.now }, setTimeout, clearTimeout });
  const tv = window.GNLocalRTC({ tv: true, allowed: id => allowed.has(id),
    onMessage(id, event) { messages.push([id, structuredClone(event)]); } });
  const scenes = [];
  const phone = window.GNLocalRTC({ tv: false, onScene(d) { scenes.push(structuredClone(d)); } });
  const start = endpoint => endpoint.sync('game', 'room');
  return { window, signals, peers, messages, scenes, allowed, tv, phone, start, tick: ms => t.mock.timers.tick(ms) };
}

test('one private exchange opens a data-only peer, releases phone signaling and sends without backlog', async t => {
  const { tv, phone, start, signals, peers, messages, scenes, allowed } = setup(t);
  start(tv); start(phone);
  const [listener, sender] = signals;
  assert.deepEqual([sender.tv, sender.game, sender.room], [false, 'game', 'room']);
  assert.equal(phone.send(packet), false);
  listener.onReady(); sender.onReady();
  await settle();
  assert.equal(tv.ready, true);
  assert.equal(sender.sent[0].target, null);
  const offer = sender.sent[0].data;
  listener.onMessage('not-joined', offer);
  assert.equal(peers.length, 1);
  listener.onMessage('p1', offer);
  listener.onMessage('p1', offer);
  await settle();
  assert.equal(peers.length, 2);
  assert.ok(peers.every(p => p.options.iceServers.length === 0));
  assert.equal(listener.sent[0].target, 'p1');
  const [client, host] = peers, answer = listener.sent[0].data;
  sender.onMessage(null, { ...answer, nonce: 'old' });
  assert.equal(client.remoteDescription, undefined);
  sender.onMessage(null, answer);
  assert.equal(client.remoteDescription.type, 'answer');
  assert.deepEqual([client.dc.ordered, client.dc.maxRetransmits], [false, 0]);
  const dc = channel();
  host.ondatachannel({ channel: dc });
  dc.open(); client.dc.open();
  assert.ok(sender.closed && !listener.closed && phone.ready);
  assert.deepEqual([tv.count, phone.count], [1, 1]);
  start(phone);
  assert.equal(signals.length, 2, 'the open channel does not need more signaling');
  assert.equal(phone.send(packet), true);
  assert.deepEqual(JSON.parse(client.dc.sent[0]), packet);
  client.dc.bufferedAmount = 1;
  assert.equal(phone.send(packet), false);
  dc.onmessage({ data: 'malformed' });
  dc.onmessage({ data: JSON.stringify({ ...packet, g: 'old' }) });
  dc.onmessage({ data: client.dc.sent[0] });
  assert.deepEqual(messages, [['p1', packet]]);
  const scene = { adventure: 1, gameId: 'game', q: 12, actors: [['p1', 0, 0, 0, 0]] };
  assert.equal(phone.broadcast(scene), 0);
  assert.equal(tv.broadcast({ ...scene, gameId: 'old' }), 0);
  assert.equal(tv.broadcast({ ...scene, actors: ['0'.repeat(16384)] }), 0);
  assert.equal(tv.broadcast(scene), 1);
  client.dc.onmessage({ data: 'malformed' });
  client.dc.onmessage({ data: JSON.stringify({ ...scene, gameId: 'old' }) });
  client.dc.onmessage({ data: dc.sent[0] });
  assert.deepEqual(scenes, [scene]);
  const full={...scene,actors:[...scene.actors,['p2',0,0,0,0]],
    motion:[[0,100],[2,-100]],ack:[['first',7,50,1],['other',14,34,1]]};
  assert.equal(tv.broadcast(full),1);
  const personal=JSON.parse(dc.sent.at(-1));
  assert.deepEqual(personal.own,[0,[0,100],['first',7,50,1]]);
  assert.equal(personal.motion,undefined);
  assert.equal(personal.ack,undefined);
  assert.equal(personal.actors.length,2);
  assert.equal(full.ack.length,2);
  dc.bufferedAmount = 8193;
  assert.equal(tv.broadcast(scene), 0);
  dc.bufferedAmount = 0;
  allowed.delete('p1');
  assert.equal(tv.broadcast(scene), 0);
  start(tv);
  assert.ok(host.closed && tv.ready);
  assert.equal(tv.count, 0);
  dc.onmessage({ data: client.dc.sent[0] });
  assert.equal(messages.length, 1);
  client.dc.close();
  assert.equal(phone.ready, false);
  assert.equal(phone.send(packet), false);
  start(phone);
  assert.equal(signals.length, 2);
  tv.sync('game', null);
  assert.ok(listener.closed && !tv.ready);
});

test('private signaling rejects media, relay and nonlocal host candidates, and filters public interfaces', async t => {
  const outside = candidate.replace('abc-123.local', '203.0.113.2');
  const { tv, phone, start, signals, peers } = setup(t, sdp + outside + '\r\n');
  start(tv); start(phone);
  signals.forEach(s => s.onReady());
  await settle();
  const offer = signals[1].sent[0].data;
  assert.equal(offer.sdp, sdp);
  for (const invalid of [sdp + 'm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n', sdp + outside,
    sdp.replace('typ host', 'typ relay'), sdp.replace('typ host', 'typ srflx'),
    sdp.replace(candidate, ''), sdp.replace('abc-123.local', 'example.com')]) {
    signals[0].onMessage('p1', { ...offer, sdp: invalid });
  }
  assert.equal(peers.length, 1);
  signals[0].onMessage('p1', { ...offer, sdp: sdp.replace('abc-123.local', '192.168.1.2') });
  assert.equal(peers.length, 2);
});

test('new rooms and toggle-off invalidate callbacks and in-flight offers', async t => {
  const { phone, start, signals, peers } = setup(t);
  start(phone);
  signals[0].onReady();
  phone.sync('game', 'new-room');
  signals[0].onDown();
  signals[0].onReady();
  await settle();
  assert.ok(peers[0].closed && signals[0].closed);
  assert.equal(signals[0].sent.length, 0);
  assert.equal(signals[1].closed, false);
  signals[1].onReady();
  await settle();
  phone.sync('game', null);
  peers[1].dc.open();
  assert.ok(signals[1].closed && peers[1].closed && !phone.ready);
});

test('no browser support creates no signal, and incompatible networks have bounded retries', async t => {
  const { window, start, phone, signals, peers, tick } = setup(t);
  const native = window.RTCPeerConnection;
  delete window.RTCPeerConnection;
  start(phone);
  assert.equal(signals.length, 0);
  window.RTCPeerConnection = native;
  for (const delay of [5000, 30000, 120000]) {
    start(phone);
    signals.at(-1).onReady();
    await settle();
    tick(9000);
    assert.ok(peers.at(-1).closed && signals.at(-1).closed);
    tick(delay - 1);
    start(phone);
    assert.equal(signals.length, peers.length);
    tick(1);
  }
  start(phone);
  assert.equal(signals.length, 3);
  phone.sync('game2', 'newroom');
  assert.equal(signals.length, 4);
});

test('a host-supplied address supplements the authenticated answer, preserving the native mDNS and port', async t => {
  const { window, start, phone, tv, signals, peers } = setup(t);
  const ip = '192.168.0.25';
  window.GNWarmupLAN.save('game', 'room', ip);
  start(tv); start(phone);
  const [listener, sender] = signals;
  listener.onReady(); sender.onReady();
  await settle();
  const offer = sender.sent[0].data;
  assert.equal(offer.tvAddress, undefined);
  listener.onMessage('p1', offer);
  await settle();
  const answer = listener.sent[0].data;
  assert.equal(answer.tvAddress, ip);
  assert.equal(answer.sdp, sdp);
  sender.onMessage(null, answer);
  await settle();
  assert.equal(peers[0].remoteDescription.sdp, sdp);
  assert.deepEqual(peers[0].candidates, [{ candidate: candidate.slice(2).replace('abc-123.local', ip), sdpMLineIndex: 0 }]);
  assert.equal(peers[1].candidates, undefined);
});

test('a rejected or invalid address never cancels normal ICE negotiation', async t => {
  const { start, phone, signals, peers } = setup(t);
  start(phone);
  signals[0].onReady();
  await settle();
  const offer = signals[0].sent[0].data;
  signals[0].onMessage(null, { ...offer, type: 'answer', tvAddress: '203.0.113.5' });
  await settle();
  assert.equal(peers[0].candidates, undefined);
  assert.equal(peers[0].remoteDescription.sdp, sdp);
  peers[0].dc.open();
  assert.ok(phone.ready);
});

test('a delayed first Wi-Fi candidate and a short disconnection recover without another offer', async t => {
  const { phone, start, peers, signals, tick } = setup(t, sdp.replace(candidate, ''));
  start(phone);
  signals[0].onReady();
  const pc = peers[0];
  pc.iceGatheringState = 'gathering';
  await settle();
  tick(1850);
  await settle();
  assert.equal(signals[0].sent.length, 0);
  pc.localDescription = { type: 'offer', sdp };
  pc.onicecandidate();
  await settle();
  assert.equal(signals[0].sent.length, 1);
  pc.dc.open();
  pc.iceConnectionState = 'disconnected';
  pc.oniceconnectionstatechange();
  tick(1000);
  pc.iceConnectionState = 'connected';
  pc.oniceconnectionstatechange();
  tick(2100);
  assert.equal(phone.ready, true);
  pc.iceConnectionState = 'disconnected';
  pc.oniceconnectionstatechange();
  tick(2100);
  assert.equal(phone.ready, false);
});
