// Optional local lab, run with "node tools/warmup-webrtc-lab.mjs".
// The fixture supplies its TV's private IPv4. Use --automatic as a control
// with only the candidates gathered by the browser, including mDNS names.
// PLAYWRIGHT_PATH may point at Playwright's index.mjs, CHROME_PATH at Chrome.
// Two isolated blank tabs, no web server, provider, external ICE or cloud signaling.
// RTT ends at an echo after the real TV receiver submits input to a stub queue.
// This measures neither rendering nor the path between devices or networks.
import { networkInterfaces } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const options = { peers: 20, rounds: 24, interval: 350, gameId: 'lab' };
const automatic = process.argv.includes('--automatic');
// Only this single-host test fixture knows the TV address. Do not send the
// interface list to either tab. The automatic control never reads it.
const tvAddress = automatic ? null : Object.values(networkInterfaces()).flat().find(ip =>
  ip.family === 'IPv4' && !ip.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip.address))?.address;
const tvScript = fileURLToPath(new URL('../shared/components/waiting/warmup-tv.js', import.meta.url));

function stats(values) {
  const a = values.slice().sort((x, y) => x - y);
  const at = p => a.length ? +a[Math.ceil(a.length * p) - 1].toFixed(2) : null;
  return { n: a.length, p50: at(.50), p95: at(.95), max: at(1) };
}

// Runs separately in each tab. Only SDP and local host candidates pass through
// Playwright. The measured packets and acknowledgements travel over SCTP.
async function setup({ tv, peers, gameId }) {
  const noop = () => {}, now = () => performance.now();
  const errors = [], connections = [], opened = [], rtts = [];
  const seen = new Map(), queued = new Map(), players = [];
  let receiver, controller, ignored = 0, received = 0, sent = 0, reordered = 0, replayChecks = 0;
  for (let i = 0; i < peers; i++) {
    const id = 'p' + i;
    players.push({ id, characterId: id });
    queued.set(id, []);
    seen.set(id, new Set());
  }
  if (tv) {
    // Keep the production receiver and its per-player/session deduplication.
    // Neither the production network adapters nor the physics engine are loaded.
    window.WWYF = { request: async () => ({ gameId, t: Date.now(), players: [] }) };
    window.WWYF_RT = {
      clock: () => ({ sample: noop, time: Date.now }),
      link: opts => {
        receiver = opts.onMessage;
        return { ready: true, sync: noop, close: noop };
      },
    };
    window.BubbleEngine = () => ({
      W: 1024, H: 576, R0: 54, stats: { frames: 0 }, now, running: true, bubbles: {}, slotOf: {},
      clearInputs: noop, removeBubble: noop, stopLoop: noop, assignSlots: noop,
      makeBubble: p => ({ id: p.id, cid: p.characterId }),
      queueAction: (p, k) => queued.get(p.id).push(k),
    });
    controller = GNWarmupTV({});
    controller.update({ gameId, phase: 'lobby', players, rt: true, t: Date.now() }, now());
    // Deterministic negative control. A new tail arrives first, then the old
    // packet, a duplicate and a packet from another game. Exclude from timings.
    for (const { id } of players) {
      const pair = ['push', 'dodge'].map((k, i) => ({ s: 'test', q: i + 1, k, w: 0, ts: Date.now() }));
      const packet = { v: 2, g: gameId, events: pair };
      receiver(id, packet);
      receiver(id, { ...packet, events: pair.slice(0, 1) });
      receiver(id, packet);
      receiver(id, { ...packet, g: 'stale', events: [{ ...pair[0], q: 3 }] });
      if (queued.get(id).join() !== 'push,dodge') throw Error('Replay or wrong-game input accepted for ' + id);
      queued.get(id).length = 0;
      replayChecks++;
    }
  }

  function attach(peer, channel) {
    const { id, pending } = peer;
    peer.channel = channel;
    if (channel.ordered || channel.maxRetransmits !== 0) errors.push(id + ' invalid channel options');
    channel.onopen = () => opened.push(now() - peer.start);
    channel.onerror = () => errors.push(id + ' channel error');
    channel.onmessage = msg => {
      try {
        if (!tv) {
          const q = Number(msg.data);
          if (pending.has(q)) { rtts.push(now() - pending.get(q)); pending.delete(q); }
          return;
        }
        const data = JSON.parse(msg.data), events = data.events, seq = events.at(-1).q;
        const trace = queued.get(id), previous = trace.length;
        if (seq < peer.high) reordered++;
        const fresh = events.filter(e => e.q > peer.high);
        receiver(id, data);
        if (trace.slice(previous).join() !== fresh.map(e => e.k).join()) errors.push(id + ' dedup/order mismatch at ' + seq);
        ignored += events.length - fresh.length;
        peer.high = Math.max(peer.high, seq);
        seen.get(id).add(seq);
        received++;
        channel.send(String(seq));
      } catch (e) { errors.push(id + ': ' + e.message); }
    };
  }
  for (const { id } of players) {
    const pc = new RTCPeerConnection({ iceServers: [] });
    const peer = { pc, id, pending: new Map(), high: 0, tail: [], start: now() };
    connections.push(peer);
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') errors.push(id + ' ICE/DTLS failed'); };
    if (tv) pc.ondatachannel = e => attach(peer, e.channel);
    else attach(peer, pc.createDataChannel('warmup', { ordered: false, maxRetransmits: 0 }));
  }

  // Preserve the native candidate, including any mDNS name. No STUN/TURN.
  window.signal = remote => Promise.all(connections.map(async ({ pc, id }, i) => {
    if (remote) {
      try {
        await pc.setRemoteDescription(remote[i].description);
        await pc.addIceCandidate(remote[i].candidate);
        if (!tv && remote[i].extra) await pc.addIceCandidate(remote[i].extra);
      } catch {
        // Browser exceptions can include candidate data. Keep it out of logs.
        throw Error(id + ': remote description or candidate rejected');
      }
      if (!tv) return;
    }
    const candidate = new Promise((resolve, reject) => {
      pc.onicecandidate = ({ candidate: c }) => {
        if (!c) reject(Error(id + ': no local UDP host candidate'));
        else if (c.type === 'host' && c.protocol === 'udp' &&
          (/^[a-z0-9-]{1,63}\.local\.?$/i.test(c.address) ||
           /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|169\.254\.)/.test(c.address))) resolve(c.toJSON());
      };
    });
    const description = tv ? await pc.createAnswer() : await pc.createOffer();
    if (/^a=candidate:/m.test(description.sdp)) throw Error('Unexpected candidate in initial SDP');
    await pc.setLocalDescription(description);
    return { description, candidate: await candidate };
  }));

  window.transmit = async ({ rounds, interval }) => {
    for (let q = 1; q <= rounds; q++) {
      if (q > 1) await new Promise(resolve => setTimeout(resolve, interval));
      for (const peer of connections) {
        const ts = Date.now();
        peer.tail.push({ s: peer.id, q, k: q % 3 ? 'push' : 'dodge', ts });
        peer.tail = peer.tail.filter(e => ts - e.ts <= 750).slice(-4);
        const packet = JSON.stringify({ v: 2, g: gameId, events: peer.tail.map(e => ({ ...e, w: ts - e.ts })) });
        peer.pending.set(q, now());
        peer.channel.send(packet);
        sent++;
      }
    }
    // Fixed grace period for final packets in the absence of retransmission.
    await new Promise(resolve => setTimeout(resolve, 1000));
  };
  window.results = () => ({
    opened, errors, rtts, sent, received, ignored, reordered, replayChecks,
    unique: [...seen.values()].reduce((n, set) => n + set.size, 0),
    queued: [...queued.values()].reduce((n, list) => n + list.length, 0),
  });
  window.shutdown = () => {
    controller?.stop();
    for (const { pc, channel } of connections) { channel?.close(); pc.close(); }
  };
}

async function run(browser) {
  const pages = await Promise.all([browser.newPage(), browser.newPage()]);
  const [phones, tv] = pages;
  const errors = [];
  try {
    for (const page of pages) {
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', route => route.abort());
    }
    await tv.addScriptTag({ path: tvScript });
    await Promise.all(pages.map(p => p.evaluate(setup, { ...options, tv: p === tv })));
    const offers = await phones.evaluate(() => window.signal());
    const answers = await tv.evaluate(offers => window.signal(offers), offers);
    let added = 0;
    if (tvAddress) {
      for (const answer of answers) {
        // The native TV candidate supplies its actual UDP port, ICE credentials
        // and media section. Add an alternative address for that endpoint only.
        const fields = answer.candidate.candidate.split(/\s+/);
        if (fields[4] === tvAddress) continue;
        fields[4] = tvAddress;
        answer.extra = { ...answer.candidate, candidate: fields.join(' ') };
        added++;
      }
    }
    await phones.evaluate(answers => window.signal(answers), answers);
    await Promise.all(pages.map(page => page.waitForFunction(n => {
      const r = window.results();
      return r.errors.length || r.opened.length === n;
    }, options.peers, { timeout: 10_000 }).catch(() => errors.push('Channel setup timeout'))));
    const read = () => Promise.all(pages.map(p => p.evaluate(() => window.results())));
    let [a, b] = await read();
    if (a.opened.length === options.peers && b.opened.length === options.peers) {
      await phones.evaluate(options => window.transmit(options), options);
      [a, b] = await read();
    } else errors.push('Not all channel pairs opened');
    errors.push(...a.errors, ...b.errors);
    const expected = options.peers * options.rounds;
    const result = {
      lab: 'two local Chromium pages, unordered, maxRetransmits=0, no STUN/TURN servers',
      mode: automatic ? 'automatic browser candidates' : 'fixture-supplied TV private IPv4',
      addedTvCandidates: added,
      peers: options.peers, intervalMs: options.interval, packetsPerPeer: options.rounds,
      openMs: stats(a.opened), tvOpenChannels: b.opened.length, replayChecks: b.replayChecks,
      sent: a.sent, received: b.received, lostPackets: a.sent - b.unique,
      missingEchoes: a.sent - a.rtts.length, echoRttMs: stats(a.rtts),
      reordered: b.reordered, repeatedEventsIgnored: b.ignored, queuedEvents: b.queued,
      missingEvents: a.sent - b.queued, errors,
    };
    console.log(JSON.stringify(result, null, 2));
    if (errors.length || a.sent !== expected || b.queued !== expected || !b.ignored || !a.rtts.length) process.exitCode = 1;
  } finally {
    await Promise.allSettled(pages.map(page => page.evaluate(() => window.shutdown?.())));
  }
}

let browser, deadline;
try {
  if (!automatic && !tvAddress) throw Error('No private IPv4 for the TV fixture. Try --automatic.');
  const source = process.env.PLAYWRIGHT_PATH;
  const { chromium } = await import(source ? pathToFileURL(source).href : 'playwright');
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined, headless: true, timeout: 15_000,
  });
  await Promise.race([run(browser), new Promise((_, reject) => {
    deadline = setTimeout(() => reject(Error('WebRTC lab exceeded 40 seconds')), 40_000);
  })]);
} catch (e) {
  console.error('WebRTC lab failed:', e.message);
  process.exitCode = 1;
} finally {
  clearTimeout(deadline);
  await browser?.close();
}
