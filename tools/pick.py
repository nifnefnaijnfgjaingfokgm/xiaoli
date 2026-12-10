# Choose the reading of a multi-reading HSK word that a learner at that level needs.
import re

# Hand checks for common words where the dictionary's first reading is not the HSK one.
OVERRIDE = {'别': 'bié', '分': 'fēn', '干': 'gàn', '告诉': 'gào su', '喝': 'hē', '和': 'hé', '会': 'huì', '教': 'jiāo', '看': 'kàn', '累': 'lèi', '没': 'méi', '哪': 'nǎ', '说': 'shuō', '行': 'xíng', '雨': 'yǔ', '重': 'zhòng', '多少': 'duō shao', '起来': 'qǐ lai', '更': 'gèng', '故事': 'gù shi', '节': 'jié', '卡': 'kǎ', '为': 'wèi', '云': 'yún', '本事': 'běn shi', '合': 'hé', '胖': 'pàng', '生意': 'shēng yi', '里': 'lǐ', '数': 'shù'}

def score(f):
    y = f['i']['y']; m = ' '.join(f['m']).lower()
    s = 0
    if y[:1].isupper(): s -= 10
    if re.search(r'surname|variant of|old variant|archaic|used in |\(loanword\)|\(bound form\)|place name|abbr\. for|japanese', m): s -= 4
    if re.search(r'particle|measure word|modal', m): s += 2
    s += min(len(f['m']), 4) * 0.5
    return s

def pick(e):
    forms = e['f']
    if e['s'] in OVERRIDE:
        want = OVERRIDE[e['s']]
        for f in forms:
            if f['i']['y'] == want: return f
    return max(forms, key=score)
