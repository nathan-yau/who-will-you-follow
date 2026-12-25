// The offline projector and the group server run the same draw. Only the
// configuration and past results are stored, never a list of future winners.
(function () {
  'use strict';

  function invalid(message) {
    throw Object.assign(new Error(message), { status: 400, code: 'invalid_gift_draw' });
  }

  function lobby() {
    return { start: 1, end: 30, exclude: [], history: [], revision: 0 };
  }

  function checkRange(start, end) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > 9999 || end < start)
      invalid('請輸入 1 至 9999 的整數，尾號不得小於起號。');
    if (end - start >= 1000) invalid('每局最多 1000 個號碼，請縮小範圍。');
  }

  function exclusions(start, end, input = '') {
    if (typeof input !== 'string' || input.length > 8192) invalid('請用逗號分隔要排除的號碼。');
    const text = input.replace(/[０-９]/g, d => String(d.charCodeAt(0) - 0xff10))
      .replace(/\s+/g, ' ').replace(/ ?[-–—－~～至] ?/g, '-');
    const numbers = new Set();
    for (const part of text.split(/[ ,，、;；]+/)) {
      if (!part) continue;
      if (!/^\d{1,4}(-\d{1,4})?$/.test(part)) invalid('排除號碼可填單號或範圍，例如 4、8-10。');
      const [first, last = first] = part.split('-').map(Number);
      if (first < start || first > last || last > end) invalid('排除號碼須在抽獎範圍內，請由小至大填寫每段。');
      for (let n = first; n <= last; n++) numbers.add(n);
    }
    if (numbers.size === end - start + 1) invalid('請保留至少一個可抽號碼。');
    return [...numbers].sort((a, b) => a - b);
  }

  // Don't trust saved browser data. Copy only the supported fields, checking
  // uniqueness across exclusions, winners and voids together.
  function restore(value) {
    const { start, end, exclude, history, revision } = value || {};
    checkRange(start, end);
    if (!Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER ||
        !Array.isArray(exclude) || !Array.isArray(history) || exclude.length > end - start ||
        exclude.length + history.length > end - start + 1 || history.length > revision)
      invalid('抽獎紀錄不完整。');
    const seen = new Set();
    function check(number) {
      if (!Number.isInteger(number) || number < start || number > end || seen.has(number))
        invalid('抽獎紀錄有重複或無效號碼。');
      seen.add(number);
      return number;
    }
    return {
      start, end, revision, exclude: Array.from(exclude, check),
      history: Array.from(history, entry => {
        if (typeof entry?.voided !== 'boolean') invalid('抽獎紀錄有誤。');
        return { number: check(entry.number), voided: entry.voided };
      })
    };
  }

  function remaining(round) {
    const used = new Set(round.exclude);
    for (const entry of round.history) used.add(entry.number);
    const pool = [];
    for (let n = round.start; n <= round.end; n++) if (!used.has(n)) pool.push(n);
    return pool;
  }

  // Reject the incomplete final bucket so even a non-power-of-two pool
  // gives every ticket the same chance. Animations never affect the result.
  function pick(pool) {
    const sample = new Uint32Array(1);
    const limit = Math.floor(2 ** 32 / pool.length) * pool.length;
    do { globalThis.crypto.getRandomValues(sample); } while (sample[0] >= limit);
    return pool[sample[0] % pool.length];
  }

  function step(round, action) {
    const revision = round.revision + 1;
    switch (action?.type) {
      case 'configure': {
        if (round.history.length) invalid('本局已開始，請重設後再更改號碼。');
        const { start, end } = action;
        checkRange(start, end);
        return { start, end, exclude: exclusions(start, end, action.exclude), history: [], revision };
      }
      case 'draw': {
        const pool = remaining(round);
        if (!pool.length) invalid('全部號碼已抽完。');
        const winner = { number: pick(pool), voided: false };
        return { ...round, history: [...round.history, winner], revision };
      }
      case 'void': {
        const last = round.history.at(-1);
        if (!last || last.voided) invalid('沒有可作廢的號碼。');
        const history = [...round.history.slice(0, -1), { ...last, voided: true }];
        return { ...round, history, revision };
      }
      case 'reset':
        return { ...round, history: [], revision };
      default:
        invalid('無效的抽獎操作。');
    }
  }

  globalThis.GiftRules = Object.freeze({ lobby, step, remaining, restore });
})();
