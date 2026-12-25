// Physical voting only. The host announces a side. No player identity,
// phone session or individual score is collected by this game.
import { gameStore, createGameHandler } from '../../../netlify/lib/game-handler.mjs';
import { body, fail, update } from '../../../netlify/lib/core.mjs';
import '../js/rules.js';

const R = globalThis.MajorityRules;
const store = gameStore('majority', ['bank']);
const initialBank = () => ({ revision: 0, questions: R.defaults });
const readBank = async s => (await s.get('bank', { type: 'json' })) || initialBank();
const readRound = async s => (await s.get('round', { type: 'json' })) || R.lobby();

function check(version, actual) {
  if (version !== actual) fail(409, 'stale_majority', '另一位主持人已更新畫面，請確認後再操作。');
}

async function state(req, s) {
  const round = await readRound(s);
  return R.project(round, round.deck ? null : await readBank(s));
}

async function host(req, s) {
  const [round, bank] = await Promise.all([readRound(s), readBank(s)]);
  return { stage: R.project(round, bank), bank, changed: !!round.deck && round.bankRevision !== bank.revision };
}

async function action(req, s) {
  const data = await body(req);
  const bank = await readBank(s);
  await update(s, 'round', old => {
    const round = old || R.lobby();
    check(data.revision, round.revision);
    if (!round.deck && data.type === 'next') check(data.bankRevision, bank.revision);
    // The TV polls once a second. Give it time to receive the start signal
    // before all displays start counting down against the same deadline.
    return R.step(round, bank, data, Date.now(), 1200);
  }, true);
  return host(req, s);
}

async function config(req, s) {
  const data = await body(req);
  const questions = R.validate(data.questions);
  await update(s, 'bank', old => {
    const version = old?.revision ?? 0;
    check(data.revision, version);
    return { questions, revision: version + 1 };
  }, true);
  return host(req, s);
}

export const handle = createGameHandler({
  id: 'majority', store, getMeta: readRound,
  routes: {
    'GET state': state, 'GET admin/state': host,
    'POST admin/action': action, 'POST admin/config': config
  },
});
export async function clearNight() {
  await store().delete('round');
}
