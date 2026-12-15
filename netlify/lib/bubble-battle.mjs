// One authenticated TV or server checkpoints the active warm-up. A viewer
// can never claim the lease or overwrite a shared score sheet.
import { body, cleanText, fail, getNight, now, platformStore, sha, update } from './core.mjs';
import { roster } from './characters.mjs';

const LEASE_MS = 6500, SCENE_MS = 3800, SEAL_MS = 2600;
export const partyModes = new Set(['crown', 'soccer', 'paint', 'tiles', 'giant', 'infection', 'adventure']);
const awardLabels = { crown: '持冠之王', soccer: '球場之星', paint: '塗色達人', tiles: '踏板高手',
  giant: '巨王之星', infection: '感染戰之星', adventure: '冒險之王' };
const defaults = {
  mode: 'classic', server: false, hybrid: false, items: 5, leaderboard: true, music: 0, sound: 35, fx: 'normal',
  prank: 'party', phoneView: true, tvNames: 'all', difficulty: 'normal', bossEvery: 3, world: 'random',
};
const fields = {
  server: v => typeof v === 'boolean',
  hybrid: v => typeof v === 'boolean',
  items: v => Number.isInteger(v) && v >= 0 && v <= 5,
  sound: v => Number.isInteger(v) && v >= 0 && v <= 100,
  music: v => Number.isInteger(v) && v >= 0 && v <= 100,
  leaderboard: v => typeof v === 'boolean',
  fx: v => v === 'normal' || v === 'low',
  prank: v => ['coop', 'party', 'chaos'].includes(v),
  phoneView: v => typeof v === 'boolean',
  tvNames: v => ['all', 'focus', 'off'].includes(v),
  difficulty: v => ['easy', 'normal', 'hard'].includes(v),
  bossEvery: v => Number.isInteger(v) && v >= 2 && v <= 5,
  world: v => ['random', 'forest', 'beach', 'snow', 'lava', 'sky', 'candy', 'stars', 'factory'].includes(v),
};
const bad = () => fail(400, 'bad_battle', '請檢查暖場設定');
const conflict = () => fail(409, 'battle_changed', '暖場已更新，請重新整理');
const fresh = (d, t) => !!d.owner && t - d.seen < LEASE_MS;
const count = x => Number.isSafeInteger(x) && x > 0 ? Math.min(1e7, x) : 0;
const validId = x => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(x);

// Never relay arbitrary fields from a display to players.
function scores(input, previous, t) {
  if (!Array.isArray(input) || input.length > 100) bad();
  const seen = new Set(), before = new Map(previous.map(r => [r.id, r]));
  const until = n => Number.isSafeInteger(n) && n > t ? Math.min(n, t + 5500) : 0;
  const rows = input.map(p => {
    if (!validId(p?.id) || !validId(p.characterId) || seen.has(p.id)) bad();
    seen.add(p.id);
    const old = before.get(p.id);
    return {
      id: p.id, characterId: p.characterId, name: cleanText(p.name, 64),
      score: Math.max(old?.score || 0, count(p.score)),
      combo: count(p.combo), best: Math.max(old?.best || 0, count(p.best), count(p.combo)),
      perfect: Math.max(old?.perfect || 0, count(p.perfect)),
      active: Math.max(old?.active || 0, count(p.active)),
      survival: Math.max(old?.survival || 0, count(p.survival)),
      status: cleanText(p.status, 60), color: /^#[a-f0-9]{3,8}$/i.test(p.color) ? p.color : '',
      resting: p.resting === true, popUntil: until(p.popUntil), safeUntil: until(p.safeUntil),
      item: ['speed', 'star', 'shield'].includes(p.item) ? p.item : '', itemUntil: until(p.itemUntil),
    };
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  rows.forEach((r, index) => {
    r.rank = index && rows[index - 1].score === r.score ? rows[index - 1].rank : index + 1;
    r.worst = Math.max(before.get(r.id)?.worst || 0, r.rank, Math.min(100, count(input.find(x => x.id === r.id).worst)));
  });
  return rows;
}

const prizeNames = ['泡泡王', '閃避大師', '連擊王', '逆轉之星', '生存專家', '活力之星'];
export function scenesFor(rows, kind, selected, mode = 'classic') {
  const scenes = [], featured = new Set();
  if (kind !== 'awards') {
    for (const rank of [3, 2, 1]) {
      const ids = rows.filter(r => r.rank === rank && r.score > 0).map(r => r.id);
      if (ids.length) scenes.push({ type: 'rank', rank, ids, title: ['','冠軍','亞軍','季軍'][rank] });
    }
  }
  if (kind !== 'rank') {
    const awards = [
      ['泡泡王', r => r.score, n => n + ' 分'],
      ['閃避大師', r => r.perfect, n => '完美閃避 ' + n + ' 次'],
      ['連擊王', r => r.best, n => '連續擊破 ' + n + ' 人'],
      ['逆轉之星', r => r.worst - r.rank, n => '上升 ' + n + ' 位'],
      ['生存專家', r => r.active ? r.survival : 0, n => '連續生存 ' + n + ' 秒'],
      ['活力之星', r => r.active, n => '有效操作 ' + n + ' 次'],
    ];
    for (const [title, metric, describe] of awards) {
      if (selected && !selected.includes(title)) continue;
      if (mode !== 'classic' && !['泡泡王', '逆轉之星', '活力之星'].includes(title)) continue;
      const top = Math.max(0, ...rows.map(metric));
      const winner = top && rows.find(p => !featured.has(p.id) && metric(p) === top);
      if (!winner) continue;
      featured.add(winner.id);
      scenes.push({ type: 'award', title: title === '泡泡王' && awardLabels[mode] || title, reason: describe(top), ids: [winner.id] });
      if (featured.size === 3) break;
    }
  }
  const ids = [...new Set(scenes.flatMap(s => s.ids))];
  scenes.push({ type: 'photo', title: ids.length ? '暖場大合照' : '多謝大家參與！', ids });
  return scenes;
}
function showView(show, t) {
  if (!show) return null;
  const total = show.scenes.length;
  const step = Math.min(total - 1, show.index + Math.max(0, Math.floor((t - show.start) / SCENE_MS)));
  return { kind: show.kind, scenes: show.scenes, step, total, start: show.start };
}
function view(d, t = now()) {
  return {
    gameId: d.gameId, epoch: d.epoch, version: d.version, serial: d.serial,
    at: d.at, mode: d.mode, settings: { ...defaults, ...d.settings }, rows: d.rows,
    leader: fresh(d, t) ? d.owner.slice(0, 20) : '', ready: fresh(d, t),
    sealing: d.sealUntil > t, show: showView(d.show, t),
  };
}

export function createBattle({ getMeta, inLobby, cache }) {
  async function context(s, meta) {
    const epoch = (await getNight(false)).battleEpoch || 0;
    const key = 'rt/battle-' + meta.gameId;
    const matches = d => d && d.gameId === meta.gameId && d.epoch === epoch;
    const read = async (uncached = false) => {
      const c = cache();
      if (!uncached && matches(c.battle?.data) && now() - c.battle.t < 300) return c.battle.data;
      const raw = await s.get(key, { type: 'json' });
      if (matches(raw)) {
        c.battle = { t: now(), data: raw };
        return raw;
      }
      const saved = await s.get('realtime', { type: 'json' });
      const empty = { gameId: meta.gameId, epoch, version: 0, serial: 0, at: 0,
        mode: 'play', rows: [], settings: { ...defaults, ...saved?.battle } };
      c.battle = { t: now(), data: empty };
      return empty;
    };
    async function write(b, apply, server = false) {
      if (!inLobby(meta) || b.gameId !== meta.gameId || b.epoch !== epoch) conflict();
      const initial = await read();
      const data = await update(s, key, raw => {
        if (raw && raw.epoch > epoch) conflict();
        const d = matches(raw) ? raw : structuredClone(initial);
        if (server) {
          if (!d.settings.server || d.serial !== b.serial) conflict();
          // A server can atomically read/claim without a version. If the
          // host has just paused or changed settings, return the new state
          // without committing even one row from the previous version.
          if (b.version !== undefined && d.version !== b.version) {
            if (!matches(raw)) conflict();
            return;
          }
        } else if (d.version !== b.version) conflict();
        return apply(d, now());
      }, true);
      cache().battle = { t: now(), data };
      return data;
    }
    return { read, write };
  }
  async function read(s, meta, uncached = false) {
    return view(await (await context(s, meta)).read(uncached));
  }
  async function admin(s, meta, players) {
    const [battle, data] = await Promise.all([read(s, meta), roster(platformStore())]);
    const ids = new Set(players.map(p => p.id));
    return {
      ...battle, joined: ids.size, capacity: data.characters.filter(c => c.id !== data.host).length,
      active: battle.ready ? battle.rows.filter(p => ids.has(p.id) && p.active > 0 && !p.resting).length : 0,
    };
  }

  // Only the authenticated route chooses the transport. Never use a value
  // from the request body to decide who can claim or seal the score sheet.
  async function checkpoint(s, meta, b, server) {
    if (!validId(b.device) || b.device.length < 16 || !Number.isSafeInteger(b.seq) || b.seq < 1) bad();
    if (server && (!Number.isSafeInteger(b.serial) ||
        (b.version === undefined ? b.rows !== undefined || b.seal : !Number.isSafeInteger(b.version)))) bad();
    const owner = sha(b.device);
    const state = await (await context(s, meta)).write(b, (d, t) => {
      if (!!d.settings.server !== server) conflict();
      if (d.owner !== owner && fresh(d, t)) return;
      if (d.owner === owner && d.seq >= b.seq) return;
      // Only the host that was primary at the pause can seal it. This last
      // packet includes points seen by players since the previous checkpoint.
      const seal = b.seal === true && d.sealUntil > t && d.owner === d.sealer;
      if (d.owner === owner && (d.mode === 'play' || seal) && b.rows) {
        d.rows = scores(b.rows, d.rows, t);
        // A checkpoint can reach storage after a newer realtime score.
        // Order by the original TV sample, bounded to the current lease.
        d.at = !seal && Number.isSafeInteger(b.sampleAt) && Math.abs(b.sampleAt - t) < LEASE_MS
          ? Math.max(d.at, Math.min(t, b.sampleAt)) : t;
        if (seal) {
          d.sealUntil = 0;
          if (d.show) {
            d.show.scenes = scenesFor(d.rows, d.show.kind, d.show.prizes, d.settings.mode);
            d.show.start = t;
          }
        }
      }
      d.owner = owner;
      d.seen = t;
      d.seq = b.seq;
      return d;
    }, server);
    if (server && b.version !== undefined && b.version !== state.version)
      return { stale: true, primary: false, battle: view(state) };
    return { primary: state.owner === owner, battle: view(state) };
  }
  async function sync(req, s) {
    const [b, meta] = await Promise.all([body(req), getMeta(s)]);
    return checkpoint(s, meta, b, false);
  }
  const serverSync = (s, meta, b) => checkpoint(s, meta, b, true);
  async function control(req, s) {
    const [b, meta] = await Promise.all([body(req), getMeta(s)]);
    const result = await (await context(s, meta)).write(b, (d, t) => {
      const oldSerial = d.serial, wasServer = !!d.settings.server;
      if (d.sealUntil > t && ['next', 'skip', 'replay'].includes(b.action)) conflict();
      if (d.mode === 'play' && ['show', 'pause'].includes(b.action) && fresh(d, t)) {
        d.sealUntil = t + SEAL_MS;
        d.sealer = d.owner;
      } else if (['reset','resume','next','skip','replay'].includes(b.action)) {
        d.sealUntil = 0;
      }
      if (b.action === 'mode') {
        const prev = d.settings.mode || 'classic';
        if (b.mode !== 'classic' && !partyModes.has(b.mode)) bad();
        if (d.mode === 'show' || d.sealUntil > t || b.mode === prev) conflict();
        // Each ruleset has a different scoring scale. Keep its own totals,
        // discarding temporary effects and ongoing possession on each switch.
        d.sheets ||= {};
        d.sheets[prev] = d.rows.map(r => ({ ...r, combo: 0, resting: false, status: '', color: '',
          item: '', itemUntil: 0, popUntil: 0, safeUntil: 0 }));
        d.rows = d.sheets[b.mode] || [];
        delete d.sheets[b.mode];
        d.serial++; d.settings.mode = b.mode;
      } else if (b.action === 'settings') {
        if (!b.settings || !Object.keys(b.settings).length) bad();
        for (const [k, v] of Object.entries(b.settings)) {
          if (!Object.hasOwn(fields, k) || !fields[k](v)) bad();
        }
        // Hybrid adds an optional TV preview to server authority. Older
        // admin pages only know the server checkbox, so clearing it must
        // always restore TV authority, even after Hybrid was in use.
        const settings = { ...d.settings, ...b.settings };
        if (b.settings.server === false && b.settings.hybrid === undefined) settings.hybrid = false;
        if (settings.hybrid && !settings.server) bad();
        if (wasServer !== !!settings.server || !!d.settings.hybrid !== !!settings.hybrid) {
          if (d.sealUntil > t) conflict();
          // Fence the previous room, tickets and preview channel once per
          // host switch, preserving the last scores and other mode sheets.
          d.serial++;
        }
        d.settings = settings;
      } else if (b.action === 'reset') {
        d.rows = []; d.serial++; d.show = null;
        if (d.mode === 'show') d.mode = 'paused';
      } else if (b.action === 'resume') {
        d.mode = 'play'; d.show = null;
      } else if (b.action === 'pause' && d.mode === 'play') {
        d.mode = 'paused';
      } else if (b.action === 'show' && d.mode !== 'show') {
        if (!['both','rank','awards'].includes(b.kind)) bad();
        if (!fresh(d, t) || !d.rows.length) fail(409, 'no_tv', d.settings.server
          ? '請等候遊戲伺服器連線和玩家加入' : '請用已登入的瀏覽器開啟 TV，等候玩家加入');
        const prizes = b.prizes;
        if (prizes !== undefined && (b.kind === 'rank' || !Array.isArray(prizes) || !prizes.length ||
            prizes.length > 3 || new Set(prizes).size !== prizes.length || prizes.some(p => !prizeNames.includes(p)))) bad();
        d.mode = 'show';
        d.show = { kind: b.kind, prizes, scenes: scenesFor(d.rows, b.kind, prizes, d.settings.mode),
          index: 0, start: Math.max(t, d.sealUntil || 0) };
      } else if (['next','replay','skip'].includes(b.action) && d.show) {
        const { step, total } = showView(d.show, t);
        d.show.index = b.action === 'replay' ? 0 : b.action === 'skip' ? total - 1 : Math.min(step + 1, total - 1);
        d.show.start = t;
      } else bad();
      // A server room is keyed by serial. Let a new room take over
      // immediately after a reset or mode change, even with the same host.
      if (d.serial !== oldSerial && (wasServer || d.settings.server)) {
        delete d.owner; delete d.seen; delete d.seq; delete d.sealer;
      }
      d.version++;
      d.at = t;
      return d;
    });
    if (b.action === 'settings' || b.action === 'mode') {
      await update(s, 'realtime', r => ({ ...r, battle: result.settings }), true);
    }
    return meta;
  }
  // A visit to instructions ends the reveal. Returning to the same lobby
  // restores its points, without replaying a stale ceremony.
  async function leave(s, meta) {
    const data = await update(s, 'rt/battle-' + meta.gameId, d => {
      if (d?.mode !== 'show') return;
      d.show = null; d.sealUntil = 0; d.mode = 'play'; d.at = now(); d.version++;
      return d;
    });
    if (data) delete cache().battle;
  }
  return { read, admin, sync, serverSync, control, leave };
}
