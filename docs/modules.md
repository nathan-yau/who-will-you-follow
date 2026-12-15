# 同樂場的模組架構與新增遊戲

同一套遊戲程式、主題和角色圖示供所有群組共用。每個群組有一款當前遊戲，毋須另開房間。
同一群組切換遊戲時會保留各款遊戲的進度。主持人開始新活動時才清除本次活動資料。
群組權限、舊版網址與資料保留方式另見[群組說明](groups.md)。

## 主持人套用遊戲後

1. `platform/js/host-settings.js` 從 `GameCatalog.games()` 取得遊戲清單和各款支援的選項。
2. 套用時向 `POST platform/admin/night` 傳送 `game`、`theme`、`joinMode`、`warmup` 和 `expectedRevision`。版本過期會收到 409，應先重新載入設定。
3. `netlify/lib/core.mjs` 的 `resolveNight()` 整理群組設定。`modes` 和 `warmups` 按遊戲儲存，`joinMode` 和 `warmup` 對應當前遊戲，`theme` 套用整個群組。
4. 遊戲 API 透過 `X-Night` 和 `X-Night-Revision` 通知前端。`platform/js/night.js` 讀取 `platform/night`，透過 `GameNight.onChange` 通知各個畫面。
5. 換遊戲時，TV 前往新遊戲，手機回到共用入口檢查身份。主持人仍可開啟其他遊戲的控制台預先設定。

## 新增遊戲的目錄與宣告

個人玩法可參考 [undercover](../games/undercover/manifest.json)，隊伍或免手機玩法可參考 [big-tv](../games/big-tv/manifest.json)。
建立 `games/<id>/manifest.json`，並在同一目錄放入標題、各畫面及 `server/api.mjs`。
以下範例假設已實作三個頁面、`title.html` 和後端。

```json
{
  "id": "quick-quiz", "api": "quick-quiz", "store": "game-quick-quiz",
  "name": "快問快答", "shortName": "快問快答", "description": "用手機搶答",
  "players": { "min": 2, "max": 20, "best": "4–10" }, "durationMin": 10,
  "order": 40, "icon": "game", "joinModes": ["individual"],
  "waitingScreen": "bubble-battle@v2",
  "entry": { "phone": "phone/", "tv": "tv/", "admin": "admin/" },
  "title": "title.html"
}
```

- `id` 與資料夾同名。`id`、`api`、`store` 各自必須唯一。已上線的 `store` 對應現有資料，改名時須安排遷移。
- `joinModes` 第一項是預設值。免手機遊戲也需要 `entry.phone`，可用 `../../characters/` 顯示共用提示。
- 全站只選一款遊戲設 `default: true`。`kind: "app"` 的獨立工具使用 `entry.app`，例如隨機抽相，無須加入遊戲生命週期。

## 前端接線與加入方式

在每個畫面的 `<html>` 設定 `data-gn-game` 和 `data-gn-role`。參考 [手機頁](../games/undercover/phone/index.html) 的載入順序。

- 先載入 `platform/js/group.js`，再載入 `shared/themes/theme.js` 和帶有 `id="gn-surfaces"` 的 `shared/themes/surfaces.css`。
- 接著載入 `platform/js/api.js`、`avatars.js`、`catalog.js`、`night.js`。`api.js` 的 `data-api` 填入 `api`，手機及 TV 的 `night.js` 帶上 `data-game="<id>"` 和 `data-role="phone"` 或 `"tv"`。
- 透過 `GameCatalog.destination(game, role)` 和 `GameGroup.url(path)` 保留群組代碼。請求用 `GameAPI.request`、`GameAPI.admin` 或 `GameAPI.platform`，玩家私有操作另傳 `GameAPI.playerHeaders()`。
- `HostUI.bindLogin` 處理群組登入，`HostUI.mount` 提供控制台的分頁導覽。每款遊戲自行實作控制項、狀態更新、開局、結算和重新開始。
- 主題包列在 `shared/themes/registry.json`，`iconStyle` 指定預設圖庫。圖片可用 `data-gn-asset` 或 `GameTheme.asset(key)`，動態畫面可監聽 `GameTheme.onChange`。角色圖示用 `avatars.js` 提供的 `GameAPI.charImg`，讓群組的獨立圖示設定生效。

`characters/` 使用 `platform/js/entry.js`、`picker.js` 和 `team.js` 處理以下流程。

| 加入方式 | 玩家流程 | 遊戲需提供 |
| --- | --- | --- |
| `individual` | 共用選角或恢復身份，再進入遊戲 | `POST join` 及個人手機畫面 |
| `team` | 先選角，再用角色名稱加入隊伍 | 隊名及隊伍玩法 |
| `captain` | 由隊長代表登記 | 隊名及隊伍玩法 |
| `none` | 略過登記，直接看 TV | 可直接開局的 TV 和主持人控制台 |

## 後端介面及資料生命週期

`netlify/functions/api.mjs` 解析 `/api/groups/<code>/<api>/…`，綁定群組與活動版本。
`netlify/lib/lifecycle.mjs` 依登錄表分派請求，並在載入時檢查各模組的必要匯出。
`games/<id>/server/api.mjs` 需要實作以下介面。

- 所有遊戲匯出 `handle(req, path, context)` 和 `clearNight()`。控制台開新活動時會切換該群組的活動版本，並清理上一個版本的活動資料，保留群組設定。
- 可用 `netlify/lib/game-handler.mjs` 的 `createGameHandler({ id, routes, store, getMeta })` 建立 `handle`。路由以 `'GET admin/state'` 等字串為鍵，函式接收 `(req, s, context)`，回傳可序列化的資料。
- 共用層會驗證主持人身份並拒絕已切換遊戲的玩家寫入。各遊戲要驗證玩家身份、各階段可做的動作和輸入內容，分開回傳 TV 公開資料、個人資訊及主持人資料。
- 個人遊戲用 `enterIndividual(req, s, id, initial)` 處理 `POST join`，匯出 `refreshParticipant(player)` 和 `removeParticipant(id)`，讓平台同步改名、換角及移除玩家。
- 隊伍遊戲匯出 `teamNames()`，按隊伍順序回傳名稱陣列。`POST admin/config` 成功後，平台會移除已刪除隊伍的登記。
- 用 `gameStore(id, ['config', 'archive/'])` 建立 `store` 函式，每次請求才呼叫 `store()`。尾端有 `/` 表示整個前綴，其餘為單一鍵。需跨活動保留的題庫、設定、連線偏好等要明列。
- 新群組開始新活動會遞增 `generation`，並清理舊版活動資料。`scope.mjs` 會按已登錄的 `store` 處理隔離和清理。快取也須區分群組與活動版本。

## 接入暖場小遊戲

`waitingScreen` 可填 `null`，或在支援個人加入時指定 `bubble-battle@v2`。主持人可按遊戲切換該暖場與 `none`。
關閉暖場保留玩家、遊戲進度及連線偏好，TV 顯示已加入角色。手機和 TV 仍須更新大廳狀態。

1. 後端用 `gameWarmup({ game: id, getMeta, inLobby })`，將 `warmup.routes` 加入路由。實作 `getMeta(s)` 和 `inLobby(meta)`，並依現有遊戲格式提供 `meta` 和 `players/<id>`。
2. 手機狀態用 `warmup.phone(s, meta)`，TV 用 `warmup.snapshot(s)` 組合公開玩家、動作和 `battle`，主持人用 `warmup.admin(s, meta)`。設定 `realtime` 為持久鍵可保留連線偏好。
3. 參考 [手機控制器](../games/undercover/js/phone.js) 和 [TV 控制器](../games/undercover/js/tv.js)，接入 `GNWarmup.phone` 與包含 `GNWarmup.tv` 的 `GNWaiting`。在大廳呼叫 `update(state, sent)`，其中 `sent` 是請求開始時間。離開時手機可呼叫 `stop()`，TV 用 `show(false)`。
4. 沿用 `netlify/lib/warmup.mjs`、`platform/js/rt.js`、`warmup-lan.js` 及 `shared/components/waiting/` 的 WebRTC 區域網絡直連、Ably、輪詢備援及診斷。實際泡泡玩法在 `shared/components/bubble-battle/`。手機載入 `pad.js` 和 `phone.js`，TV 在 `warmup-tv.js` 前載入 `engine.js`、`stage.js` 和 `host.js`，並引入對應的樣式。進入玩法說明時用 `warmup.leave(s, meta)` 結束頒獎，保留分數。
5. 新增另一款暖場時，在 `shared/components/<名稱>/manifest.json` 宣告版本和兩端入口，載入腳本後以 `GNWarmup.register(id, { phone, tv })` 註冊控制器。清單只提供名稱和入口檢查，控制器、輸入協議及對應後端仍需實作。

## 產生清單及驗收

1. 執行 `npm run build`。`tools/register-games.mjs` 掃描遊戲與暖場宣告，產生 `games/registry.json` 和 `netlify/lib/game-modules.mjs`。將產生的檔案連同來源提交。
2. 執行 `npm run games:check` 檢查宣告、必要入口及產生檔案是否同步。此步驟不會執行遊戲程式。
3. 執行 `npm test` 和 `npm run test:blobs`，並補充新遊戲的規則與權限測試。可參考 [生命週期測試](../tests/lifecycle.test.mjs)。
4. 用兩個群組分別測試選遊戲、加入、切主題、暖場開關和重新開局。確認一組開始新活動時，另一組的玩家與進度保持不變。
