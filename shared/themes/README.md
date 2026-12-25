# 活動主題

在總控制台的「遊戲設定」選擇「活動主題」。旁邊的小圖會先預覽該主題的 TV 等候背景。公開平台首頁採用全站預設主題。按「套用設定」後，群組首頁、登入、手機、TV 和各主持人控制台會同步更新。主題切換保留角色、隊伍及目前回合。

預設是 [草原](meadow/v1/pack.json)，另有 [海邊假期](seaside/v1/pack.json)、[復古像素 Retro Pixel Art](pixel/v1/pack.json)、[聖誕同樂](christmas/v1/pack.json)、[可愛聖誕](cute-christmas/v1/pack.json)、[極光聖誕](aurora/v1/pack.json) 和 [水彩聖誕 Watercolor Christmas](watercolor/v1/pack.json)。舊資料若指定已停用的主題，伺服器會採用預設主題。獨立「隨機抽相」沿用同一瀏覽器上次使用的主題，首次開啟使用預設主題，毋須連接遊戲 API。

水彩聖誕（`watercolor@v1`）以暖白畫紙、金色燈串、聖誕老人和積雪松樹為主，配樂是[《雪夜的明信片》](watercolor/v1/audio/CREDITS.md)。四款聖誕主題預設共用 60 款聖誕帽頭像。在[聖誕放映選單](../../docs/christmas-party.md)可獨立選擇輪播風格，網址參數為 `?show=preview&style=watercolor`。

復古像素以天空浮島為場景，三回合依次是白晝城堡、夕陽風車和月夜水晶。手機背景尺寸為 160 × 320，登入橫幅為 160 × 84，TV 為 320 × 180。主題樣式以像素方式放大場景，預設搭配復古像素角色。詳見[字型來源](pixel/v1/fonts/README.md)和[配樂及音效](pixel/v1/audio/CREDITS.md)。

## 新增一款主題

1. 在專案根目錄執行 `npm run theme:new -- winter`，把 winter 換成新名稱。這會建立 `shared/themes/winter/v1/`、樣式範本、素材清單、字型和空的圖片、音訊資料夾。現有資料夾會保留。
2. 在該版本的 `img/` 和 `audio/` 放入新素材，更新 `pack.json` 的相對路徑。可以自由選擇檔名，保留左邊的用途名稱。同一套主題內可以共用圖，例如回合背景與延伸背景。每款主題各自提供插畫。
3. 調整同資料夾的 `theme.css`，包括構圖、色彩、字型、卡片及按鈕。範本採用獨立的手機封面與登入橫幅。替換 TV 字型時，同時更新 `font-tv` 和 `@font-face`，保留遊戲使用的字族名稱 Huninn TV。
4. 把以下範例加入 [registry.json](registry.json) 的 `themes`，與現有主題並列。管理選單會根據這份清單建立。要變更預設值，可以把頂層的 `default` 改成 `winter@v1`。
5. 執行 `npm run theme:check`，再用 `npm test` 驗證遊戲流程。上線前在手機和投影尺寸檢視所有標題及按鈕。已使用的版本可另建 `v2/` 並加入 `versions`。

```json
"winter": {
  "label": "冬日小鎮",
  "scheme": "light",
  "iconStyle": "meadow",
  "versions": ["v1"]
}
```

## 素材用途

完整清單見 [registry.json](registry.json) 的 `requiredAssets`。下表列出各類素材及設計時須預留的空間。

| 用途 | 畫面 |
|---|---|
| `scene`、`login`、`ground` | 直幅首頁、登入與手機上半部、畫面延伸地面。手機登入卡片起點在 474 × 1024 設計格的 y=253。保留中間空間顯示遊戲標題。 |
| `tv-bg`、`tv-ext` | 1024 × 576 等候畫面與寬螢幕延伸背景。控制台預覽使用 tv-bg。 |
| `bg-audience`、`bg-tvframe`、`bg-stage` | 大電視的觀眾席、電視機及舞台。對應題目留白區依次為 (112,6,800,472)、(296,152,396,268)、(130,44,764,392)，順序是 x、y、寬、高。 |
| `round-r1-*` 至 `round-r3-*`、`banner-blank` | 三回合各有背景、延伸景及標題橫額。身份揭曉的空白橫額由遊戲疊字。 |
| `lamb-walk1`、`lamb-walk2` | 小羊步行動畫的兩幀。數量是遊戲線索，造型可換，請維持辨識度。 |
| `mark`、`tuft`、`join-sign`、`wait-sign` 等 | 標誌、裝飾、指示牌和小插畫。可比照既有 SVG 的 viewBox。 |
| `font-tv`、`audio-*` | 題目字型、背景音樂、答對、略過、倒數及排名音效。附上授權及來源說明。 |

玩家角色與隊伍屬於同一活動內共用的身份。「角色管理」預設依主題的 `iconStyle` 選取對應的[角色圖庫](../characters/icons/catalog.json)，也可以為所有角色固定使用指定風格。新主題可指定已有圖庫，如 `meadow`、`seaside`、`pixel` 或 `christmas`。題圖、題庫、QR Code 和操作圖示屬於遊戲內容及操作功能，換主題會保留。

## 接入遊戲

- 頁面載入 `theme.js` 和 `surfaces.css`，由 `platform/js/night.js` 接收活動設定。程式只需知道素材用途。
- 圖片和音訊可使用 `data-gn-asset="bg-stage"`。動態插入內容後呼叫 `GameTheme.sync(container)`。
- CSS 可使用 `background-image: var(--gn-asset-tv-bg)`。宣告 `data-gn-art="tuft"` 可沿用裝飾圖示的位置和尺寸。
- Canvas 或預載程式透過 `GameTheme.onChange(fn)` 接收更新，用 `GameTheme.asset(key)` 取得目前版本的網址。
