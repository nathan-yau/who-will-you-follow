import { createGameHandler, gameStore } from '../../../netlify/lib/game-handler.mjs';
import { body, fail, update } from '../../../netlify/lib/core.mjs';
import '../js/rules.js';

const rules = globalThis.GiftRules;
const store = gameStore('gift-draw');
const read = async s => (await s.get('round', { type: 'json' })) || rules.lobby();
const state = (req, s) => read(s);

async function action(req, s) {
  const data = await body(req);
  // An ETag retry must never turn a duplicate submission into a second draw.
  return update(s, 'round', old => {
    const round = old || rules.lobby();
    if (data.revision !== round.revision)
      fail(409, 'stale_gift_draw', '抽獎紀錄已更新，請確認最新結果後再操作。');
    return rules.step(round, data);
  }, true);
}

export const handle = createGameHandler({
  id: 'gift-draw', store, getMeta: read,
  routes: { 'GET state': state, 'GET admin/state': state, 'POST admin/action': action },
});

export async function clearNight() {
  await store().delete('round');
}
