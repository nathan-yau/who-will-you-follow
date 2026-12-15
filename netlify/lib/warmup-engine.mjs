// Static imports let the production bundler include the same fixed-step rules
// as the TV. Only constructors live in the registry, never room state.
import '../../shared/components/bubble-battle/adventure-world.js';
import '../../shared/components/bubble-battle/adventure-reactions.js';
import '../../shared/components/bubble-battle/adventure.js';
import '../../shared/components/bubble-battle/party-fields.js';
import '../../shared/components/bubble-battle/party-survival.js';
import '../../shared/components/bubble-battle/party-tv.js';
import '../../shared/components/bubble-battle/engine.js';

const { BubbleEngine, GNPartyTV, GNPartyModes } = globalThis.GNWarmup;
const counters = ['score', 'active', 'perfect', 'combo', 'best', 'survival'];

export function createEngine(initial) {
  const mode = initial.settings.mode;
  const classic = mode === 'classic';
  if (!classic && !Object.hasOwn(GNPartyModes, mode)) throw new Error('Unknown warm-up mode');
  const sounds = new Map();
  function cue(kind) {
    // The display changes music on a world transition, including late joins.
    // Do not queue movement/status updates or a repeated cue per player.
    if (kind.startsWith('region-') || ['move', 'status', 'rest', 'wake', 'practice', 'find'].includes(kind)) return;
    sounds.set(kind, { tick: engine.now(), at: Date.now() });
    if (sounds.size > 8) sounds.delete(sounds.keys().next().value);
  }
  const options = { headless: true, onEvent: (_, kind) => cue(kind), onSound: cue };
  const engine = classic ? BubbleEngine(options) : GNPartyTV(options, mode, initial);
  const { bubbles } = engine;
  const ranks = new Map();
  let paused = false, stopped = false;

  function update(battle, players) {
    if (stopped) return;
    const incoming = new Set(players.map(p => p.id));
    for (const p of Object.values(bubbles)) {
      if (incoming.has(p.id)) continue;
      engine.removeBubble(p);
      delete bubbles[p.id];
      delete engine.slotOf[p.id];
    }
    engine.configure(battle.settings);
    engine.order = Array.from(incoming);
    engine.assignSlots(players);
    if (classic) engine.baseR = Math.max(34, Math.min(engine.R0,
      Math.sqrt(.30 * engine.W * (engine.H - 130) / (Math.max(1, players.length) * Math.PI))));
    const saved = new Map((battle.rows || []).map(r => [r.id, r]));
    for (const player of players) {
      const id = player.id, prior = saved.get(id);
      let p = bubbles[id];
      if (!p) {
        p = bubbles[id] = engine.makeBubble(player);
        if (prior) {
          for (const key of counters) p[key] = prior[key] || 0;
          p.resting = !!prior.resting;
          if (classic) {
            p.pops = p.combo;
            p.scale = p.shown = Math.min(1.6, 1 + .12 * p.combo);
          }
          ranks.set(id, prior.worst || 0);
        }
      }
      if (p.cid !== player.characterId) engine.setChar(p, player.characterId);
      p.name = player.nickname || player.name || prior?.name || p.name || player.characterId;
    }
    const hold = battle.sealing || battle.mode !== 'play';
    if (paused !== hold) { paused = hold; engine.pause(hold); sounds.clear(); }
  }

  function input(id, event) {
    if (stopped || paused || !Object.hasOwn(bubbles, id)) return false;
    return engine.queueAction(bubbles[id], event.k, engine.now(), null, event);
  }

  function rows() {
    const time = engine.now(), at = Date.now();
    const deadline = value => value > time ? Math.round(at + value - time) : 0;
    const table = Object.values(bubbles).map(p => ({
      id: p.id, characterId: p.cid, name: p.name, score: p.score, active: p.active,
      perfect: p.perfect, combo: p.combo, best: p.best, survival: Math.floor(p.survival),
      status: p.status || '', color: p.color || '', resting: !!p.resting, item: p.item || '',
      itemUntil: deadline(p.itemUntil), popUntil: p.popped ? deadline(p.popUntil) : 0,
      safeUntil: deadline(p.safeUntil)
    })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    table.forEach((r, i) => {
      r.rank = i && table[i - 1].score === r.score ? table[i - 1].rank : i + 1;
      r.worst = Math.max(ranks.get(r.id) || 0, r.rank);
      ranks.set(r.id, r.worst);
    });
    return table;
  }

  return {
    update, input, rows,
    step(seconds) {
      if (!stopped && !paused && Number.isFinite(seconds) && seconds > 0) engine.advance(seconds);
    },
    frame() {
      const frame = engine.capture();
      if (sounds.size) {
        const at = Date.now();
        for (const [kind, when] of sounds) {
          if (frame.t - when.tick <= 200 && at - when.at <= 200) (frame.sounds ||= []).push(kind);
        }
        sounds.clear();
      }
      return frame;
    },
    scene: full => engine.scene ? engine.scene(full) : null,
    stop() { stopped = true; engine.stopLoop(); }
  };
}
