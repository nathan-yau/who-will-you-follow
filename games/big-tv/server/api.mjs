// 大電視 (超級無敵大電視) — The host runs play. The platform handles optional team sign-in. Mounted at /api/bigtv/*.
// 2–8 teams. One teammate gives clues for the word / picture on the big TV, the guesser stands with their back to it.
// Blob store "game-bigtv":
//   config  { bg: 'audience'|'tvframe'|'stage' (TV scenery), teams: [name × 2..8], mode, seconds, lead, off: [category not in play], perCat, total (0 = perCat × categories),
//             effect: 'pixel'|'blur'|'off' (馬賽克 / 模糊 / 唔遮), revealSec (a question's picture is fully clear after this long) }
//   qdb     the question database { seed (hash of data/questions.json), dirty, cats: [name], qs: [{ id, cat, text, era, hint, img, noDef, hideText }] }
//           A group reads the shared data/questions.json until its first edit; only edited banks need a stored copy.
//           A database nobody has edited follows a newer questions.json by itself; 「還原預設題庫」 re-seeds an edited one.
//   img/<id> { type, b64 }  an uploaded picture (client-resized): GET /api/bigtv/img/<id>, private, random id, only ever in the TV's state
//           while that question is on screen (and in the host's admin state). A question without an upload uses its bundled default
//           picture data/img/<question id>.webp (listed in data/default-images.json by tools/sync-default-images.mjs) unless noDef.
//   meta    { gameId, team, screen, howto, phase: 'lobby'|'count'|'play'|'paused'|'end'|'over', round, roundMode, roundTeams: [bool × n],
//             used: [question id] (shown during this event: never dealt again), adj: [int × n] (host score corrections),
//             deal: { sig, n, at, teams: [[question id]] (each team's own shuffled queue), quota: {cat: n}, dealt: [{cat: n}] },
//             turn: { n, team, mode, limit (s), goAt, accMs, resumedAt, correct, skipped, voided, key, word, cat, img, hide, qAt, cleared, log, reason },
//             history: [{ round, team, mode, limit, correct, skipped, voided, ms, reason }], flash, winner }
// Dealing: before the first turn every team gets its OWN set (same number from each category, no question twice across teams, shuffled);
// 估中 / 作廢 use a question up, 跳過 puts it at the back of that team's queue.
// One mode: 普通 (timed, score = correct answers). Rounds: each team plays its own set per round.
// The TV shows the current word (the guesser has their back turned), so GET /state is public. The server owns the clock.
import { createGameHandler, gameStore } from '../../../netlify/lib/game-handler.mjs';
import { cors, fail, body, update, rid, now, cleanText, shuffle, sha, listKeys } from '../../../netlify/lib/core.mjs';
import SEED from '../data/questions.json' with { type: 'json' };
import DEFAULT_IMGS from '../data/default-images.json' with { type: 'json' };

const GAME_ID = 'big-tv';
const store = gameStore(GAME_ID, ['config', 'qdb', 'img/']);
export const MODES = {
  normal: { name: '普通', timed: true },
};
export const TEAM_NAMES = ['紅隊', '藍隊', '綠隊', '黃隊', '紫隊', '橙隊', '青隊', '粉紅隊'];
const MIN_TEAMS = 2, MAX_TEAMS = 8;
const HOWTO_PAGES = 4, HOWTO_SECS = [6, 10, 15];
const EFFECTS = ['pixel', 'blur', 'off'];
export const BGS = ['audience', 'tvframe', 'stage'];   // Layout keys shared by all theme packs.
const IMG_MAX = 600 * 1024, IMG_TYPES = { 'image/webp': 1, 'image/jpeg': 1, 'image/png': 1 };
const MAX_Q = 1500, MAX_CATS = 40, L = { cat: 24, text: 40, era: 12, hint: 120 };
const DEFAULT_CONFIG = { teams: TEAM_NAMES.slice(0, 2), mode: 'normal', seconds: 240, lead: 3, off: [], perCat: 1, rounds: 1, total: 0, effect: 'pixel', revealSec: 12, bg: 'audience', skipBack: true };
const numIn = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : d; };
const intIn = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/* ---------------- question database ---------------- */
const SEED_HASH = sha(JSON.stringify(SEED)).slice(0, 12);
const hasDefault = (id) => Object.prototype.hasOwnProperty.call(DEFAULT_IMGS, id);
function seedDb() {
  const cats = [], qs = [], ids = new Set();
  for (const c of Array.isArray(SEED.categories) ? SEED.categories : []) {
    const cat = cleanText(c.name, L.cat); if (!cat) continue;
    if (!cats.includes(cat)) cats.push(cat);
    for (const q of Array.isArray(c.questions) ? c.questions : []) {
      const text = cleanText(q.answer, L.text); let id = cleanText(String(q.id || ''), 40).replace(/[^A-Za-z0-9_-]/g, '_');
      if (!text || !id) continue;
      while (ids.has(id)) id += 'x';
      ids.add(id);
      qs.push({ id, cat, text, era: cleanText(q.era, L.era), hint: cleanText(q.image_query, L.hint), img: null, noDef: false, hideText: true });
    }
  }
  return { seed: SEED_HASH, dirty: false, cats, qs, at: now() };
}
const stale = (d) => !d || !Array.isArray(d.qs) || (!d.dirty && d.seed !== SEED_HASH);
const sharedDb = seedDb();
sharedDb.qs.forEach(Object.freeze);
Object.freeze(sharedDb.qs);
Object.freeze(sharedDb.cats);
Object.freeze(sharedDb);
async function getDb(s) {
  const d = await s.get('qdb', { type: 'json' });
  return stale(d) ? sharedDb : d;
}
/** change the database (the first edit marks it as the host's own) */
async function mutDb(s, fn) {
  let out;
  await update(s, 'qdb', (d) => { if (stale(d)) d = seedDb(); out = fn(d); d.dirty = true; d.at = now(); return d; }, true);
  return out;
}
/** the picture a question shows: the host's upload, else the bundled default (unless switched off) */
const imgRef = (q) => (q.img ? q.img : hasDefault(q.id) && !q.noDef ? 'd:' + q.id + ':' + DEFAULT_IMGS[q.id] : null);
const qView = (q) => {
  const ref = imgRef(q);
  return { id: q.id, cat: q.cat, text: q.text || '', era: q.era || '', hint: q.hint || '', hideText: !!(q.hideText && q.text), img: ref, defImg: hasDefault(q.id) ? 'd:' + q.id + ':' + DEFAULT_IMGS[q.id] : null, src: q.img ? 'upload' : ref ? 'default' : 'none', hasDef: hasDefault(q.id), noDef: !!q.noDef, upload: !!q.img, rawHide: !!q.hideText };
};
const catsSummary = (db, used = new Set()) => db.cats.map((name) => {
  const qs = db.qs.filter((q) => q.cat === name);
  return { name, n: qs.length, pics: qs.filter((q) => imgRef(q)).length, left: qs.filter((q) => !used.has(q.id)).length };
});
const catName = (v) => cleanText(v, L.cat);

/* ---------------- state helpers ---------------- */
const newMeta = (used = [], n = 2) => ({ gameId: rid(6), team: 0, screen: 'main', phase: 'lobby', round: 0, roundMode: null, roundTeams: Array(n).fill(false), adj: Array(n).fill(0), used, history: [], at: now() });
async function getMeta(s) {
  let m = await s.get('meta', { type: 'json' });
  if (!m) {
    m = newMeta([], (await getConfig(s)).teams.length);
    const r = await s.setJSON('meta', m, { onlyIfNew: true });
    if (!r.modified) m = await s.get('meta', { type: 'json' });
  }
  return m;
}
/** the meta arrays always match the number of teams */
function fitMeta(m, n) {
  m.roundTeams = Array.from({ length: n }, (_, i) => !!(m.roundTeams || [])[i]);
  m.adj = Array.from({ length: n }, (_, i) => Number((m.adj || [])[i]) || 0);
  return m;
}
async function getConfig(s) {
  const c = (await s.get('config', { type: 'json' })) || {};
  const names = Array.isArray(c.teams) ? c.teams.slice(0, MAX_TEAMS) : [];
  const n = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, names.length || MIN_TEAMS));
  const teams = Array.from({ length: n }, (_, i) => cleanText(names[i], 10) || TEAM_NAMES[i]);
  return {
    teams, mode: MODES[c.mode] ? c.mode : 'normal',
    seconds: intIn(c.seconds, 5, 600, 240),
    team: Number.isInteger(c.team) && c.team >= 0 && c.team < n ? c.team : 0, lead: [0, 3, 5].includes(c.lead) ? c.lead : 3,
    off: Array.isArray(c.off) ? c.off.filter((x) => typeof x === 'string').slice(0, 60) : [],
    perCat: intIn(c.perCat, 1, 40, 1), rounds: intIn(c.rounds, 1, 6, 1), total: intIn(c.total, 0, 400, 0),
    catN: c.catN && typeof c.catN === 'object' && !Array.isArray(c.catN) ? Object.fromEntries(Object.entries(c.catN).filter(([k, v]) => typeof k === 'string' && Number.isInteger(v) && v >= 0).map(([k, v]) => [k, Math.min(40, v)])) : null,
    effect: EFFECTS.includes(c.effect) ? c.effect : 'pixel',
    revealSec: intIn(c.revealSec, 1, 60, 12), textDelaySec: intIn(c.textDelaySec, 0, 30, 3), revealMidSec: numIn(c.revealMidSec, 0.5, 59.5, 5), revealMidPct: intIn(c.revealMidPct, 5, 95, 50), revealCurve: c.revealCurve === 'linear' ? 'linear' : 'ease', audioMusic: c.audioMusic !== false, audioSfx: c.audioSfx !== false, audioVol: intIn(c.audioVol, 0, 100, 50), bg: BGS.includes(c.bg) ? c.bg : 'audience', skipBack: c.skipBack !== false,
  };
}
// A turn belongs to this activity. Read config.team only for a game in progress before migration.
function currentTeam(meta, cfg) {
  const team = meta.team ?? cfg.team;
  return Number.isInteger(team) && team >= 0 && team < cfg.teams.length ? team : 0;
}
// Shared registration reads the same team indices and names as scoring.
export async function teamNames() { return (await getConfig(store())).teams; }
const elapsed = (t, at = now()) => (t.accMs || 0) + (t.resumedAt ? Math.max(0, at - t.resumedAt) : 0);
const timed = (t) => !!MODES[t.mode]?.timed;

/* ---------------- dealing ---------------- */
/** hand out `total` units round-robin over the categories (the first ones get the extra), never more than a category's cap */
function roundRobin(total, names, caps) {
  const q = Object.fromEntries(names.map((c) => [c, 0]));
  let left = total, moved = true;
  while (left > 0 && moved) {
    moved = false;
    for (const c of names) { if (left > 0 && q[c] < caps[c]) { q[c]++; left--; moved = true; } }
  }
  return q;
}
/** what each team gets: the same number from every category in play. perCat × categories unless a total is set; the total
 *  is shared out evenly (the first categories get one more). A category that cannot supply every team passes its share on. */
/** per-category counts (Nathan: 「set each category how many questions」, the same for every team).
 *  cfg.catN = { category: questions per team for the WHOLE game }. A category missing from it (e.g. added later) uses the default
 *  = perCat × rounds (2 with the defaults). Categories no longer in the bank are ignored. Before catN was ever saved, the old
 *  perCat / total / off settings are translated, so existing games keep dealing exactly as before. */
/** old settings (perCat / total / off) → per-category counts per team per game, without needing the bank */
export function catCounts(db, cfg) {
  const R = cfg.rounds || 1, out = {};
  if (cfg.catN) { for (const c of db.cats) out[c] = Object.prototype.hasOwnProperty.call(cfg.catN, c) ? cfg.catN[c] : cfg.perCat * R; return out; }
  const names = db.cats.filter((c) => !cfg.off.includes(c) && db.qs.some((q) => q.cat === c));
  const total = cfg.total > 0 ? cfg.total : cfg.perCat * names.length;
  const want = roundRobin(total, names, Object.fromEntries(names.map((c) => [c, Infinity])));
  for (const c of db.cats) out[c] = names.includes(c) ? want[c] * R : 0;
  return out;
}
/** spread `cnt` questions of one category over R rounds, as evenly as possible (earlier rounds get the extra) */
const splitRounds = (cnt, R) => Array.from({ length: R }, (_, r) => Math.floor(cnt / R) + (r < cnt % R ? 1 : 0));
export function planDeal(db, cfg, used) {
  const usedSet = new Set(used), n = cfg.teams.length, R0 = cfg.rounds || 1;
  const counts = catCounts(db, cfg);
  const names = db.cats.filter((c) => counts[c] > 0);
  const avail = Object.fromEntries(db.cats.map((c) => [c, db.qs.filter((q) => q.cat === c && !usedSet.has(q.id)).length]));
  // rounds derive from the counts: never more rounds than the biggest category count (a round with nothing in it makes no sense)
  const maxC = Math.max(0, ...names.map((c) => counts[c]));
  const R = Math.max(1, Math.min(R0, maxC || 1));
  const want = {}, got = {};
  for (const c of names) { want[c] = counts[c]; got[c] = Math.min(counts[c], Math.floor(avail[c] / n)); }
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const notes = [], warns = [];
  if (!names.length) warns.push('冇揀任何類別（所有類別都係 0 題）');
  if (!cfg.catN && cfg.total > 0) {
    const inPlay = db.cats.filter((c) => !cfg.off.includes(c) && db.qs.some((q) => q.cat === c));
    if (inPlay.length && cfg.total !== cfg.perCat * inPlay.length) {
      const base = Math.floor(cfg.total / inPlay.length), r = cfg.total % inPlay.length;
      notes.push('「每類 ' + cfg.perCat + ' × ' + inPlay.length + ' 類 = ' + cfg.perCat * inPlay.length + '」同總數 ' + cfg.total + ' 唔同，所以以總數為準：每隊 ' + cfg.total + ' 題，平均分配（每類 ' + base + ' 題' + (r ? '，頭 ' + r + ' 個類別多 1 題' : '') + '）');
    }
  }
  if (R < R0 && names.length) notes.push('最多嘅類別每隊得 ' + maxC + ' 題，所以今場只會有 ' + R + ' 個回合（設定係 ' + R0 + ' 個）');
  for (const c of names) if (got[c] < want[c]) warns.push('「' + c + '」需要 ' + want[c] + ' × ' + n + ' 隊 = ' + want[c] * n + ' 題，但得 ' + avail[c] + ' 題未用，每隊淨係派到 ' + got[c] + ' 題');
  if (sum(got) < sum(want)) warns.push('題目唔夠：每隊淨係派到 ' + sum(got) + ' 題（想要 ' + sum(want) + ' 題）');
  return { n, rounds: R, roundsSet: R0, total: sum(want), perTeam: sum(got), perTeamAll: sum(got), want: sum(want), counts,
    cats: names.map((c) => ({ name: c, avail: avail[c], want: want[c], quota: got[c], need: want[c] * n, short: got[c] < want[c], byRound: splitRounds(got[c], R) })),
    all: db.cats.map((c) => ({ name: c, count: counts[c], avail: avail[c], need: counts[c] * n, short: counts[c] > 0 && avail[c] < counts[c] * n })), notes, warns };
}
const dealSig = (cfg, names, db) => JSON.stringify([cfg.teams.length, names, cfg.perCat, cfg.total, cfg.rounds, db ? db.cats.map((c) => [c, catCounts(db, cfg)[c]]) : 0]);
/** order a team's questions so the same category is not back to back whenever possible (best effort otherwise):
 *  the first question is a uniformly random category among those present; then repeatedly take a question from the category with the most remaining that differs from the previous one (random tie-break).
 *  Adjacent same-category pairs end up at the mathematical minimum: max(0, 2*max - total - 1). */
export function spreadOrder(ids, catOf) {
  const groups = new Map();
  for (const id of shuffle(ids.slice())) { const c = catOf[id] || ''; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(id); }
  const greedy = (firstRandom) => {
    const g = new Map([...groups].map(([c, arr]) => [c, arr.slice()]));
    const out = []; let prev = null;
    if (firstRandom && ids.length) {   // first question: a uniformly random category among those present
      const present = [...g].filter(([, arr]) => arr.length).map(([c]) => c);
      const pick = present[Math.floor(Math.random() * present.length)];
      out.push(g.get(pick).pop()); prev = pick;
    }
    while (out.length < ids.length) {
      let best = 0, cands = [];
      for (const [c, arr] of g) {
        if (!arr.length || c === prev) continue;
        if (arr.length > best) { best = arr.length; cands = [c]; } else if (arr.length === best) cands.push(c);
      }
      if (!cands.length) for (const [c, arr] of g) if (arr.length) cands.push(c);   // only the previous category is left
      const pick = cands[Math.floor(Math.random() * cands.length)];
      out.push(g.get(pick).pop()); prev = pick;
    }
    return out;
  };
  const adj = (o) => o.slice(1).filter((id, i) => (catOf[o[i]] || '') === (catOf[id] || '')).length;
  const counts = [...groups.values()].map((a) => a.length);
  const minAdj = ids.length ? Math.max(0, 2 * Math.max(...counts) - ids.length - 1) : 0;
  const out = greedy(true);
  return adj(out) > minAdj ? greedy(false) : out;   // a random first pick can make greedy miss the best spread: fall back to the original order
}
const catMapOf = (db) => Object.fromEntries(db.qs.map((q) => [q.id, q.cat]));
/** deal every team its own set: per category a disjoint random slice, then order each team's set so categories are spread out */
function dealTeams(db, cfg, meta) {
  const plan = planDeal(db, cfg, meta.used), usedSet = new Set(meta.used), n = cfg.teams.length, R = plan.rounds;
  const rounds = Array.from({ length: R }, () => Array.from({ length: n }, () => []));   // rounds[round][team] = question ids
  const quota = {};
  for (const c of plan.cats) {
    quota[c.name] = c.quota;
    const pool = shuffle(db.qs.filter((q) => q.cat === c.name && !usedSet.has(q.id)).map((q) => q.id));
    let k = 0;
    for (let r = 0; r < R; r++) for (let t = 0; t < n; t++) { rounds[r][t].push(...pool.slice(k, k + c.byRound[r])); k += c.byRound[r]; }
  }
  const co = catMapOf(db);
  for (const r of rounds) for (let t = 0; t < r.length; t++) r[t] = spreadOrder(r[t], co);
  meta.deal = { sig: dealSig(cfg, plan.cats.map((c) => c.name), db), n: ((meta.deal && meta.deal.n) || 0) + 1, at: now(), R, rounds, quota, total: plan.perTeam, dealt: Array.from({ length: n }, () => ({ n: plan.perTeam })) };
  return plan;
}
const catNamesInPlay = (db, cfg) => db.cats.filter((c) => !cfg.off.includes(c) && db.qs.some((q) => q.cat === c));
const queueOf = (meta, team, ri) => (meta.deal && meta.deal.rounds && meta.deal.rounds[ri] && meta.deal.rounds[ri][team]) || null;
/** the round (1-based) the next turn of this team belongs to: a new round starts when a team would play twice */
const turnRound = (m, team) => (!m.round ? 1 : m.roundTeams[team] ? m.round + 1 : m.round);
/** show the next question of this team's own queue (deleted questions are skipped); false when the team has none left */
function giveWord(meta, db) {
  const t = meta.turn, q = queueOf(meta, t.team, t.ri);
  t.qAt = elapsed(t); t.cleared = false;
  while (q && q.length) {
    const id = q.shift(), it = db.qs.find((x) => x.id === id);
    if (!it) continue;
    const v = qView(it);
    t.key = it.id; t.word = it.text || ''; t.cat = it.cat; t.img = v.img; t.hide = v.hideText;
    if (!meta.used.includes(it.id)) meta.used.push(it.id);
    return true;
  }
  t.key = null; t.word = null; t.cat = null; t.img = null; t.hide = false;
  return false;
}

/** the turn is over: freeze the clock and file the result */
function endTurn(meta, reason, ms) {
  const t = meta.turn;
  t.accMs = ms != null ? ms : elapsed(t); t.resumedAt = null; t.reason = reason;
  meta.phase = 'end';
  meta.history.push({ round: meta.round, team: t.team, mode: t.mode, limit: t.limit, correct: t.correct, skipped: t.skipped, voided: t.voided, ms: t.accMs, reason });
  return meta;
}
/** lazy clock: 預備 -> play, time up -> end (every read / action runs this first) */
function settleMeta(meta, at = now()) {
  const t = meta.turn;
  if (!t) return false;
  if (meta.phase === 'count' && at >= t.goAt) { meta.phase = 'play'; t.resumedAt = t.goAt; return true; }
  if (meta.phase === 'play' && timed(t) && elapsed(t, at) >= t.limit * 1000) { endTurn(meta, 'time', t.limit * 1000); return true; }
  return false;
}
async function settle(s, meta) {
  if (!settleMeta(meta)) return meta;
  return (await update(s, 'meta', (m) => { settleMeta(m); return m; })) || meta;
}
const addFlash = (m, kind) => { m.flash = { kind, seq: ((m.flash && m.flash.seq) || 0) + 1, at: now() }; };

/* ---------------- results ---------------- */
const nTeamsOf = (cfg) => cfg.teams.length;
/** correct answers per team (finished turns + the live one) + the host's manual corrections */
function totals(history, live, adj, n) {
  const tot = Array(n).fill(0);
  for (const h of history) if (h.team < n) tot[h.team] += h.correct;
  if (live && live.team < n) tot[live.team] += live.correct;
  return tot.map((v, i) => v + ((adj && adj[i]) || 0));
}
const rank = (h) => [h.correct, 0];
/** every team played the round -> who won it (most correct); ties share the win */
export function roundResults(history, n) {
  const rounds = [];
  for (const h of history) {
    let r = rounds.find((x) => x.round === h.round);
    if (!r) rounds.push((r = { round: h.round, mode: h.mode, turns: Array(n).fill(null), winner: null, winners: null }));
    if (h.team < n) r.turns[h.team] = h;
  }
  for (const r of rounds) {
    if (r.turns.some((x) => !x)) continue;
    const ranks = r.turns.map(rank);
    const best = ranks.reduce((b, x) => (x[0] - b[0] || x[1] - b[1]) > 0 ? x : b, ranks[0]);
    r.winners = ranks.map((x, i) => (x[0] === best[0] && x[1] === best[1] ? i : -1)).filter((i) => i >= 0);
    r.winner = r.winners.length === 1 ? r.winners[0] : -1;   // -1 = draw
  }
  return rounds;
}
function standings(history, n, adj) {
  const tot = totals(history, null, adj, n), wins = Array(n).fill(0);
  for (const r of roundResults(history, n)) if (r.winners) for (const i of r.winners) if (r.winners.length === 1) wins[i]++;
  const top = Math.max(...tot);
  let w = tot.map((v, i) => (v === top ? i : -1)).filter((i) => i >= 0);
  if (w.length > 1) { const bw = Math.max(...w.map((i) => wins[i])); w = w.filter((i) => wins[i] === bw); }
  return { totals: tot, roundWins: wins, winners: w, winner: w.length === 1 ? w[0] : -1 };
}

/** 排名: most correct first, ties share a rank (1,1,3). correct includes the host's manual corrections; skipped = 跳過 counted per team */
export function ranking(history, live, adj, n, names) {
  const cor = totals(history, live, adj, n), sk = Array(n).fill(0);
  for (const h of history) if (h.team < n) sk[h.team] += h.skipped || 0;
  if (live && live.team < n) sk[live.team] += live.skipped || 0;
  const rows = cor.map((c, i) => ({ team: i, name: names[i], correct: c, skipped: sk[i], rank: 1 + cor.filter((x) => x > c).length }));
  return rows.sort((a, b) => a.rank - b.rank || a.team - b.team);
}
/** every team has had its turn of every round (played or skipped) */
export function gameDone(meta, n, R) {
  const seen = new Set(meta.history.filter((h) => h.team < n).map((h) => h.round + ':' + h.team));
  return meta.history.length > 0 && seen.size >= n * Math.max(1, R);
}

/* ---------------- views ---------------- */
function howtoView(meta) {
  const h = meta.howto || { page: 0 };
  const a = h.auto && h.auto.on ? h.auto : null;
  let page = h.page || 0;
  if (a) page = (page + Math.floor((now() - a.at) / (a.sec * 1000))) % HOWTO_PAGES;
  return { page, pages: HOWTO_PAGES, auto: a ? { sec: a.sec, at: a.at, start: h.page || 0 } : null, t: now() };
}
function turnView(meta, cfg, host) {
  const t = meta.turn;
  if (!t) return null;
  const at = now(), el = elapsed(t, at);
  const showWord = host || meta.phase === 'play' || meta.phase === 'paused' || meta.phase === 'end';
  // gradual reveal of the picture (and its text, same cover): clear after revealMs (the question's own clock stops while paused), or when the host taps 即刻顯示清楚
  const revealMs = cfg.effect === 'off' ? 0 : cfg.revealSec * 1000, qMs = Math.max(0, Math.round(el - (t.qAt || 0)));
  const clear = cfg.effect === 'off' || !!t.cleared || qMs >= revealMs || meta.phase === 'end';
  const coverText = !!t.hide;   // the text rides under the same cover as the picture and clears with it
  const v = {
    n: t.n, qi: t.log.length, team: t.team, mode: t.mode, reason: t.reason || null,
    word: showWord ? t.word : null, cat: showWord ? t.cat : null, empty: !t.key,
    img: showWord ? t.img || null : null, hide: !!t.hide, cover: showWord && (coverText || false),
    effect: cfg.effect, revealMs, qMs, clear, textDelayMs: cfg.textDelaySec * 1000, revealMidSec: cfg.revealMidSec, revealMidPct: cfg.revealMidPct, revealSec: cfg.revealSec, revealCurve: cfg.revealCurve,
    countMs: meta.phase === 'count' ? Math.max(0, t.goAt - at) : null,
    // audio only: the TV never draws a clock. Only the last 10 s of a timed turn are exposed, so the TV can tick softly.
    tickMs: meta.phase === 'play' && timed(t) && t.limit * 1000 - el <= 10500 ? Math.max(0, Math.round(t.limit * 1000 - el)) : null,
  };
  // scores, counters and the clock are for the host only: the TV never gets them
  if (host) Object.assign(v, {
    limit: t.limit, timed: timed(t), target: null,
    correct: t.correct, skipped: t.skipped, voided: t.voided, skipBack: cfg.skipBack, skips: t.log.filter((l) => l.k === 'skip').map((l) => ({ w: l.w || '', c: l.c || '', img: !!l.img })),
    elapsedMs: Math.round(el), remainMs: timed(t) ? Math.max(0, Math.round(t.limit * 1000 - el)) : null,
  });
  return v;
}
function baseView(meta, cfg, host) {
  const team = currentTeam(meta, cfg);
  const n = nTeamsOf(cfg), m = fitMeta({ ...meta }, n), st = standings(meta.history, n, m.adj);
  const live = meta.turn && (meta.phase === 'count' || meta.phase === 'play' || meta.phase === 'paused') ? meta.turn : null;
  return {
    t: now(), gameId: meta.gameId, screen: meta.screen, phase: meta.phase, round: meta.round, n, bg: cfg.bg,
    teams: cfg.teams, setup: { mode: cfg.mode, seconds: cfg.seconds, team, lead: cfg.lead },
    roundNo: meta.turn && meta.phase !== 'lobby' && meta.phase !== 'over' ? (meta.turn.ri || 0) + 1 : turnRound(m, team), roundsTotal: (m.deal && m.deal.rounds && m.deal.rounds.length) || cfg.rounds,
    turn: turnView(meta, cfg, host), flash: meta.flash || null, played: meta.history.length,
    audio: { music: cfg.audioMusic, sfx: cfg.audioSfx, vol: cfg.audioVol },
    ...(host ? { totals: totals(meta.history, live, m.adj, n), adj: m.adj, history: meta.history, rounds: roundResults(meta.history, n), roundWins: st.roundWins } : {}),
    winner: meta.phase === 'over' ? st.winner : null, winners: meta.phase === 'over' ? st.winners : null,
    // the rank page data: only once the host has published the results (never during the game); rankSeq re-plays the animation
    ranking: meta.phase === 'over' ? ranking(meta.history, null, m.adj, n, cfg.teams) : null, rankSeq: meta.phase === 'over' ? meta.rankSeq || 0 : 0,
    ...(host ? { liveRanking: ranking(meta.history, live, m.adj, n, cfg.teams), done: gameDone(meta, n, (m.deal && m.deal.rounds && m.deal.rounds.length) || cfg.rounds) } : {}),
    howto: meta.screen === 'howto' ? howtoView(meta) : null,
  };
}
async function tvState(s) {
  const [m, cfg] = await Promise.all([getMeta(s), getConfig(s)]);
  return baseView(await settle(s, m), cfg, false);
}
/** every team's own deal: what is left per category (the question on screen counts as left) */
function dealView(meta, db, cfg) {
  const d = meta.deal;
  if (!d || !d.rounds) return null;
  const catOf = Object.fromEntries(db.qs.map((q) => [q.id, q.cat]));
  const live = meta.turn && (meta.phase === 'count' || meta.phase === 'play' || meta.phase === 'paused') ? meta.turn : null;
  const n = d.rounds[0].length;
  const teams = Array.from({ length: n }, (_, i) => {
    const ids = d.rounds.flatMap((r) => r[i]); if (live && live.team === i && live.key) ids.push(live.key);
    const cats = {}; let left = 0;
    for (const id of ids) if (catOf[id]) { cats[catOf[id]] = (cats[catOf[id]] || 0) + 1; left++; }
    return { left, cats, dealt: (d.dealt[i] || {}).n || 0 };
  });
  const editable = d.rounds.map((r, ri) => r.map((_, i) => meta.phase !== 'over' && !(live && live.team === i && live.ri === ri) && !meta.history.some((h) => h.team === i && h.round === ri + 1)));
  return { lists: d.rounds.map((r) => r.map((q) => q.slice())), editable, rounds: d.rounds.length, swaps: d.swaps || 0, n: d.n, at: d.at, stale: d.rounds[0].length !== cfg.teams.length || d.sig !== dealSig(cfg, planDeal(db, cfg, meta.used).cats.map((c) => c.name), db), perTeam: d.total, quota: d.quota, teams };
}
async function adminState(s) {
  const [m0, cfg, db] = await Promise.all([getMeta(s), getConfig(s), getDb(s)]);
  const meta = await settle(s, m0);
  const used = new Set(meta.used);
  return {
    ...baseView(meta, cfg, true), config: { ...cfg, team: currentTeam(meta, cfg) }, usedN: meta.used.length, usedIds: meta.used,
    cats: catsSummary(db, used).map((c) => ({ ...c, on: !cfg.off.includes(c.name) })), qN: db.qs.length,
    plan: planDeal(db, cfg, meta.used), deal: dealView(meta, db, cfg), maxTeams: MAX_TEAMS, teamNames: TEAM_NAMES,
    modes: Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.name])),
    canUndo: !!(meta.turn && meta.turn.log && meta.turn.log.length && (meta.phase === 'play' || meta.phase === 'paused')),
  };
}

/* ---------------- game actions ---------------- */
async function setConfig(req, s) {
  const b = await body(req);
  let meta = await getMeta(s);
  const hist = meta.history.length;
  const dbNow = await getDb(s);
  await update(s, 'config', (c) => {
    c = { ...DEFAULT_CONFIG, ...(c || {}) };
    if (Array.isArray(b.teams)) {
      const n = Math.min(MAX_TEAMS, Math.max(MIN_TEAMS, b.teams.length));
      if (n !== (Array.isArray(c.teams) ? c.teams.length : 2) && hist) fail(409, 'teams_locked', '遊戲進行緊，要先撳「新一場」先可以改隊數');
      c.teams = Array.from({ length: n }, (_, i) => cleanText(b.teams[i], 10) || TEAM_NAMES[i]);
    }
    if (b.mode !== undefined) { if (!MODES[b.mode]) fail(400, 'bad_mode', '未知模式'); c.mode = b.mode; }
    if (b.seconds !== undefined) { const n = Math.round(Number(b.seconds)); if (!Number.isFinite(n)) fail(400, 'bad_seconds', '時間唔啱'); c.seconds = Math.min(600, Math.max(5, n)); }
    if (b.lead !== undefined) c.lead = [0, 3, 5].includes(Number(b.lead)) ? Number(b.lead) : 3;
    if (Array.isArray(b.off)) c.off = b.off.filter((x) => typeof x === 'string').slice(0, 60);
    if (b.perCat !== undefined) c.perCat = intIn(b.perCat, 1, 40, 1);
    if (b.rounds !== undefined) c.rounds = intIn(b.rounds, 1, 6, 1);
    if (b.total !== undefined) c.total = intIn(b.total, 0, 400, 0);
    if (b.catN === undefined && (b.perCat !== undefined || b.total !== undefined || Array.isArray(b.off))) c.catN = null;   // old-style settings take over again
    if (b.catN !== undefined && b.catN && typeof b.catN === 'object' && !Array.isArray(b.catN)) {
      // merge: only the categories named change; stored in the game settings (config), never in the question bank
      const m = { ...(c.catN && typeof c.catN === 'object' ? c.catN : catCounts(dbNow, { ...DEFAULT_CONFIG, ...c })) };
      for (const [k, v] of Object.entries(b.catN)) { const x = Math.round(Number(v)); if (typeof k === 'string' && k && Number.isFinite(x)) m[k] = Math.min(40, Math.max(0, x)); }
      c.catN = m;
    }
    if (b.skipBack !== undefined) c.skipBack = !!b.skipBack;
    if (b.bg !== undefined) { if (!BGS.includes(b.bg)) fail(400, 'bad_bg', '未知背景'); c.bg = b.bg; }
    if (b.effect !== undefined) { if (!EFFECTS.includes(b.effect)) fail(400, 'bad_effect', '未知效果'); c.effect = b.effect; }
    if (b.revealCurve !== undefined) { if (b.revealCurve !== 'ease' && b.revealCurve !== 'linear') fail(400, 'bad_curve', '未知曲線'); c.revealCurve = b.revealCurve; }
    if (b.revealMidSec !== undefined) { const n = Number(b.revealMidSec); if (!Number.isFinite(n)) fail(400, 'bad_seconds', '秒數唔啱'); c.revealMidSec = Math.min(59.5, Math.max(0.5, Math.round(n * 10) / 10)); }
    if (b.revealMidPct !== undefined) { const n = Math.round(Number(b.revealMidPct)); if (!Number.isFinite(n)) fail(400, 'bad_seconds', '百分比唔啱'); c.revealMidPct = Math.min(95, Math.max(5, n)); }
    if (b.textDelaySec !== undefined) { const n = Math.round(Number(b.textDelaySec)); if (!Number.isFinite(n)) fail(400, 'bad_seconds', '秒數唔啱'); c.textDelaySec = Math.min(30, Math.max(0, n)); }
    if (b.audioMusic !== undefined) c.audioMusic = !!b.audioMusic;
    if (b.audioSfx !== undefined) c.audioSfx = !!b.audioSfx;
    if (b.audioVol !== undefined) { const n = Math.round(Number(b.audioVol)); if (!Number.isFinite(n)) fail(400, 'bad_volume', '音量唔啱'); c.audioVol = Math.min(100, Math.max(0, n)); }
    if (b.revealSec !== undefined) { const n = Math.round(Number(b.revealSec)); if (!Number.isFinite(n)) fail(400, 'bad_seconds', '時間唔啱'); c.revealSec = Math.min(60, Math.max(1, n)); }
    return c;
  }, true);
  const cfg = await getConfig(s);
  if (b.team !== undefined || Array.isArray(b.teams)) {
    meta = await update(s, 'meta', (m) => {
      if (b.team !== undefined) m.team = Math.round(Number(b.team));
      m.team = currentTeam(m, cfg);
      return m;
    });
  }
  return { ok: true, config: { ...cfg, team: currentTeam(meta, cfg) } };
}
/** 重新派題: every team gets a fresh set (not while a team is playing) */
async function deal(req, s) {
  const cfg = await getConfig(s), db = await getDb(s);
  let err = null, plan = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (m.phase !== 'lobby' && m.phase !== 'end') { err = [409, 'busy_turn', m.phase === 'over' ? '遊戲已經公佈結果，請撳「新一場」' : '比賽進行緊，唔可以重新派題']; return undefined; }
    fitMeta(m, cfg.teams.length);
    plan = dealTeams(db, cfg, m);
    if (!plan.perTeam) { err = [409, 'bank_empty', '派唔到題：揀返最少一個有題目嘅類別，或者撳「還原預設題庫」']; return undefined; }
    return m;
  });
  if (err) fail(...err);
  return { ok: true, plan };
}
async function start(req, s) {
  const b = await body(req);
  const cfg = await getConfig(s), db = await getDb(s), n = cfg.teams.length;
  const lead = b.lead !== undefined && [0, 1, 3, 5].includes(Number(b.lead)) ? Number(b.lead) : cfg.lead;
  let err = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (m.phase !== 'lobby') { err = [409, 'busy_turn', m.phase === 'over' ? '遊戲已經公佈結果，請撳「新一場」' : '上一隊未完，請先撳「下一隊」']; return undefined; }
    fitMeta(m, n);
    const sig = dealSig(cfg, planDeal(db, cfg, m.used).cats.map((c) => c.name), db);
    // first turn (or settings changed before anybody played): deal now. Mid-game the existing deal is kept (that is what keeps it fair).
    if (!m.deal || !m.deal.rounds || m.deal.rounds[0].length !== n || false /* a prepared deal is kept exactly as dealt; if settings changed the admin shows 「已過時」 and offers 重新派題 */) {
      if (!dealTeams(db, cfg, m).perTeam) { delete m.deal; err = [409, 'bank_empty', '派唔到題：揀返最少一個有題目嘅類別，或者撳「還原預設題庫」']; return undefined; }
    }
    const team = currentTeam(m, cfg), mode = cfg.mode;
    const rno = turnRound(m, team);
    if (rno > m.deal.rounds.length) { err = [409, 'rounds_done', '所有 ' + m.deal.rounds.length + ' 個回合都玩晒喇，請撳「公佈結果」（或者喺「隊伍·派題」加回合數再重新派題）']; return undefined; }
    if (rno > m.round && m.round) { m.round = rno; m.roundTeams = Array(n).fill(false); }
    if (!m.round) m.round = 1;
    m.roundMode = mode; m.roundTeams[team] = true;
    const t = (m.turn = { n: m.history.length + 1, team, ri: m.round - 1, mode, limit: cfg.seconds, goAt: now() + lead * 1000, accMs: 0, resumedAt: null, correct: 0, skipped: 0, voided: 0, key: null, word: null, cat: null, img: null, hide: false, qAt: 0, cleared: false, log: [] });
    if (!giveWord(m, db)) { err = [409, 'team_empty', cfg.teams[team] + ' 嘅題目派晒喇，請撳「重新派題」']; return undefined; }
    m.phase = 'count'; m.screen = 'main'; delete m.howto; delete m.flash;
    if (lead === 0) settleMeta(m);
    return m;
  });
  if (err) fail(...err);
  return { ok: true };
}
/** run fn on the live turn; refuses when the clock has already run out / nothing is playing */
async function onTurn(s, fn, phases = ['play']) {
  let err = null;
  await getMeta(s);
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (!m.turn || !phases.includes(m.phase)) { err = [409, 'not_playing', m.phase === 'end' ? '時間已到，呢隊已經完咗' : '而家未喺比賽中']; return undefined; }
    return fn(m, m.turn) === false ? undefined : m;
  });
  if (err) fail(...err);
}
function logAndNext(m, kind) {
  const t = m.turn;
  t.log.push({ k: kind, key: t.key, w: t.word, c: t.cat, img: t.img || null, hide: !!t.hide });
  addFlash(m, kind);
}
async function mark(s, kind) {
  const db = await getDb(s), cfg = await getConfig(s);
  let empty = false;
  await onTurn(s, (m, t) => {
    if (!t.key) return false;
    if (kind === 'ok') t.correct++; else if (kind === 'skip') t.skipped++; else t.voided++;
    logAndNext(m, kind);
    if (kind === 'skip' && cfg.skipBack && queueOf(m, t.team, t.ri)) queueOf(m, t.team, t.ri).push(t.key);   // 跳過: (option) back of this team's queue, played again at the end
    empty = !giveWord(m, db);
    return true;
  });
  return { ok: true, empty };
}
async function undo(s) {
  await onTurn(s, (m, t) => {
    const last = t.log.pop();
    if (!last) return false;
    if (last.k === 'ok') t.correct--; else if (last.k === 'skip') t.skipped--; else t.voided--;
    const q = queueOf(m, t.team, t.ri);
    if (q) {
      if (last.k === 'skip' && q[q.length - 1] === last.key) q.pop();
      if (t.key) q.unshift(t.key);   // the question on screen goes back to the front of the queue
    }
    if (t.key && !t.log.some((l) => l.key === t.key)) m.used = m.used.filter((w) => w !== t.key);
    t.key = last.key; t.word = last.w; t.cat = last.c; t.img = last.img || null; t.hide = !!last.hide;
    t.qAt = elapsed(t); t.cleared = false;
    addFlash(m, 'undo');
    return true;
  }, ['play', 'paused']);
  return { ok: true };
}
async function pause(req, s) {
  const b = await body(req);
  await onTurn(s, (m, t) => {
    const on = b.on === undefined ? m.phase === 'play' : !!b.on;
    if (on && m.phase === 'play') { t.accMs = elapsed(t); t.resumedAt = null; m.phase = 'paused'; return true; }
    if (!on && m.phase === 'paused') { t.resumedAt = now(); m.phase = 'play'; return true; }
    return false;
  }, ['play', 'paused']);
  return { ok: true };
}
async function endEarly(req, s) {
  await onTurn(s, (m) => { endTurn(m, 'host'); return true; }, ['count', 'play', 'paused']);   // 提早結束 also works during the 預備 countdown
  return { ok: true };
}
/** 下一隊: the next team is up (the mode / time stay as set in the admin) */
async function next(req, s) {
  const cfg = await getConfig(s), n = cfg.teams.length;
  let err = null, nextTeam = 0;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (m.phase !== 'end') { err = [409, 'not_ended', '呢隊未完（或者已公佈結果）']; return undefined; }
    nextTeam = (m.turn.team + 1) % n;
    m.team = nextTeam;
    m.phase = 'lobby'; delete m.flash;
    // the last team of the last round just finished: straight to the rank page (the host can still fix scores before tapping 下一隊)
    if (gameDone(m, n, (m.deal && m.deal.rounds && m.deal.rounds.length) || cfg.rounds)) { m.phase = 'over'; m.screen = 'main'; delete m.howto; m.rankSeq = (m.rankSeq || 0) + 1; }
    return m;
  });
  if (err) fail(...err);
  return { ok: true, team: nextTeam };
}
async function finish(req, s) {
  let err = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (m.phase !== 'lobby' && m.phase !== 'end') { err = [409, 'busy_turn', '比賽進行緊，請先完結呢隊']; return undefined; }
    if (!m.history.length) { err = [409, 'no_results', '仲未有任何結果']; return undefined; }
    m.phase = 'over'; m.screen = 'main'; delete m.howto; delete m.flash; m.rankSeq = (m.rankSeq || 0) + 1;
    return m;
  });
  if (err) fail(...err);
  return { ok: true };
}
/** 重播排名動畫: show the rank page again from the start (only after the results are published) */
async function rankReplay(req, s) {
  let err = null;
  await update(s, 'meta', (m) => {
    if (m.phase !== 'over') { err = [409, 'not_over', '未公佈結果']; return undefined; }
    m.rankSeq = (m.rankSeq || 0) + 1;
    return m;
  });
  if (err) fail(...err);
  return { ok: true };
}
/** 新一場: scores, rounds and the deal are cleared; questions already shown during this event stay used */
async function reset(req, s) {
  const [m, cfg] = [await getMeta(s), await getConfig(s)];
  const next = newMeta(m.used || [], cfg.teams.length);
  await s.setJSON('meta', next);
  return { ok: true, gameId: next.gameId };
}
/** every question may be dealt again during this event */
async function resetWords(req, s) {
  await update(s, 'meta', (m) => { m.used = m.turn && (m.phase === 'play' || m.phase === 'paused' || m.phase === 'count') && m.turn.key ? [m.turn.key] : []; return m; });
  return { ok: true };
}
/** host correction of a team's score (± any whole number, usually 1) */
async function adjust(req, s) {
  const b = await body(req), n = (await getConfig(s)).teams.length;
  const team = Math.round(Number(b.team)), delta = Math.round(Number(b.delta));
  if (!(team >= 0 && team < n) || !Number.isFinite(delta) || !delta || Math.abs(delta) > 50) fail(400, 'bad_adjust', '隊伍或者分數唔啱');
  await update(s, 'meta', (m) => { fitMeta(m, n); m.adj[team] += delta; return m; });
  return { ok: true };
}
/** 逐隊重新派題: give ONE team a fresh set (all rounds), keeping every other team's questions; the new questions are unused and not dealt anywhere */
async function dealTeam(req, s) {
  const b = await body(req), cfg = await getConfig(s), db = await getDb(s), team = Math.round(Number(b.team));
  let err = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (m.phase !== 'lobby' && m.phase !== 'end') { err = [409, 'busy_turn', '比賽進行緊，唔可以重新派題']; return undefined; }
    const d = m.deal;
    if (!d || !d.rounds) { err = [409, 'no_deal', '未派題，請先撳「派題（準備）」']; return undefined; }
    if (!(team >= 0 && team < d.rounds[0].length)) { err = [400, 'bad_team', '隊伍唔啱']; return undefined; }
    if (m.history.some((h) => h.team === team)) { err = [409, 'team_started', '呢隊已經玩過，唔可以重新派題']; return undefined; }
    const plan = planDeal(db, cfg, m.used), n = d.rounds[0].length, R = d.rounds.length;
    const taken = new Set([...m.used]);
    d.rounds.forEach((r) => r.forEach((list, t) => { if (t !== team) list.forEach((id) => taken.add(id)); }));
    const fresh = d.rounds.map(() => []);
    for (const c of plan.cats) {
      const pool = shuffle(db.qs.filter((q) => q.cat === c.name && !taken.has(q.id)).map((q) => q.id));
      let k = 0; const by = splitRounds(c.quota, R);
      for (let r = 0; r < R; r++) { fresh[r].push(...pool.slice(k, k + by[r])); k += by[r]; }
    }
    if (!fresh.some((x) => x.length)) { err = [409, 'bank_empty', '冇題目可以派']; return undefined; }
    const co = catMapOf(db);
    fresh.forEach((x, r) => { d.rounds[r][team] = spreadOrder(x, co); });
    d.n = (d.n || 0) + 1;
    return m;
  });
  if (err) fail(...err);
  return { ok: true };
}
/** 逐隊檢查 / 換題: swap one dealt question of a team that has not played yet for another unused question of the SAME category
 *  (never one that is already dealt to any team or was shown during this event), or reroll that slot at random */
async function dealSwap(req, s, reroll) {
  const b = await body(req), db = await getDb(s);
  const ri = Math.round(Number(b.round === undefined ? 0 : b.round)), team = Math.round(Number(b.team)), index = Math.round(Number(b.index));
  let err = null, res = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    const d = m.deal;
    if (!d || !d.rounds) { err = [409, 'no_deal', '未派題，請先撳「派題（準備）」']; return undefined; }
    const list = d.rounds[ri] && d.rounds[ri][team];
    if (!list) { err = [400, 'bad_slot', '回合、隊伍或者題號唔啱']; return undefined; }
    const live = m.turn && (m.phase === 'count' || m.phase === 'play' || m.phase === 'paused') ? m.turn : null;
    if (m.phase === 'over' || (live && live.team === team && live.ri === ri) || m.history.some((h) => h.team === team && h.round === ri + 1)) { err = [409, 'team_started', '呢隊呢個回合已經開始（或者玩完），唔可以再換題']; return undefined; }
    if (!(index >= 0 && index < list.length)) { err = [400, 'bad_slot', '回合、隊伍或者題號唔啱']; return undefined; }
    const cur = db.qs.find((q) => q.id === list[index]);
    if (!cur) { err = [409, 'gone', '呢條題目已經被刪除，請重新派題']; return undefined; }
    const taken = new Set([...m.used, ...d.rounds.flat(2)]);
    let to = null;
    if (reroll) {
      const pool = db.qs.filter((q) => q.cat === cur.cat && !taken.has(q.id));
      if (!pool.length) { err = [409, 'no_candidate', '「' + cur.cat + '」冇其他未派、未用過嘅題目']; return undefined; }
      to = pool[Math.floor(Math.random() * pool.length)];
    } else {
      to = db.qs.find((q) => q.id === b.to);
      if (!to) { err = [404, 'no_question', '搵唔到呢條題目']; return undefined; }
      if (to.cat !== cur.cat) { err = [400, 'other_cat', '只可以換同一類別嘅題目（「' + cur.cat + '」）']; return undefined; }
      if (taken.has(to.id)) { err = [409, 'taken', '呢條題目已經派咗畀其他隊／回合（或者本次活動用過）']; return undefined; }
    }
    list[index] = to.id; d.swaps = (d.swaps || 0) + 1;
    res = { from: cur.id, to: to.id };
    return m;
  });
  if (err) fail(...err);
  return { ok: true, ...res };
}
/** 換題 (Nathan: 「換題應該求其random去同一個category question from other team, like swap」):
 *  exchange this slot with a RANDOM not-yet-shown question of the SAME category that sits in ANOTHER team's queue
 *  (any round of that team). Both teams keep their per-category counts and nothing new is drawn from the bank.
 *  Only queues are eligible: a question on screen or already played is out of its queue (a skipped one put back at the end
 *  of the queue was shown, so it is excluded through `used`). The source slot itself must not be a shown question either.
 *  If no other team has one, fall back to the old behaviour (an unused question from the pool); if there is none, refuse. */
async function dealExchange(req, s) {
  const b = await body(req), db = await getDb(s), co = catMapOf(db);
  const ri = Math.round(Number(b.round === undefined ? 0 : b.round)), team = Math.round(Number(b.team)), index = Math.round(Number(b.index));
  let err = null, res = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    const d = m.deal;
    if (!d || !d.rounds) { err = [409, 'no_deal', '未派題，請先撳「派題（準備）」']; return undefined; }
    const list = d.rounds[ri] && d.rounds[ri][team];
    if (!list) { err = [400, 'bad_slot', '回合、隊伍或者題號唔啱']; return undefined; }
    const live = m.turn && (m.phase === 'count' || m.phase === 'play' || m.phase === 'paused') ? m.turn : null;
    if (m.phase === 'over' || (live && live.team === team && live.ri === ri) || m.history.some((h) => h.team === team && h.round === ri + 1)) { err = [409, 'team_started', '呢隊呢個回合已經開始（或者玩完），唔可以再換題']; return undefined; }
    if (!(index >= 0 && index < list.length)) { err = [400, 'bad_slot', '回合、隊伍或者題號唔啱']; return undefined; }
    const curId = list[index], cur = db.qs.find((q) => q.id === curId);
    if (!cur) { err = [409, 'gone', '呢條題目已經被刪除，請重新派題']; return undefined; }
    if (m.used.includes(curId)) { err = [409, 'shown', '呢條題目已經顯示過（跳過咗再排返），唔可以換']; return undefined; }
    const used = new Set(m.used), cands = [];
    d.rounds.forEach((r, rj) => r.forEach((l, t) => {
      if (t === team) return;
      if (m.history.some((h) => h.team === t && h.round === rj + 1)) return;   // that team already played this round
      l.forEach((id, k) => { if (co[id] === cur.cat && !used.has(id)) cands.push([rj, t, k]); });
    }));
    if (cands.length) {
      const [rj, t, k] = cands[Math.floor(Math.random() * cands.length)];
      const other = d.rounds[rj][t][k];
      d.rounds[rj][t][k] = curId; list[index] = other; d.swaps = (d.swaps || 0) + 1;
      res = { mode: 'exchange', from: curId, to: other, otherTeam: t, otherRound: rj };
      return m;
    }
    const taken = new Set([...m.used, ...d.rounds.flat(2)]);
    const pool = db.qs.filter((q) => q.cat === cur.cat && !taken.has(q.id));
    if (!pool.length) { err = [409, 'no_candidate', '其他隊冇同類題目可以換，「' + cur.cat + '」亦冇未派、未用過嘅題目']; return undefined; }
    const to = pool[Math.floor(Math.random() * pool.length)];
    list[index] = to.id; d.swaps = (d.swaps || 0) + 1;
    res = { mode: 'pool', from: curId, to: to.id };
    return m;
  });
  if (err) fail(...err);
  return { ok: true, ...res };
}
/** 跳過此回合: this team (or every team that has not played yet in the round) forfeits its turn of the round — no score, nothing shown */
async function skipTurn(req, s) {
  const b = await body(req), cfg = await getConfig(s), n = cfg.teams.length;
  let err = null, nextTeam = 0;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    if (m.phase !== 'lobby') { err = [409, 'busy_turn', '只可以喺隊與隊之間（未撳「開始」）跳過回合']; return undefined; }
    fitMeta(m, n);
    const team = currentTeam(m, cfg), rno = turnRound(m, team);
    if (m.deal && m.deal.rounds ? rno > m.deal.rounds.length : rno > cfg.rounds) { err = [409, 'rounds_done', '所有回合都玩晒喇']; return undefined; }
    if (rno > m.round && m.round) { m.round = rno; m.roundTeams = Array(n).fill(false); }
    if (!m.round) m.round = 1;
    const skipOne = (t) => { m.roundTeams[t] = true; m.history.push({ round: m.round, team: t, mode: cfg.mode, limit: cfg.seconds, correct: 0, skipped: 0, voided: 0, ms: 0, reason: 'skip-round', skippedRound: true }); };
    if (b.scope === 'round') {
      for (let k = 0; k < n; k++) { const t = (team + k) % n; if (!m.roundTeams[t]) skipOne(t); }
      nextTeam = 0;
    } else { skipOne(team); nextTeam = (team + 1) % n; }
    m.team = nextTeam;
    m.turn = null;
    return m;
  });
  if (err) fail(...err);
  return { ok: true, team: nextTeam };
}
/** 即刻顯示清楚: the picture of the question on screen becomes fully clear now */
async function clearNow(req, s) {
  await onTurn(s, (m, t) => { t.cleared = true; return true; }, ['play', 'paused']);
  return { ok: true };
}

/* ---------------- question manager (host) ---------------- */
function decodeImage(dataUrl) {
  const m = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(typeof dataUrl === 'string' ? dataUrl : '');
  if (!m || !IMG_TYPES[m[1]]) fail(400, 'bad_image', '請上載 PNG、JPG 或 WebP 圖片');
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length || bytes.length > IMG_MAX) fail(413, 'image_too_big', '圖片太大（最多 600 KB）');
  return { type: m[1], b64: m[2] };
}
const newImgId = () => 'i' + rid(7).replace(/[^A-Za-z0-9]/g, 'x');
async function putImage(s, dataUrl) {
  const img = decodeImage(dataUrl), id = newImgId();
  await s.setJSON('img/' + id, { ...img, at: now() });
  return id;
}
const dropImage = (s, id) => (id ? s.delete('img/' + id).catch(() => {}) : undefined);
const ensureCat = (d, cat) => {
  if (d.cats.includes(cat)) return;
  if (d.cats.length >= MAX_CATS) fail(409, 'too_many_cats', '類別太多（最多 ' + MAX_CATS + ' 個）');
  d.cats.push(cat);
};
async function questionsList(req, s) {
  const db = await getDb(s);
  return { cats: catsSummary(db), qs: db.qs.map(qView), seed: { n: SEED_N, dirty: !!db.dirty, defaults: Object.keys(DEFAULT_IMGS).length } };
}
const SEED_N = (Array.isArray(SEED.categories) ? SEED.categories : []).reduce((a, c) => a + (c.questions || []).length, 0);
async function addQuestion(req, s) {
  const b = await body(req);
  const text = cleanText(b.text, L.text), cat = catName(b.cat) || '自訂';
  if (!text && !b.image) fail(400, 'empty_question', '請輸入文字或者上載圖片');
  const img = b.image ? await putImage(s, b.image) : null;
  try {
    const q = await mutDb(s, (d) => {
      if (d.qs.length >= MAX_Q) fail(409, 'too_many', '題目太多（最多 ' + MAX_Q + ' 題）');
      ensureCat(d, cat);
      let id; do { id = 'u' + rid(5).replace(/[^A-Za-z0-9]/g, 'x'); } while (d.qs.some((x) => x.id === id));
      const it = { id, cat, text, era: cleanText(b.era, L.era), hint: cleanText(b.hint, L.hint), img, noDef: false, hideText: !!((b.hideText === undefined ? true : b.hideText) && text) };
      d.qs.push(it);
      return it;
    });
    return { ok: true, q: qView(q) };
  } catch (e) { await dropImage(s, img); throw e; }
}
async function updateQuestion(req, s) {
  const b = await body(req);
  const newImg = b.image ? await putImage(s, b.image) : null;
  let oldImg = null, found = null;
  try {
    found = await mutDb(s, (d) => {
      const it = d.qs.find((x) => x.id === b.id);
      if (!it) fail(404, 'no_question', '找不到此題目');
      const prev = { ...it };
      if (b.text !== undefined) it.text = cleanText(b.text, L.text);
      if (b.era !== undefined) it.era = cleanText(b.era, L.era);
      if (b.hint !== undefined) it.hint = cleanText(b.hint, L.hint);
      if (b.cat !== undefined) { const c = catName(b.cat); if (!c) fail(400, 'bad_cat', '類別唔可以留空'); ensureCat(d, c); it.cat = c; }
      if (b.noDef !== undefined) it.noDef = !!b.noDef;
      if (newImg) { oldImg = it.img; it.img = newImg; }
      else if (b.removeImage) { oldImg = it.img; it.img = null; }
      if (b.hideText !== undefined) it.hideText = !!b.hideText;
      if (!it.text && !imgRef(it)) { Object.assign(it, prev); oldImg = null; fail(400, 'empty_question', '題目要有文字或者圖片'); }
      return { ...it };
    });
  } catch (e) { await dropImage(s, newImg); throw e; }
  await dropImage(s, oldImg);
  return { ok: true, q: qView(found) };
}
/** 刪除已選: delete several questions in ONE write, so the bank never ends up half-deleted */
async function removeQuestions(req, s) {
  const b = await body(req);
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 1000) fail(400, 'bad_ids', '請揀要刪除嘅題目');
  const want = new Set(b.ids.map(String));
  const gone = await mutDb(s, (d) => {
    const out = d.qs.filter((x) => want.has(x.id));
    d.qs = d.qs.filter((x) => !want.has(x.id));
    return out;
  });
  for (const q of gone) await dropImage(s, q.img);
  return { ok: true, removed: gone.length };
}
async function removeQuestion(req, s) {
  const b = await body(req);
  const gone = await mutDb(s, (d) => {
    const i = d.qs.findIndex((x) => x.id === b.id);
    if (i < 0) fail(404, 'no_question', '找不到此題目');
    return d.qs.splice(i, 1)[0];
  });
  await dropImage(s, gone.img);
  return { ok: true };
}
async function addCat(req, s) {
  const b = await body(req), name = catName(b.name);
  if (!name) fail(400, 'bad_cat', '請輸入類別名稱');
  await mutDb(s, (d) => { if (d.cats.includes(name)) fail(409, 'cat_exists', '已經有呢個類別'); ensureCat(d, name); });
  return { ok: true };
}
async function renameCat(req, s) {
  const b = await body(req), to = catName(b.to);
  if (!to) fail(400, 'bad_cat', '請輸入類別名稱');
  await mutDb(s, (d) => {
    const i = d.cats.indexOf(b.name);
    if (i < 0) fail(404, 'no_cat', '找不到此類別');
    if (to !== b.name && d.cats.includes(to)) fail(409, 'cat_exists', '已經有呢個類別');
    d.cats[i] = to; for (const q of d.qs) if (q.cat === b.name) q.cat = to;
  });
  await update(s, 'config', (c) => { c = c || {}; if (Array.isArray(c.off)) c.off = c.off.map((x) => (x === b.name ? to : x)); if (c.catN && typeof c.catN === 'object' && Object.prototype.hasOwnProperty.call(c.catN, b.name)) { c.catN[to] = c.catN[b.name]; delete c.catN[b.name]; } return c; }, true);
  return { ok: true };
}
async function removeCat(req, s) {
  const b = await body(req);
  const gone = await mutDb(s, (d) => {
    const i = d.cats.indexOf(b.name);
    if (i < 0) fail(404, 'no_cat', '找不到此類別');
    d.cats.splice(i, 1);
    const out = d.qs.filter((q) => q.cat === b.name); d.qs = d.qs.filter((q) => q.cat !== b.name);
    return out;
  });
  for (const q of gone) await dropImage(s, q.img);
  await update(s, 'config', (c) => { c = c || {}; if (Array.isArray(c.off)) c.off = c.off.filter((x) => x !== b.name); return c; }, true);
  return { ok: true, removed: gone.length };
}
/** 貼上多行: one text question per line into a category (a line equal to a question already in that category is skipped) */
async function addLines(req, s) {
  const b = await body(req), cat = catName(b.cat) || '自訂';
  const lines = String(b.lines || '').split(/\r?\n/).map((l) => cleanText(l.replace(/^[#＃]+\s*/, ''), L.text)).filter(Boolean);
  if (!lines.length) fail(400, 'empty_lines', '請貼上最少一行文字');
  let added = 0, skipped = 0;
  await mutDb(s, (d) => {
    ensureCat(d, cat);
    const have = new Set(d.qs.filter((q) => q.cat === cat).map((q) => q.text));
    added = skipped = 0;
    for (const w of lines.slice(0, 500)) {
      if (have.has(w) || d.qs.length >= MAX_Q) { skipped++; continue; }
      have.add(w); added++;
      let id; do { id = 'u' + rid(5).replace(/[^A-Za-z0-9]/g, 'x'); } while (d.qs.some((x) => x.id === id));
      d.qs.push({ id, cat, text: w, era: '', hint: '', img: null, noDef: false, hideText: true });
    }
  });
  return { ok: true, added, skipped };
}
/** 還原預設題庫: back to data/questions.json (every edit, added question and uploaded picture is dropped) */
async function restoreDb(req, s) {
  const b = await body(req);
  if (b.confirm !== true) fail(400, 'confirm', '請確認');
  for (const k of await listKeys(s, 'img/')) await s.delete(k);
  await s.delete('qdb');
  await update(s, 'config', (c) => ({ ...DEFAULT_CONFIG, ...(c || {}), off: [] }), true);
  await update(s, 'meta', (m) => { if (m.phase === 'lobby' || m.phase === 'end' || m.phase === 'over') delete m.deal; return m; });
  return { ok: true };
}
async function image(req, s, id) {
  if (!/^i[A-Za-z0-9_-]{4,24}$/.test(id || '')) return new Response('not found', { status: 404 });
  const d = await s.get('img/' + id, { type: 'json' });
  if (!d) return new Response('not found', { status: 404 });
  // Only bundled artwork is public and immutable. Uploaded pictures belong to this group.
  return new Response(Buffer.from(d.b64, 'base64'), { status: 200, headers: { 'Content-Type': d.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...cors(req) } });
}


async function howto(req, s) {
  const b = await body(req);
  const t = now();
  let err = null;
  await update(s, 'meta', (m) => {
    const h = m.howto && m.screen === 'howto' ? m.howto : { page: 0 };
    const cur = howtoView(m).page;
    if (b.action === 'exit') { m.screen = 'main'; delete m.howto; return m; }
    if (m.phase === 'count' || m.phase === 'play' || m.phase === 'paused') { err = [409, 'busy_turn', '比賽進行緊，唔可以開玩法說明']; return undefined; }
    if (b.action === 'enter') { m.screen = 'howto'; m.howto = { page: 0 }; return m; }
    if (b.action === 'next' || b.action === 'prev') { m.screen = 'howto'; m.howto = { page: (cur + (b.action === 'next' ? 1 : HOWTO_PAGES - 1)) % HOWTO_PAGES, auto: h.auto && h.auto.on ? { ...h.auto, at: t } : undefined }; return m; }
    if (b.action === 'auto') { const sec = HOWTO_SECS.includes(b.sec) ? b.sec : 10; m.screen = 'howto'; m.howto = { page: cur, auto: b.on === false ? undefined : { on: true, sec, at: t } }; return m; }
    err = [400, 'bad_action', '未知的操作'];
    return undefined;
  });
  if (err) fail(...err);
  return { ok: true, howto: howtoView(await getMeta(s)) };
}

/** platform 開始新活動: a fresh game and every question is available again (the question database is kept) */
export async function clearNight() {
  const s = store();
  await s.setJSON('meta', newMeta([], (await getConfig(s)).teams.length));
  return { ok: true };
}

/** 排次序: the host reorders ONE team's queue for one round (drag & drop or up/down in the review list).
 *  order is the full new list of ids for that queue. It must be exactly the same ids as now; questions that were already
 *  shown (in used: skipped ones put back at the end of the queue) keep their slot. The question on screen is out of the
 *  queue, so it is never moved. Only game state (meta.deal) changes; the bank is not touched. */
async function dealReorder(req, s) {
  const b = await body(req);
  const ri = Math.round(Number(b.round === undefined ? 0 : b.round)), team = Math.round(Number(b.team)), order = b.order;
  let err = null;
  await update(s, 'meta', (m) => {
    settleMeta(m);
    const d = m.deal;
    if (!d || !d.rounds) { err = [409, 'no_deal', '未派題，請先撳「派題（準備）」']; return undefined; }
    const list = d.rounds[ri] && d.rounds[ri][team];
    if (!list) { err = [400, 'bad_slot', '回合或者隊伍唔啱']; return undefined; }
    if (m.phase === 'over') { err = [409, 'game_over', '已經公佈結果，唔可以再排次序']; return undefined; }
    if (!Array.isArray(order) || order.length !== list.length || order.some((x) => typeof x !== 'string')) { err = [409, 'stale_order', '題目列表已經變咗，請再試一次']; return undefined; }
    const a = list.slice().sort(), c = order.slice().sort();
    if (a.some((x, i) => x !== c[i])) { err = [409, 'stale_order', '題目列表已經變咗，請再試一次']; return undefined; }
    const used = new Set(m.used);
    if (list.some((id, i) => used.has(id) && order[i] !== id)) { err = [409, 'shown_fixed', '已經出過嘅題目唔可以移動']; return undefined; }
    d.rounds[ri][team] = order.slice();
    return m;
  });
  if (err) fail(...err);
  return { ok: true };
}
const withState = (fn) => async (req, s) => ({ ...(await fn(req, s)), state: await adminState(s) });

const ROUTES = {
  'POST join': async () => fail(400, 'no_phone', '呢隻遊戲唔使用手機，睇電視就得'),
  'GET state': (req, s) => tvState(s),
  'GET admin/state': (req, s) => adminState(s),
  'GET admin/questions': questionsList,
  'POST admin/config': setConfig,
  'POST admin/start': start,
  'POST admin/deal': withState(deal),
  'POST admin/deal-team': withState(dealTeam),
  // the judging buttons answer with the fresh admin state, so the host's screen updates without another request
  'POST admin/ok': withState((req, s) => mark(s, 'ok')),
  'POST admin/skip': withState((req, s) => mark(s, 'skip')),
  'POST admin/void': withState((req, s) => mark(s, 'void')),
  'POST admin/undo': withState((req, s) => undo(s)),
  'POST admin/pause': withState(pause),
  'POST admin/end': withState(endEarly),
  'POST admin/adjust': withState(adjust),
  'POST admin/skip-turn': withState(skipTurn),
  'POST admin/deal-swap': withState((req, s) => dealSwap(req, s, false)),
  'POST admin/deal-exchange': withState(dealExchange),
  'POST admin/deal-reroll': withState((req, s) => dealSwap(req, s, true)),
  'POST admin/deal-reorder': withState(dealReorder),
  'POST admin/next': next,
  'POST admin/finish': finish,
  'POST admin/rank-replay': rankReplay,
  'POST admin/reset': reset,
  'POST admin/words-reset': resetWords,
  'POST admin/howto': howto,
  'POST admin/question-add': addQuestion,
  'POST admin/question-update': updateQuestion,
  'POST admin/question-remove': removeQuestion,
  'POST admin/questions-remove': removeQuestions,
  'POST admin/cat-add': addCat,
  'POST admin/cat-rename': renameCat,
  'POST admin/cat-remove': removeCat,
  'POST admin/lines-add': addLines,
  'POST admin/db-restore': restoreDb,
  'POST admin/clear-now': withState(clearNow),
};

const handleGame = createGameHandler({ id: GAME_ID, routes: ROUTES, store, getMeta, initOnRead: true });
export function handle(req, path, context) {
  if (req.method === 'GET' && path.startsWith('img/')) return image(req, store(), path.slice(4));
  return handleGame(req, path, context);
}
