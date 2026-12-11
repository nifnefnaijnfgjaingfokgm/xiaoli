"""Build data/words.json from complete-hsk-vocabulary (MIT; meanings from CC-CEDICT, CC BY-SA 4.0).

Usage: python -I -X utf8 tools/build_words.py <complete.min.json> <out words.json>
Each row: [simplified, traditional, pinyin, meanings, hsk3 level (1-7, 7 = levels 7-9, 0 none),
           hsk2 level (0-6), frequency rank, other readings]
"""
import json, re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pick import pick

def merged(e):
    # Several dictionary entries can share a reading (e.g. traditional variants): join them.
    by = {}
    for f in e['f']:
        y = f['i']['y']
        if y in by:
            for m in f['m']:
                if m not in by[y]['m']: by[y]['m'].append(m)
        else:
            by[y] = {'i': f['i'], 't': f['t'], 'm': list(f['m'])}
    return list(by.values())

def clean(ms, n=4):
    out = []
    for m in ms:
        if re.match(r'(old |)variant of|surname ', m, re.I): continue
        m = re.sub(r'(?<=[㐀-鿿])\[[^\]]*\]', '', m)  # drop pinyin after hanzi: 的士[di1 shi4]
        m = re.sub(r'\|[^\s;,)]+', '', m)            # 繁|简 pairs -> simplified only
        if m and m not in out: out.append(m)
    return '; '.join(out[:n])

src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
rows = []
for e in d:
    forms = merged(e)
    f = pick({'s': e['s'], 'f': forms})
    lv = [int(l[1:]) for l in e['l'] if l[0] == 'n']
    ol = [int(l[1:]) for l in e['l'] if l[0] == 'o']
    others = [x['i']['y'] + ': ' + clean(x['m'], 2) for x in forms
              if x is not f and not x['i']['y'][:1].isupper() and clean(x['m'], 2)]
    mean = clean(f['m']) or clean(sum((x['m'] for x in forms), []))
    rows.append([e['s'], f['t'] if f['t'] != e['s'] else '', f['i']['y'], mean,
                 min(lv) if lv else 0, min(ol) if ol else 0, e.get('q', 0), others[:3]])
# Words whose only dictionary senses are "variant of …" get a meaning written here.
FIX = {"纪录": "record (a world record, say); to record", "纯朴": "simple and honest; unaffected", "火暴": "fiery (temper); lively, booming (business)", "得意扬扬": "very pleased with oneself; smug", "做证": "to testify; to give evidence", "贤惠": "kind and capable (traditionally said of a wife)", "啰唆": "long-winded; to nag; fussy"}
for r in rows:
    if not r[3] and r[0] in FIX: r[3] = FIX[r[0]]
# Everyday phrases the official lists split into single words.
EXTRA = [['你好', '', 'nǐ hǎo', 'hello; hi', 0, 0, 0, []],
         ['您好', '', 'nín hǎo', 'hello (polite)', 0, 0, 0, []],
         ['大家好', '', 'dà jiā hǎo', 'hello, everyone', 0, 0, 0, []]]
have = {r[0] for r in rows}
rows += [r for r in EXTRA if r[0] not in have]
rows.sort(key=lambda r: (r[4] or 99, r[6] or 10**7))
json.dump(rows, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'words;', sum(1 for r in rows if 1 <= r[4] <= 3), 'in HSK 1-3', os.path.getsize(dst), 'bytes')
