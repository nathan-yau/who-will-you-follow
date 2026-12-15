/* Only a link with an explicit group mounts this player surface. */
(function () {
  'use strict';
  if (document.documentElement.dataset.gnRole !== 'hub') return;
  const btn = document.querySelector('.intro .btn');
  const welcome = document.querySelector('.intro .welcome');
  const notice = document.getElementById('hubNoPhone');
  const heading = document.querySelector('.title-block');
  GameNight.onChange(function render(n, prev) {
    if (prev && prev.active === n.active && prev.joinMode === n.joinMode) return;
    const label = GameEntry.action(n.joinMode);
    btn.hidden = welcome.hidden = !label;
    btn.querySelector('.btn__label').textContent = label;
    notice.hidden = !!label;
    notice.textContent = '請看 TV，毋須使用手機';
    GameNight.manifest(n.active).then(function (game) {
      if (GameNight.current.active !== n.active) return;
      if (game.phoneNotice) notice.textContent = game.phoneNotice;
      document.title = '同樂場 · ' + game.name;
      return GameCatalog.title(game, heading);
    }).catch(function () {
      setTimeout(function () {
        if (GameNight.current.active === n.active) render(GameNight.current);
      }, 4000);
    });
  });
})();
