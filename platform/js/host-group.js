/* Group-specific tools for the general host console. Links contain only the public code. */
window.HostGroup = {
  mount: function (request) {
    'use strict';
    const $ = id => document.getElementById(id);
    const code = GameGroup.scoped ? GameGroup.code : '';
    $('loginUser').value = $('passwordUser').value = code || 'admin';
    $('shortCode').textContent = code;
    if (code) $('adminPrompt').textContent = '群組碼 ' + code + ' · 請輸入群組管理密碼';
    function update(night) {
      const name = night?.group?.name || (code ? '同樂場' : '原有群組');
      let master = false;
      try { master = !!sessionStorage.getItem('tl.system'); } catch (_) {}
      $('adminTitle').textContent = code || master ? name : '同樂場';
      document.title = name + ' · 主持人 · 同樂場';
      $('adminGroupName').textContent = name + (code ? ' · ' + code : '');
      $('hostTag').textContent = master ? '總管理員' : '總控制台';
      $('groupDirectory').textContent = master ? '返回平台管理' : '切換或建立群組';
      $('logoutLabel').textContent = master ? '登出總管理員' : '登出主持人';
      $('systemLogin').hidden = master;
      $('passwordOpen').hidden = master || !code;
      $('joinLabel').textContent = name + (code ? ' · ' + code : '') + '｜玩家掃碼加入';
    }
    GameNight.onChange(update);
    $('hostMenu').addEventListener('beforetoggle', () => update(GameNight.current));
    $('showShare').onclick = () => {
      $('joinQR').src = GameGroup.joinQR();
      $('copyStatus').textContent = '';
      $('copyUrl').hidden = true;
      $('groupShare').showModal();
    };
    $('shareClose').onclick = () => $('groupShare').close();
    $('copyLinks').onclick = async e => {
      const button = e.target.closest('[data-link]');
      if (!button) return;
      const url = GameGroup.link(GameGroup.code, button.dataset.link);
      $('copyUrl').hidden = true;
      try {
        await navigator.clipboard.writeText(url);
        $('copyStatus').textContent = '已' + button.textContent.trim();
      } catch (_) {
        $('copyStatus').textContent = '請按住網址複製。';
        $('copyUrl').hidden = false;
        $('copyUrl').value = url;
        $('copyUrl').select();
      }
    };
    const dialog = $('passwordDialog');
    $('passwordOpen').onclick = () => {
      $('hostMenu').close();
      $('passwordHint').textContent = '修改後，其他主持人需要用新密碼重新登入。';
      dialog.showModal();
    };
    $('passwordClose').onclick = () => dialog.close();
    dialog.onclose = () => $('changePassword').reset();
    $('changePassword').onsubmit = async e => {
      e.preventDefault();
      const password = $('newPassword').value;
      const error = GameGroup.passwordError(password);
      if (error) { $('passwordHint').textContent = error; return; }
      if (password !== $('repeatPassword').value) {
        $('passwordHint').textContent = '兩次輸入的新密碼不一致。';
        return;
      }
      const session = GameGroup.adminToken();
      $('savePassword').disabled = true;
      try {
        const result = await request('POST', 'password', { currentPassword: $('currentPassword').value, password });
        if (session !== GameGroup.adminToken()) return;
        GameGroup.setAdminToken(result.token);
        dialog.close();
        $('systemMsg').textContent = '群組密碼已更新。';
      } catch (err) {
        $('passwordHint').textContent = err.message;
      } finally { $('savePassword').disabled = false; }
    };
    return update;
  }
};
