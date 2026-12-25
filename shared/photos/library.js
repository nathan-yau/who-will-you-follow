/* Local photos are never sent to a server. The projector can optionally retain
   its own files in this browser, separated by group. All IDs are 1-based. */
(function () {
  'use strict';
  const scope = window.GameGroup?.scoped ? GameGroup.code : 'local';
  const key = 'tl.photo-library.v1.' + scope;
  const urls = new Map(), listeners = new Set();
  let rows = [], persistent = false, album = '', rev = 0, dbRequest, dialog;
  const channel = typeof BroadcastChannel !== 'undefined' && location.protocol !== 'file:' ?
    new BroadcastChannel(key) : null;
  const collator = new Intl.Collator('en', {numeric:true, sensitivity:'variant'});
  function describe(file) {
    const parts = (file.webkitRelativePath || file.name).split('/');
    const folder = parts.length > 2 ? parts.at(-2) : '';
    const pattern = /(?:^|[^\d])(20\d\d)[-_. ]?(0[1-9]|1[0-2])(?:[-_. ]?(0[1-9]|[12]\d|3[01]))?(?!\d)/;
    const match = pattern.exec(folder) || pattern.exec(file.name);
    const event = folder.replace(pattern, ' ').replace(/^[ ._-]+|[ ._-]+$/g, '').slice(0, 48);
    return {event, name:file.name, date: match ? match.slice(1).filter(Boolean).join(' · ') : '', file};
  }
  function get(id) { return rows[id-1] || null; }
  function url(id) {
    const row = get(id);
    if (!row) return '';
    if (!urls.has(id)) urls.set(id, URL.createObjectURL(row.file));
    return urls.get(id);
  }
  function apply(record) {
    for (const src of urls.values()) URL.revokeObjectURL(src);
    urls.clear();
    rows = record?.rows || [];
    album = record?.id || '';
    persistent = !!record?.persistent;
    for (const fn of listeners) {
      try { fn(); } catch (err) { console.error(err); }
    }
  }
  function openStore() {
    if (!dbRequest) dbRequest = new Promise((resolve,reject) => {
      const req = indexedDB.open('tl-local-photos',1);
      req.onupgradeneeded = () => req.result.createObjectStore('albums');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbRequest;
  }
  async function store(action, record) {
    const db = await openStore();
    return new Promise((resolve,reject) => {
      const tx = db.transaction('albums', action === 'get' ? 'readonly' : 'readwrite');
      const table = tx.objectStore('albums');
      const req = action === 'put' ? table.put(record,key) : table[action](key);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error || req.error);
    });
  }
  async function restore() {
    const generation = ++rev;
    try {
      const saved = await store('get');
      if (generation === rev && (saved || persistent)) apply(saved);
    } catch (_) { /* Private browsers can still play an in-memory album. */ }
  }
  if (channel) channel.onmessage = restore;
  async function replace(files, remember) {
    const valid = [...files].filter(file => !file.name.startsWith('.') &&
      /\.(?:jpe?g|jfif|png|webp|gif|avif|heif|heic|bmp)$/i.test(file.name));
    if (files.length && !valid.length) throw Error('找不到可用的相片，請選擇 JPG、PNG 或 WebP。');
    valid.sort((a,b) => collator.compare(a.webkitRelativePath || a.name,b.webkitRelativePath || b.name)
      || a.size-b.size || a.lastModified-b.lastModified);
    const data = valid.map((f,i) => ({id:i+1,...describe(f)}));
    // Keep saved questions paired with the same ordered files after a reload.
    // Only the local identifier is retained when the pictures are not saved.
    const metadata = valid.map(f => [f.webkitRelativePath || f.name, f.size, f.lastModified]);
    let id = '';
    if (valid.length && window.crypto?.subtle) {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(metadata)));
      id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
    } else if (valid.length) id = Date.now().toString(36);
    const record = {rows:data,id,persistent:!!(remember && data.length)};
    ++rev;
    if (record.persistent || persistent) {
      try { await store(record.persistent?'put':'delete',record); }
      catch (_) { throw Error('無法更新本機儲存。請檢查剩餘空間，或取消「記住相簿」再試。'); }
      channel?.postMessage('changed');
    }
    apply(record);
  }
  function shuffle(list) {
    for (let i=list.length-1;i>0;i--) {
      const next=Math.floor(Math.random()*(i+1));
      [list[i],list[next]]=[list[next],list[i]];
    }
    return list;
  }
  // No private event name, date, filename or bytes are included in a quiz.
  function questions() {
    if (rows.length<2) return [];
    const pool=rows.map(row=>row.id);
    return shuffle([...pool]).slice(0,8).map((id,i)=>{
      const others=shuffle(pool.filter(n=>n!==id));
      const choices=shuffle([id,...others.slice(0,3)]);
      const row=get(id);
      return {
        prompt:'呢個細節喺邊張相入面？',en:'Which photo does this detail come from?',
        photo:id,choices,answer:choices.indexOf(id),
        options:choices.map((_,j)=>'相片 '+ 'ABCD'[j]+' · Photo '+'ABCD'[j]),
        crop:[[50,50,2.5],[36,43,2.8],[62,53,3.1],[46,64,2.7]][i%4].slice(),
        extras:row.event?others.filter(n=>get(n).event===row.event && !choices.includes(n)).slice(0,2):[]
      };
    });
  }
  function pick() {
    if (!dialog) {
      dialog=document.createElement('dialog');
      dialog.className='tl-library';
      dialog.setAttribute('aria-labelledby','tlAlbumTitle');
      dialog.innerHTML='<form method="dialog"><button aria-label="關閉" class="tl-close">×</button></form>'+
        '<div class="tl-kicker">LOCAL PHOTO LIBRARY</div><h2 id="tlAlbumTitle">本機相簿</h2>'+
        '<p>只在這部裝置讀取，原相及檔名不會上載。按資料夾及檔名排序，子資料夾名稱可用作活動標題。</p>'+
        '<div class="tl-picks"><button data-pick>選擇多張相片</button><button data-folder>選取資料夾</button></div>'+
        '<input type="file" accept="image/*" multiple hidden><input type="file" webkitdirectory multiple hidden>'+
        '<label><input type="checkbox"> 在這部裝置記住相簿</label>'+
        '<p class="tl-note">選用後，同一瀏覽器的本組投影和主持人頁可共用相片。公用電腦用完請清除。</p>'+
        '<p role="status"></p><div class="tl-album-footer"><span></span><button data-clear>清除本機相簿</button></div>';
      document.body.appendChild(dialog);
      const [photos,folder,remember]=dialog.querySelectorAll('input');
      const pickFiles=dialog.querySelector('[data-pick]'), pickDir=dialog.querySelector('[data-folder]');
      const clear=dialog.querySelector('[data-clear]'), status=dialog.querySelector('[role=status]');
      pickFiles.onclick=()=>photos.click();
      pickDir.onclick=()=>folder.click();
      pickDir.hidden=!('webkitdirectory' in folder);
      let busy=false;
      dialog.oncancel=e=>{if(busy)e.preventDefault();};
      async function load(files) {
        if (busy) return;
        if (rows.length&&!confirm(files.length?'要替換本機相簿嗎？如已有回憶題目，請重新核對相片編號。':'要清除這部裝置上的相簿記錄嗎？原相會保留。')) return;
        busy=true;
        dialog.querySelectorAll('button,input').forEach(b=>b.disabled=true);
        status.textContent='正在整理相片…';
        try { await replace(files,remember.checked); dialog.close(); }
        catch(e) { status.textContent=e.message; }
        finally {
          busy=false;dialog.querySelectorAll('button,input').forEach(b=>b.disabled=false);
        }
      }
      clear.onclick=()=>load([]);
      for(const input of [photos,folder]) input.onchange=()=>{
        const list=[...input.files]; input.value=''; if(list.length)load(list);
      };
    }
    dialog.querySelector('[role=status]').textContent='';
    dialog.querySelector('[type=checkbox]').checked=persistent;
    dialog.querySelector('.tl-album-footer span').textContent=rows.length ? rows.length+' 張相片'+(persistent?' · 已記住':' · 暫存中'):'還沒有相片';
    dialog.querySelector('[data-clear]').hidden=!rows.length;
    if (!dialog.open) dialog.showModal();
  }
  // Use a small page of thumbnails so large albums do not decode at once.
  function browse(selected, onSelect) {
    if (!rows.length) return pick();
    const panel = document.createElement('dialog');
    panel.className = 'tl-library tl-browse';
    panel.setAttribute('aria-label', '從本機相簿選相');
    panel.innerHTML = '<form method="dialog"><button class="tl-close" aria-label="關閉">×</button></form>'+
      '<h2>挑選相片</h2><div class="tl-grid"></div>'+
      '<footer><button data-prev>上一頁</button><output></output><button data-next>下一頁</button></footer>';
    const size = 12;
    let page = get(selected) ? Math.floor((selected-1)/size) : 0;
    const pages = Math.ceil(rows.length/size);
    const grid = panel.querySelector('.tl-grid');
    const previous = panel.querySelector('[data-prev]'), next = panel.querySelector('[data-next]');
    function draw() {
      grid.replaceChildren();
      for (const row of rows.slice(page*size,(page+1)*size)) {
        const button = document.createElement('button');
        const img = new Image();
        img.alt = '';
        img.src = url(row.id);
        button.setAttribute('aria-pressed', String(selected === row.id));
        button.title = row.name;
        button.append(img,String(row.id));
        button.onclick = () => { panel.close(); onSelect(row.id); };
        grid.appendChild(button);
      }
      previous.disabled = !page;
      next.disabled = page === pages-1;
      panel.querySelector('output').textContent = (page+1)+' / '+pages;
      panel.scrollTop = 0;
    }
    previous.onclick = () => { page--; draw(); };
    next.onclick = () => { page++; draw(); };
    const cancel = () => panel.close();
    listeners.add(cancel);
    panel.onclose = () => { listeners.delete(cancel); panel.remove(); };
    document.body.appendChild(panel);
    draw();
    panel.showModal();
  }
  window.PhotoLibrary={
    ready:restore(),get,url,pick,browse,questions,
    get count(){return rows.length;},get album(){return album;},
    onChange(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
  };
})();
