/* One renderer for the projector, local show and host's question editor.
   Photos are resolved by number only on the computer that selected them. */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const letter = i => 'ABCD'[i], pad = i => String(i).padStart(2, '0');
  function label(option, i) {
    return option === '相片 ' + letter(i) + ' · Photo ' + letter(i) ? '相片 · Photo' : option;
  }
  const modes = { none:'免手機', captain:'隊長代表', team:'每人一手機' };
  const rules = {
    none:'先跟隊友商量，一起舉牌。答中加一分。',
    captain:'每隊一部手機，隊長代表作答。答中加一分。',
    team:'每人一票，隊內最多票的選項代表全隊。答中加一分，平票不得分。'
  };
  const english = {
    none:'Show one answer per team. One point for each correct answer.',
    captain:'One phone per team. Captains submit the answer.',
    team:'Vote on your phone. The top choice in each team counts. Ties earn no point.'
  };
  const camera = '<svg viewBox="0 0 84 67" aria-hidden="true" class="mem-camera" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="M5 16H22L27 6H56L62 16H79V62H5ZM5 26H27M57 26H79"/><circle cx="42" cy="37" r="18"/><circle cx="42" cy="37" r="11"/><path d="M34 38Q35 31 42 30M10 10H18M65 21H72"/></svg>';
  function banner() {
    return '<div class="mem-cord" aria-hidden="true"><i></i><i></i><i></i></div>';
  }
  function score(g) {
    const highest = Math.max(...g.scores);
    const sorted = g.teams.map((name,i) => ({name,i,n:g.scores[i]}));
    if (g.phase === 'final') sorted.sort((a,b) => b.n - a.n);
    return '<div class="mem-score" style="--teams:' + g.teams.length + '">' + sorted.map(({name,i,n}) => {
      const marked = g.phase === 'final' ? n > 0 && n === highest : g.winners.includes(i);
      return '<div class="' + (marked?'is-best':'') + '"><span>' + esc(name) + '</span><b>' + n + '</b></div>';
    }).join('') + '</div>';
  }
  function winners(g) {
    const top = Math.max(...g.scores);
    return !top ? '未有隊伍得分' : g.teams.filter((_,i) => g.scores[i] === top).join(' ・ ');
  }
  function image(lib, n, crop) {
    const url = lib.url(n);
    if (!url) return '<span class="mem-missing">請在投影電腦選相<br>Select photos on this device</span>';
    const [x,y,z] = (crop || [50,50,1]).map(Number);
    return '<img src="' + esc(url) + '" alt="" draggable="false" style="object-fit:' + (z > 1?'cover':'contain') +
      ';object-position:' + x + '% ' + y + '%;transform-origin:' + x + '% ' + y + '%;transform:scale(' + z + ')">';
  }
  function render(container, g, lib, qr) {
    const { phase, mode, current:q } = g;
    const reveal = phase === 'reveal';
    let content = '';
    const meta = '<div class="mem-topline"><div>小組回憶大考驗 <span>GUESS THE MEMORY</span></div><strong>' +
      (phase === 'final' ? '最終成績  ·  RESULTS' : pad(g.round + 1) + ' / ' + pad(g.total)) + '</strong></div>';
    if (phase === 'lobby') {
      content = '<div class="mem-welcome">' + camera +
        '<small>GUESS THE MEMORY</small><h1>小組回憶大考驗</h1>' +
        '<p>' + (g.total ? '共 ' + g.total + ' 題　·　' + modes[mode] :
          container.closest('.mem-local') ? '選兩張或以上相片自動出題，或到「題庫及隊伍」自行加題' : '等候主持人準備題目　·　Getting ready') + '</p>' +
        '<div class="mem-instructions">' + rules[mode] + '<small>' + english[mode] + '</small></div></div>' +
        (qr && mode !== 'none' ? '<div class="mem-qr"><img alt="掃碼入隊" src="' + esc(qr) + '"><span>掃碼入隊 · Join</span></div>' : '');
    } else if (phase === 'final') {
      const result = winners(g);
      content = meta + '<div class="mem-welcome"><div class="mem-medal">★</div><small>' +
        (Math.max(...g.scores) ? '恭喜勝出隊伍  /  WINNERS' : 'THANK YOU FOR PLAYING') +
        '</small><h1 style="font-size:' + (result.length > 40 ? 2.6 : result.length > 16 ? 4 : 6) +
        'cqw">' + esc(result) + '</h1></div>' + score(g);
    } else {
      const num = reveal && g.page ? q.extras[g.page-1] : q.photo;
      const picture = !!num;
      const choices = !reveal && !!q.choices?.length;
      const items = q.options.map((option,i) => {
        return '<div class="mem-choice"><b>' + letter(i) + '</b>' +
          (choices ? '<div class="mem-thumb">' + image(lib,q.choices[i]) + '</div>' : '<span>' + esc(option) + '</span>') + '</div>';
      }).join('');
      const copy = reveal ?
        '<div class="mem-answer"><small>正確答案　·　ANSWER</small><strong>' + letter(q.answer) + '</strong><h2>' + esc(label(q.options[q.answer],q.answer)) + '</h2>' +
          (q.extras?.length ? '<p>相片 ' + (g.page + 1) + ' / ' + (q.extras.length + 1) + '</p>' : '') + '</div>' :
        '<div class="mem-options' + (choices ? ' has-pictures' : '') + '">' + items + '</div>';
      content = meta + '<div class="mem-prompt"><h2 style="font-size:' + (q.prompt.length > 32 ? 2.0 : 2.9) + 'cqw">' +
        esc(q.prompt) + '</h2><p>' + esc(q.en) + '</p></div><section class="mem-body' + (picture?' has-clue':'') +
        (reveal?' is-reveal':'') + '">' + (picture?'<div class="mem-print"><div>' +
          image(lib,num,reveal ? null:q.crop) + '</div></div>':'') + copy + '</section>' + score(g);
    }
    container.className = 'mem-stage mem-' + phase;
    container.innerHTML = '<div class="mem-board">' + banner() + content + '</div>';
    container.querySelectorAll('.mem-body img').forEach(img => {
      img.onerror = () => {
        const error = document.createElement('span');
        error.className = 'mem-missing'; error.textContent = '未能讀取相片 · Cannot display image';
        img.replaceWith(error);
      };
    });
  }

  // Shared local form. Only the explicit numeric references and the entered
  // text are read back. A File or object URL can never become question data.
  function editor(root, saved, lib, persist) {
    let questions = structuredClone(saved.questions), teams = saved.teams.slice(), selected = 0;
    if (!questions.length) questions.push(blank());
    function blank() {
      return {prompt:'', en:'', options:['',''], answer:0, photo:0, crop:[50,50,2.2], choices:[], extras:[]};
    }
    const $ = key => root.querySelector('[data-field="' + key + '"]');
    const button = (key,name,disabled) => '<button type="button" class="mem-btn" data-edit="' + key + '"' + (disabled?' disabled':'') + '>' + name + '</button>';
    const text = (name, value, max, hint='') => '<input data-field="' + name + '" value="' + esc(value) + '" maxlength="' + max + '" placeholder="' + esc(hint) + '">';
    const num = (name, value, min=0, max=99999, step=1) => '<input type="number" data-field="' + name + '" value="' + esc(value) +
      '" min="' + min + '" max="' + max + '" step="' + step + '">';
    function choose() {
      const q = questions[selected];
      const photo = q.photo || 0, [x,y,z] = q.crop || [50,50,2];
      const illustrated = q.choices?.length > 0;
      const options = q.options.map((opt,i) => '<div class="mem-line"><label><input type="radio" aria-label="正確答案 ' +
        letter(i) + '" name="mem-correct" value="' + i + '"' + (q.answer===i?' checked':'') + '> ' + letter(i) +
        '</label><label><span>選項 ' + letter(i) + '</span>' + text('opt'+i,opt,32) + '</label>' +
        (illustrated ? '<label><span>相片編號</span>' + num('pic'+i,q.choices[i],1) + '</label>' + button('browse'+i,'選圖',!lib.count) : '') + '</div>').join('');
      root.innerHTML = '<div class="mem-form">' +
        '<label>隊名（每行一隊，2–8 隊）<textarea data-field="teams" rows="3">' + esc(teams.join('\n')) + '</textarea></label>' +
        '<div class="mem-picker">' + button('pick','選相片') + button('auto','由相簿出題') + '<small>本機 ' + lib.count + ' 張</small></div>' +
        '<p>投影電腦須選取相同相簿和排序。相片只留本機。題庫只記錄相片編號、題目、答案及隊名。</p>' +
        '<div class="mem-picker"><select data-field="select" aria-label="編輯題目">' +
        questions.map((item,i)=>'<option value="' + i + '"' + (i===selected?' selected':'') + '>第 ' + (i+1) + ' / ' + questions.length + ' 題</option>').join('') +
        '</select>' + button('add','＋ 加題',questions.length>=12) + button('remove','移除',questions.length===1) + '</div>' +
        '<label>問題 ' + text('prompt',q.prompt,65,'呢張相係邊次活動影？') + '</label><label>English（選填）' +
        text('en',q.en,96,'When was this taken?') + '</label><div class="mem-pre"><label>主相編號（0 為文字題）' +
        num('photo',photo) + '</label><div data-field="preview"></div></div>' +
        button('mainPhoto','從相簿選主相',!lib.count) +
        '<div class="mem-coords"><label>裁剪 X %' + num('x',x,0,100) + '</label><label>裁剪 Y %' + num('y',y,0,100) +
        '</label><label>放大倍數' + num('z',z,1,4,0.1) + '</label></div>' +
        '<label>揭曉後加映（最多 4 張，用逗號分隔）' + text('extras',q.extras?.join(', ') || '',30,'例如 3, 4') + '</label>' +
        button('extraPhoto','加映相片 ＋',!lib.count) + '<h3>點選正確答案</h3>' + options + '<div class="mem-picker">' + button('plus','＋ 選項',q.options.length>=4) +
        button('minus','－ 選項',q.options.length<=2) + button('switch',illustrated?'改為文字選項':'改為圖片選項') + '</div>' +
        '<p data-field="error" role="alert"></p><button type="button" data-edit="save" class="mem-btn mem-primary">儲存全部題目</button></div>';
      preview();
    }
    function preview() {
      const photo = +$('photo').value;
      $('preview').innerHTML = photo ? image(lib, photo, ['x','y','z'].map(k=>+$(k).value)) : '';
    }
    function read() {
      teams = $('teams').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
      const q = questions[selected];
      q.prompt = $('prompt').value.trim(); q.en = $('en').value.trim();
      q.options = q.options.map((_,i)=>$('opt'+i).value.trim());
      q.answer = +root.querySelector('[name="mem-correct"]:checked').value;
      q.photo = +$('photo').value;
      q.crop = ['x','y','z'].map(k=>+$(k).value);
      q.extras = $('extras').value.split(/[,，\s]+/).filter(Boolean).map(Number);
      q.choices = q.choices?.length ? q.options.map((_,i)=>+$('pic'+i).value) : [];
      return q;
    }
    const validPhoto = n => Number.isInteger(n) && n >= 1 && n <= 99999;
    function error(message) { $('error').textContent = message; }
    function save(btn) {
      if (teams.length < 2 || teams.length > 8 || teams.some(s=>s.length>18) || new Set(teams).size !== teams.length)
        return error('請填寫 2–8 個不同的隊名，每個最多 18 字。');
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i], [x,y,z] = q.crop || [50,50,2];
        if (!q.prompt || q.options.some(o=>!o) || new Set(q.options).size !== q.options.length ||
            (q.photo && !validPhoto(q.photo)) || x<0 || y<0 || x>100 || y>100 || z<1 || z>4 ||
            q.extras?.length > 4 || q.extras?.some(n=>!validPhoto(n)) ||
            (q.choices?.length && (q.choices.some(n=>!validPhoto(n)) || new Set(q.choices).size !== q.choices.length || q.choices[q.answer]!==q.photo))) {
          selected=i; choose(); error('請填好第 ' + (i+1) + ' 題，選項不可重複，圖片題答案須對應主相。'); return;
        }
      }
      btn.disabled=true;
      Promise.resolve().then(()=>persist({teams,questions})).catch(e=>error(e.message)).finally(()=>{btn.disabled=false;});
    }
    root.onchange = e => {
      if (e.target === $('select')) { read(); selected=+e.target.value; choose(); }
    };
    root.oninput = e => { if (['photo','x','y','z'].includes(e.target.dataset.field)) preview(); };
    root.onclick = e => {
      const btn=e.target.closest('[data-edit]');
      if (!btn) return;
      const q=read();
      if (btn.dataset.edit.startsWith('browse')) {
        const i = +btn.dataset.edit.slice(6);
        return lib.browse(q.choices[i], id=>{
          q.choices[i]=id;
          if (q.answer===i) q.photo=id;
          choose();
        });
      }
      switch(btn.dataset.edit) {
        case 'mainPhoto': return lib.browse(q.photo,id=>{
          q.photo=id;
          if (q.choices.length) {
            if (q.choices.includes(id)) q.answer=q.choices.indexOf(id);
            else q.choices[q.answer]=id;
          }
          choose();
        });
        case 'extraPhoto':
          if (q.extras.length>=4) return error('最多可加映 4 張相。');
          return lib.browse(0,id=>{ if (!q.extras.includes(id)) q.extras.push(id); choose(); });
        case 'pick': return lib.pick();
        case 'auto': {
          const set=lib.questions();
          if (!set.length) return error('請先選擇至少兩張相片，或自行輸入題目。');
          if ((questions.length>1 || q.prompt) && !confirm('用相簿產生的新題目取代目前草稿？')) return;
          questions=set; selected=0; break;
        }
        case 'add': selected=questions.push(blank())-1; break;
        case 'remove': questions.splice(selected,1); selected=Math.min(selected,questions.length-1); break;
        case 'plus':
          if(q.choices.length)q.choices.push(0);
          q.options.push(''); break;
        case 'minus':
          q.options.pop(); q.choices.pop(); q.answer=Math.min(q.answer,q.options.length-1); break;
        case 'switch': q.choices=q.choices.length ? [] : q.options.map(()=>0); break;
        case 'save': return save(btn);
      }
      choose();
    };
    choose();
    const unsub=lib.onChange(()=>{read();choose();});
    return () => {unsub(); root.onclick=root.onchange=root.oninput=null;};
  }
  window.MemoryPresentation = { render, editor, winners, letter, modes, rules, esc, pad, label };
})();
