// Pinyin and tones (js/zh.js): what typed answers and the tone drill rely on.
import { test, eq, ok } from './t.js';
import { toneOf, mark, pyMatches, syllables, plain } from '../js/zh.js';

test('zh: tones of syllables', () => {
  eq(['mā', 'má', 'mǎ', 'mà', 'ma', 'lǜ', 'ér'].map(toneOf), [1, 2, 3, 4, 5, 4, 2]);
  eq(syllables(' nǐ  hǎo '), ['nǐ', 'hǎo']); eq(plain('Nǚ'), 'nü');
});

test('zh: tone marks go where the rules put them', () => {
  eq([mark('hao', 3), mark('gou', 3), mark('gui', 4), mark('liu', 2), mark('lüe', 4), mark('xie', 4), mark('er', 2), mark('de', 5)],
     ['hǎo', 'gǒu', 'guì', 'liú', 'lüè', 'xiè', 'ér', 'de']);
});

test('zh: typed pinyin, with tone numbers or marks', () => {
  ok(pyMatches('ni3 hao3', 'nǐ hǎo'), 'numbers'); ok(pyMatches('nǐhǎo', 'nǐ hǎo'), 'marks, no space');
  ok(!pyMatches('ni2 hao3', 'nǐ hǎo'), 'wrong tone'); ok(pyMatches('ni2 hao3', 'nǐ hǎo', false), 'right sounds');
  ok(pyMatches('lv4', 'lǜ'), 'v for ü'); ok(pyMatches('xie4xie', 'xiè xie'), 'neutral tone left out');
  ok(!pyMatches('ni hao ma', 'nǐ hǎo', false), 'different sounds');
});
