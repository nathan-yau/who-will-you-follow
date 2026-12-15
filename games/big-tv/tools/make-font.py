#!/usr/bin/env python3
"""Subset jf open 粉圓 (OFL) to woff2 for the TV question text: every character in data/questions.json + the TV / how-to texts
+ the 5,401 most frequently used traditional characters (Big5) + common Cantonese characters + ASCII / punctuation.
usage: python3 tools/make-font.py /path/to/huninn.ttf [destination.woff2]   (needs fonttools + brotli)"""
import json, sys, os
from fontTools import subset
src = sys.argv[1] if len(sys.argv) > 1 else '/workspace/fonts/huninn.ttf'
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
chars = set(chr(c) for c in range(0x20, 0x7F))
d = json.load(open(os.path.join(root, 'data/questions.json'), encoding='utf8'))
for c in d['categories']:
    chars |= set(c['name'])
    for q in c['questions']: chars |= set(q['answer'] + q.get('category', '') + q.get('era', ''))
for f in ('js/common.js', 'js/tv.js', 'tv/index.html'):
    chars |= set(ch for ch in open(os.path.join(root, f), encoding='utf8').read() if ord(ch) > 0x7F)
for hi in range(0xA4, 0xC7):                      # Big5 frequently used characters
    for lo in list(range(0x40, 0x7F)) + list(range(0xA1, 0xFF)):
        try: chars.add(bytes([hi, lo]).decode('big5'))
        except Exception: pass
chars |= set('冇嘅咗啲哋唔喺嚟係佢嗰睇咁啱喇咩嘢乜嘥攞揾搵俾畀噏嘞囉啩嗮冧揼踭屌噉啫㗎嘅囖嚿篤吖呀喎啵唞瞓諗曉話')   # common Cantonese characters (HKSCS)
chars |= set('，。！？、；：「」『』（）【】《》〈〉—…·～﹏ ‧　０１２３４５６７８９')
o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']; o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]; o.notdef_outline = True
f = subset.load_font(src, o); s = subset.Subsetter(o); s.populate(text=''.join(sorted(chars))); s.subset(f)
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(root, '../../shared/themes/meadow/v1/fonts/huninn-subset.woff2')
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
subset.save_font(f, out, o)
print(len(chars), 'chars ->', out, os.path.getsize(out) // 1024, 'KB')
