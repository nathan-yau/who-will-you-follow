# 同樂場

同一套「同樂場」支援多個群組同時遊玩。每組有固定的玩家、TV 及主持人連結，毋須建立房間。全部群組共用遊戲、主題及角色素材，各組自行保存角色、題庫、主題選擇和進度。詳見[多群組架構與操作](docs/groups.md)。

- 在平台首頁 `/` 按「選擇現有群組」，搜尋群組名稱或群組碼，點選即可加入。所有啟用群組的名稱及群組碼會公開顯示。亦可輸入 8 位群組碼、貼上本站邀請連結，或選擇最近使用的群組。最近紀錄只存於這部裝置，最多 6 組，可逐項移除或全部清除。
- 任何人可從首頁「建立群組」或 `/system/#create` 建立群組及設定 4 位數字 PIN 或 8 至 64 字密碼。
- 假設群組碼為 `ab12cd34`，玩家使用 `/?g=ab12cd34`，TV 使用 `/tv/?g=ab12cd34`，主持人使用 `/admin/?g=ab12cd34`。總覽可再次取得連結和 QR Code。邀請連結或 QR Code 會略過平台首頁。下文的控制台及遊戲網址須附上 `?g=群組碼`，獨立抽相和相片輪播工具除外。舊玩家連結會返回首頁，舊主持人及 TV 連結會前往 `/system/` 選擇群組。
- 平台總管理員從 `/system/#login` 登入，可進入所有群組的控制台，亦可為新群組改名、重設主持人密碼、停用或重新啟用。
- 在 Netlify Functions 設定 `SESSION_SECRET` 及獨立的 `SYSTEM_ADMIN_PASSWORD`。未設定後者時，總管理員登入維持關閉。

在群組控制台的「遊戲設定」選擇主遊戲、活動主題、玩家加入方式及支援的熱身小遊戲，按「套用設定」一次發佈。玩家首頁只顯示目前遊戲及加入方式，亦可由 `/characters/?g=群組碼` 進入。登入總控制台後可從「主持人工具」開啟 TV 畫面、隨機抽相及相片輪播。獨立投影裝置可開啟 `/tv/?g=群組碼` 或 `/games/photo-pick/`。各遊戲控制台沿用同一個主持人登入，切換主遊戲時不會強制跳走。

## 聖誕聚會

[Christmas Together 操作指南](docs/christmas-party.md)涵蓋晚餐自動輪播、大多數決、回憶大考驗及聖誕禮物抽獎。抽獎可用群組主持人控制 TV，或用 `/games/photo-slides/?show=gifts` 在本機獨立操作。無網絡時直接開啟 `games/photo-slides/index.html`，或用 `node tools/package-christmas.mjs ../Christmas-Together-Offline` 複製到新的獨立資料夾。群組模式的相片仍在投影電腦，手機從 TV 看圖作答。

- **水彩聖誕** 在離線包雙擊 `Watercolor Christmas.html`，選單、遊戲和輪播即採用水彩聖誕，或用 `Preview - Watercolor Christmas.html` 預覽十款版面。「播放設定」可分別選擇遊戲主題和輪播風格。選單採用水彩聖誕時，按「主題配樂」可播放《雪夜的明信片》。
- **放映連結** 在 `/games/photo-slides/?show=preview` 加上 `&style=christmas`、`&style=cute-christmas`、`&style=aurora` 或 `&style=watercolor` 可試看四款輪播風格。直接播放已在本機記住的相簿可用 `?show=photos`。

## 主持人導覽

手機用底部導覽，寬度達 900 像素時改用左側導覽。主持人切換分頁時保留輸入和遊戲進度。總控制台的「總覽」可直接進入目前遊戲、開啟 TV 和隨機抽相。右上角「⋯」可切換或建立群組、登出、修改本組密碼或選擇「開始新活動」。

| 控制台 | 分頁 | 主持時的常用操作 |
|---|---|---|
| 同樂場 | 總覽、遊戲設定、玩家、角色 | 遊戲設定可以預覽或還原，按「套用設定」才生效。「玩家」分開個人選角和隊伍登記。角色列表支援搜尋和分頁。 |
| 你會跟隨誰？ | 現場、玩家、內容、票況 | 「現場」按進度顯示開場、身份、回合、問答或結局，也可以手動切換。「玩家」可分配身份，「內容」可逐題編輯。 |
| 誰是臥底 | 現場、玩家、詞語 | 「現場」集中發牌、投票和 TV 說明。玩家身份預設隱藏。 |
| 大電視 | 現場、隊伍、派題、題庫、設定 | 「現場」控制時間、答題和比分。派題和題庫各自管理。 |
| 大多數決 | 現場、題庫 | 免手機走位淘汰賽。2 題熱身、14 題正式賽、3 題後備題。平手雙方晉級，留到最後並列冠軍。 |
| 小組回憶大考驗 | 現場、題庫及隊伍 | 免手機舉牌、隊長代表或每人一手機。支援本機相片、揭曉和隊伍計分。 |

所有控制台共用 `platform/js/host.js` 和 `platform/css/host.css`。新增頁面時以 `HostUI.mount` 登記分頁，`data-host-page` 指定內容，`data-host-go` 可加在捷徑按鈕上。網址的分頁標記只控制本機顯示。

## 遊戲及加入方式

| 主遊戲 | 玩家加入方式 | 手機 | TV 與主持人 |
|---|---|---|---|
| 你會跟隨誰？ | 個人選角 | 選角後進入 lobby、identity、round、vote | `games/who-will-you-follow/{tv,admin}/` |
| 在座各位都係_ _（誰是臥底） | 個人選角 | 選角後進入 `games/undercover/phone/` | `games/undercover/{tv,admin}/` |
| 大電視 | 毋須手機（預設）、每人入隊、隊長代表加入 | 每人先選角色再選隊，隊長直接選隊 | `games/big-tv/{tv,admin}/` |

- **換主題** 預設草原，亦可選擇海邊假期、復古像素（Retro Pixel Art）、聖誕同樂（Christmas）、可愛聖誕（Cute Christmas）、極光聖誕（Aurora）或水彩聖誕（Watercolor Christmas）。活動主題選單旁會預覽新場景，按「套用設定」後才會生效。首頁、登入、手機、TV、總控制台及各遊戲控制台一起更新。已登入玩家、進度和分數全部保留。
- **換遊戲** 手機及 TV 會跟隨切換。兩款個人遊戲沿用同一個人角色，各自保存身份、詞語和投票。大電視沿用主持人控制計分的玩法，開放隊伍登記時只在等候畫面顯示 QR Code。
- **熱身小遊戲** 在「遊戲設定」為兩款個人遊戲分別選擇「泡泡大戰」或「靜態等候」。切換時保留玩家及連線偏好。靜態等候會隱藏手機操作，TV 繼續顯示角色、人數和 QR Code。泡泡大戰 v2 沿用本地 WebRTC、Ably 及 HTTP 備援，連線診斷在總覽。
- **可選手機登記** 在總控制台「遊戲設定」選擇大電視，或在大電視「現場」按「玩家加入方式」。預設「略過加入」讓主持人直接開局，TV 不顯示 QR Code，玩家毋須登入。「開放加入」可選每人入隊或隊長代表，未有人登記仍可開局。切換前可取消，確認關閉或更換登記方式會清空原有隊伍登記並保留個人角色。這個選項只適用於登記表 `games/registry.json` 中同時支援 `none` 及其他加入方式的遊戲。
- **每人入隊** 玩家先選個人角色，已有角色可直接選隊。系統用角色名稱登記，毋須另填名字。多人可以加入同一隊。每個角色同時只供一人使用。新群組只設主持人，請先在「角色管理」新增玩家角色。舊群組沿用原有名單。舊版只填名字的隊員須重新選角入隊。
- **角色管理** 在「角色 → 頭像風格」選擇「跟隨活動主題」，或為全體角色固定使用草原手繪、海邊水彩、復古像素或聖誕帽。四款聖誕主題預設共用 60 款聖誕帽頭像。更換風格會保留每個角色的動物、玩家身份和隊伍。詳見[角色圖庫](shared/characters/icons/ARTWORK.md)。
- **新增和交換頭像** 新群組只有 1 個主持人專用角色，初始可加入人數為 0。主持人新增玩家角色後，每人分配一個頭像。圖庫有 60 款頭像，當中 1 款由主持人使用。可按名稱改名、按頭像交換圖示，或暫時隱藏及恢復角色。四套畫風共用同一份配對。舊群組沿用原有名單。隱藏的角色仍保留圖示，已加入的玩家不受影響。
- **管理名單** 「個人角色」統計本次活動已選角的玩家，「隊伍登記」只統計已入隊的人，兩個數字不能相加。轉隊、退出或在「隊伍登記」移除隊員都會保留角色。在「個人角色」移除玩家會釋放角色，並取消該角色的入隊登記。
- **換登記方式** 隊長模式每隊只接受一部手機，毋須選角。隊名和隊數來自大電視控制台。只換遊戲會保留原有登記。由隊伍模式改用另一方式，確認後會清除舊隊伍登記。移除隊伍亦會清除該隊的登記。
- **開始新活動** 清除本次活動的玩家及隊伍登記並重設各遊戲。保留主題、各款遊戲的加入方式、熱身偏好和角色庫。獨立工具「隨機抽相」不參與遊戲切換。

## 模組與擴充

詳見[模組架構與新增遊戲](docs/modules.md)。修改遊戲或熱身的 manifest 後執行 `npm run build`，以 `npm run games:check` 驗證兩份產物和原始設定一致。

| 模組 | 責任及擴充位置 |
|---|---|
| 平台 | `netlify/lib/core.mjs` 正規化活動設定，舊資料自動採用預設值。`platform.mjs` 管理主遊戲、主持人及共用身份。`characters.mjs` 管理角色、圖示配對及風格。`teams.mjs` 獨立保存各隊登記。 |
| 設定同步 | `GET /api/groups/<code>/platform/night` 提供生效設定。主持人用 `POST /api/groups/<code>/platform/admin/night` 提交 `game`、`theme`、`joinMode`、`warmup`、`expectedRevision`。遊戲回應附帶 `X-Night` 及 `X-Night-Revision`。`platform/js/night.js` 發現版本改變就更新設定，其他頁面約每四秒檢查一次。 |
| 主題 | 每個主題版本有獨立的 `pack.json`、`theme.css`、`img/`、`audio/` 和 `fonts/`。參閱[主題製作與切換](shared/themes/README.md)。 |
| 登入 | `platform/js/entry.js` 提供共用加入流程，`picker.js` 負責選角介面，`avatars.js` 負責角色名單及圖示更新。個人選角和每人入隊共用 `/api/groups/<code>/platform/join` 和 `/api/groups/<code>/platform/me` 的玩家身份。個人遊戲由 `enterIndividual` 建立局內資料。隊伍登記由 `platform/js/team.js` 處理，使用 `/api/groups/<code>/platform/teams`、`team/join`、`team/leave`。每人入隊沿用玩家憑證，隊長代表使用獨立憑證。 |
| 遊戲 | `games/<id>/manifest.json` 宣告遊戲資訊、API、儲存區、加入方式、熱身和各畫面入口。`tools/register-games.mjs` 產生 `games/registry.json` 及 `netlify/lib/game-modules.mjs`。 |
| 伺服器 | `netlify/lib/lifecycle.mjs` 分派請求和重設活動，`game-handler.mjs` 共用權限及熱身檢查。每款遊戲實作 `handle` 和 `clearNight`，個人遊戲提供 `refreshParticipant`、`removeParticipant`，隊伍遊戲提供 `teamNames`。已停用的舊入口及未指定群組的遊戲 API 回傳 410。 |

## 本機驗證

使用 Node.js 24，先執行 `npm ci` 安裝依賴，再執行 `npm test`。測試會對本機 API 使用記憶體資料庫及臨時登入密碼，不會讀寫正式 Netlify 資料。安裝鎖定依賴後另可執行 `npm run test:blobs`，啟動暫時的本機 Netlify Blobs 模擬服務。完整的互動預覽需要同時提供靜態檔案和 Netlify Functions 的 `/api/*`。

---

## Who Will You Follow?

Game paths are relative to `games/who-will-you-follow/` unless they start with `shared/` or `platform/`. In this section `/api/` in a game endpoint is shorthand for `/api/groups/<code>/wwyf/`. Use the actual group code and pass the current `X-Group-Generation` with each POST except login.


The public home at `/` lists enabled groups on demand and accepts a group code or an invitation URL. A valid invitation opens the selected group directly. The root `index.html` mounts the appropriate screen. The player view loads `shared/themes/layout.css` and the group's theme pack.

Run `npm ci` and `npm run build` with Node.js 24. Netlify publishes `dist/` and separately bundles Functions and the Server. For a CLI deploy, use Netlify CLI 27.17 or newer with the build enabled and the configured publish directory. A static web server can preview the public page. Joining a group requires the API.

Layout: the original 576×1024 composition is always fully visible ("contain", scaled by
`min(width/576, height/1024)`), and the rest of the screen is covered by the same artwork extended
outward on every side (`shared/themes/meadow/v1/img/scene-<width>.webp`, content-aware seam insertion; the narrowest
one that covers the screen is picked per aspect ratio). Below the original bushes the canvas
continues with the bushes' rounded bases sitting on the meadow, and `shared/themes/meadow/v1/img/ground.png`
(meadow + grass tufts, tiled) fills the rest down to the physical bottom of the screen
(100lvh, i.e. also under iOS Safari's translucent toolbars).
No element is `position: fixed` (iOS 26 Safari would paint that element's background colour
behind its toolbars instead of the artwork); the page never scrolls (`overflow: hidden` on
html/body plus a touch/scroll lock script).
Asset URLs carry `?v=N` for cache-busting; bump it on each visual change.

## Shared character selection

- `/characters/` loads the platform picker, shared entry policy, team controls and roster. Game links preserve the group code.
- The roster supplies character IDs, names and icon assignments. `platform/js/avatars.js` resolves the host's icon preference and updates visible character art when it changes.
- The platform claims the character. For individual play, the game then accepts the shared player identity and opens its phone entry. Team play uses the shared team selector.

## Backend (Netlify)

The real app runs on **https://game-inventory.netlify.app/** (GitHub Pages stays a static preview that talks to the same backend via CORS).

| Page | URL |
|---|---|
| Player start | `/` |
| Character select | `/characters/` |
| Waiting room | `/lobby/` |
| Host dashboard | `/admin/` |
| TV (waiting-room bubble battle / rounds / 身份揭曉 progress) | `/tv/` |
| Identity reveal (phone) | `/identity/` |
| Round vote (phone) | `/vote/` |

* `netlify/functions/api.mjs` – one Functions v2 handler mounted at `/api/*`, state in Netlify Blobs (`tl-wwyf-game`, strong consistency). Each group has one active game. Characters are claimed with `onlyIfNew` so a character can never be taken twice.
* Environment variables (set in Netlify, never in this repo): `SYSTEM_ADMIN_PASSWORD` (platform administrator), `SESSION_SECRET` (HMAC key for 12 h admin sessions), optional `ABLY_API_KEY` (即時連線, see below).
* Failed admin logins are rate-limited: 5 per IP / 10 min → 10 min lockout; 30 overall / 10 min → 5 min lockout.

### API

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/lobby` | anyone | `{gameId, taken[], joined, capacity}` – no roles |
| POST | `/api/join` | player | `{characterId, nickname?}` → `{player, token}`; send `X-Player-Id`/`X-Player-Token` to reconnect or switch character; `409 taken` |
| GET | `/api/me` | player | own status (`assigned` flag; `phase` lobby/started; `screen`; once revealed: `role`, `supports:{characterId}\|null` (假領袖支持者; no leader letter), `helped` (假領袖), `seen`; on a round screen `round:{screen, leaders, speak}` + for leaders only `leaderText:{desc, tip}` and `followers:{count\|null}` (own count, null until the vote closes)) |
| POST | `/api/reveal-ack` | player | marks the caller's identity as seen (returns the same role view + `seen:true`); reset whenever their role/pairing/helped changes (a leader-slot change alone does not reset it) |
| POST | `/api/heartbeat` | player | keep-alive |
| POST | `/api/admin/login` | host | `{password}` → `{token}` (send as `X-Admin-Token`) |
| GET | `/api/admin/state` | host | players, online, roles, counts, archive list |
| POST | `/api/admin/role` | host | `{playerId, role\|null, leader?}` (limits enforced; `leader` = internal TV card slot A–D, never displayed) |
| POST | `/api/admin/random` | host | random roles, 4 leaders get internal slots A–D (TV card order/colour only) |
| POST | `/api/admin/clear-roles` | host | |
| POST | `/api/admin/kick` | host | `{playerId}` |
| POST | `/api/admin/reset` | host | archive current game, start a new empty one |
| GET | `/api/admin/archive?key=` | host | archived game |
| POST | `/api/admin/config` | host | `{roles:{…}}` role counts |
| POST | `/api/admin/reveal` | host | `{revealed}` (legacy flag) |
| POST | `/api/admin/supports` | host | `{playerId, leaderId}` set which 假領袖 a 假領袖支持者 backs (400 unless the target is a 假領袖; 409 after 身份揭曉) |
| POST | `/api/admin/reveal-stage` | host | `{on}` start/end the 身份揭曉 stage (start = phase started, `revealed`, TV screen `reveal`, fake pairs synced); `admin/screen {screen:'reveal'}` also starts it |
| POST | `/api/mini/act` | player | Immediate HTTP input `{gameId, events}` with sequence numbers. Legacy `{push, dodge, seq}` is still accepted. |
| GET | `/api/mini/inputs` | anyone | Sparse fallback poll for changed player inputs, with `gameId` and server time `t`. |
| GET | `/api/mini/state` | anyone | TV roster and screen state, refreshed separately from inputs: `{phase, gameId, rt? (true = try Ably: switch on + key set + lobby), joined, players:[{id, characterId, nickname, joinedAt, push, dodge}], leaders? (round screens), reveal?:{revealed, total} (身份揭曉 screen), howto?:{page, pages, threshold, quiz:{n, threshold, need}} (玩法說明 screen)}` |
| POST | `/api/vote` | player | `{characterId, round?}` cast / change own ballot in the open round → `{round, sealed, mine:{characterId, line}}`; `403 no_vote` (leaders), `400 bad_target`, `409 vote_closed` (closed / sealed / other round) |
| POST | `/api/knock` | 真正領袖 | 私下敲門 for the latest closed round (once per round; server picks the targets) → `{round, count}` only |
| POST | `/api/knock-ack` | player | `{round}` dismiss a received 叩叩 |
| POST | `/api/admin/vote` | host | `{round:'r1'\|'r2'\|'r3', duration:30\|45\|60\|90\|0}` open (or restart — clears that round's ballots) a vote; 0 = 無限; needs phase started + revealed |
| POST | `/api/admin/vote-end` | host | close the open vote now |
| POST | `/api/admin/speak` | host | `{round, duration:30\|60\|90\|120\|0}` start the 發言 timer for a round (0 = 不限) |
| POST | `/api/admin/speak-end` | host | `{round}` end the 發言 now (→ 提問時間); opening a vote also ends it |
| POST | `/api/quiz/answer` | player | `{index, choice:0-3}` answer / change the open Round 3 question → `{index, mine}`; `403 no_answer` (leaders), `409 quiz_closed` |
| GET / POST | `/api/admin/content` | host | game content (persists across games): `{r2:{mystery:{all, true, fake}}, r3:{threshold, need, clue, questions:[5 × {q, options[4], answer}]}, end:{threshold}}` (`end.threshold` 1–100, default 70; `400 bad_end_threshold`) → `{ok, content}` |
| POST | `/api/admin/quiz-open` | host | `{index:0-4, duration:0\|5\|8\|10\|20\|30\|45\|60\|90}` open a question (one at a time: an open one is closed first; the admin default is 10 s) (snapshotted; reopening clears its result); needs started + revealed |
| POST | `/api/admin/quiz-close` | host | close the open question now (the timer also closes it) → result |
| POST | `/api/admin/quiz-reset` | host | clear all question results / answers |
| POST | `/api/admin/final` | host | 最終揭曉: `{action:'enter'}` (TV → `final`; also `admin/screen {screen:'final'}`), `{action:'flip', playerId}`, `{action:'supporter', playerId}` (after flip; `409 no_supporter` / `not_flipped`), `{action:'all'}` (flip the rest, 700 ms stagger), `{action:'reset'}`, `{action:'votes', on}`, `{action:'ending'}` (TV → `ending`; also `admin/screen {screen:'ending'}`; `409 vote_not_closed` until the r3 vote exists and is closed; `enter` = 返回揭曉); flip / supporter / all need the TV on `final` (`409 not_final`) → `{ok, screen, final}` |
| POST | `/api/admin/howto` | host | 玩法說明: `{action:'enter'\|'exit'\|'next'\|'prev'\|'go', page?}` (7 pages, 0–6, clamped; `go` needs an integer `page` else `400 bad_page`). `enter` = phase started + TV screen `howto` (also `admin/screen {screen:'howto'}`); `exit` returns to the previous phase (lobby / started). Only before 身份揭曉: `409 revealed` after; `409 not_howto` for next/prev/go when not on `howto` → admin state `howto:{on, allowed, page, pages}` |
| GET | `/api/rt-token` | player / `?as=tv` anyone | Signed Ably TokenRequest scoped to this lobby. Phones publish as their player ID, TV subscribes. |
| POST | `/api/rt-status` | TV | TV link state and recent metrics, on changes and every 5 s. Reports expire after 25 s. |
| GET | `/api/admin/warmup` | host | Active game, switch, TV status and recent per-player metrics. |
| POST | `/api/admin/realtime` | host | 即時連線 (Ably) switch `{on}` (default on; `meta.rtOff`, kept across 新一場) → admin state `rt:{on, hasKey, active, reason}` (reason: `no_key`, `off`, `started`, `no_tv`, `token`, `connect`, `drop`, `quota`, `sdk`) |
| POST | `/api/admin/local` | host | Set the optional local WebRTC preference with `{on}`. |
| POST | `/api/admin/local-refresh` | host | Rotate the current signaling room using the game and room IDs from the host form. |
| GET | `/api/admin/local-token`, `/api/local-token` | host, joined player respectively | Restricted signaling grants bound to the current game and local room. |
| POST | `/api/admin/start` | host | phase → `started` (stops the mini-game) |
| POST | `/api/admin/lobby` | host | phase → `lobby` (clears mini-game counters) |

### Shared warm-up

《你會跟隨誰？》 and 《在座各位都係_ _》 use the same bubble battle. A game supplies its scoped store, lobby state, roster, buttons and TV layers. `netlify/lib/warmup.mjs` owns the shared routes under each game's API namespace. `platform/js/rt.js` owns connection and clock handling. The phone uses `GNPad`, and the TV uses `GNWarmupTV` with a local `BubbleEngine` by default. Opening instructions or starting the main game stops the warm-up.

* At **總控制台 → 總覽 → 暖場遊戲**, choose a mode and press **切換玩法**. The [party guide](docs/warmup-party-modes.md) covers the six directional games, landscape controls, scoring and the `--party` browser test. Soccer requires landscape on touch phones.
* See the [classic warm-up guide](docs/warmup-bubble-battle-plan.md) for controls, item limits, scoring and optional awards. Open the TV in a signed-in host browser for shared scores. Click the TV once to enable sound.
* **暖場設定 → 暖場主機** defaults to **TV**. Choose **Netlify** or **Hybrid** to enable server authority per group and game. Switching starts a fresh field with the latest saved scores. All eight modes can run without a TV. Adventure can show a personal phone view, while other modes use the TV for the shared picture.
* When enabled, phones and TVs obtain scoped tickets via `mini/server-ticket` and use WebSocket at `/warmup-live`. A single [Netlify Server](https://docs.netlify.com/build/server/) runs the same engine, checks the roster and checkpoints scores via the scoped handler. It needs access to the same `SESSION_SECRET` and Blobs as the Functions. A restarted process restores scores and resets the field. Check `GET /warmup-live` for readiness. Use `node tools/warmup-server-smoke.mjs --all-modes` for a local browser test of both games using actual WebSockets and in-memory storage.
* **Hybrid** keeps all gameplay on the same Server. A parallel, per-round Ably channel and optional local WebRTC deliver visual hints from phones to TVs. Only the first copy of a hint is used. The server also relays previews and retires accepted and rejected hints with its frames. The TV runs a bounded animation loop and reconciles against the latest authoritative state. Preview loss leaves WebSocket play intact. If WebSocket fails, the client stops predicting and reconnects. No Ably results or TV score writes are accepted in this mode. Test with `node tools/warmup-server-smoke.mjs --hybrid --all-modes` or add `--rtc` on a host with a private IPv4 address to exercise real local WebRTC alongside simulated Ably.
* **Default TV hosting** uses the following transport options. One signed-in TV checkpoints the current score sheet through `admin/battle-sync`. The host controls play, settings and awards through `admin/battle`. Phone inputs continue on the existing channels. A separate Ably result channel sends live updates with the regular lobby poll as fallback. A game switch or new activity starts a fresh sheet. A change of transport keeps it.

* Set `ABLY_API_KEY` in the server's environment with publish and subscribe capability for `wwyf:*`. Keep the key out of pages and source control. The server signs limited requests for the current group, activity and game. Without a key both games use HTTP automatically.
* At **總控制台 → 總覽 → 暖場遊戲** the host can switch Ably on or off for the selected game in this group. The setting survives a reset. When switched off the TV starts fast fallback polling immediately and listens to the old subscription for up to five seconds while phones switch.
* Phones send on pointer-down or keyboard activation without waiting for earlier acknowledgements. On rejection or disconnect the phone immediately recovers outstanding actions over HTTP. Slow publishes use a 250 ms initial timeout, then 120–400 ms based on recent Ably acknowledgements. One early readiness check helps phones joining while the TV is still connecting. Limits remain two pushes per second and one dodge per 900 ms.
* The TV refreshes the roster independently of `mini/inputs`. This lightweight poll targets 125 ms for fallback or mixed groups and 400 ms when all phones have recently used realtime, with a single request in flight. Cached blobs are reused by ETag.
* **本地 WebRTC** defaults to off. Enable it under **總控制台 → 總覽 → 暖場遊戲** for the current game and group. Open the TV in a browser signed into this group's admin panel. An unsigned TV can still receive ordinary Ably and HTTP input. Both switches persist independently through a reset.
* Netlify serves the app and the existing API. With Ably enabled and the local option on, a separate limited token lets the TV subscribe to offers and send per-player answers. A phone can publish offers as its own player ID and subscribe only to its own answer channel. The phone closes this extra signaling connection after setup. The TV keeps one listener. The normal input subscription never receives these descriptions.
* Data channels use only local UDP host candidates. There is no camera, microphone, external STUN service or TURN relay. Browser address privacy and Wi-Fi client isolation can prevent direct connections. The phone continues sending to Ably and races the same events over an available local channel. The TV counts only the first copy per player, session and sequence. Different network paths can coexist in one lobby. The local option does not reduce Ably traffic.
* If automatic .local name resolution fails, the signed-in host can supply the TV computer's own private IPv4 under **TV 區域網絡地址**. Use the same browser profile and site as the TV. Click **自動填寫** to gather local WebRTC candidates without a remote peer, external ICE service, camera or microphone. If the browser returns only masked names, paste the TV's IPv4 address or Windows `ipconfig` output in the field. The page reads only an explicit paste and extracts private IPv4 address fields locally. Choose the correct adapter if there are several. Detection and paste only fill a draft. Saving or clearing rotates the signaling room so phones automatically reconnect. The browser stores the value locally for this group, game and room. It is valid for up to four hours. The address travels to joined phones in the individual Ably answers. It is excluded from the Netlify API and diagnostics. Each phone retains native ICE candidates and adds the supplied address only with matching UDP host ports from the TV answer. Client isolation can still prevent direct communication.
* The host sees connected peers and a 15-second window of unique inputs by winning path. Check press-to-first-frame P50/P95, receipt-to-frame delay, skips and FPS separately. The press time uses an estimated clock offset. The frame timestamp follows the first DOM update applying that action, before physical display. Untimed samples are excluded from clock-dependent percentiles.
* Run `npm test` for deterministic tests. Run `node tools/warmup-browser-smoke.mjs --classic` to check a 20-player roster, named avatars, scoring, two TVs, award playback and return to instructions. Optional `node tools/warmup-browser-smoke.mjs` checks both games, a host, a TV and two mixed phones using real local WebRTC, simulated Ably and in-memory Netlify storage. `node tools/warmup-webrtc-lab.mjs` separately checks 20 local channels and echo RTT. Both require Playwright and Chromium (`PLAYWRIGHT_PATH` and `CHROME_PATH` can point at installed copies). Both use default WebRTC settings. The test fixture supplies its own private IPv4. Use `node tools/warmup-webrtc-lab.mjs --automatic` to compare native discovery alone. Check the host panel on the actual venue network with separate devices.

### 玩法說明 (TV screen `howto`, before 身份揭曉)

Game flow: **等候 → 玩法說明 (optional) → 身份揭曉 → Round 1 → Round 2 → Round 3 → 最終揭曉 → 結局**.

* Host: 「現場 → 開場」 → 播放玩法說明 / 結束, then 上一頁 / 下一頁 with 「第 N / 7 頁」. Disabled once identities are revealed (`409 revealed`).
* TV: 7 slides — 玩法說明 cover (characters, ~15 分鐘) · 遊戲目標 · 角色 · Round 1 聽佢講 · Round 2 誰是真領袖？ · Round 3 破解密碼 · 最終揭曉. Big text, ≤ 2 lines per slide, SVG / character art (never cropped), leader cards are mystery 「？」 cards — no names, no roles, no per-player data.
* Numbers come from 遊戲內容: `{t}` = 最後投票勝利門檻 (`end.threshold`), `{q}` / `{need}` = Round 3 每題門檻 / 需要成功題數, `{n}` = 題數. Copy lives in `data/texts.json` → `howto[7]` (`title, sub, l1, l2`).
* The slides only mention 領袖 and 平民 — the secret supporter role and tips (敲門 / 改票 / 封票) are deliberately never mentioned.
* Phones (lobby page): 「請睇 TV 玩法說明」 / 「主持人會逐頁講解玩法，請留意 TV！」 while the TV is on `howto`. Entering stops the bubble battle (phase `started`); 結束 restores the previous phase.
* Tests: `pwt/instr-test.mjs`.

### 身份揭曉 (identity reveal)

Game flow: **等候 (bubble battle) → 身份揭曉 → Round 1 → Round 2 → Round 3**.

* Host: 「現場 → 身份」 → 開始揭曉 (tap twice to confirm) / 結束揭曉; shows 已揭曉 X / N and who has looked (host only, authenticated).
* Phone `identity/` (`css/identity.css`, `js/identity.js`): silhouette + 「揭曉我的身份」 → flip → role pill + description → 「知道了」 → 「再看一次身份」 (re-viewable for the rest of the game). The lobby jumps here once `revealed`.
* TV screen `reveal`: pill 「秘密身份」, banner 「身份揭曉」/「請看你的手機，揭曉你的秘密身份！」, a calm animated phone illustration and the aggregate 「已揭曉 X / N」 with a progress bar — NO per-player icons, names or checks. `/api/mini/state` (public) adds only `reveal:{revealed, total}` on that screen; no per-player seen flags.
* Starting Round 1: admin 「現場 → 回合」 shows a compact 「開始 Round 1」 next to 已揭曉 X / N during the reveal stage. Once every joined player has revealed (X == N, N > 0) it glows and one tap starts Round 1; before that it is locked and reads 「X / N 已揭曉」 — tap once to arm 「仍然開始」 (3 s) and tap again to start anyway (e.g. a dead phone). Starting = `admin/screen {screen:'r1'}`: the reveal stage ends, phones can still re-view their card. The round segmented control is still used for later rounds; going back to 等候 / restarting the reveal still needs a confirm.
* TV Round 1 is the first public reveal of the leaders: `leaders` is only in `/api/mini/state` on round screens (never in lobby / reveal, never in `/api/lobby`). The first time a game reaches r1 the cards drop in face-down, then flip one by one with a sparkle burst (~4 s), then idle; it plays once per gameId (remembered in the TV's localStorage, so reloads or r2→r1 don't replay; a new game does).
* Phone identity page heading: 「你的身份」 (Chinese; only the game logo stays English).
* Leader letters (A–D) are internal only and never shown to anyone: phones, TV round cards and the admin pairing badge use the character name from `data/characters.json`; admin shows the slot as a colour dot.
* Texts: `data/roles.json` — `desc` per role; 假領袖 `helperLine` (appended only for a fake leader who has a fake supporter); 假領袖支持者 `supportsLabel` (「你支持：{name}」, shown with that leader's icon); `leaderLabel` (「{name}」 = the leader's own character name). Entries with `placeholder:true` are draft copy.
* Fake-supporter pairing (`syncPairs` in api.mjs, server-side, stored as `player.supports` = the fake leader's player id): runs after every role change / random / kick and when the stage starts. Existing pairs are kept while the target is still a 假領袖; every unpaired 假領袖支持者 (in join order) takes the 假領袖 with the fewest supporters, ties → internal slot order, then join order — so supporters get distinct fake leaders while possible and only share once every fake leader has one. No fake leaders → `supports:null`. Admin tiles show it as a small `→<character name>` badge (truncated). The host can override it in the 「假領袖支持者 · 支持對象」 panel under the player grid (one row per fake supporter, one button per 假領袖 by character name; obeys the grid lock) → `POST /api/admin/supports {playerId, leaderId}` (target must be a 假領袖; 409 after 身份揭曉, like 身份人數). The automatic pairing is only the starting value; syncPairs keeps the pick. Phone card 你支持, the 假領袖 helped line, final 揭曉支持者, admin final and the archive all read `player.supports`.

### 投票 (round votes) + 封票 + 私下敲門

* Rounds: `r1` (Round 1), `r2` (Round 2), `r3` (最後投票). Host: admin 「現場 → 回合」 → 投票 row: round picker (defaults to the TV round), duration chip (tap to cycle 30 / 45 / 60 / 90 秒 / 無限; remembered on that device), 開始投票 / 結束投票 (tap twice), live 「投票中 · 剩 mm:ss · X / N 已投」. Restarting a round that already has ballots asks first and clears that round's ballots. Section 「投票結果」: per-round collapsible tally (真/假 tag, character name, count, voters, 未投票) and the 私下敲門 record (targets, 已讀/未讀, the fake leader they voted for) — host only.
* Who votes: every non-leader; 真正領袖 / 假領袖 don't vote (neutral 「投票進行中」 waiting screen, identical for true and fake). The leader cards are snapshotted when the vote opens (TV slot order + colours, character names only). The server closes the vote at the deadline.
* Phone `vote/` (`css/vote.css`, `js/vote.js`): reached from 「前往投票」 on `round/` (no auto-jump). Grid → 確認投票 → 「你目前選擇」 + bubble + 更改投票 (allowed until close; preselects the current pick). The bubble line comes from the server (`HINTS` in api.mjs, re-picked on every change, never the same line twice in a row): a vote for a fake leader gets one of the `f` lines (gently mentions 更改投票), a vote for the true leader one of the neutral `t` lines — a quiet easter egg. Polls `/api/me` every 2 s while open (3 s otherwise) + exactly at the deadline. After close: 「投票已結束」 + the final choice for ~10 s, then back to `round/`.
* 封票: once every eligible player has voted the vote seals at once (server-side): changes are rejected, phones hide 更改投票 and show 「所有人已完成投票，票已封存。」, the TV shows 已封票 (hint lines are only sent while a change is still possible).
* TV (round screens): pill under the cards 「投票中 / 最後投票 · mm:ss · 已投票 X / N」 + progress bar, then 已封票 — aggregate only (the ballot list is read at most 1×/s). Lambs easter egg = one integer from the server: r1 = 1; r2 = votes for the true leader in r1; r3 = votes for the true leader in r2 (max 20; > 5 → two smaller rows).
* 私下敲門: after a round's vote closes, only the 真正領袖's phone shows 「私下敲門」 once per round (tap twice) — **on that round's vote page only** (the round / identity pages send a phone with a pending knock there; the vote page stays until the knock is used / the 叩叩 is dismissed, then returns ~4 s later). Once the TV moves on to another round (or 最終揭曉 / 結局), `/api/me` no longer carries that round's `knock` / `knocked` at all (`knockLive` in api.mjs); each round's knock is independent. The server picks: 2 random voters of ONE fake leader that has ≥ 2 voters (that fake leader chosen at random); otherwise 1 random fake-leader voter; otherwise nobody (「這一輪沒有需要敲門的人。」). Non-voters and true-leader voters are never knocked. The leader only sees 「已敲門」 (`KNOCK_SHOW_TARGETS = false` in api.mjs). Knocked phones get a private 「叩叩……」 card (vote page) via `/api/me` until 知道了 or until the TV moves to the next round; the copy never names or hints at any leader. Fake leaders' phones look identical at idle; the TV and public endpoints never mention knocks. Records: `meta.knocks[round]` (cleared by 新一場).
* Texts: `data/texts.json` (knock button / hints, 叩叩 title, `bodies` = subtle variants, one picked per knock, note, dismiss).

### 回合頁 (phone while the TV is on Round 1 / 2 / 3)

* Phone `round/` (`css/round.css`, `js/round.js`), one page for r1 / r2 / r3: Round pill, 發言 pill + clock (準備中 `--:--` → 發言中 + countdown → 提問時間 / 發言結束), title with a brush stroke, description, the round's leaders (character names) peeking out of paw-print pots, 小提示 box and 「前往投票」. Copy: `data/texts.json` → `rounds.<r>` (`title`, `desc` with `{n}` = 一 / 二 / 三 / 四 leaders, `tip`) and `round.*` (pill / button / follower labels). r2 / r3 copy is placeholder.
* Routing: lobby / identity send a revealed player who has seen their identity to `round/` on a round screen (not seen yet → `identity/`); 「再看一次身份」 opens `identity/#card` and 知道了 returns to `round/`. There is NO auto-jump to the vote: 前往投票 is disabled (「等待投票開始」) until the host opens the vote, then the player taps it; after the vote it reads 「本輪投票已結束」 and the vote page returns to `round/`.
* Leaders (true and fake, identical layout, gender-neutral copy from `LEADER_TEXT` in api.mjs, sent via `/api/me` only to that leader): their own desc / tip, and instead of the vote button a 「跟隨你的人數」 box — 「投票結束後公佈」 while the vote is open, then their own count (no names; never on the TV or anyone else's phone). After the round's vote closes, the 真正領袖 is taken to the vote page for 「私下敲門」 (「已敲門」 after use, then back here with the count); the round page itself never shows any knock UI. Knocked players likewise see the 叩叩 card only on the vote page.
* Host: admin 「現場 → 回合」 → 發言 row (duration chip 30 / 60 / 90 / 120 / 不限, 開始發言 / 結束發言); the 投票 box shows 「Round N 跟隨人數」 per leader by character name — 即時 while voting (refreshed every 2 s), 最終 after close; 投票結果 lists 跟隨 N 人.
* TV: while no vote is shown, a 「發言中 · mm:ss」 pill under the cards (aggregate only).
* Polling: `/api/me` every 2 s while 發言 or a vote is live, else 3 s; the clock ticks locally.

### Round 2 神秘描述 + Round 3 破解密碼 (quiz)

* Host guide (Traditional Chinese): `docs/HOST-GUIDE.md`.
* Content: admin 「遊戲內容」 edits Round 2 — 神秘描述 `r2.mystery.all` (required, ≤400; 平民 + both supporter roles), 真領袖詞語 `true` (required, ≤20) and 假領袖詞語 `fakes[0..2]` (≤20; [0] required; one per fake leader by TV leader-slot order, empty / 4th+ fake → `fakes[0]`). Labels show the assigned character (`adminState.fakeWords`), else the slot; fields still equal to the built-in example (`examples.r2` from admin/content) get a 例子 tag. Old stored `{true,fake}` description texts migrate: kept as a word only if ≤20 chars and different from `all`, else the example — the Round 3 threshold % (default 60), success count (default 3), the final clue and 5 questions (A–D + answer). Stored server-side (`content` blob), kept by 新一場.
* r2 phone: same round page, title 誰是真領袖？. 平民 / supporters: a 「神秘描述」 card (`/api/me` `round.mystery`, no words). Leaders: a 「你的詞語」 card (`round.word` = only their own word; no `mystery`) + the same desc / tip for true and fake, identical layout. The TV / `mini/state` never get any of it. Speak / vote / knock as in r1.
* r3 phone: 解鎖進度 (5 circles) + question card (問題 i/5, question, A–D, status). Every non-leader must answer: an unanswered phone shows a pulsing 「請作答」 until it answers. The question auto-closes the moment everyone has answered (`q.auto`), or at the optional timer; players change answers until close; leaders read-only. After close: correct option + 成功 / 未達標 + %. Once `need` questions succeed and no question is open: the clue card. `/api/me` `round.quiz` = summary + `canAnswer` + `q` (`mine`; `answer` / `result` only after close). pct = correct / all non-leader players.
* Admin 「Round 3 問答」: per-question status, picker, duration chip, 開始第 N 題 / 結束作答, live 已作答 / 答對 / %, 未作答 N 人 (names, admin only — `q.missing`), 全部已作答，自動結束; a forced 結束作答 takes two taps and warns 「X 人未作答」; 重設問答進度 (tap twice). Enabled while the TV is on Round 3.
* TV r3: while a question exists (or the clue is unlocked) a panel replaces the leader cards: 問題 i/5, progress dots, 作答中 + countdown, question, A–D, 已作答 X / N; after close the correct option + 成功 / 未達標 + %; then the clue. Hidden while a vote is shown. `/api/mini/state` `quiz` never carries the answer or choices while open.

### 最終揭曉 (TV screen `final`)

* Admin 「最終揭曉」: 進入最終揭曉, 顯示最後投票結果 toggle (r3 vote closed only), one tile per leader (name, role, supporters — host only) with 翻卡 (any order) and 揭曉支持者 (disabled 沒有支持者 when none), 全部翻開 / 重設揭曉 (two taps each). State `meta.final {flipped, supp, votes}`, cleared by 新一場.
* TV (`js/tv.js`, `css/tv.css`): face-down cards (sprite + name + 「?」 badge) → flip: fake = 「假領袖」 stamp; true = 「真正領袖」 stamp + crown + glow + confetti; supporters pop out beside the card (sprite + small name label only; no caption or role text). Animations play only for changes seen live (`at` / `suppAt` timestamps); `prefers-reduced-motion` → simple fades. `/api/mini/state` `final.cards[]` carries `role` / `supporters` only for flipped / revealed cards.
* Phone `round/` (data-r `final`): 「請看 TV！」 + the list of leaders with 未翻開 / 假領袖 / 真正領袖 and the supporter names (no label or role text) once revealed (copy: `data/texts.json` → `final`).

### 結局 (TV screen `ending`)

* Win rule: the group wins when ≥ `content.end.threshold` % (default 70, admin 「遊戲內容」) of the final-vote (r3) voters chose the true leader. Voters = non-leaders with an r3 ballot for a leader; `win = n > 0 && x*100 >= threshold*n` (n = 0 → lose).
* Admin 「最終揭曉」 → 結局 box: host-only preview (X / N, %, 勝利 / 假領袖勝出) once the r3 vote is closed; 「顯示結局」 (two taps while the true leader card is still face-down) and 「返回揭曉」 (back to `final`). `admin/state` → `final.ending {on, ready, trueFlipped, result}`. State `meta.tvScreen = 'ending'` + `meta.endingAt`; 新一場 clears it.
* Data only after the trigger: `/api/mini/state` `ending:{win, x, n, pct, threshold, leaders:[{characterId, role:'true'|'fake', votes}], at, el, order, plan:{t, result}, resultAt}` (aggregate only, no player ids / nicknames; `order` = the r3 ballots as leader characterIds, shuffled deterministically per game (seed = gameId + vote id); `plan.t` = ms after `at` of each ballot, `el` = server ms since `at`) and `/api/me` `round:{screen:'ending', leaders, ending, mine}` — `mine` = `{voted, true}` for a voter, `{voted:null}` for a non-voter, `{leader:'true'|'fake', votes, won}` for a leader (a fake leader "wins" when the group loses).
* Counting sync (`endingPlan` in `api.mjs`, the TV just plays it): 0.9 s intro, one ballot every 0.6 s → 0.35 s (accelerating, steps capped at 9 s total), a 1.1 s pause before the ballot that reaches the target (else before the last one), 0.5 s settle → 20 voters ≈ 11.5 s. `resultAt = at + plan.result + 1.5 s`. Until then `/api/me` returns `{screen:'ending', leaders, ending:null, mine:null, wait:{in: ms}}` (server-enforced: no result data) and the phone shows 「點票中… / 請看 TV，正在點票…」 with a one-shot poll at `wait.in`. A TV reload resumes from `el` (or shows the final state, no replay); 返回揭曉 + 顯示結局 sets a new `at` and restarts both.
* TV (`js/tv.js` `renderEnding`, `css/tv.css` `.en-*`): ballots counted one by one — each pops that leader chip's 「N 票」, a true-leader ballot steps the bar + X / N up; the target line pulses during the pause; the result is revealed after the count: win = 「勝利！」 + crowned true leader + rays + walking lambs + confetti; lose = 「差一點點…」 + bouncing fake leaders + the true leader's `hit2` sprite with a sweat drop. Chips: leader name + 真正領袖 / 假領袖 + 「N 票」. Reduced motion → final state at once, no confetti (phones still wait for `resultAt`).
* Phone `round/` (data-r `ending`): result title/line, mini meter + target, the personal line (「你跟隨了真正的領袖 🎉」 / 「你跟隨了 <name>」 / 沒有投票; leaders: their own side's result + 「最後投票有 N 人跟隨你」), the 4 leaders with counts and 「多謝參與〈群組名稱〉！」. Copy: `data/texts.json` → `ending`.

Default roles (17): 真正領袖 1 · 假領袖 3 · 真領袖支持者 1 · 假領袖支持者 2 · 平民 10.

Install the locked dependencies with `npm ci` and run `npm run build` before packaging the site. Netlify runs the build command in `netlify.toml`. The function imports `@netlify/blobs` from the installed dependencies.
