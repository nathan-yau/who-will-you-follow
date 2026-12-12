# 隨機抽相 (photo-pick)

A small client-only app in the game inventory: pick a local folder (or several photos), press 抽一張, and a shuffle of thumbnails slows down and lands on a random photo, shown whole (contain) in the frame.

* Lives at `/games/photo-pick/`, linked from the hub `/` through `games/registry.json` -> `apps`. It is **not** a game of the night: no API, no TV/phone/admin pages, not selectable in 主持人.
* **Never uploads anything.** Photos are read in the browser only (File System Access `showDirectoryPicker` where supported, else `<input webkitdirectory>`; 「揀相片」 = plain multiple select, which is what iPhone / iPad Safari can do). Only image files are kept (subfolders up to 3 levels).
* 抽過嘅唔再抽 (default on): every photo is drawn once, then it reshuffles. 重新洗牌 resets by hand.
* Look: the big-tv audience scenery (`games/big-tv/img/bg-audience.jpg`), the jf open 粉圓 subset font (`games/big-tv/fonts`), shared character sprites (`shared/characters/character_02` / `09`: idle, running while shuffling), the meadow spark images, and the Who Will You Follow admin stylesheet for `.btn` / `.seg`. Nothing new was drawn. Those files are only read, never edited.
* No page scroll, nothing `position: fixed`; works from phone size to TV size.
