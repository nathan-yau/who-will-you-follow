/* Shared controls and host copy. A mode is a ruleset within the active
   bubble-battle@v2 lobby, so a change does not create new player sessions. */
window.GNPartyCatalog = Object.freeze({
  classic: { title: '自由混戰', a: '衝過去', b: '避開啊', landscape: false,
    hint: '右掣衝向附近對手，左掣側身避開。' },
  crown: { title: '皇冠爭奪戰', a: '衝撞', b: '閃避', landscape: false,
    hint: '衝撞兩次破盾，貼近掉落的皇冠搶回。持冠每 3 秒得分。' },
  soccer: { title: '泡泡足球', a: '射門', b: '傳球', landscape: true,
    hint: '橫放手機，靠近足球帶球。推搖桿瞄準，無球時撳射門追波。' },
  paint: { title: '顏色爭霸戰', a: '噴漆', b: '翻滾', landscape: false,
    hint: '移動塗地，向前噴漆搶地。每 8 秒佔地最多的隊伍得分。' },
  tiles: { title: '地板大崩塌', a: '跳躍', b: '衝刺', landscape: false,
    hint: '離開龜裂地板，跳過洞口。最後留低嗰位得 1 分！' },
  giant: { title: '巨型泡泡王', a: '衝撞', b: '技能', landscape: false,
    hint: '合力衝撞巨王，撳技能開盾。做巨王時可發出震波。' },
  infection: { title: '感染大作戰', a: '衝刺', b: '技能', landscape: false,
    hint: '避開感染者，撳技能開盾。感染後可到綠色站解毒。' },
  adventure: { title: '動物大冒險', a: '跳躍', b: '推人', c: '抱起', landscape: true,
    hint: '橫放手機，用搖桿移動。跳過障礙、抱起隊友，一齊闖關打大王！' }
});
