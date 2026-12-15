/* One policy for the player home, shared character/team page and host controls.
   Only individual play enters the game server. A team retains its shared identity. */
(function () {
  'use strict';
  const modes = {
    individual: { label: '個人選角', action: '角色選擇', hint: '切換主題或熱身會保留角色及遊戲進度。' },
    team: { label: '每人入隊', action: '選角入隊', hint: '玩家可掃碼選角再入隊。沒有人登記也能開局。' },
    captain: { label: '隊長代表加入', action: '隊長登記', hint: '每隊可由一位隊長掃碼加入。沒有人登記也能開局。' },
    none: { label: '略過加入', action: '', hint: '免手機直接開局。TV 不顯示 QR Code，玩家毋須選角或登記。' }
  };
  function teamMode(mode) { return mode === 'team' || mode === 'captain'; }
  function firstStep(mode, player, change) {
    if (mode === 'none') return 'notice';
    if (mode === 'captain' || (mode === 'team' && player && !change)) return 'teams';
    if (mode === 'individual' && player && !change) return 'resume';
    return 'characters';
  }
  function changed(prev, next) {
    return prev.active !== next.active || prev.joinMode !== next.joinMode ||
      (teamMode(prev.joinMode) && prev.teamEpoch !== next.teamEpoch) || prev.generation !== next.generation;
  }
  function assertCurrent(night) {
    if (changed(night, GameNight.current)) throw Object.assign(new Error('遊戲已切換'), { code: 'night_changed' });
  }
  async function choose(night, characterId, nickname) {
    assertCurrent(night);
    const body = { game: night.active, characterId, joinMode: night.joinMode };
    // Omitting the field preserves a returning player's name; '' clears it.
    if (night.joinMode === 'individual' && nickname !== undefined) body.nickname = nickname;
    if (night.joinMode === 'team') body.teamEpoch = night.teamEpoch;
    const result = await GameAPI.platform('POST', '/join', body, GameAPI.playerHeaders());
    assertCurrent(night);
    const player = { id: result.player.id, token: result.token, characterId: result.player.characterId };
    GameAPI.setPlayer(player);
    return player;
  }
  async function enter(night, game, resume) {
    assertCurrent(night);
    if (night.joinMode !== 'individual' || night.active !== game.id) throw new Error('加入方式不符');
    const player = GameAPI.getPlayer();
    if (resume) {
      const result = await GameAPI.platform('GET', '/me', null, GameAPI.playerHeaders());
      assertCurrent(night);
      player.characterId = result.player.characterId;
    }
    await GameAPI.requestNs(game.api, 'POST', '/join', { characterId: player.characterId }, GameAPI.playerHeaders());
    assertCurrent(night);
    GameAPI.setPlayer({ id: player.id, token: player.token, characterId: player.characterId });
    location.replace(GameCatalog.destination(game, 'phone'));
  }
  window.GameEntry = {
    labels: Object.fromEntries(Object.entries(modes).map(([key, info]) => [key, info.label])),
    hint: mode => modes[mode].hint, action: mode => modes[mode].action,
    teamMode, clears: (previous, mode) => teamMode(previous) && previous !== mode,
    firstStep, changed, choose, enter
  };
})();
