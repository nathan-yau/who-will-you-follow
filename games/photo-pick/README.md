# 隨機抽相 (photo-pick)

A small client-only app in the game inventory: pick a local folder (or several photos), press 抽一張, and a shuffle of thumbnails slows down and lands on a random photo, shown whole (contain) in the frame.

* Open `/games/photo-pick/` directly or use the 主持人工具 link on the signed-in platform admin page. This local tool works independently from the platform API.
* **Never uploads anything.** Photos are read in the browser only (File System Access `showDirectoryPicker` where supported, else `<input webkitdirectory>`; 「揀相片」 = plain multiple select, which is what iPhone / iPad Safari can do). Only image files are kept (subfolders up to 3 levels).
* 抽過嘅唔再抽 (default on): every photo is drawn once, then it reshuffles. 重新洗牌 resets by hand.
* The app uses the last theme selected on this device, or the default on first visit. The pack supplies the audience backdrop, typeface and two decorative sparks. Characters still use `shared/characters/` and retain their idle and running frames.
* No page scroll, nothing `position: fixed`; works from phone size to TV size.
