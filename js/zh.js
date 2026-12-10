// Pinyin, tones, word segmentation and speech for Mandarin.
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const MARKS = { 'ā': 1, 'á': 2, 'ǎ': 3, 'à': 4, 'ē': 1, 'é': 2, 'ě': 3, 'è': 4, 'ī': 1, 'í': 2, 'ǐ': 3, 'ì': 4,
  'ō': 1, 'ó': 2, 'ǒ': 3, 'ò': 4, 'ū': 1, 'ú': 2, 'ǔ': 3, 'ù': 4, 'ǖ': 1, 'ǘ': 2, 'ǚ': 3, 'ǜ': 4, 'ń': 2, 'ň': 3, 'ǹ': 4, 'ḿ': 2 };
const PLAIN = { 'ā': 'a', 'á': 'a', 'ǎ': 'a', 'à': 'a', 'ē': 'e', 'é': 'e', 'ě': 'e', 'è': 'e', 'ī': 'i', 'í': 'i', 'ǐ': 'i', 'ì': 'i',
  'ō': 'o', 'ó': 'o', 'ǒ': 'o', 'ò': 'o', 'ū': 'u', 'ú': 'u', 'ǔ': 'u', 'ù': 'u', 'ǖ': 'ü', 'ǘ': 'ü', 'ǚ': 'ü', 'ǜ': 'ü', 'ń': 'n', 'ň': 'n', 'ǹ': 'n', 'ḿ': 'm' };

export const syllables = py => py.trim().split(/\s+/).filter(Boolean);
export const toneOf = syl => { for (const c of syl.toLowerCase()) if (MARKS[c]) return MARKS[c]; return 5; };
export const plain = s => [...s.toLowerCase()].map(c => PLAIN[c] || c).join('');

// Pinyin with each syllable colored by tone.
export const colorPy = py => syllables(py).map(s => `<span class="t${toneOf(s)}">${esc(s)}</span>`).join(' ');
// Hanzi colored by the tone of their syllable (when the counts line up).
export function colorHz(word, py) {
  const ch = [...word], sy = syllables(py);
  if (ch.length !== sy.length) return esc(word);
  return ch.map((c, i) => `<span class="t${toneOf(sy[i])}">${esc(c)}</span>`).join('');
}

// Put a tone mark on a toneless syllable, following the standard placement rules.
export function mark(syl, tone) {
  if (tone === 5 || tone === 0) return syl;
  const T = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };
  const s = syl;
  let idx = s.search(/[ae]/);
  if (idx < 0) idx = s.indexOf('ou');
  if (idx < 0) { for (let i = s.length - 1; i >= 0; i--) if (T[s[i]]) { idx = i; break; } }
  if (idx < 0) return s;
  return s.slice(0, idx) + T[s[idx]][tone - 1] + s.slice(idx + 1);
}

// Does a typed answer match the pinyin? Accepts tone marks or tone numbers, any spacing,
// v for ü, and leaving out the neutral tone. With strict false, tones are ignored.
export function pyMatches(input, expected, strict = true) {
  const norm = s => s.toLowerCase().replace(/v/g, 'ü').replace(/u:/g, 'ü');
  const inp = norm(input), exp = norm(expected);
  const letters = s => plain(s).replace(/[^a-zü]/g, '');
  if (letters(inp) !== letters(exp)) return false;
  if (!strict) return true;
  const want = syllables(exp).map(toneOf).filter(t => t !== 5).join('');
  const got = /\d/.test(inp)
    ? (inp.match(/\d/g) || []).filter(t => t !== '5' && t !== '0').join('')
    : [...inp].map(c => MARKS[c]).filter(Boolean).join('');
  return want === got;
}

// ---- dictionary and segmentation ----
export function makeDict(rows) {
  const byWord = new Map(), charPy = new Map();
  for (const r of rows) {
    const e = { s: r[0], t: r[1], py: r[2], m: r[3], lv: r[4], ol: r[5], f: r[6], other: r[7] };
    if (!byWord.has(e.s)) byWord.set(e.s, e);
  }
  // Each character's usual reading: from single-character words first, then from inside longer words.
  for (const e of byWord.values()) if ([...e.s].length === 1) charPy.set(e.s, e.py);
  for (const e of byWord.values()) {
    const ch = [...e.s], sy = syllables(e.py);
    if (ch.length === sy.length) ch.forEach((c, i) => { if (!charPy.has(c) && toneOf(sy[i]) !== 5) charPy.set(c, sy[i].toLowerCase()); });
  }
  const maxLen = Math.max(...[...byWord.keys()].map(w => [...w].length));
  return { byWord, charPy, maxLen: Math.min(maxLen, 8) };
}

// Words a text needs that the HSK list lacks (names, places): [[word, pinyin, meaning], ...]
export function addWords(dict, list = []) {
  for (const [s, py, m] of list) if (!dict.byWord.has(s)) dict.byWord.set(s, { s, t: '', py, m, lv: 0, ol: 0, f: 0, other: [] });
}

const HAN = /\p{Script=Han}/u;
const tok = (dict, w) => { const e = dict.byWord.get(w); return e ? { text: w, e, py: e.py } : { text: w, py: dict.charPy.get(w) || '' }; };

// Greedy longest match over a run of hanzi, from the left or from the right.
function mm(ch, dict, fromRight) {
  const out = [];
  if (!fromRight) {
    for (let i = 0; i < ch.length;) {
      let n = Math.min(dict.maxLen, ch.length - i);
      while (n > 1 && !dict.byWord.has(ch.slice(i, i + n).join(''))) n--;
      out.push(ch.slice(i, i + n).join('')); i += n;
    }
  } else {
    for (let j = ch.length; j > 0;) {
      let n = Math.min(dict.maxLen, j);
      while (n > 1 && !dict.byWord.has(ch.slice(j - n, j).join(''))) n--;
      out.unshift(ch.slice(j - n, j).join('')); j -= n;
    }
  }
  return out;
}

// Two-way maximum matching: take the reading with fewer words, then fewer unknown single
// characters, preferring the right-to-left result on a tie (it fixes 新房子 → 新 房子).
function segRun(run, dict) {
  const ch = [...run], f = mm(ch, dict, false), b = mm(ch, dict, true);
  const singles = s => s.filter(w => [...w].length === 1 && !dict.byWord.has(w)).length;
  let best = f.length < b.length ? f : b.length < f.length ? b : singles(f) < singles(b) ? f : b;
  // A number or 这/那/每/几 followed by 个人 is "number + 个 + 人", not 个人 "individual".
  const out = [];
  best.forEach(w => {
    const prev = out[out.length - 1];
    if (w.startsWith('个') && w.length > 1 && prev && /[一二三四五六七八九十两几这那每]$/.test(prev)) { out.push('个'); out.push(...mm([...w.slice(1)], dict, false)); }
    else out.push(w);
  });
  return out;
}

export function segment(text, dict) {
  const out = [];
  for (const part of text.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) || []) {
    if (!HAN.test(part)) { out.push({ text: part }); continue; }
    for (const w of segRun(part, dict)) out.push(tok(dict, w));
  }
  return out;
}

// ---- speech ----
let voice = null;
export const voiceReady = new Promise(ok => {
  if (!('speechSynthesis' in window)) return ok(null);
  const find = () => {
    const vs = speechSynthesis.getVoices();
    voice = vs.find(v => /^zh[-_]CN/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang) && !/HK|TW/i.test(v.lang)) || null;
    return vs.length;
  };
  if (find()) return ok(voice);
  speechSynthesis.onvoiceschanged = () => { find(); ok(voice); };
  setTimeout(() => ok(voice), 1500);
});
export function say(text, rate = 0.8) {
  if (!voice) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.rate = rate;
  speechSynthesis.speak(u);
  return true;
}
export const hasVoice = () => !!voice;

// ---- stroke order (Hanzi Writer, loaded only when needed) ----
let hwP;
export const loadWriter = () => hwP ??= new Promise((ok, no) => {
  if (window.HanziWriter) return ok(window.HanziWriter);
  const s = document.createElement('script');
  s.src = 'vendor/hanzi-writer.min.js';
  s.onload = () => ok(window.HanziWriter); s.onerror = () => { hwP = null; no(new Error('stroke tool failed to load')); };
  document.head.append(s);
});
