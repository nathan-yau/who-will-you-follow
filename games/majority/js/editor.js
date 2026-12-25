/* Shared by the host and offline projector. Only a successful save changes the bank. */
(function () {
  'use strict';
  const R = window.MajorityRules;
  const sections = { warmup: '熱身', round: '正式賽', bonus: '後備' };
  const kinds = Object.keys(sections);
  const labels = { zh: '廣東話題目', en: 'English question', a: 'A 左邊', b: 'B 右邊', aEn: 'A · Left', bEn: 'B · Right' };
  const fields = Object.keys(labels);

  window.MajorityEditor = function (root, save) {
    let saved, draft, kind, stale = false, busy = false, dirty = false;
    const cursor = {};
    root.innerHTML = `<form class="mj-editor" hidden>
      <div class="mj-sections" role="group" aria-label="選擇題目類別">
        ${kinds.map(k => '<button type="button" data-kind="'+k+'">'+sections[k]+' <span></span></button>').join('')}
      </div>
      <div class="mj-select">
        <select class="mj-picker" aria-label="選擇題目"></select>
        <button type="button" data-op="add">＋ 新增</button>
      </div>
      <div class="mj-inputs">${fields.map(key =>
        '<label>' + labels[key] + '<textarea rows="2" spellcheck="false" maxlength="' + R.fields[key] + '" name="' + key + '"></textarea></label>').join('')}</div>
      <div class="mj-tools">
        <button type="button" data-op="remove">刪除本題</button>
        <button type="button" data-op="defaults">聖誕預設題庫</button>
        <button type="button" data-op="cancel">還原</button>
        <button type="submit">儲存題庫</button>
      </div>
      <p class="mj-feedback" role="status"></p>
    </form>`;
    const form = root.querySelector('form'), picker = form.querySelector('.mj-picker');
    const inputs = form.querySelector('.mj-inputs'), msg = form.querySelector('.mj-feedback');
    const tabs = form.querySelectorAll('[data-kind]');
    const button = op => form.querySelector('[data-op="'+op+'"]');
    const all = () => kinds.flatMap(k => draft[k]);
    const title = (q, i) => '第 ' + (i + 1) + ' 題　' + (q.zh || q.en || '未填題目');

    function buttons() {
      const count = draft[kind].length;
      button('remove').disabled = busy || !count || (kind === 'round' && count === 1);
      button('add').disabled = busy || all().length >= R.maxQuestions;
      button('cancel').disabled = busy || !dirty;
      button('defaults').disabled = busy;
      form.querySelector('[type=submit]').disabled = !dirty || stale || busy;
    }
    function load() {
      cursor[kind] = picker.selectedIndex;
      const current = draft[kind][cursor[kind]];
      inputs.hidden = !current;
      for (const field of fields) form.elements[field].value = current?.[field] || '';
    }
    function select(k, index = cursor[k] || 0) {
      kind = k;
      const rows = draft[k], questions = all();
      for (const tab of tabs) {
        const section = tab.dataset.kind;
        tab.setAttribute('aria-pressed', String(section === kind));
        tab.querySelector('span').textContent = draft[section].length;
      }
      picker.disabled = !rows.length;
      picker.replaceChildren(...rows.map((q, i) => new Option(title(q, i), questions.indexOf(q))));
      if (rows.length) picker.selectedIndex = Math.min(index, rows.length - 1);
      else picker.add(new Option('未有' + sections[kind] + '題'));
      load();
      buttons();
    }
    function edit() {
      if (!stale) msg.textContent = '';
      dirty = true;
      buttons();
    }
    function populate(questions) {
      draft = { warmup: [], round: [], bonus: [] };
      for (const q of questions) {
        const section = q.kind || 'round';
        draft[section].push({ ...q, kind: section });
      }
    }
    function reset(bank) {
      saved = bank; stale = dirty = false;
      populate(bank.questions);
      select(kind || (draft.warmup.length ? 'warmup' : 'round'));
      msg.textContent = '';
      form.hidden = false;
    }
    function sync(bank) {
      if (saved && bank.revision <= saved.revision) return;
      if (!dirty) return reset(bank);
      saved = bank;
      stale = true;
      msg.textContent = '其他主持人已改動題庫。按「還原」載入最新版本。';
      buttons();
    }

    picker.onchange = load;
    form.oninput = e => {
      const field = e.target.name;
      if (!fields.includes(field)) return;
      const i = cursor[kind], q = draft[kind][i];
      q[field] = e.target.value.replace(/[\r\n]+/g, ' ');
      if (field === 'zh' || field === 'en') picker.options[i].text = title(q, i);
      edit();
    };
    form.onclick = e => {
      const target = e.target.closest('button');
      if (busy || !target || target.disabled) return;
      if (target.dataset.kind) return select(target.dataset.kind);
      switch (target.dataset.op) {
        case 'add':
          draft[kind].push({ kind });
          select(kind, draft[kind].length - 1);
          edit();
          form.elements.zh.focus();
          break;
        case 'remove':
          draft[kind].splice(cursor[kind], 1);
          select(kind);
          edit();
          break;
        case 'defaults':
          if (!confirm('將草稿換成 ' + R.defaults.length + ' 題聖誕預設題目？儲存題庫後才會套用。')) return;
          populate(R.defaults);
          select('warmup', 0);
          edit();
          break;
        case 'cancel':
          reset(saved);
          break;
      }
    };
    form.onsubmit = async e => {
      e.preventDefault();
      if (busy || stale || !dirty) return;
      const questions = all();
      busy = true; buttons(); form.inert = true;
      try {
        const bank = await save(R.validate(questions), saved.revision);
        if (bank.revision < saved.revision) return;
        reset(bank);
        msg.textContent = '題庫已儲存，下一局使用新題目。';
      } catch (err) {
        const q = questions[err.index];
        if (q) select(q.kind, draft[q.kind].indexOf(q));
        msg.textContent = err.message;
      } finally {
        busy = false; form.inert = false; buttons();
      }
    };
    return { sync, get dirty() { return dirty; } };
  };
})();
