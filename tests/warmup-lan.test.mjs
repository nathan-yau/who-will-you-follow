import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';

const source = readFileSync(new URL('../platform/js/warmup-lan.js', import.meta.url), 'utf8');
const raw = (ip, type = 'host', protocol = 'udp') => 'candidate:1 1 ' + protocol + ' 2122260223 ' + ip + ' 51234 typ ' + type;

function setup(Peer) {
  const window = { RTCPeerConnection: Peer };
  runInNewContext(source, { window, setTimeout, clearTimeout });
  return window.GNWarmupLAN;
}

test('only a single valid private address can be pasted without a label', () => {
  const { parse } = setup();
  assert.deepEqual(Array.from(parse('  172.16.0.42\r\n')), ['172.16.0.42']);
  for (const value of [undefined, null, 123, '', '10.0.0.1 10.0.0.2', '10.0.0.1:8080',
    '192.168.1.0', '10.0.0.255', '10.0.4.08', '8.8.8.8', '172.32.0.1', '169.254.0.5',
    '::1', 'http://10.0.0.1', 'Desktop address 192.168.1.2', '10.0.0.1/24']) {
    assert.equal(parse(value).length, 0);
  }
});

test('ipconfig parser accepts English and Chinese address fields and ignores other private values', () => {
  const text = [
    'Ethernet adapter Network:',
    '   IPv4 Address. . . . . . . . . . . : 192.168.1.15(Preferred)',
    '   Default Gateway . . . . . . . . . : 192.168.1.1',
    '   DNS Servers . . . . . . . . . . . : 10.0.0.2',
    '                                       10.0.0.3',
    '   IPv4 位址 . . . . . . . . . . . . : 10.0.0.4 (慣用)',
    '   IPv4 地址 . . . . . . . . . . . .：172.31.1.20（首选）',
    '   IPv4 Address: 10.0.0.4',
    '   IPv4 DNS Servers : 10.0.0.9',
    '   IPv4 Address: 10.0.0.10 (Duplicate)',
    '   IPv4 Address: 192.168.1.257',
    '   IPv4 Address: 192.168.1.2 192.168.1.3',
    '   IPv4 Address: 203.0.113.5',
  ].join('\r\n');
  assert.deepEqual(Array.from(setup().parse(text)), ['192.168.1.15', '10.0.0.4', '172.31.1.20']);
});

function fixture(t, mode) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const peers = [], pending = Promise.withResolvers();
  class Peer {
    constructor(config) {
      this.config = structuredClone(config);
      this.iceGatheringState = 'gathering';
      this.channel = { closed: false, close() { this.closed = true; } };
      peers.push(this);
    }
    createDataChannel() { return this.channel; }
    async createOffer() {
      if (mode === 'blocked') throw new Error('unavailable');
      if (mode === 'slow') return pending.promise;
      return { type: 'offer', sdp: 'v=0\r\n' };
    }
    async setLocalDescription(desc) { this.localDescription = desc; }
    close() { this.closed = true; }
  }
  const lan = setup(Peer);
  assert.equal(peers.length, 0, 'page load must not gather addresses');
  const result = lan.detect().then(r => structuredClone(r));
  const pc = peers[0];
  assert.deepEqual(pc.config, { iceServers: [] });
  function cleaned() {
    assert.ok(pc.closed && pc.channel.closed);
    assert.equal(pc.onicecandidate, null);
    assert.equal(pc.onicegatheringstatechange, null);
  }
  return { pc, result, pending, cleaned };
}

test('detect collects unique UDP host addresses from native fields, raw candidates and final SDP', async t => {
  const { pc, result, cleaned } = fixture(t);
  await settle();
  pc.onicecandidate({ candidate: { type: 'host', protocol: 'udp', address: '10.0.0.10' } });
  pc.onicecandidate({ candidate: { candidate: raw('192.168.1.3') } });
  pc.onicecandidate({ candidate: { type: 'relay', protocol: 'udp', address: '10.0.0.11' } });
  pc.onicecandidate({ candidate: { candidate: raw('10.0.0.11', 'srflx') } });
  pc.localDescription.sdp += [
    raw('10.0.0.10'), raw('172.17.1.22'), raw('10.0.0.99', 'host', 'tcp'),
    raw('10.1.1.5', 'relay'), raw('203.0.113.1'), raw('::1'),
  ].map(s => 'a=' + s).join('\r\n');
  pc.iceGatheringState = 'complete';
  pc.onicegatheringstatechange();
  assert.deepEqual(await result, { addresses: ['10.0.0.10', '192.168.1.3', '172.17.1.22'], mdns: false });
  cleaned();
});

test('masked mDNS values never become addresses', async t => {
  const { pc, result, cleaned } = fixture(t);
  await settle();
  pc.onicecandidate({ candidate: { candidate: raw('browser-uuid.local') } });
  pc.onicecandidate({ candidate: null });
  assert.deepEqual(await result, { addresses: [], mdns: true });
  cleaned();
});

test('unsupported or rejected WebRTC returns empty results and cleans up', async t => {
  assert.deepEqual(structuredClone(await setup().detect()), { addresses: [], mdns: false });
  const { result, cleaned } = fixture(t, 'blocked');
  assert.deepEqual(await result, { addresses: [], mdns: false });
  cleaned();
});

test('timeout closes the peer after 2.5 seconds and ignores a late offer', async t => {
  const { pc, result, pending, cleaned } = fixture(t, 'slow');
  t.mock.timers.tick(2499);
  assert.ok(!pc.closed);
  t.mock.timers.tick(1);
  assert.deepEqual(await result, { addresses: [], mdns: false });
  cleaned();
  pending.resolve({ type: 'offer', sdp: 'v=0' });
  await settle();
  assert.equal(pc.localDescription, undefined);
});
