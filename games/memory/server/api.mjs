// A photo is a 1-based index in the projection computer's local album.
// No filenames, image data or album metadata are part of this protocol.
import { body, cleanText, fail, getNight, rid, update } from '../../../netlify/lib/core.mjs';
import { createGameHandler, gameStore } from '../../../netlify/lib/game-handler.mjs';
import { teamRoute } from '../../../netlify/lib/teams.mjs';

const id = 'memory', store = gameStore(id, ['config']);
const initial = { teams: ['紅隊 · Red', '綠隊 · Green'], questions: [] };
const index = (x, length) => Number.isInteger(x) && x >= 0 && x < length;
const photo = n => Number.isSafeInteger(n) && n > 0 && n <= 99999;
const invalid = msg => fail(400, 'bad_config', msg);
function validate({ teams, questions }) {
  if (!Array.isArray(teams) || teams.length < 2 || teams.length > 8) invalid('請設定 2 至 8 隊');
  const names = teams.map(t => cleanText(t, 18));
  if (names.includes('') || new Set(names).size !== names.length) invalid('隊名必須填寫，不可重複');
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 12) invalid('請設定 1 至 12 題');
  return { teams: names, questions: questions.map((q, i) => {
    const bad = () => invalid('請檢查第 ' + (i + 1) + ' 題的題目、選項、答案及相片編號');
    const prompt = cleanText(q?.prompt, 65);
    if (!prompt || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4 ||
        !index(q.answer, q.options.length)) bad();
    const options = q.options.map(t => cleanText(t, 32));
    if (options.includes('') || new Set(options).size !== options.length) bad();
    const { photo: number = 0, crop = [50, 50, 2], extras = [], choices = [] } = q;
    if (number !== 0 && !photo(number)) bad();
    if (!Array.isArray(crop) || crop.length !== 3 || !crop.every(Number.isFinite) ||
        crop[0] < 0 || crop[0] > 100 || crop[1] < 0 || crop[1] > 100 || crop[2] < 1 || crop[2] > 4) bad();
    if (!Array.isArray(extras) || extras.length > 4 || !extras.every(photo)) bad();
    if (!Array.isArray(choices) || (choices.length && (choices.length !== options.length ||
        !choices.every(photo) || new Set(choices).size !== choices.length || choices[q.answer] !== number))) bad();
    return { prompt, en: cleanText(q.en, 96), options, answer: q.answer, photo: number, crop, extras, choices };
  }) };
}

const empty = config => ({ config, phase: 'lobby', round: 0, scores: config.teams.map(() => 0),
  votes: [], winners: [], page: 0, version: 'initial' });
async function load(s) {
  return await s.get('live', { type: 'json' }) || empty(await s.get('config', { type: 'json' }) || initial);
}
export async function teamNames() { return (await load(store())).config.teams; }
export async function clearNight() { await store().delete('live'); }

function modeOf(night) { return night.modes[id]; }
function accepted(game, night) {
  return game.mode === modeOf(night) && game.epoch === night.teamEpoch ? game.votes : [];
}
function stale() { fail(409, 'stale_round', '畫面已更新，請再試一次'); }
function check(game, night, data) {
  if (data.version !== game.version || data.mode !== modeOf(night) || data.epoch !== night.teamEpoch) stale();
}
// Every answer and reveal uses the same conditional write. A vote arriving
// after the reveal cannot change the scores. Multiple voters share a version.
async function commit(s, game, night, data, mutate, vote = false) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await update(s, 'live', current => {
        const g = current || game;
        check(g, night, data);
        g.votes = accepted(g, night);
        g.mode = modeOf(night);
        g.epoch = night.teamEpoch;
        const result = mutate(g) || g;
        if (!vote) result.version = rid();
        return result;
      }, true);
    } catch (err) {
      if (!vote || err.code !== 'busy' || attempt >= 2) throw err;
      await new Promise(r => setTimeout(r, 30 + Math.random() * 150));
    }
  }
}
// Use the same character/captain checks as the platform's team screen.
function roster(req, game, night, admin = false) {
  if (night.active !== id || modeOf(night) === 'none') fail(409, 'mode_changed', '目前毋須手機作答');
  return teamRoute(new Request(req.url, { headers: req.headers }), admin ? 'admin/teams' : 'teams',
    { night, teams: game.config.teams });
}
function display(g, night, viewer, member) {
  const { teams, questions } = g.config;
  const { phase, round, scores, winners, page, version } = g;
  const votes = accepted(g, night);
  const view = { phase, round, scores, winners, page, version, teams, total: questions.length,
    mode: modeOf(night), epoch: night.teamEpoch, count: votes.length };
  if (phase === 'question' || phase === 'reveal') {
    const q = questions[round];
    view.current = { prompt: q.prompt, en: q.en, options: q.options };
    if (viewer !== 'phone') {
      Object.assign(view.current, { photo: q.photo, crop: q.crop, choices: q.choices });
      if (phase === 'reveal') view.current.extras = q.extras;
    }
    if (phase === 'reveal') view.current.answer = q.answer;
  }
  if (viewer === 'admin') {
    view.questions = questions;
    view.manual = !!g.manual;
    view.voted = teams.map((_, i) => votes.filter(v => v.team === i).length);
  }
  if (member) {
    view.team = member.teamIndex;
    view.choice = votes.find(v => v.id === member.id)?.choice ?? null;
  }
  return view;
}
async function admin(req, s, action) {
  const [game, night, data] = await Promise.all([load(s), getNight(), body(req)]);
  if (action === 'state') return display(game, night, 'admin');
  if (night.active !== id && !['config','reset'].includes(action)) fail(409, 'inactive', '請先切換至回憶大考驗');
  const members = action === 'reveal' && modeOf(night) !== 'none'
    ? (await roster(req, game, night, true)).members : [];
  const updated = await commit(s, game, night, data, g => {
    const q = g.config.questions[g.round];
    switch (action) {
      case 'config':
        if (g.phase !== 'lobby') stale();
        return empty(validate(data));
      case 'reset':
        return empty(g.config);
      case 'start':
        if (g.phase !== 'lobby' || !q) stale();
        g.phase = 'question';
        break;
      case 'reveal':
        if (g.phase !== 'question') stale();
        g.phase = 'reveal'; g.manual = modeOf(night) === 'none';
        g.votes = g.votes.filter(v => members.some(m => m.id === v.id && m.teamIndex === v.team));
        g.config.teams.forEach((_, i) => {
          const tally = q.options.map(() => 0);
          for (const v of g.votes) if (v.team === i) tally[v.choice]++;
          // One point per team. No answer or a tie earns no point.
          if (tally.every((n, k) => k === q.answer || n < tally[q.answer])) {
            g.winners.push(i);
            g.scores[i]++;
          }
        });
        break;
      case 'award':
        if (g.phase !== 'reveal' || g.manual !== true || !index(data.team, g.scores.length)) stale();
        if (g.winners.includes(data.team)) {
          g.winners.splice(g.winners.indexOf(data.team), 1);
          g.scores[data.team]--;
        } else {
          g.winners.push(data.team);
          g.scores[data.team]++;
        }
        break;
      case 'photo':
        if (g.phase !== 'reveal' || !index(data.page, 1 + q.extras.length)) stale();
        g.page = data.page;
        break;
      case 'next':
        if (g.phase !== 'reveal') stale();
        g.votes = []; g.page = 0; g.winners = [];
        if (g.round + 1 < g.config.questions.length) { g.round++; g.phase = 'question'; }
        else g.phase = 'final';
        break;
    }
  });
  if (action === 'config') await s.setJSON('config', updated.config);
  return display(updated, night, 'admin');
}

async function player(req, s) {
  const [game, night] = await Promise.all([load(s), getNight()]);
  const { me } = await roster(req, game, night);
  if (!me) fail(401, 'not_joined', '請先加入隊伍');
  if (req.method === 'GET') return display(game, night, 'phone', me);
  const data = await body(req);
  const updated = await commit(s, game, night, data, g => {
    if (g.phase !== 'question') stale();
    const choice = data.choice;
    if (!index(choice, g.config.questions[g.round].options.length)) fail(400, 'bad_choice', '請選擇現有答案');
    if (g.votes.some(v => v.id === me.id)) fail(409, 'already_voted', '你已作答');
    g.votes.push({ id: me.id, team: me.teamIndex, choice });
  }, true);
  return display(updated, night, 'phone', me);
}
const routes = {
  'GET state': async (_, s) => display(await load(s), await getNight(), 'tv'),
  'GET me': player,
  'POST answer': player
};
for (const action of ['state','config','reset','start','reveal','award','photo','next']) {
  routes[(action === 'state' ? 'GET' : 'POST') + ' admin/' + action] = (req, s) => admin(req, s, action);
}
export const handle = createGameHandler({ id, routes, store, getMeta: () => {} });
