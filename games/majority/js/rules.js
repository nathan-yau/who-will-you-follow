// Shared by the offline projector and the group API. Votes are physical.
// A row without a section is a regular question from an older custom bank.
(function () {
  'use strict';

  const defaults = Object.freeze([
    ['warmup', '聖誕小食揀邊款？', 'Christmas treat?', '薑餅人', 'Gingerbread', '朱古力', 'Chocolate'],
    ['warmup', '鍾意邊個季節？', 'Which season?', '秋天', 'Fall', '夏天', 'Summer'],
    ['round', '幾時拆聖誕禮物？', 'When to open your Christmas gifts?', '平安夜', 'Christmas Eve', '聖誕早上', 'Christmas morning'],
    ['round', '如果有得揀，你想點？', 'If you can, which one do you prefer?', '唔使做家務', 'No housework', '唔使返工／返學', 'No work/school'],
    ['round', '邊樣更難忍？', 'Which is harder?', '一個星期冇網', 'No internet for a week', '一個星期唔准食肉', 'No meat for a week'],
    ['round', '邊樣家務更想做？', 'Pick a chore', '洗碗', 'Wash dishes', '摺衫', 'Fold laundry'],
    ['round', '想養邊種寵物？', 'Pick a pet', '狗', 'Dog', '貓', 'Cat'],
    ['round', '揀邊個比較好？', 'Which one is better?', '唔使排隊', 'No Lineup', '食嘢免費', 'Free Food'],
    ['round', '你寧願留喺邊度？', 'What would you rather stay with?', '同獅子困喺房5分鐘', 'Stuck in the room with the lion for 5 minutes', '同100隻曱甴困喺房5分鐘', 'Stuck in the room with 100 cockroaches for 5 minutes'],
    ['round', '早餐揀邊樣？', 'Pick a breakfast', '班戟', 'Pancakes', '窩夫', 'Waffles'],
    ['round', '想飲邊樣？', 'Pick a drink?', '咖啡', 'Coffee', '茶', 'Tea'],
    ['round', '想要邊種超能力？', 'Pick a superpower', '識飛', 'Flying', '隱形', 'Invisibility'],
    ['round', '如果可以免費食一年？', 'Free for a year?', '雪糕', 'Ice cream', '薯條', 'Fries'],
    ['round', '聖誕樹要咩顏色燈？', 'Christmas tree lights?', '彩色', 'Multicolour', '暖白色', 'Warm white'],
    ['round', '邊款 pizza 更好食？', 'Pick a pizza', '芝士', 'Cheese', '意式辣肉腸', 'Pepperoni'],
    ['round', '想收到邊種禮物？', 'Pick a gift', '驚喜禮物', 'Surprise gift', '自己揀嘅禮物', 'Gift you choose'],
    ['bonus', '想住喺邊度？', 'Pick a home', '樹屋', 'Treehouse', '城堡', 'Castle'],
    ['bonus', '邊個更想做？', 'Which would you rather do?', '唱歌', 'Sing', '跳舞', 'Dance'],
    ['bonus', '聖誕Party最期待？', 'Party favourite?', '食嘢', 'Food', '玩遊戲', 'Games']
  ].map(([kind, zh, en, a, aEn, b, bEn]) => Object.freeze({ kind, zh, en, a, aEn, b, bEn })));

  const fields = Object.freeze({ zh: 28, en: 64, a: 20, aEn: 64, b: 20, bEn: 64 });
  const maxQuestions = 30;
  const kinds = ['warmup', 'round', 'bonus'];
  const sides = Object.freeze(['A', 'B', 'T']);
  const kindOf = q => q.kind === undefined ? 'round' : q.kind;

  function invalid(message, index) {
    throw Object.assign(new Error(message), { status: 400, code: 'invalid_majority', index });
  }

  function validate(questions) {
    if (!Array.isArray(questions) || !questions.length || questions.length > maxQuestions)
      invalid('請設定 1 至 ' + maxQuestions + ' 題。');
    let last = 0;
    const rows = questions.map((q, i) => {
      if (!q || typeof q !== 'object') invalid('第 ' + (i + 1) + ' 題格式錯誤。', i);
      const kind = kindOf(q);
      if (kinds.indexOf(kind) < last) invalid('題目須按熱身、正式比賽、後備題排列。', i);
      last = kinds.indexOf(kind);
      const row = { kind };
      for (const [field, limit] of Object.entries(fields)) {
        const value = typeof q[field] === 'string' ? q[field].trim() : '';
        if (!value || value.length > limit || /[\x00-\x1f]/.test(value))
          invalid('第 ' + (i + 1) + ' 題的中英文題目和選項均須填妥，請檢查字數。', i);
        row[field] = value;
      }
      if (row.a === row.b || row.aEn.toLowerCase() === row.bEn.toLowerCase())
        invalid('第 ' + (i + 1) + ' 題有兩個相同選項。', i);
      return row;
    });
    if (!rows.some(q => q.kind === 'round')) invalid('請保留至少一題正式比賽。');
    return rows;
  }

  // Frozen deck. The welcome screen has no deck, the rules page has index -1.
  function lobby(revision = 0) {
    return { index: -2, results: [], revision };
  }

  function step(current, bank, action, now = Date.now(), leadMs = 0) {
    const revision = current.revision + 1;
    const index = current.index;
    if (action.type === 'reset') return lobby(revision);
    if (!current.deck) {
      if (action.type !== 'next') invalid('請先開始遊戲。');
      return { revision, index: -1, results: [], deck: bank.questions, bankRevision: bank.revision };
    }
    const next = { ...current, revision, results: current.results.slice() };
    const result = current.results[index];
    if (action.type === 'prev') {
      if (index === -1) {
        if (current.results.length) invalid('請使用重新開始清除結果。');
        return lobby(revision);
      }
      next.index--;
      delete next.deadline;
    } else if (index >= current.deck.length) {
      invalid('本局已經完結。');
    } else if (action.type === 'next') {
      if (index >= 0 && !result) invalid('請先揭曉本題結果。');
      next.index++;
      delete next.deadline;
    } else if (index < 0) {
      invalid('請先顯示題目。');
    } else if (action.type === 'countdown' && !result && !current.deadline) {
      next.deadline = now + leadMs + 3000;
    } else if (action.type === 'reveal') {
      if (!current.deadline || now < current.deadline) invalid('請等倒數完成。');
      if (result || !sides.includes(action.side)) invalid('請選 A、B 或平手。');
      next.results[index] = action.side;
      delete next.deadline;
    } else if (action.type === 'undo' && result && index === current.results.length - 1) {
      next.results.pop();
      next.deadline = now;
    } else {
      invalid('暫時未能進行這項操作。');
    }
    return next;
  }

  function project(state, bank, now = Date.now()) {
    const { revision, results } = state;
    const deck = state.deck || bank.questions;
    const index = state.deck ? state.index : -2;
    const total = deck.length;
    const counts = { warmup: 0, round: 0, bonus: 0 };
    for (const q of deck) counts[kindOf(q)]++;
    const question = deck[index] || null;
    const kind = question ? kindOf(question) : null;
    const offset = kind === 'warmup' ? 0 : counts.warmup + (kind === 'bonus' ? counts.round : 0);
    const remainingMs = Math.max(0, (state.deadline || 0) - now);
    const phase = index === -2 ? 'intro' : index === -1 ? 'rules' : index === total ? 'final' :
      results[index] ? 'result' : !state.deadline ? 'question' : remainingMs ? 'countdown' : 'locked';
    return { revision, index, total, phase, question, kind, number: kind ? index - offset + 1 : 0,
      counts, remainingMs, result: results[index] || null, results: results.slice() };
  }

  globalThis.MajorityRules = Object.freeze({ defaults, fields, sides, maxQuestions, validate, lobby, step, project });
})();
