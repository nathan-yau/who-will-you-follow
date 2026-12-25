# fonts

`huninn-subset.woff2` — a subset of **jf open 粉圓 (jf-openhuninn 2.1)**, SIL Open Font License 1.1 (https://github.com/justfont/open-huninn-font). Used for the TV question text (canvas, `"Huninn TV"`), with the site font as fallback.

Subset = every character in `data/questions.json` + the TV / how-to texts + the 5,401 most frequently used traditional characters (Big5) + common Cantonese characters + ASCII / punctuation (5,680 characters). From the repository root run `python3 games/big-tv/tools/make-font.py /path/to/huninn.ttf shared/themes/cute-christmas/v1/fonts/huninn-subset.woff2` (fonttools + brotli).
