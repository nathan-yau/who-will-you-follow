/* Pure layout planning also works offline. Only prepare() touches the local files. */
(function () {
  'use strict';

  function duration(count, options = {}) {
    const seconds = Math.min(8, Math.max(6, Number(options.seconds) || 7));
    const extra = options.adaptive === false || count < 2 ? 0 : 2 + Math.floor(count / 2);
    return Math.min(12, seconds + extra) * 1000;
  }

  function month(row) {
    const parts = /^(\d{4}) · (\d\d)/.exec(row.date);
    return parts ? parts[1] + ' 年 ' + Number(parts[2]) + ' 月' : '';
  }

  // Preserve the natural folder order, even if an event name recurs later.
  function groupByEvent(items) {
    const groups = [];
    for (const row of items) {
      const event = row.event || '';
      const title = event || month(row);
      const last = groups.at(-1);
      if (last && last.event === event && last.title === title) last.rows.push(row);
      else groups.push({ event, title, rows:[row] });
    }
    return groups;
  }

  const ratio = row => row.width / row.height;
  const wide = row => ratio(row) >= 1.6 && ratio(row) <= 1.95;
  const portrait = row => ratio(row) < .92;
  const extreme = row => ratio(row) < .48 || ratio(row) > 2.2;
  const rhythm = ['single', 'split', 'float', 'film', 'spotlight', 'wall'];

  function placement(rows, start, beat, onlySingles) {
    const first = rows[start];
    const single = [wide(first) ? 'full' : 'spotlight', 1];
    if (onlySingles || extreme(first)) return single;

    // Don't absorb a panorama or the start of a portrait triptych into a collage.
    const trio = i => i + 2 < rows.length &&
      rows.slice(i, i + 3).every(row => portrait(row) && !extreme(row));
    if (trio(start)) {
      // A long sequence of phone shots gets an occasional full-height close-up.
      if (beat % 3 === 1 && trio(start + 3)) return single;
      return ['portraits', 3];
    }
    let count = 1;
    while (count < 8 && start + count < rows.length &&
           !extreme(rows[start + count]) && !trio(start + count)) count++;
    if (count === 1) return single;

    const choice = rhythm[beat % rhythm.length];
    const mixed = portrait(first) !== portrait(rows[start + 1]);
    if (choice === 'wall' && count >= 5) {
      const atEnd = start + count === rows.length;
      return ['wall', atEnd ? count : Math.min(count, 6)];
    }
    if (choice === 'film' && count >= 4) return ['film', count === 5 ? 5 : 4];
    if (choice === 'float') return ['float', count === 3 ? 3 : 2];
    if (mixed || choice === 'split' || choice === 'film') return ['split', 2];
    if (count === 2) return ['float', 2];
    if (choice === 'spotlight') return ['spotlight', 1];
    if (choice === 'single') return single;
    return ['float', 3];
  }

  function plan(items, options = {}) {
    if (!items.length) return [];
    const slides = [];
    const captions = options.captions !== false;
    function add(layout, rows, title = '', date = '') {
      slides.push({ layout, items:rows, title, date, duration:duration(rows.length, options) });
    }
    const commonDate = rows => rows.every(r => r.date === rows[0].date) ? rows[0].date || '' : '';
    const hero = rows => rows.find(wide) || rows[0];

    if (options.bookends) add('opening', [hero(items.slice(0, 4))]);
    let beat = 0;
    for (const { event, title, rows } of groupByEvent(items)) {
      if (captions && options.chapters && title && rows.length >= 3) {
        add('chapter', [hero(rows.slice(1, 5))], title, event ? commonDate(rows) : '');
      }
      for (let start = 0; start < rows.length;) {
        const [layout, count] = placement(rows, start, beat++, options.layout === 'single');
        const batch = rows.slice(start, start + count);
        add(layout, batch, captions ? event : '', captions ? commonDate(batch) : '');
        start += count;
      }
    }
    if (options.bookends) add('closing', [hero(items.slice(-4).reverse())]);
    return slides;
  }

  // A file can be reused for playback and export. Cache its size, never its pixels.
  const sizes = new WeakMap();
  async function measure(row) {
    if (row.width > 0 && row.height > 0) return row;
    const file = row.file;
    if (!file) return null;
    if (!sizes.has(file)) {
      const src = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.decoding = 'async';
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = src;
        });
        const { naturalWidth:width, naturalHeight:height } = img;
        if (!width || !height) return null;
        sizes.set(file, { width, height });
      } finally {
        URL.revokeObjectURL(src);
      }
    }
    return { ...row, ...sizes.get(file) };
  }

  async function prepare(items, options, progress, cancelled = () => false) {
    const measured = new Array(items.length);
    let next = 0, done = 0;
    async function worker() {
      while (next < items.length && !cancelled()) {
        const index = next++;
        try { measured[index] = await measure(items[index]); }
        catch (_) { /* Unsupported or damaged photos are skipped individually. */ }
        if (!cancelled()) progress?.(++done, items.length);
      }
    }
    await Promise.all([worker(), worker()]);
    return cancelled() ? [] : plan(measured.filter(Boolean), options);
  }

  window.SlidePlanner = { plan, prepare, duration };
})();
