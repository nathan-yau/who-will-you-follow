/* Each team member uses the same platform character across games.
   Only a captain has a separate team credential and an optional name. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById('team' + id); };

  function mount(night, manifest, player) {
    var captain = night.joinMode === 'captain';
    var key = GameGroup.key('gn.team.' + night.active);
    var epoch = night.teamEpoch;
    var identity = captain ? null : player, member = null, teams = [], editing = false;
    var busy = false, pending = 0, offline = false;
    var name = $('Name'), list = $('List'), form = $('Form'), submit = $('Join');

    document.documentElement.classList.add('team-login');
    $('Page').hidden = false;
    $('Captain').hidden = !captain;
    const play = $('Play');
    if (manifest.teamPhone === true) {
      play.hidden = false;
      play.addEventListener('click', function () {
        if (member && !busy) location.assign(GameCatalog.destination(manifest, 'phone'));
      });
    }
    $('Mode').textContent = captain ? '隊長代表' : '每人入隊';
    $('Edit').textContent = captain ? '轉隊或改名' : '轉換隊伍';
    document.title = '隊伍登記 · ' + manifest.name;

    if (captain) {
      try {
        var saved = JSON.parse(localStorage.getItem(key));
        if (saved && (!GameGroup.scoped || saved.generation === night.generation) && saved.epoch === epoch && saved.id && saved.token) identity = saved;
      } catch (e) {}
    }

    function rememberCaptain(data) {
      if (!captain) return;
      identity = data ? { generation: night.generation, epoch: epoch, id: data.member.id, token: data.token } : null;
      try {
        if (identity) localStorage.setItem(key, JSON.stringify(identity));
        else localStorage.removeItem(key);
      } catch (e) {} // still joined until the page is closed
    }
    function request(method, path, body) {
      var h = identity ? { 'X-Player-Id': identity.id, 'X-Player-Token': identity.token } : {};
      return WWYF.platform(method, path, body, h);
    }
    // Returning players can bypass the picker and go straight to their team.
    if (!captain) WWYF.onRoster(function (data) {
      var c = data.characters.find(function (row) { return row.id === player.characterId; });
      if (c && !$('Character').hidden) showCharacter(c);
    });
    function showCharacter(c) {
      var src = WWYF.charImg(c.id, 'stale1', c);
      if ($('Avatar').getAttribute('src') !== src) $('Avatar').src = src;
      $('CharacterName').textContent = c.name;
      $('Character').hidden = false;
    }
    $('Change').addEventListener('click', function () {
      var url = new URL(location.href);
      url.searchParams.set('change', member ? 'team' : '1');
      location.replace(url);
    });
    function message(text) { $('Status').textContent = text; }
    function canJoin() {
      var pick = list.querySelector('input:checked');
      submit.disabled = busy || !pick || pick.disabled || (!captain && $('Character').hidden);
    }
    // Keep each radio in place during polls so keyboard focus and the draft survive.
    function choices() {
      var available = false;
      teams.forEach(function (t, i) {
        var label = list.children[i];
        if (!label) {
          label = document.createElement('label');
          label.className = 'team-option';
          label.innerHTML = '<input type="radio" name="teamIndex" required />' +
            '<span class="team-choice"><span class="team-flag" aria-hidden="true"><span></span></span>' +
            '<span><span class="team-label"></span><small></small></span></span>';
          list.appendChild(label);
        }
        var radio = label.querySelector('input');
        var mine = member && member.teamIndex === t.index;
        var taken = captain && t.count > 0 && !mine;
        if (!taken) available = true;
        radio.value = String(t.index);
        radio.disabled = taken;
        if (taken) radio.checked = false;
        label.querySelector('.team-flag span').textContent = String(t.index + 1);
        label.querySelector('.team-label').textContent = t.name;
        label.querySelector('small').textContent = mine ? '目前隊伍' :
          captain ? (taken ? '已有隊長' : '等候隊長') : t.count + ' 人已加入';
      });
      while (list.children.length > teams.length) list.lastElementChild.remove();
      return available;
    }
    function render() {
      var current = member && teams.find(function (t) { return t.index === member.teamIndex; });
      var joined = !!current && !editing;
      var available = choices();
      form.hidden = joined;
      $('Lobby').hidden = !joined;
      $('Cancel').hidden = !editing;
      if (!captain) $('Mode').textContent = joined || editing ? '每人入隊' : '第 2 步 / 共 2 步';
      $('Title').textContent = joined ? '已加入隊伍' : editing && captain ? '更改登記' : '選擇隊伍';
      if (joined) {
        $('Hint').textContent = manifest.teamPhone ? '請看 TV 題目，按「前往作答」用手機回答。' : '請留意 TV，等候主持人開始遊戲。';
        $('Flag').textContent = String(current.index + 1);
        $('Joined').textContent = current.name;
        $('Self').textContent = captain ? '隊長代表 · ' + member.name : '全隊 ' + current.count + ' 人';
      } else {
        $('Hint').textContent = !available ? '目前沒有空位，請聯絡主持人。' :
          captain ? '每隊只需一部手機，由隊長代表加入。' : '選擇所屬隊伍，以角色名稱加入。';
      }
      play.disabled = busy || !joined;
      name.disabled = busy || !captain;
      $('Choices').disabled = $('Change').disabled = $('Cancel').disabled = $('Edit').disabled = $('Leave').disabled = busy;
      submit.textContent = busy ? '儲存中…' : editing ? '儲存更改' : captain ? '代表隊伍加入' : '加入隊伍';
      canJoin();
    }

    function removed() {
      rememberCaptain(null); member = null; editing = false;
      form.reset();
      message('登記已取消，請重新選擇隊伍。');
    }
    async function refresh() {
      if (document.hidden || pending || busy) return;
      var read = request('GET', '/teams');
      pending = read;
      try {
        var data = await read;
        if (pending !== read) return;
        if (data.teamEpoch !== epoch || data.mode !== night.joinMode) return location.reload();
        if (!captain) {
          if (!data.character) {
            WWYF.forgetPlayer();
            return location.reload();
          }
          showCharacter(data.character);
        }
        if ((captain ? identity : member) && !data.me) removed();
        else if (!teams.length || offline) message('');
        offline = false;
        teams = data.teams;
        member = data.me;
        render();
      } catch (e) {
        if (pending !== read) return;
        if (e.code === 'stale_team') return location.reload();
        offline = true;
        message('暫時未能更新隊伍，正在重試…');
      } finally {
        if (pending === read) pending = null;
      }
    }
    async function save(leave) {
      if (busy) return;
      var pick = list.querySelector('input:checked');
      if (!leave && (submit.disabled || !pick)) return;
      pending = null; // ignore any older roster response arriving after this write
      busy = true; render(); message('');
      try {
        if (leave) {
          await request('POST', '/team/leave', { teamEpoch: epoch });
          rememberCaptain(null); member = null; form.reset();
        } else {
          var body = { teamEpoch: epoch, teamIndex: Number(pick.value) };
          if (captain) body.name = name.value.trim();
          var data = await request('POST', '/team/join', body);
          rememberCaptain(data); member = data.member;
        }
        editing = false;
        window.scrollTo(0, 0);
      } catch (e) {
        if (e.code === 'stale_team') return location.reload();
        if (e.code === 'not_joined') removed();
        else message(e.code === 'taken' ? '這隊已有隊長，請選擇其他隊伍。' :
          e.code === 'full' ? '登記人數已滿，請聯絡主持人。' :
          e.code === 'bad_team' ? '隊伍已變更，請重新選擇。' :
          e.code === 'bad_name' ? '請輸入有效的名字。' : '未能儲存登記，請再試一次。');
      } finally {
        busy = false; render(); refresh();
      }
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); save(false); });
    form.addEventListener('input', canJoin);
    $('Edit').addEventListener('click', function () {
      editing = true;
      if (captain) name.value = member.name;
      form.elements.teamIndex.value = String(member.teamIndex);
      render();
      (captain ? name : list.querySelector('input:checked')).focus();
    });
    $('Cancel').addEventListener('click', function () { editing = false; message(''); render(); });
    $('Leave').addEventListener('click', function () {
      if (window.confirm('確定要退出目前的隊伍嗎？')) save(true);
    });
    window.addEventListener('storage', function (e) { if (e.key === (captain ? key : GameGroup.key('wwyf.player'))) location.reload(); });
    document.addEventListener('visibilitychange', refresh);
    setInterval(refresh, 5000);
    $('Title').focus({ preventScroll: true });
    refresh();
  }
  window.GameTeams = { mount: mount };
})();
