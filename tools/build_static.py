"""Pages that search engines can read: the app itself uses #/ links, which search engines don't index.

Writes p/ (an index, word lists for every level, a page per HSK 1-4 word, grammar lesson and reading text) and
sitemap.xml. Each page links into the app. Run after changing anything in data/:
    python -I -X utf8 tools/build_static.py
"""
import html, json, re, shutil
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote

SITE = Path(__file__).resolve().parent.parent
OUT = SITE / 'p'
BASE = 'https://nifnefnaijnfgjaingfokgm.github.io/xiaoli/'
WORD_LEVELS = (1, 2, 3, 4)   # levels whose words get a page of their own
LIST_SIZE = 1200             # longer word lists are split into parts
E = lambda s: html.escape(str(s), quote=True)
lv_name = lambda l: 'HSK 7–9' if l == 7 else f'HSK {l}'
zh = lambda s: f'<span lang="zh-CN">{E(s)}</span>'

CSS = """body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:1rem;color:#2a1d17;background:#fbf6ea}
a{color:#b02e24}h1{font-size:1.6rem;line-height:1.3}h2{font-size:1.2rem;margin:.3rem 0}.big{font:4rem/1.2 "Noto Serif SC","Songti SC",SimSun,serif;margin:.2rem 0}
.box{background:#fffdf6;border:1px solid #e8dcc4;border-radius:10px;padding:.6rem 1rem;margin:.8rem 0;overflow-x:auto}.muted{color:#6d5e54;font-size:.9rem}
.cta{display:inline-block;background:#b02e24;color:#fff;padding:.45rem .9rem;border-radius:8px;text-decoration:none;font-weight:600}
.ex{margin:.5rem 0}.ex p{margin:0}.zh{font-size:1.25rem}table{border-collapse:collapse;width:100%}td{border-top:1px solid #e8dcc4;padding:.25rem .5rem .25rem 0;vertical-align:top}
td:nth-child(-n+2){white-space:nowrap}.nav{display:flex;justify-content:space-between;gap:1rem}
@media(prefers-color-scheme:dark){body{background:#12161f;color:#ece4d6}.box{background:#1b212d;border-color:#333c4c}a{color:#ff9a8a}.cta{color:#fff}.muted{color:#b0a698}td{border-color:#333c4c}}
"""
# Counts the visit like the app does: the section only (/xiaoli/p/word/), never which word.
COUNT = """// Anonymous visit counts (GoatCounter: no cookies). Sends the section only, never which page in it; off on localhost.
(function () {
  if (/^(localhost|127\\.|\\[::1\\]$)/.test(location.hostname)) return;
  var section = location.pathname.replace(/[^/]*$/, '');
  window.goatcounter = { path: section, title: section, referrer: function (r) { return r.indexOf(location.origin) === 0 ? '' : r; } };
  var e = document.createElement('script');
  e.async = true; e.dataset.goatcounter = 'https://mendbej.goatcounter.com/count'; e.src = 'https://gc.zgo.at/count.js';
  document.head.appendChild(e);
})();
"""

# ---- the same segmentation as js/zh.js, for pinyin under sentences ----
TONED = re.compile('[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿ]')
HAN = re.compile('[㐀-鿿]+|[^㐀-鿿]+')


class Dict:
    def __init__(self, rows):
        self.words, self.chars = {}, {}
        for r in rows: self.words.setdefault(r[0], r[2])
        for w, py in self.words.items():
            if len(w) == 1: self.chars[w] = py
        for w, py in self.words.items():
            sy = py.split()
            if len(w) == len(sy):
                for c, s in zip(w, sy):
                    if c not in self.chars and TONED.search(s.lower()): self.chars[c] = s.lower()
        self.max = min(8, max(map(len, self.words)))

    def mm(self, t, right):
        out = []
        while t:
            n = min(self.max, len(t))
            while n > 1 and (t[-n:] if right else t[:n]) not in self.words: n -= 1
            if right: out.insert(0, t[-n:]); t = t[:-n]
            else: out.append(t[:n]); t = t[n:]
        return out

    def seg(self, run):
        f, b = self.mm(run, False), self.mm(run, True)
        singles = lambda s: sum(len(w) == 1 and w not in self.words for w in s)
        best = f if len(f) < len(b) else b if len(b) < len(f) else f if singles(f) < singles(b) else b
        out = []
        for w in best:
            if w[0] == '个' and len(w) > 1 and out and out[-1][-1] in '一二三四五六七八九十两几这那每': out += ['个'] + self.mm(w[1:], False)
            else: out.append(w)
        return out

    def tokens(self, text):
        return [w for part in HAN.findall(text) for w in (self.seg(part) if '㐀' <= part[0] <= '鿿' else [part])]

    def pinyin(self, text):
        punct = str.maketrans('，。？！：；、“”（）', ',.?!:;,""()')
        out = ''
        for w in self.tokens(text):
            if '㐀' <= w[0] <= '鿿':
                py = self.words.get(w) or ' '.join(self.chars.get(c, c) for c in w)
                # One word is written together: an apostrophe before a vowel, and names keep their space
                py = re.sub(r" (?=[a-zêüāáǎàēéěèōóǒò])", '', re.sub(r' (?=[aāáǎàoōóǒòeēéěè])', "'", py))
                out += ('' if not out or out[-1] in ' \n(' else ' ') + py
            else: out += w.translate(punct)
        out = re.sub(r'([,.?!:;])(?=[^\s"),.?!])', r'\1 ', out)
        return re.sub(r'(^|[.?!]\s+)(\w)', lambda m: m[1] + m[2].upper(), out)


urls = []


def page(path, title, desc, body):
    """Write one page. path is relative to the site, e.g. p/word/你好.html"""
    up = '../' * path.count('/')
    url = quote(re.sub(r'index\.html$', '', path))
    doc = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{E(title)}</title><meta name="description" content="{E(desc)}"><link rel="canonical" href="{BASE}{url}">
<link rel="icon" href="{up}icon.svg" type="image/svg+xml"><link rel="stylesheet" href="{up}p/p.css"><script src="{up}p/count.js" defer></script></head><body>
<p class="muted"><a href="{up}">Xiaoli 小鲤</a> · <a href="{up}p/">All words, grammar and texts</a></p>
{body}
<p class="muted">Word data: complete-hsk-vocabulary (MIT) and CC-CEDICT (CC BY-SA 4.0). Lessons and texts were written for this site and have not yet been reviewed by a native teacher. <a href="{up}#/about">Sources, and how to flag a mistake</a>.<br>© 2026 Xiaoli. All rights reserved, except <a href="{up}#/about">openly licensed data</a>.</p>
</body></html>
"""
    f = SITE / path
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(doc, 'utf-8', newline='\n')
    urls.append(url)


def clip(s, n):
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0].rstrip(' ,;:.(') + '…'


def main():
    load = lambda n: json.loads((SITE / 'data' / f'{n}.json').read_text('utf-8'))
    rows, grammar, texts = load('words'), load('grammar'), load('texts')
    d = Dict(rows)
    by = {}
    for r in rows: by.setdefault(r[0], r)
    shutil.rmtree(OUT, ignore_errors=True); OUT.mkdir()
    (OUT / 'p.css').write_text(CSS, 'utf-8', newline='\n'); (OUT / 'count.js').write_text(COUNT, 'utf-8', newline='\n')
    urls.append('')

    paged = [r for r in by.values() if r[4] in WORD_LEVELS or r[0] in ('你好', '您好', '大家好')]
    has = {r[0] for r in paged}
    link = lambda w, up: f'<a lang="zh-CN" href="{up}word/{quote(w)}.html">{E(w)}</a>' if w in has else zh(w)
    table = lambda rs, up: '<table>' + ''.join(f'<tr><td class="zh">{link(r[0], up)}</td><td>{E(r[2])}</td><td>{E(r[3])}</td></tr>' for r in rs) + '</table>'
    example = lambda s, en: f'<div class="ex"><p class="zh" lang="zh-CN">{E(s)}</p><p>{E(d.pinyin(s))}</p><p class="muted">{E(en)}</p></div>'

    # Which sentences and texts use a word
    used, read = defaultdict(list), defaultdict(list)
    for g in grammar:
        for s, en in g['ex']:
            for w in set(d.tokens(s)): used[w].append((s, en, g))
    tdict = {}
    for t in texts:
        td = tdict[t['id']] = Dict(rows + [[n[0], '', n[1]] for n in t.get('names', [])])
        for w in set(td.tokens(t['text'])): read[w].append(t)
    holding = defaultdict(list)
    for r in by.values():
        for c in set(r[0]): holding[c].append(r)

    for r in paged:
        w, trad, py, mean, lv, old, _, other = r
        lvl = lv_name(lv) if lv else 'Everyday phrase'
        facts = [lvl + (' (HSK 3.0)' if lv else '')] + ([f'HSK {old} (2.0)'] if old else [])
        body = f"""<h1>{zh(w)} ({E(py)}): {E(clip(mean, 90))}</h1>
<div class="box"><div class="big" lang="zh-CN">{E(w)}</div><p><b>Pinyin:</b> {E(py)}</p><p><b>Meaning:</b> {E(mean)}</p>"""
        if trad: body += f'<p><b>Traditional:</b> <span lang="zh-TW">{E(trad)}</span></p>'
        if other: body += f'<p><b>Other readings:</b> {E(" · ".join(other))}</p>'
        body += f'<p class="muted">{" · ".join(facts)}</p></div>'
        body += f'<p><a class="cta" href="../../#/w/{quote(w)}">Hear {E(w)}, see its stroke order and review it</a></p>'
        if used[w]: body += '<div class="box"><h2>Example sentences</h2>' + ''.join(example(s, en) + f'<p class="muted">Grammar: <a href="../grammar/{g["id"]}.html">{E(g["t"])}</a></p>' for s, en, g in used[w][:4]) + '</div>'
        parts = [by[c] for c in dict.fromkeys(w) if c in by and c != w]
        if parts: body += f'<div class="box"><h2>Characters in {zh(w)}</h2>{table(parts, "../")}</div>'
        # Related words: those sharing a character, easiest and most common first
        rel = {x[0]: x for c in w for x in holding[c] if x[0] != w and len(x[0]) > 1 and x[4]}
        rel = sorted(rel.values(), key=lambda x: (x[4], x[6] or 10**7))[:12]
        if rel: body += f'<div class="box"><h2>Words that share a character with {zh(w)}</h2>{table(rel, "../")}</div>'
        if read[w]: body += f'<p>Read {zh(w)} in a short text: ' + ' · '.join(f'<a href="../text/{t["id"]}.html">{zh(t["title"])} ({E(t["en_title"])})</a>' for t in read[w][:4]) + '</p>'
        page(f'p/word/{w}.html', f'{w} ({py}): {clip(mean, 60)} – {lvl} Chinese word | Xiaoli',
             f'{w} is pronounced {py} and means {clip(mean, 110)}. {lvl}' + (' vocabulary' if lv else '') + (', with example sentences.' if used[w] else ', with related words.'), body)

    for i, g in enumerate(grammar):
        l = lv_name(g['lv'])
        prev, nxt = grammar[i - 1] if i else None, grammar[i + 1] if i + 1 < len(grammar) else None
        body = f"""<h1>{E(g['t'])}</h1><div class="box"><p><b>Pattern:</b> {zh(g['p'])}</p><p>{E(g['n'])}</p><p class="muted">{l} grammar</p></div>
<div class="box"><h2>Examples</h2>{''.join(example(s, en) for s, en in g['ex'])}</div>
<p><a class="cta" href="../../#/grammar/{g['id']}">Hear the examples and rebuild the sentences</a></p>
<p class="nav"><span>{f'<a href="{prev["id"]}.html">← {E(prev["t"])}</a>' if prev else ''}</span><span>{f'<a href="{nxt["id"]}.html">{E(nxt["t"])} →</a>' if nxt else ''}</span></p>"""
        page(f'p/grammar/{g["id"]}.html', f'{g["t"]} – {l} Chinese grammar | Xiaoli', clip(f'{l} Chinese grammar: {g["p"]}. {g["n"]}', 155), body)

    for t in texts:
        l, td = lv_name(t['lv']), tdict[t['id']]
        paras = ''.join(f'<div class="ex"><p class="zh" lang="zh-CN">{E(p)}</p><p class="muted">{E(td.pinyin(p))}</p></div>' for p in t['text'].split('\n'))
        qs = ''.join(f'<li lang="zh-CN">{E(q["q"])} <span class="muted">({E(" / ".join(sorted(q["o"])))})</span></li>' for q in t['qs'])
        body = f"""<h1>{zh(t['title'])}: {E(t['en_title'])}</h1><p class="muted">{l} reading text</p>
<div class="box">{paras}</div><div class="box"><h2>English</h2>{''.join(f'<p>{E(p)}</p>' for p in t['en'].split(chr(10)))}</div>
<div class="box"><h2>Questions</h2><ol>{qs}</ol></div>
<p><a class="cta" href="../../#/read/{t['id']}">Read it with tap-to-look-up words and answers</a></p>
<p class="muted">Pinyin shows each word's dictionary tones. Tone changes in speech (一, 不 and two third tones in a row) are not marked.</p>"""
        page(f'p/text/{t["id"]}.html', f'{t["title"]} ({t["en_title"]}) – {l} Chinese reading | Xiaoli',
             f'{l} Chinese reading practice: {t["title"]}, “{t["en_title"]}”. Short original text with pinyin, English and questions.', body)

    index = '<h1>Chinese words, grammar and reading texts for HSK 1–9</h1><p><a class="cta" href="../">Open Xiaoli</a></p>'
    for l in range(1, 8):
        ws = [r for r in by.values() if r[4] == l]
        n = -(-len(ws) // LIST_SIZE)
        names = [f'hsk-{"7-9" if l == 7 else l}' + (f'-{k + 1}' if k else '') for k in range(n)]
        part = lambda k: f', part {k + 1} of {n}' if n > 1 else ''
        for k, name in enumerate(names):
            links = '<p>' + ' · '.join(f'<b>Part {j + 1}</b>' if j == k else f'<a href="{x}.html">Part {j + 1}</a>' for j, x in enumerate(names)) + '</p>' if n > 1 else ''
            body = f"""<h1>{lv_name(l)} word list{part(k)}</h1><p>All {len(ws):,} {lv_name(l)} words (HSK 3.0) with pinyin and meanings, most common first.</p>
<p><a class="cta" href="../../#/review/hsk/{l}">Study them with spaced review</a></p>{links}<div class="box">{table(ws[k * LIST_SIZE:(k + 1) * LIST_SIZE], '../')}</div>{links}"""
            page(f'p/list/{name}.html', f'{lv_name(l)} vocabulary list: {len(ws):,} words with pinyin{part(k)} | Xiaoli',
                 f'The {lv_name(l)} word list (HSK 3.0): {len(ws):,} Chinese words with pinyin and English meanings, most common first{part(k)}.', body)
        gl, tl = [g for g in grammar if g['lv'] == l], [t for t in texts if t['lv'] == l]
        index += f'<div class="box"><h2>{lv_name(l)}</h2><p>' + ' · '.join(f'<a href="list/{x}.html">{f"{len(ws):,} words" if not k else f"part {k + 1}"}</a>' for k, x in enumerate(names)) + '</p>'
        if gl: index += '<p><b>Grammar</b></p><ul>' + ''.join(f'<li><a href="grammar/{g["id"]}.html">{E(g["t"])}</a></li>' for g in gl) + '</ul>'
        if tl: index += '<p><b>Reading</b></p><ul>' + ''.join(f'<li><a href="text/{t["id"]}.html">{zh(t["title"])}: {E(t["en_title"])}</a></li>' for t in tl) + '</ul>'
        index += '</div>'
    index += '<p>Everyday phrases: ' + ' · '.join(link(w, '') for w in ('你好', '您好', '大家好') if w in has) + '</p>'
    page('p/index.html', 'HSK word lists, Chinese grammar and reading texts | Xiaoli', 'HSK 3.0 word lists for every level with pinyin and meanings, plus Chinese grammar lessons and short reading texts.', index)

    (SITE / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'<url><loc>{BASE}{u}</loc></url>\n' for u in urls) + '</urlset>\n', 'utf-8', newline='\n')
    print(f'{len(paged)} words, {len(grammar)} grammar, {len(texts)} texts; {len(urls)} addresses in sitemap.xml')


if __name__ == '__main__': main()
