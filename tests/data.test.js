// The word list, grammar lessons and texts: shapes the pages rely on, so a bad edit is caught before it goes live.
import { test, eq, ok, load } from './t.js';
import { syllables } from '../js/zh.js';

test('data: words have characters, pinyin, a meaning and a level', async () => {
  const w = await load('../data/words.json'), bad = w.filter(r => !r[0] || typeof r[2] !== 'string' || !r[2] || !r[3] || typeof r[4] !== 'number' || r[4] < 0 || r[4] > 7);
  ok(w.length > 10000, `${w.length} words`); eq(bad.slice(0, 3), [], 'malformed rows');
  // Pinyin has one syllable per character, apart from a few words with letters or erhua.
  const off = w.filter(r => r[4] >= 1 && r[4] <= 6 && /^[\p{Script=Han}]+$/u.test(r[0]) && syllables(r[2]).length !== [...r[0]].length);
  ok(off.length < w.length * 0.02, `${off.length} HSK words whose syllables don't line up, e.g. ${off.slice(0, 3).map(r => r[0]).join(' ')}`);
  for (let l = 1; l <= 6; l++) ok(w.some(r => r[4] === l), 'words at HSK ' + l);
});

test('data: grammar lessons have an id, a pattern, a level and examples', async () => {
  const g = await load('../data/grammar.json'), ids = new Set();
  for (const l of g) {
    ok(l.id && !ids.has(l.id), 'unique id ' + l.id); ids.add(l.id);
    ok(l.t && l.p && l.n && l.lv >= 1 && l.lv <= 6, 'fields of ' + l.id);
    ok(l.ex.length >= 2 && l.ex.every(([zh, en]) => /[。！？]$/.test(zh) && en), 'examples of ' + l.id);
  }
  const zh = g.flatMap(l => l.ex.map(e => e[0])); eq(zh.length, new Set(zh).size, 'every example sentence is different (they are card ids)');
});

test('data: texts have a level, an English version and answerable questions', async () => {
  const t = await load('../data/texts.json'), ids = new Set();
  for (const x of t) {
    ok(x.id && !ids.has(x.id), 'unique id ' + x.id); ids.add(x.id);
    ok(x.lv >= 1 && x.title && x.en_title && x.text && x.en, 'fields of ' + x.id);
    ok(x.text.split('\n').length === x.en.split('\n').length, 'paragraphs line up in ' + x.id);
    ok(x.qs.length >= 2 && x.qs.every(q => q.q && q.o.length >= 3 && new Set(q.o).size === q.o.length), 'questions of ' + x.id);
  }
});
