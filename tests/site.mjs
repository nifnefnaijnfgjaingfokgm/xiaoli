// What tests/browser.mjs checks on this site: the pages to open, and a simulated answer log for Insights.
export const SITE_CHECKS = {
  pages: ['#/review', '#/play', '#/play/daily', '#/play/rush', '#/play/match', '#/write', '#/hsk/1', '#/w/%E5%AD%A6', '#/grammar', '#/grammar/shi', '#/read', '#/tones', '#/stats', '#/about', '#/placement'],
  insightsText: ['Tone mix-ups', 'Typed pinyin'],
  weakness: /3rd/,
  // 900 answers over 8 days on 120 HSK 1–2 words; words with a 3rd-tone syllable are missed far more often.
  seed: async () => {
    const rows = await fetch('data/words.json').then(r => r.json());
    const words = rows.filter(r => r[4] >= 1 && r[4] <= 2 && /^[\p{Script=Han}]+$/u.test(r[0]) && r[2].split(' ').length === [...r[0]].length).slice(0, 120);
    const tone = s => { const m = { 'ā': 1, 'á': 2, 'ǎ': 3, 'à': 4, 'ē': 1, 'é': 2, 'ě': 3, 'è': 4, 'ī': 1, 'í': 2, 'ǐ': 3, 'ì': 4, 'ō': 1, 'ó': 2, 'ǒ': 3, 'ò': 4, 'ū': 1, 'ú': 2, 'ǔ': 3, 'ù': 4, 'ǖ': 1, 'ǘ': 2, 'ǚ': 3, 'ǜ': 4 }; for (const c of s) if (m[c]) return m[c]; return 5; };
    let x = 7; const r = () => (x = (x * 16807) % 2147483647) / 2147483647;
    const hard = words.map(() => (r() - 0.5) * 1.2), e = [], t0 = Date.now() - 9 * 864e5;
    for (let k = 0; k < 900; k++) {
      const i = Math.floor(r() * words.length), w = words[i], tones = w[2].split(' ').map(tone).join(''), has3 = tones.includes('3');
      const p = 1 / (1 + Math.exp(-(Math.log(0.12 / 0.88) + hard[i] + (has3 ? 1.6 : 0)))), miss = r() < p, t = t0 + Math.floor(k / 112) * 864e5 + (k % 112) * 20e3;
      const kind = ['r', 'tone', 'meaning'][k % 3];
      if (kind === 'r') e.push([t, w[0], 'r', miss ? 1 : 3, 3000, k % 6 ? null : (miss ? 'ni3' : w[2]), k % 6 ? null : w[2], { st: 2 }]);
      else if (kind === 'tone') e.push([t, w[0], 'tone', miss ? 0 : 1, 2500, miss ? tones.replace(/3/g, '2') : tones, tones]);
      else e.push([t, w[0], 'meaning', miss ? 0 : 1, 2000, miss ? words[(i + 1) % words.length][0] : w[0], w[0]]);
    }
    localStorage.setItem('xiaoli-log', JSON.stringify({ v: 1, e }));
  },
};
