# 角色圖庫

每個 [圖示編號](catalog.json) 對應一種動物。切換風格時，同一位玩家會保留同一種動物。風格和圖示配對由「總控制台 → 角色管理」統一設定。

| 風格 | 01 至 20 | 21 至 60 |
|---|---|---|
| 草原原版 | 沿用專案原有的 `../character_NN/`。選角使用 `stale1.webp`，遊戲保留原有動作幀。 | [meadow/](meadow/) |
| 海邊假期 | [seaside/](seaside/) | [seaside/](seaside/) |
| 復古像素 | [pixel/](pixel/) | [pixel/](pixel/) |
| 聖誕帽 | [christmas/](christmas/) | [christmas/](christmas/) |

新增的 220 個圖示採用透明背景單幀 WebP，以兩位數編號命名，例如 [seaside/01.webp](seaside/01.webp)。各遊戲透過 `WWYF.charImg` 取得角色當前的圖，管理頁透過 `WWYF.iconUrl` 預覽指定風格。選用未分配的圖示會釋出原圖示，選用已分配的圖示會交換兩個角色的圖示編號，四套風格一起生效。

## 聖誕帽

「聖誕同樂」、「可愛聖誕」、「極光聖誕」共用 60 隻戴帽動物，原圖保留在草原圖庫。每隻動物的帽沿位置、尺寸、方向和角度在 `tools/christmas-costume.js` 個別設定。每個透明圖示為 320 × 320，角色的眼睛及腳掌定位會一起更新。

在專案根目錄使用 Playwright 和 Chromium 重建這一套，然後執行兩個動作測試。

```sh
node tools/build-warmup-sprites.mjs --style=christmas --costumes
node tools/build-warmup-sprites.mjs --style=christmas --adventure
node tools/warmup-motion-lab.mjs
node tools/adventure-sprites-lab.mjs
```

## 暖場角色動畫

選角和角色管理繼續使用原圖。暖場的電視和手機從 `../motion-v2/<風格>/<編號>.webp` 讀取對應的透明動畫圖集。每張圖集由上而下是待機、跑步、衝刺、閃避、跳躍、踢球、施法、受擊、歡呼、跌落和防禦，每行六格。草原、海邊和聖誕帽每格 96 像素，像素版每格 48 像素。播放速度在 `shared/components/bubble-battle/motion.js` 統一定義。

所有暖場動作均以向右為基準。製作時 `facing.js` 根據畫風、編號及原圖版本校正身體和關節，然後再加方向特效。播放已製作好的圖集時只按遊戲方向翻轉一次。載入期間顯示原圖亦使用同一套朝向資料。正面角色保留輪廓，透過五官和動作表示方向。

`../adventure-v1/<風格>/<編號>.webp` 另外包含蹲下、推撞、抱起、拋出、被抱、滑行、急降、蓄力、泡泡、翻滾、蹬牆、落地、步行、救援、使用道具、揮手和掙脫。每行六格，草原、海邊和聖誕帽每格 64 像素，像素版 48 像素。用 `node tools/build-warmup-sprites.mjs --adventure` 重建，再用 `node tools/adventure-sprites-lab.mjs` 檢查。

製作工具直接使用上述原圖作為角色表面，草原前 20 隻亦會使用原有的跑步、受擊等圖。四份 `rig-*.js` 用 120 × 120 的等比例置中座標標記眼睛、口鼻、下巴、兩側腳掌和耳尖或尾巴。更換原圖時要一併檢查相應定位。`poses.js` 負責動作，`tools/warmup-rig.js` 在製作時投影姿勢。這些工具不會在玩家的裝置上執行。

在專案根目錄使用 Playwright 和 Chromium 執行 `node tools/build-warmup-sprites.mjs`。如只修改白兔，可在指令末尾加上 `02`，四套畫風會一同更新。執行 `node tools/warmup-motion-lab.mjs` 可檢查全部角色、動作及畫格。更新圖集時同步調整 `motion.js` 內的資源版本及各暖場入口的腳本版本。

## 原圖及製作方式

使用內建 OpenAI ImageGen 產生八張 5 × 4 的透明圖集，按列由左至右、由上至下分拆，依動物輪廓留白後輸出為 WebP。每次生成使用 `transparent_background: true`。以下保留每批的完整提示詞。

- 草原風格參考專案內的[橘貓](../character_01/stale1.webp)和[白兔](../character_02/stale1.webp)。
- 海邊假期參考使用者提供的戴草帽水彩貓插畫。
- 復古像素參考使用者提供的像素白狗插畫。

## meadow/21.webp 至 40.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. The exact kawaii sticker illustration style of the reference cat and bunny. Thick uniform dark chocolate brown rounded outlines, soft warm clean flat pastel fills, gentle highlights, tiny dark shiny eyes and little smiling mouth, peach cheeks. Big round heads with little bodies, tiny cute paws, no extra white sticker trim or halos.
Row 1 left to right: blush pink piglet; tuxedo black kitten; chocolate and white spaniel; sea turtle; lavender baby elephant.
Row 2 left to right: white arctic fox; golden lion cub; red panda; striped bumblebee; green frog.
Row 3 left to right: tawny owl; white alpaca; ginger hamster; pink axolotl; yellow giraffe with spots.
Row 4 left to right: orange tiger cub; cream baby goat with little horns; brown otter with seashell; blue whale calf; gray lop-eared bunny.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## meadow/41.webp 至 60.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. The exact kawaii sticker illustration style of the reference cat and bunny. Thick uniform dark chocolate brown rounded outlines, soft warm clean flat pastel fills, gentle highlights, tiny dark shiny eyes and little smiling mouth, peach cheeks. Big round heads with little bodies, tiny cute paws, no extra white sticker trim or halos.
Row 1 left to right: gray wolf pup; lemon yellow canary with a small crest; striped chipmunk; pink octopus; black-and-white spotted calf.
Row 2 left to right: lilac kitten; peach corgi puppy; flamingo; snowy owl; tortoise with brown shell.
Row 3 left to right: sable dachshund; mint crocodile; yellow and brown pony; black-and-white skunk; tan quokka.
Row 4 left to right: blue jay; honey-coloured capybara with orange on head; pink butterfly; gray hippo; purple baby dragon.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## seaside/01.webp 至 20.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. Soft luminous hand painted Japanese storybook watercolor in the style of the reference cat: tiny warm eyes, tender smiles, blush cheeks, dappled cream highlights, delicate tan outlines, pigment mottling. Each animal wears a small straw sunhat with a teal band OR a mint sailor scarf OR one tiny beach accessory. The first orange cat must wear the hat and scarf exactly as the reference. No beach backgrounds.
Row 1 left to right: orange tabby kitten; white long-eared rabbit holding a carrot; caramel floppy-eared poodle puppy; navy and white baby penguin; pale mint baby dinosaur.
Row 2 left to right: brown honey bear; calico kitten with a big grey patch over one eye; fluffy white sheep; orange fox with white-tipped tail; round gray koala.
Row 3 left to right: giant panda with bamboo; yellow chick; hedgehog with cinnamon spines; white baby seal; red squirrel with an acorn.
Row 4 left to right: spotted fawn; gray mouse holding yellow cheese; raccoon with bandit mask and ringed tail; white duckling; golden Shiba puppy.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## seaside/21.webp 至 40.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. Soft luminous hand painted Japanese storybook watercolor in the style of the reference cat: tiny warm eyes, tender smiles, blush cheeks, dappled cream highlights, delicate tan outlines, pigment mottling. Each animal wears a small straw sunhat with a teal band OR a mint sailor scarf OR one tiny beach accessory. No beach backgrounds.
Row 1 left to right: blush pink piglet; tuxedo black kitten; chocolate and white spaniel; sea turtle; lavender baby elephant.
Row 2 left to right: white arctic fox; golden lion cub; red panda; striped bumblebee; green frog.
Row 3 left to right: tawny owl; white alpaca; ginger hamster; pink axolotl; yellow giraffe with spots.
Row 4 left to right: orange tiger cub; cream baby goat with little horns; brown otter with seashell; blue whale calf; gray lop-eared bunny.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## seaside/41.webp 至 60.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. Soft luminous hand painted Japanese storybook watercolor in the style of the reference cat: tiny warm eyes, tender smiles, blush cheeks, dappled cream highlights, delicate tan outlines, pigment mottling. Each animal wears a small straw sunhat with a teal band OR a mint sailor scarf OR one tiny beach accessory. No beach backgrounds.
Row 1 left to right: gray wolf pup; lemon yellow canary with a small crest; striped chipmunk; pink octopus; black-and-white spotted calf.
Row 2 left to right: lilac kitten; peach corgi puppy; flamingo; snowy owl; tortoise with brown shell.
Row 3 left to right: sable dachshund; mint crocodile; yellow and brown pony; black-and-white skunk; tan quokka.
Row 4 left to right: blue jay; honey-coloured capybara with orange on head; pink butterfly; gray hippo; purple baby dragon.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## pixel/01.webp 至 20.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. Authentic LOW resolution retro 16 bit chibi pixel art matching the sample puppy, made of bold visible SQUARE pixel steps, dark brown stair-step outlines, flat colour blocks with 1-2 pixel shadows, no smooth curves, tiny pixel eyes and smiling faces, pink pixel cheeks. Tiny seated paws, big heads. The dog-like characters should have fluffy stepped outlines like the sample. No round backing, no background.
Row 1 left to right: orange tabby kitten; white long-eared rabbit holding a carrot; caramel floppy-eared poodle puppy; navy and white baby penguin; pale mint baby dinosaur.
Row 2 left to right: brown honey bear; calico kitten with a big grey patch over one eye; fluffy white sheep; orange fox with white-tipped tail; round gray koala.
Row 3 left to right: giant panda with bamboo; yellow chick; hedgehog with cinnamon spines; white baby seal; red squirrel with an acorn.
Row 4 left to right: spotted fawn; gray mouse holding yellow cheese; raccoon with bandit mask and ringed tail; white duckling; golden Shiba puppy.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## pixel/21.webp 至 40.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. Authentic LOW resolution retro 16 bit chibi pixel art matching the sample puppy, made of bold visible SQUARE pixel steps, dark brown stair-step outlines, flat colour blocks with 1-2 pixel shadows, no smooth curves, tiny pixel eyes and smiling faces, pink pixel cheeks. Tiny seated paws, big heads. The dog-like characters should have fluffy stepped outlines like the sample. No round backing, no background.
Row 1 left to right: blush pink piglet; tuxedo black kitten; chocolate and white spaniel; sea turtle; lavender baby elephant.
Row 2 left to right: white arctic fox; golden lion cub; red panda; striped bumblebee; green frog.
Row 3 left to right: tawny owl; white alpaca; ginger hamster; pink axolotl; yellow giraffe with spots.
Row 4 left to right: orange tiger cub; cream baby goat with little horns; brown otter with seashell; blue whale calf; gray lop-eared bunny.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```

## pixel/41.webp 至 60.webp

```text
Use case: stylized-concept. Asset type: one transparent 5-column by 4-row game atlas. The reference image(s) guide style ONLY. Draw a new complete rectangular landscape sprite sheet of EXACTLY 20 different adorable baby animals, 5 columns × 4 rows. Each animal is alone in its own equal-sized invisible square tile, centred on that tile. Align as a precise regular matrix, exactly 5 animals in EACH horizontal row. Maintain large clear transparent gaps. Each full body fits within 78% of tile ending above the lower tile edge. No overlaps. No dividers, no text, no numbers, no visible grid, no floor, no shadows, no background. Transparent alpha between every animal and around edges. Use front or slight three-quarter view, cheerful faces, equal visual sizes, all feet visible. Authentic LOW resolution retro 16 bit chibi pixel art matching the sample puppy, made of bold visible SQUARE pixel steps, dark brown stair-step outlines, flat colour blocks with 1-2 pixel shadows, no smooth curves, tiny pixel eyes and smiling faces, pink pixel cheeks. Tiny seated paws, big heads. The dog-like characters should have fluffy stepped outlines like the sample. No round backing, no background.
Row 1 left to right: gray wolf pup; lemon yellow canary with a small crest; striped chipmunk; pink octopus; black-and-white spotted calf.
Row 2 left to right: lilac kitten; peach corgi puppy; flamingo; snowy owl; tortoise with brown shell.
Row 3 left to right: sable dachshund; mint crocodile; yellow and brown pony; black-and-white skunk; tan quokka.
Row 4 left to right: blue jay; honey-coloured capybara with orange on head; pink butterfly; gray hippo; purple baby dragon.
Deliver only this single consistently spaced, landscape 5 by 4 atlas on true transparency.
```
