import { S, save, reset, replaceAll, grade, undo, canUndo, preview, isDue, isQueuedNew, isLearned, newToday, stats } from './store.js';
import { createPad } from './pad.js';
import { createPond } from './pond.js';
import { createPrefs } from './prefs.js';
import { record, scoreTones, renderScore, surfaceTones } from './tonecheck.js';
const prefs = createPrefs({ key: 'xiaoli', site: 'xiaoli', extraKeys: [['Enter', 'Check your answer'], ['P', 'Play the word again (after the answer shows)']] });
import * as Log from './log.js';
import * as Feedback from './feedback.js';
Log.init('xiaoli-log');
import { esc, colorPy, colorHz, syllables, toneOf, plain, mark, pyMatches, makeDict, segment, addWords, voiceReady, say, hasVoice, loadWriter } from './zh.js';

const app = document.getElementById('app');
const $ = (s, el = document) => el.querySelector(s);
const LEVELS = [1, 2, 3, 4, 5, 6, 7];
const lvName = l => l === 7 ? 'HSK 7–9' : 'HSK ' + l;
// Official HSK 3.0 (2021) entry counts per level, and the new characters each level adds.
const HSK_WORDS = { 1: 500, 2: 772, 3: 973, 4: 1000, 5: 1071, 6: 1140, 7: 5636 };
const HSK_CHARS = { 1: 300, 2: 300, 3: 300, 4: 300, 5: 300, 6: 300, 7: 1200 };
let newCharsMemo;
const newChars = l => {
  if (!newCharsMemo) {
    newCharsMemo = {}; const seen = new Set();
    for (const x of LEVELS) {
      const n = new Set();
      for (const r of rows) if (r[4] === x) for (const c of r[0]) if (/\p{Script=Han}/u.test(c) && !seen.has(c)) n.add(c);
      n.forEach(c => seen.add(c)); newCharsMemo[x] = n.size;
    }
  }
  return newCharsMemo[l];
};

// Carp → dragon: ranks by the number of words learned (reviewed at least once into a day or more).
const RANKS = [[0, '鱼苗', 'Fry'], [50, '小鲤', 'Little carp'], [150, '红鲤', 'Red carp'], [300, '金鲤', 'Golden carp'],
  [600, '逆流', 'Upstream swimmer'], [1200, '龙门', 'At the Dragon Gate'], [2500, '龙', 'Dragon']];
const learnedCount = () => Object.entries(S.cards).filter(([k, c]) => k.startsWith('w:') && isLearned(c)).length;
const rankOf = n => { let r = 0; RANKS.forEach((x, i) => { if (n >= x[0]) r = i; }); return r; };

// ---- data ----
let rows, dict, texts, grammar, G, charT, fun;
const loadData = () => Promise.all([
  fetch('data/words.json').then(r => r.json()),
  fetch('data/texts.json').then(r => r.json()),
  fetch('data/grammar.json').then(r => r.json()),
  fetch('data/fun.json').then(r => r.json())
]).then(([w, t, g, f]) => {
  fun = f; rows = w; dict = makeDict(w); texts = t; grammar = g;
  // Grammar example sentences, by their Chinese text, for review cards.
  G = new Map(); for (const l of g) for (const [zh, en] of l.ex) G.set(zh, { zh, en, lesson: l });
  // Character-by-character traditional forms, for text that isn't a whole dictionary word.
  // Each character takes its most common traditional form across all words (so 家 stays 家, not the rarer 傢).
  const counts = new Map();
  for (const r of w) { const a = [...r[0]], b = [...(r[1] || r[0])]; if (a.length === b.length) a.forEach((c, i) => { const m = counts.get(c) || counts.set(c, new Map()).get(c); m.set(b[i], (m.get(b[i]) || 0) + 1); }); }
  charT = new Map();
  for (const [c, m] of counts) { const best = [...m].sort((x, y) => y[1] - x[1])[0][0]; if (best !== c) charT.set(c, best); }
});
// ---- themes ----
const TKEY = 'xiaoli-theme';
const THEMES = [['auto', 'Match my device', '◐', ['#fbf6ea', '#0f1726', '#c8372d', '#f06b5f']], ['xuanzhi', '宣纸 Rice paper', '📜', ['#fbf6ea', '#2a1d17', '#c8372d', '#b8860b']],
  ['yechi', '夜池 Night pond', '🌙', ['#0f1726', '#ece6da', '#f06b5f', '#f2c14e']], ['chunjie', '春节 New Year', '🧧', ['#7d1414', '#fff3d6', '#ffd166', '#931c1a']], ['zhulin', '竹林 Bamboo grove', '🎋', ['#eef3e6', '#1f2a1c', '#2f7d46', '#a8862a']],
  ['moye', '墨夜 Ink night', '🖌️', ['#141414', '#eee8dc', '#e0b15a', '#8fb4ff']], ['qinghua', '青花 Blue and white', '🏺', ['#f4f7fb', '#14213d', '#1f4e9c', '#a9c4ea']], ['contrast', '高对比 High contrast', '◑', ['#ffffff', '#000000', '#a00000', '#0033a0']]];
const DARK = new Set(['yechi', 'chunjie', 'moye']);
const curTheme = () => { try { return localStorage.getItem(TKEY) || 'auto'; } catch { return 'auto'; } };
function applyTheme(t) {
  try { localStorage.setItem(TKEY, t); } catch {}
  const r = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'yechi' : 'xuanzhi') : t;
  document.documentElement.dataset.theme = r;
  document.documentElement.classList.toggle('dark', DARK.has(r));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = cssv('--card');
}
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (curTheme() === 'auto') applyTheme('auto'); });
document.getElementById('themebtn')?.addEventListener('click', () => {
  const i = THEMES.findIndex(t => t[0] === curTheme()), n = THEMES[(i + 1) % THEMES.length];
  applyTheme(n[0]); toast(`${n[2]} ${n[1]}`);
});
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 1800);
}
// Hanzi Writer colors that follow the theme.
const brush = () => ({ strokeColor: cssv('--ink'), outlineColor: cssv('--line'), radicalColor: cssv('--acc'), drawingColor: cssv('--acc'), highlightColor: cssv('--gold') });

// ---- 小鲤, the carp ----
function koiSvg(color = '#e8552d', spots = '#fff') {
  return `<svg viewBox="0 0 64 28" aria-hidden="true"><path d="M4 14c8-9 26-11 38-6l8-7 2 11c0 1 0 3 0 4l-2 11-8-7C30 25 12 23 4 14z" fill="${color}"/><path d="M42 8c3 2 4 4 4 6s-1 4-4 6" fill="none" stroke="#0002" stroke-width="1.4"/><circle cx="12" cy="12" r="1.8" fill="#111"/><path d="M18 9c3 0 5 2 5 4M26 17c3-1 5-1 7 1" stroke="${spots}" stroke-width="3" stroke-linecap="round" fill="none" opacity=".9"/><path d="M5 15c-2 2-3 4-3 6M6 16c0 2 1 4 2 5" stroke="${color}" stroke-width="1" fill="none"/></svg>`;
}
// moods: happy, wow, sad
function li(mood = 'happy', size = 72) {
  const mouth = mood === 'sad' ? '<path d="M20 47q5-4 10 0" stroke="#5a1a0f" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
    : mood === 'wow' ? '<ellipse cx="24" cy="46" rx="4" ry="5" fill="#5a1a0f"/>' : '<path d="M18 44q6 6 12 0" stroke="#5a1a0f" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
  return `<svg class="li li-${mood}" width="${size}" height="${size}" viewBox="0 0 80 80" aria-hidden="true"><g class="li-body">
    <path d="M58 40l18-16-3 16 3 16z" fill="#f2a33a"/>
    <path d="M8 40C8 22 24 12 40 14c12 2 20 12 20 26S52 66 40 66C24 68 8 58 8 40z" fill="#e8552d"/>
    <path d="M34 16c4 6 4 14 0 20M44 18c3 6 3 12 0 18" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".85"/>
    <path d="M30 60q8 10 18 2" fill="#f2a33a"/><path d="M34 22q8-12 16-6" fill="#f2a33a"/>
    <circle cx="22" cy="34" r="7" fill="#fff"/><circle cx="23" cy="35" r="3.6" fill="#1b1b1b"/><circle cx="24.4" cy="33.4" r="1.2" fill="#fff"/>
    <ellipse cx="14" cy="44" rx="3.6" ry="2.2" fill="#ff9e8a" opacity=".8"/>
    ${mouth}
    <path d="M10 46c-4 1-7 4-8 7M11 49c-2 3-2 6-1 9" stroke="#e8552d" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  </g></svg>`;
}
const cheer = c => `<span class="zh" lang="zh-CN">${c[0]}</span><br><span class="py">${c[1]}</span> <span class="en">${esc(c[2])}</span>`;
const liSays = (c, mood = 'happy', size = 64) => `<div class="lisays">${li(mood, size)}<p class="bubble">${Array.isArray(c) ? cheer(c) : c}</p></div>`;
const randCheer = () => fun.cheers[Math.floor(Math.random() * fun.cheers.length)];
const dayPick = (list, salt = '') => { let h = 0; for (const c of salt + new Date().toLocaleDateString('en-CA')) h = Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0; return list[h % list.length]; };
const koiPond = () => `<div class="koipond" aria-hidden="true">${[[12, 18], [70, 52], [44, 10]].map(([x, y]) => `<span class="lily" style="left:${x}%;top:${y}%"></span>`).join('')}
  ${[[14, 18, 0, '#e8552d', '#fff'], [46, 24, -9, '#fff3e0', '#e8552d'], [30, 30, -17, '#f2a33a', '#1b1b1b']].map(([top, dur, delay, c, sp]) => `<span class="koi" style="top:${top}px;animation-duration:${dur}s;animation-delay:${delay}s">${koiSvg(c, sp)}</span>`).join('')}
  <span class="ripple" style="left:30%;top:50%"></span><span class="ripple" style="left:80%;top:30%;animation-delay:2s"></span></div>`;

// Shown form: simplified, or traditional when that setting is on.
const hz = w => !S.trad ? w : ([...w].length > 1 && W(w)?.t) || [...w].map(c => charT.get(c) || c).join('');
// Speech recognition, where the browser has it (Chrome, Edge, Safari).
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const CAN_REC = !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext));
const micBtn = text => SR || CAN_REC ? `<button class="say" data-mic="${esc(text)}" title="Say it: checks syllables and tones" aria-label="Say ${esc(text)} and check your tones">🎤</button>` : '';
const tl = str => [...str].filter(c => /[㐀-鿿]/.test(c)).map(c => plain(dict.charPy.get(c) || c).replace(/[^a-zü]/g, ''));
function lcs(a, b) { const m = Array(b.length + 1).fill(0); for (const x of a) { let prev = 0; for (let j = 1; j <= b.length; j++) { const t = m[j]; m[j] = x === b[j - 1] ? prev + 1 : Math.max(m[j], m[j - 1]); prev = t; } } return m[b.length]; }
// Pinyin syllables for a word or sentence, one per character (punctuation dropped).
function targetSylls(text) {
  const e = W(text); if (e && syllables(e.py).length === [...text].length) return { chars: [...text], sylls: syllables(e.py) };
  const chars = [], sylls = [];
  for (const x of segment(text, dict)) { if (!x.py) continue; const sy = syllables(x.py), cs = [...x.text]; if (sy.length !== cs.length) continue; chars.push(...cs); sylls.push(...sy); }
  return { chars, sylls };
}
// The 🎤 check: speech recognition (where the browser has it) checks the syllables;
// pitch tracking on the same attempt checks the tones. Both run at once.
async function speakCheck(target, out) {
  if (record.current) { record.current.stop(); return; }
  const { chars, sylls } = targetSylls(target), base = sylls.map(toneOf), want = surfaceTones(chars, base);
  out.innerHTML = `<p class="muted">Listening… say it now. <span class="lvl"><i></i></span></p><div class="sr"></div><div class="tn"></div>`;
  const lvl = out.querySelector('.lvl i'), srOut = out.querySelector('.sr'), tnOut = out.querySelector('.tn'), head = out.querySelector('p');
  if (SR) {
    const r = new SR(); r.lang = 'zh-CN'; r.maxAlternatives = 5; r.interimResults = false;
    const wantS = tl(target);
    r.onresult = e => {
      const alts = [...e.results[0]].map(a => a.transcript);
      const [heard, sc] = alts.map(a => [a, lcs(tl(a), wantS) / Math.max(wantS.length, tl(a).length, 1)]).sort((x, y) => y[1] - x[1])[0];
      srOut.innerHTML = `<p class="${sc > 0.99 ? 'ok' : 'no'}">Syllables: ${sc > 0.99 ? '✓ clear' : sc >= 0.6 ? 'close. Heard' : 'not matched. Heard'} <span lang="zh-CN">${esc(heard)}</span></p>`;
    };
    r.onerror = e => { srOut.innerHTML = e.error === 'no-speech' || e.error === 'aborted' ? '' : `<p class="muted">Syllable check unavailable (${e.error === 'network' ? 'needs a connection' : e.error === 'not-allowed' ? 'microphone blocked' : esc(e.error)}).</p>`; };
    try { r.start(); } catch {}
  }
  if (!CAN_REC || !sylls.length) { head.textContent = SR ? 'Listening…' : ''; return; }
  try {
    const rec = await record({ maxMs: 1800 + 600 * sylls.length, onLevel: v => { lvl.style.width = Math.min(100, v * 600) + '%'; } });
    head.remove();
    tnOut.innerHTML = renderScore(scoreTones(rec.samples, rec.sampleRate, want), sylls, want, base);
  } catch (err) {
    head.remove();
    tnOut.innerHTML = `<p class="no">${err?.name === 'NotAllowedError' ? 'Microphone access is blocked for this site.' : 'Could not record (' + esc(err?.message || err) + ').'}</p>`;
  } finally { record.current = null; }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-mic]'); if (!b) return;
  let out = b.parentElement.querySelector('.micout');
  if (!out) { out = document.createElement('div'); out.className = 'micout'; b.parentElement.append(out); }
  speakCheck(b.dataset.mic, out);
});
const W = w => dict.byWord.get(w);
const id = w => 'w:' + w;
const known = k => k.startsWith('g:') ? G.has(k.slice(2)) : W(k.slice(2));
const dueIds = () => Object.keys(S.cards).filter(k => isDue(k) && known(k));
const newCard = () => ({ reps: 0, lapses: 0, due: Date.now() });
function updateDue() { const n = dueIds().length, el = $('#due'); el.hidden = !n; el.textContent = n; }

const sayBtn = text => hasVoice() ? `<button class="say" data-say="${esc(text)}" title="Listen" aria-label="Listen to ${esc(text)}">🔊</button>` : '';
document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) say(b.dataset.say); });
const wordLink = e => `<a href="#/w/${encodeURIComponent(e.s)}" lang="zh-CN">${esc(e.s)}</a>`;

// ---- pages ----
const pages = {};

pages[''] = () => {
  const n = learnedCount(), r = rankOf(n), next = RANKS[r + 1];
  const due = dueIds().length, left = Math.max(0, S.newPerDay - newToday());
  const top = RANKS[RANKS.length - 1][0];
  const fishPos = Math.min(92, 6 + 86 * Math.log1p(n) / Math.log1p(top));
  const tiles = LEVELS.map(l => {
    const ws = rows.filter(x => x[4] === l), k = ws.filter(x => isLearned(S.cards[id(x[0])])).length;
    return `<a class="tile" href="#/hsk/${l}"><b>${lvName(l)}</b><small>${ws.length} words · ${newChars(l)} characters · ${k} learned</small><div class="bar"><i style="width:${(100 * k / ws.length).toFixed(1)}%"></i></div></a>`;
  }).join('');
  return `<section class="card hero">
    <div class="fall" aria-hidden="true"><div class="gate">龙门</div>${RANKS.slice(1).map(x => `<div class="lvl" style="bottom:${6 + 86 * Math.log1p(x[0]) / Math.log1p(top)}%"></div>`).join('')}<div class="fish" style="bottom:${fishPos}%">${r === RANKS.length - 1 ? '🐉' : '🐟'}</div></div>
    <div><h1>Xiaoli <span lang="zh-CN">小鲤</span></h1>
    <p>A carp that leaps the Dragon Gate becomes a dragon (<span lang="zh-CN">鲤鱼跃龙门</span>). Learn words, tones and characters, and swim up the waterfall.</p>
    <p><b>Rank:</b> <span lang="zh-CN">${RANKS[r][1]}</span> ${RANKS[r][2]} · ${n} words learned${next ? ` · ${next[0] - n} more to <span lang="zh-CN">${next[1]}</span> ${next[2]}` : ''}</p>
    <div class="row"><a class="btn pri" href="#/review">${due ? `Review ${due} due` : left ? `Learn new words (${lvName(S.level)})` : 'Review'}</a>
    <a class="btn" href="#/play">Play</a><a class="btn" href="#/write">Write</a><a class="btn" href="#/grammar">Grammar</a><a class="btn" href="#/read">Read</a></div>
    ${S.daily?.[new Date().toLocaleDateString('en-CA')] ? '' : '<p class="note">📅 <a href="#/play/daily">Today\'s daily challenge</a> is ready: five questions, about three minutes.</p>'}
    ${!Object.keys(S.cards).length && !S.placed ? '<p class="note">Not a beginner? <a href="#/placement">Take the 3-minute placement test</a> to start at the right level.</p>' : ''}</div></section>
    ${koiPond()}
    <div class="home-row">
      <div class="card saying"><span class="scroll l"></span><span class="scroll r"></span><span class="tag">Saying of the day</span>${(([zh, py, lit, mean]) => `<div class="big" lang="zh-CN">${hz(zh)}</div><div class="py">${py}</div><div class="lit">${esc(lit)}</div><p>${esc(mean)}</p>`)(dayPick(fun.sayings, 'say'))}</div>
      <div class="card">${liSays(randCheer(), 'happy', 64)}<p><a href="#/play/pond">🪷 Feed the koi</a> · <a href="#/play/fishing">🎣 Go tone fishing</a> · <a href="#/play/leap">🌊 Leap the Dragon Gate</a></p></div>
    </div>
    <form id="sf" class="row"><input type="search" id="sq" placeholder="Search: 你好, nihao, ni3hao3 or hello" autocomplete="off" style="flex:1"><button>Search</button></form>
    <div id="sres"></div>
    <h2>Word lists (HSK 3.0)</h2><div class="grid">${tiles}</div>
    <p class="note">New words come from ${lvName(S.level)} and below. <a href="#/about">Change level</a></p>`;
};
pages[''].after = () => {
  $('#sf').onsubmit = e => {
    e.preventDefault();
    const q = $('#sq').value.trim(); if (!q) return;
    const ql = q.toLowerCase(), qp = plain(ql).replace(/[\s\d']/g, '');
    const hits = rows.filter(r => r[0].includes(q) || (qp && plain(r[2]).replace(/\s/g, '').toLowerCase() === qp) ||
      (/[a-z]{3,}/i.test(q) && new RegExp('\\b' + ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(r[3].toLowerCase()))).slice(0, 40);
    $('#sres').innerHTML = hits.length ? wordTable(hits.map(r => W(r[0]))) : '<p class="muted">No HSK word matches.</p>';
  };
};

function wordTable(list) {
  return `<table class="words">${list.map(e => `<tr class="${isLearned(S.cards[id(e.s)]) ? 'known' : ''}"><td lang="zh-CN"><a href="#/w/${encodeURIComponent(e.s)}">${colorHz(hz(e.s), e.py)}</a></td><td>${colorPy(e.py)}</td><td>${esc(e.m)}</td><td class="tag">${e.lv ? lvName(e.lv) : ''}</td></tr>`).join('')}</table>`;
}

pages.hsk = ([l]) => {
  l = Number(l) || 1;
  const list = rows.filter(r => r[4] === l).map(r => W(r[0]));
  return `<h1>${lvName(l)} words</h1>
    <div class="row">${LEVELS.map(x => `<a class="btn${x === l ? ' pri' : ''}" href="#/hsk/${x}">${lvName(x)}</a>`).join('')}</div>
    <p class="muted">${list.length} words and ${newChars(l)} new characters, most common first. <a href="#/review/hsk/${l}">Study this list</a></p>
    <p class="note">The official HSK 3.0 list has ${HSK_WORDS[l]} entries and ${HSK_CHARS[l]} characters at this level. The word counts differ a little: the official list sometimes combines two forms in one entry (爸爸 and 爸), and some words appear at more than one level. Here each written word appears once, at its lowest level.</p>${wordTable(list)}`;
};

pages.w = ([w]) => {
  w = decodeURIComponent(w || '');
  const e = W(w);
  if (!e) return `<h1 lang="zh-CN">${esc(w)}</h1><p class="muted">Not in the HSK word list.</p>`;
  const contains = [...e.s].length === 1 ? rows.filter(r => r[0] !== e.s && r[0].includes(e.s)).slice(0, 12).map(r => W(r[0])) : [];
  const card = S.cards[id(e.s)];
  return `<div class="card"><div class="big" lang="zh-CN">${colorHz(hz(e.s), e.py)} ${sayBtn(e.s)} ${micBtn(e.s)}</div>
    <div class="py">${colorPy(e.py)}</div><p>${esc(e.m)}</p>
    ${e.other.length ? `<p class="note">Other readings: ${e.other.map(esc).join(' · ')}</p>` : ''}
    <p class="tag">${e.lv ? lvName(e.lv) + ' (HSK 3.0)' : 'Not in HSK 3.0'}${e.ol ? ` · HSK ${e.ol} (2.0)` : ''}${e.t && e.t !== e.s ? ` · ${S.trad ? 'simplified' : 'traditional'} <span lang="zh">${esc(S.trad ? e.s : e.t)}</span>` : ''}</p>
    <div class="row">${card ? `<span class="muted">In your reviews${isLearned(card) ? ', learned' : ''}.</span>` : `<button id="add">Add to my reviews</button>`} ${flagButton('Word ' + e.s)}</div></div>
    <h2>Stroke order</h2>
    <div class="chars">${[...hz(e.s)].map((c, i) => `<div class="hz"><div class="box" id="hz${i}" lang="zh-CN"></div><div class="row" style="justify-content:center;margin-top:.3rem"><button data-anim="${i}">Play</button><button data-quiz="${i}">Write it</button></div></div>`).join('')}</div>
    <p class="note" id="hzmsg">Stroke data loads from the Hanzi Writer project the first time you open a character.</p>
    ${contains.length ? `<h2>Words with ${esc(e.s)}</h2>${wordTable(contains)}` : ''}`;
};
pages.w.after = async ([w]) => {
  w = decodeURIComponent(w || ''); const e = W(w); if (!e) return;
  const add = $('#add');
  if (add) add.onclick = () => { S.cards[id(e.s)] = newCard(); save(); updateDue(); show(); };
  let HW;
  try { HW = await loadWriter(); } catch { $('#hzmsg').textContent = 'The stroke-order tool failed to load.'; return; }
  const writers = [...hz(e.s)].map((c, i) => HW.create('hz' + i, c, {
    width: 150, height: 150, padding: 8, showOutline: true, strokeAnimationSpeed: 1.2, delayBetweenStrokes: 220,
    ...brush(),
    onLoadCharDataError: () => { $('#hzmsg').textContent = `No stroke data for ${c}, or you're offline.`; }
  }));
  app.querySelectorAll('[data-anim]').forEach(b => b.onclick = () => writers[b.dataset.anim].animateCharacter());
  app.querySelectorAll('[data-quiz]').forEach(b => b.onclick = () => {
    const wr = writers[b.dataset.quiz];
    $('#hzmsg').textContent = 'Draw each stroke in order with your mouse or finger. After 3 misses, a hint appears.';
    wr.quiz({ onComplete: s => { $('#hzmsg').textContent = `Done: ${s.totalMistakes} mistake${s.totalMistakes === 1 ? '' : 's'}.`; } });
  });
};

// ---- review ----
// Card ids: w:WORD (see the characters, recall sound and meaning), p:WORD (see the meaning, produce the word),
// g:SENTENCE (see the English, produce a grammar example sentence).
let session = null;
const lvOf = k => k.startsWith('g:') ? G.get(k.slice(2))?.lesson.lv : W(k.slice(2))?.lv;
function buildQueue(l) {
  const now = Date.now(), ok = k => !l || lvOf(k) === l;
  const ids = Object.keys(S.cards).filter(k => known(k) && ok(k));
  const due = ids.filter(k => isDue(k, now)).sort((a, b) => S.cards[a].due - S.cards[b].due);
  const room = Math.max(0, S.newPerDay - newToday());
  const queued = ids.filter(isQueuedNew);
  // Once a word is learned by sight, it comes back the other way: English → Chinese.
  const prod = S.produce ? rows.filter(r => isLearned(S.cards[id(r[0])]) && !S.cards['p:' + r[0]] && ok(id(r[0]))).map(r => 'p:' + r[0]) : [];
  const fresh = rows.filter(r => !S.cards[id(r[0])] && (l ? r[4] === l : r[4] >= 1 && r[4] <= S.level)).map(r => id(r[0]));
  return [...due, ...[...queued, ...prod.slice(0, Math.ceil(room / 3)), ...fresh].slice(0, room)];
}
function requeue() {
  const soon = Date.now() + 20 * 6e4;
  const back = Object.keys(S.cards).filter(k => S.cards[k].step != null && S.cards[k].due <= soon && !session.queue.includes(k) && known(k) && (!session.l || lvOf(k) === session.l));
  back.sort((a, b) => S.cards[a].due - S.cards[b].due);
  session.queue.push(...back);
}
const shortMeaning = m => { const parts = m.split(/;\s*/); let out = ''; for (const p of parts) { if (out && (out + '; ' + p).length > 70) break; out += (out ? '; ' : '') + p; } return out; };
function rubySentence(text) { return segment(text, dict).map(x => x.py ? `<span class="w">${rubyWord(hz(x.text), x.py)}</span>` : esc(x.text)).join(''); }
pages.review = ([kind, l]) => {
  l = kind === 'hsk' ? Number(l) : 0;
  if (!session || session.l !== l) session = { l, queue: buildQueue(l), done: 0 };
  const k = session.queue[0];
  if (!k) {
    const nextDue = Object.values(S.cards).filter(c => c.reps).map(x => x.due).filter(d => d > Date.now()).sort((a, b) => a - b)[0];
    const left = Math.max(0, S.newPerDay - newToday());
    return `<h1>All done</h1>${liSays(['太好了！', 'tài hǎo le!', 'All caught up. See you tomorrow!'], 'wow', 64)}<div class="card"><p>Nothing left to review${l ? ' in ' + lvName(l) : ''} right now.${session.done ? ` You answered ${session.done} this session.` : ''}${left ? '' : ' You have had today\'s new cards; raise the daily number in About if you want more.'}</p>
      ${nextDue ? `<p class="muted">Next review: ${new Date(nextDue).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.</p>` : ''}
      <div class="row"><a class="btn pri" href="#/read">Read a text</a><a class="btn" href="#/grammar">Grammar</a><a class="btn" href="#/stats">Stats</a>${canUndo() ? '<button id="undo">Undo last answer</button>' : ''}</div></div>`;
  }
  const kind2 = k.slice(0, 2), key = k.slice(2), p = preview(k), isNew = !S.cards[k]?.reps;
  const grades = `<div class="grades"><button class="again" data-g="1">Again<small>${p[0]}</small></button><button data-g="2">Hard<small>${p[1]}</small></button>
      <button class="pri" data-g="3">Good<small>${p[2]}</small></button><button data-g="4">Easy<small>${p[3]}</small></button></div>`;
  const head = `<p class="tag">${l ? lvName(l) : 'Review'} · ${session.queue.length} left${isNew ? ' · <b>new</b>' : ''} · ${kind2 === 'w:' ? 'read it' : kind2 === 'p:' ? 'say it in Chinese' : 'grammar'}</p>`;
  const undoBtn = canUndo() ? '<button type="button" id="undo">Undo</button>' : '';
  if (kind2 === 'g:') {
    const g = G.get(key);
    return head + `<div class="card"><p class="muted">Say or write this in Chinese:</p><p class="q" style="font-size:1.25rem">${esc(g.en)}</p>
      <p class="tag">Pattern: <span lang="zh-CN">${esc(g.lesson.p)}</span></p>
      <form id="pyf"><input type="text" id="pyin" placeholder="Characters or pinyin (optional)" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%"><div class="row" style="margin-top:.5rem"><button class="pri" id="reveal">Show answer</button>${micBtn(g.zh)}${undoBtn}</div></form>
      <div id="ans" class="ans" hidden><div id="check"></div><div class="text" lang="zh-CN" style="font-size:1.5rem">${rubySentence(g.zh)} ${sayBtn(g.zh)}</div>
      <p class="tag">From <a href="#/grammar/${g.lesson.id}">${esc(g.lesson.t)}</a></p>${grades}
      <div class="row" style="justify-content:center;margin-top:.4rem">${flagButton('Sentence ' + g.zh)}</div></div></div>
      <details id="padbox"${S.padOpen ? ' open' : ''}><summary>Scratch pad: write the characters by hand</summary><div id="pad"></div></details>
    <p class="note">${prefs.keyHint().replace(/^Keys: \S+ shows/, 'Keys: Enter shows')}</p><p class="note swipehint">On a touch screen, swipe the card left for Again or right for Good once the answer shows.</p>`;
  }
  const e = W(key);
  if (kind2 === 'p:') {
    const n = [...e.s].length;
    return head + `<div class="card"><p class="muted">What's the Chinese word?</p><p class="q" style="font-size:1.25rem">${esc(shortMeaning(e.m))}</p>
      <p class="tag">${n} character${n > 1 ? 's' : ''} · ${e.lv ? lvName(e.lv) : ''}</p>
      <form id="pyf" class="row"><input type="text" id="pyin" placeholder="Type the pinyin: ni3 hao3 or nǐ hǎo (optional)" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1"><button class="pri" id="reveal">Show answer</button>${undoBtn}</form>
      <div id="ans" class="ans" hidden><div id="check"></div><div class="big" lang="zh-CN">${colorHz(hz(e.s), e.py)}</div><div class="py">${colorPy(e.py)} ${sayBtn(e.s)} ${micBtn(e.s)}</div><p>${esc(e.m)}</p>
      <p class="tag"><a href="#/w/${encodeURIComponent(e.s)}">Strokes and related words</a></p>${grades}
      <div class="row" style="justify-content:center;margin-top:.4rem">${flagButton('Word ' + e.s)}</div></div></div>
      <details id="padbox"${S.padOpen ? ' open' : ''}><summary>Scratch pad: write the characters by hand</summary><div id="pad"></div></details>
    <p class="note">${prefs.keyHint().replace(/^Keys: \S+ shows/, 'Keys: Enter shows')}</p><p class="note swipehint">On a touch screen, swipe the card left for Again or right for Good once the answer shows.</p>`;
  }
  return head + `<div class="card"><div class="front"><div class="big" lang="zh-CN">${esc(hz(e.s))}</div></div>
    <form id="pyf" class="row"><input type="text" id="pyin" placeholder="Type the pinyin (optional): ni3 hao3 or nǐ hǎo" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1"><button class="pri" id="reveal">Show answer</button>${undoBtn}</form>
    <div id="ans" class="ans" hidden><div id="check"></div><div class="py">${colorPy(e.py)} ${sayBtn(e.s)} ${micBtn(e.s)}</div><p>${esc(e.m)}</p>
      <p class="tag"><a href="#/w/${encodeURIComponent(e.s)}">Strokes and related words</a></p>${grades}
      <div class="row" style="justify-content:center;margin-top:.4rem">${flagButton('Word ' + e.s)}</div></div></div>
    <details id="padbox"${S.padOpen ? ' open' : ''}><summary>Scratch pad: write the characters by hand</summary><div id="pad"></div></details>
    <p class="note">${prefs.keyHint().replace(/^Keys: \S+ shows/, 'Keys: Enter shows')}</p><p class="note swipehint">On a touch screen, swipe the card left for Again or right for Good once the answer shows.</p>`;
};
const logStack = [];
pages.review.after = () => {
  const doUndo = () => {
    const k = undo(); if (!k) return;
    const le = logStack.pop(); if (le) Log.drop(le);
    session.queue = session.queue.filter(x => x !== k); session.queue.unshift(k); session.done = Math.max(0, session.done - 1);
    updateDue(); show();
  };
  const u = $('#undo'); if (u) u.onclick = doUndo;
  const k = session?.queue[0];
  if (!k) { keyHandler = ev => { if (prefs.is(ev, 'undo') && canUndo()) doUndo(); }; return; }
  const kind = k.slice(0, 2), key = k.slice(2);
  $('#pyin').focus();
  const pb = $('#padbox');
  if (pb) { if (pb.open) createPad($('#pad'), { height: 220 }); pb.ontoggle = () => { S.padOpen = pb.open; save(); if (pb.open && !$('#pad').firstChild) createPad($('#pad'), { height: 220 }); }; }
  const reveal = () => {
    const v = $('#pyin').value.trim(), chk = $('#check');
    if (v && kind === 'g:') {
      const strip = s => s.replace(/[\s，。！？、,.!?“”"]/g, '');
      const target = G.get(key).zh;
      chk.innerHTML = strip(v) === strip(target) || strip(v) === strip(hz(target)) ? '<p class="ok">✓ Exactly right</p>'
        : /[㐀-鿿]/.test(v) ? `<p class="no">Compare with the answer below. Matching characters: ${lcs([...strip(v)], [...strip(target)])} of ${[...strip(target)].length}</p>`
        : tl(target).join('') === plain(v.toLowerCase()).replace(/[^a-zü]/g, '').replace(/v/g, 'ü') ? '<p class="ok">✓ Right sounds</p>' : '<p class="no">Compare with the answer below.</p>';
    } else if (v) {
      const e = W(key);
      chk.innerHTML = /[㐀-鿿]/.test(v) ? (v === e.s || v === e.t ? '<p class="ok">✓ Right</p>' : '<p class="no">Not this word</p>')
        : pyMatches(v, e.py) ? '<p class="ok">✓ Right, tones too</p>' : pyMatches(v, e.py, false) ? '<p class="no">Right sounds, check the tones</p>' : '<p class="no">Not quite</p>';
    }
    $('#ans').hidden = false; $('#reveal').hidden = true; $('#pyin').disabled = true;
    say(kind === 'g:' ? G.get(key).zh : key);
  };
  $('#pyf').onsubmit = ev => { ev.preventDefault(); reveal(); };
  const shownAt = Date.now(), wasNew = !S.cards[k]?.reps;
  const doGrade = g => {
    const typed = $('#pyin')?.value.trim();
    logStack.push(Log.add({ id: kind === 'g:' ? k : key, kind: kind === 'w:' ? 'r' : kind[0], score: g, ms: Date.now() - shownAt,
      given: typed || undefined, want: typed ? (kind === 'g:' ? G.get(key)?.zh : W(key)?.py) : undefined, extra: { st: wasNew ? 0 : 2 } }));
    if (logStack.length > 20) logStack.shift();
    grade(k, g); session.queue.shift(); session.done++; requeue(); updateDue(); show();
  };
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => doGrade(Number(b.dataset.g)));
  prefs.swipe(app.querySelector('.card'), () => !$('#ans').hidden, doGrade);
  keyHandler = ev => {
    if (ev.target.tagName === 'INPUT' && !ev.target.disabled) return;
    if (/TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if (prefs.is(ev, 'undo') && canUndo()) return doUndo();
    if ($('#ans').hidden) { if (prefs.is(ev, 'reveal')) { ev.preventDefault(); reveal(); } return; }
    if (ev.key === 'p' || ev.key === 'P') return say(kind === 'g:' ? G.get(key).zh : key);
    const g = prefs.gradeOf(ev); if (g) doGrade(g);
  };
};

// ---- grammar ----
pages.grammar = ([gid]) => {
  if (!gid) return `<h1>Grammar</h1><p class="muted">${grammar.length} short lessons on the core patterns of HSK 1–3, each with example sentences you can hear, rebuild and add to your reviews.</p>` +
    [1, 2, 3, 4].map(l => `<h2>${lvName(l)}</h2><div class="grid">${grammar.filter(g => g.lv === l).map(g => {
      const n = g.ex.filter(([zh]) => S.cards['g:' + zh]).length;
      return `<a class="tile" href="#/grammar/${g.id}"><b>${esc(g.t)}</b><small lang="zh-CN">${esc(g.p)}</small>${n ? `<small>✓ in reviews</small>` : ''}</a>`;
    }).join('')}</div>`).join('');
  const g = grammar.find(x => x.id === gid); if (!g) return notFound();
  const i = grammar.indexOf(g), prev = grammar[i - 1], next = grammar[i + 1];
  const added = g.ex.every(([zh]) => S.cards['g:' + zh]);
  return `<p class="tag">${lvName(g.lv)} · <a href="#/grammar">all grammar</a></p><h1>${esc(g.t)}</h1>
    <div class="card"><p class="pattern" lang="zh-CN"><b>${esc(g.p)}</b></p><p>${esc(g.n)}</p></div>
    <h2>Examples</h2>${g.ex.map(([zh, en]) => `<div class="card"><div class="text${S.hidePy ? ' nopy' : ''}" lang="zh-CN" style="font-size:1.4rem">${rubySentence(zh)} ${sayBtn(zh)} ${micBtn(zh)}</div><p>${esc(en)}</p></div>`).join('')}
    <h2>Build the sentence</h2><p class="muted" id="bhint"></p><div class="card"><div id="built" class="built" lang="zh-CN"></div><div id="tiles" class="choices" lang="zh-CN"></div><div class="row" style="margin-top:.5rem"><button id="bclear">Start over</button><button id="bnext">Another sentence</button></div><div id="bfb"></div></div>
    <div class="row" style="margin-top:1rem">${added ? '<span class="muted">✓ These examples are in your reviews.</span>' : '<button class="pri" id="gadd">Add the examples to my reviews</button>'}${flagButton('Grammar ' + g.id)}</div>
    <p class="row" style="justify-content:space-between;margin-top:1.4rem"><span>${prev ? `<a href="#/grammar/${prev.id}">← ${esc(prev.t)}</a>` : ''}</span><span>${next ? `<a href="#/grammar/${next.id}">${esc(next.t)} →</a>` : ''}</span></p>`;
};
pages.grammar.after = ([gid]) => {
  const g = grammar.find(x => x.id === gid); if (!g) return;
  const add = $('#gadd'); if (add) add.onclick = () => { for (const [zh] of g.ex) S.cards['g:' + zh] ||= newCard(); save(); updateDue(); show(); };
  let n = 0;
  const builder = () => {
    const [zh, en] = g.ex[n % g.ex.length];
    const parts = segment(zh.replace(/[。！？]$/, ''), dict).map(x => x.text).filter(x => x.trim());
    const order = parts.map((p, i) => [Math.random(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    let picked = [];
    $('#bhint').textContent = `Tap the pieces in order: “${en}”`;
    const draw = () => {
      $('#built').innerHTML = picked.map(i => `<span>${esc(hz(parts[i]))}</span>`).join('') || '<span class="muted">…</span>';
      $('#tiles').innerHTML = order.map(i => `<button data-p="${i}"${picked.includes(i) ? ' disabled' : ''}>${esc(hz(parts[i]))}</button>`).join('');
      $('#tiles').querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
        picked.push(Number(b.dataset.p)); draw();
        if (picked.length === parts.length) {
          const ok = picked.map(i => parts[i]).join('') === parts.join('');
          $('#bfb').innerHTML = ok ? `<p class="ok">✓ ${esc(hz(zh))}</p>` : `<p class="no">Not quite. The sentence is: <span lang="zh-CN">${esc(hz(zh))}</span></p>`;
          if (ok) say(zh);
        }
      });
    };
    $('#bfb').innerHTML = ''; draw();
    $('#bclear').onclick = () => { picked = []; $('#bfb').innerHTML = ''; draw(); };
  };
  $('#bnext').onclick = () => { n++; builder(); };
  builder();
};

// ---- placement ----
// Five words per level: pick the meaning. A level counts as passed with 4 or more right.
let place = null;
pages.placement = () => {
  if (!place) {
    place = { lv: 1, i: 0, right: 0, results: {} };
  }
  if (place.done) {
    const passed = Object.entries(place.results).filter(([, r]) => r >= 4).map(([l]) => Number(l));
    let start = 1; while (passed.includes(start)) start++;
    start = Math.min(start, 7);
    return `<h1>Placement result</h1><div class="card"><ul>${Object.entries(place.results).map(([l, r]) => `<li>${lvName(Number(l))}: ${r} of 5 ${r >= 4 ? '✓' : ''}</li>`).join('')}</ul>
      <p>Suggested start: <b>${lvName(start)}</b>. New words will come from there and below, skipping ones you mark as known.</p>
      <div class="row"><button class="pri" id="pset" data-l="${start}">Start at ${lvName(start)}</button><button id="pagain">Take it again</button></div></div>
      <p class="note">Five words per level is a rough guide. You can change the level any time in About, and lower levels still appear in search and reading.</p>`;
  }
  if (!place.q || place.q.i !== place.i || place.q.lv !== place.lv) {
    const pool = rows.filter(r => r[4] === place.lv && !/surname|variant/i.test(r[3]));
    const pick = () => pool[Math.floor(Math.random() * pool.length)];
    const w = pick(), opts = new Set([shortMeaning(w[3])]);
    while (opts.size < 4) opts.add(shortMeaning(pick()[3]));
    place.q = { i: place.i, lv: place.lv, w, right: shortMeaning(w[3]), opts: [...opts].sort(() => Math.random() - 0.5) };
  }
  const q = place.q;
  return `<h1>Placement test</h1><p class="muted">${lvName(place.lv)} · word ${place.i + 1} of 5. Pick the meaning, or “I don't know” (guessing makes the result less useful).</p>
    <div class="card front"><div class="big" lang="zh-CN">${esc(hz(q.w[0]))}</div>
    <div class="choices col">${q.opts.map(o => `<button data-o="${esc(o)}">${esc(o)}</button>`).join('')}<button data-o="">I don't know</button></div></div>`;
};
pages.placement.after = () => {
  if (place.done) {
    $('#pset').onclick = e => { S.level = Number(e.target.dataset.l); S.placed = 1; save(); place = null; location.hash = '#/'; };
    $('#pagain').onclick = () => { place = null; show(); };
    return;
  }
  app.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    if (b.dataset.o === place.q.right) place.right++;
    Log.add({ id: place.q.w[0], kind: 'placement', score: b.dataset.o === place.q.right });
    place.i++;
    if (place.i === 5) {
      place.results[place.lv] = place.right;
      if (place.right < 4 || place.lv === 6) place.done = true;
      else { place.lv++; place.i = 0; place.right = 0; }
    }
    show();
  });
};

// ---- stats ----
pages.stats = () => {
  const s = stats(), max = Math.max(1, ...Object.values(s.per)), fmax = Math.max(1, ...s.forecast);
  const bars = (vals, top, labels) => `<div class="bars">${vals.map((v, i) => `<div title="${labels[i]}: ${v}"><i style="height:${(100 * v / top).toFixed(0)}%"></i></div>`).join('')}</div>`;
  const kinds = { 'w:': 'Reading (characters → meaning)', 'p:': 'Recall (English → Chinese)', 'g:': 'Grammar sentences' };
  const byKind = Object.entries(kinds).map(([p, name]) => {
    const cs = Object.entries(S.cards).filter(([k, c]) => k.startsWith(p) && c.reps);
    return `<tr><td>${name}</td><td>${cs.length} started</td><td>${cs.filter(([, c]) => isLearned(c)).length} learned</td><td>${cs.filter(([, c]) => c.ivl >= 21).length} mature</td></tr>`;
  }).join('');
  const lv = LEVELS.map(l => { const ws = rows.filter(x => x[4] === l), k = ws.filter(x => isLearned(S.cards[id(x[0])])).length;
    return `<tr><td>${lvName(l)}</td><td style="width:50%"><div class="bar"><i style="width:${(100 * k / ws.length).toFixed(1)}%"></i></div></td><td class="tag">${k}/${ws.length}</td></tr>`; }).join('');
  return `<h1>Stats</h1>
    <div class="grid stats">
      <div class="card"><b>${learnedCount()}</b><small>words learned</small></div>
      <div class="card"><b>${s.retention == null ? '–' : Math.round(100 * s.retention) + '%'}</b><small>recalled in reviews, last 30 days (target ${Math.round(100 * S.retention)}%)</small></div>
      <div class="card"><b>${s.streak}</b><small>day streak</small></div>
      <div class="card"><b>${s.reviews30}</b><small>reviews in 30 days</small></div>
      <div class="card"><b>${Object.keys(S.read).length}</b><small>texts read</small></div>
    </div>
    <p><a class="btn pri" href="#/insights">Insights: what your mistakes have in common →</a></p>
    <h2>Reviews per day, last 30 days</h2>${bars(s.days.map(d => s.per[d]), max, s.days)}
    <h2>Coming due, next 14 days</h2>${bars(s.forecast, fmax, s.forecast.map((_, i) => i === 0 ? 'today' : 'in ' + i + ' d'))}
    <p class="note">The first bar includes overdue cards.</p>
    <h2>By card type</h2><table>${byKind}</table>
    <h2>Words learned by level</h2><table>${lv}</table>`;
};

// ---- insights ----
// What your mistakes have in common (inspage.js lays it out, insights.js does the statistics). Each word is described
// by its HSK level, length, characters and tones; grammar sentences by their lesson.
const ORD = ['', '1st', '2nd', '3rd', '4th', 'neutral'];
const toneName = t => t === 5 ? 'the neutral tone' : `a ${ORD[t]}-tone syllable`;
function describeItem(itemId) {
  const f = [];
  if (itemId.startsWith('g:')) {
    const g = G.get(itemId.slice(2)); if (!g) return { features: [] };
    f.push(['gl:' + g.lesson.id, `sentences for “${g.lesson.t}”`, 'grammar'], ['hsk' + g.lesson.lv, lvName(g.lesson.lv) + ' words and grammar', 'level']);
    return { features: f };
  }
  if (itemId.startsWith('text:')) { const t = texts.find(x => x.id === itemId.slice(5)); return { features: t ? [['hsk' + t.lv, lvName(t.lv) + ' words and grammar', 'level']] : [] }; }
  const e = W(itemId); if (!e) return { features: [] };
  const ch = [...e.s], tones = syllables(e.py).map(toneOf), n = ch.length;
  if (e.lv) f.push(['hsk' + e.lv, lvName(e.lv) + ' words and grammar', 'level']);
  f.push(['len' + Math.min(n, 3), n === 1 ? 'one-character words' : n === 2 ? 'two-character words' : 'words of three or more characters', 'length']);
  for (const c of ch) if (/[㐀-鿿]/.test(c)) f.push(['c:' + c, `words with ${c}`, 'char']);
  if (tones.length === n) {
    for (const t of new Set(tones)) f.push(['t' + t, `words with ${toneName(t)}`, 'tone']);
    for (let i = 1; i < tones.length; i++) f.push([`tp${tones[i - 1]}${tones[i]}`, `${ORD[tones[i - 1]]} tone then ${ORD[tones[i]]} tone`, 'tonepair']);
  }
  return { features: f };
}
const itemLabel = itemId => itemId.startsWith('g:') ? hz(itemId.slice(2)) : itemId.startsWith('text:') ? (texts.find(x => x.id === itemId.slice(5))?.title || itemId) : hz(itemId);
const itemHref = itemId => itemId.startsWith('g:') ? (G.get(itemId.slice(2)) ? '#/grammar/' + G.get(itemId.slice(2)).lesson.id : null)
  : itemId.startsWith('text:') ? '#/read/' + itemId.slice(5) : W(itemId) ? '#/w/' + encodeURIComponent(itemId) : null;
// Tone mix-ups: in tone answers (the drill, Tone Fishing, the daily tone question), which tone you picked for which.
function toneMix(answers) {
  const m = new Map(); let n = 0, syl = 0;
  for (const a of answers) {
    if (a.kind !== 'tone' || !a.given || !a.want || a.given.length !== a.want.length || !/^[1-5]+$/.test(a.given + a.want)) continue;
    n++; for (let i = 0; i < a.want.length; i++) { syl++; if (a.given[i] !== a.want[i]) { const k = a.want[i] + a.given[i]; m.set(k, (m.get(k) || 0) + 1); } }
  }
  return { n, syl, pairs: [...m].sort((a, b) => b[1] - a[1]) };
}
// Typed pinyin on review cards, checked whatever grade you gave: right, right sounds with wrong tones, or other.
function typedPinyin(answers) {
  const r = { n: 0, right: 0, tones: 0, other: 0 };
  for (const a of answers) {
    if ((a.kind !== 'r' && a.kind !== 'p') || !a.given || !a.want || /[㐀-鿿]/.test(a.given)) continue;
    r.n++; if (pyMatches(a.given, a.want)) r.right++; else if (pyMatches(a.given, a.want, false)) r.tones++; else r.other++;
  }
  return r;
}
function insightsExtras(answers) {
  const tm = toneMix(answers), tp = typedPinyin(answers), pc = v => Math.round(v * 100) + '%';
  const tname = d => d === '5' ? 'neutral' : ORD[d];
  return `<div class="ins-grid"><div class="card"><h2>Tone mix-ups</h2>${tm.n ? `<p class="ins-small muted">From ${tm.n} tone answers (${tm.syl} syllables): the tone a syllable has, and the one you picked instead.</p>
    ${tm.pairs.length ? `<table class="ins-tbl"><thead><tr><th>Tone</th><th>Picked as</th><th>Times</th></tr></thead><tbody>${tm.pairs.slice(0, 6).map(([k, c]) => `<tr><td><span class="t${k[0]}">${tname(k[0])}</span></td><td><span class="t${k[1]}">${tname(k[1])}</span></td><td>${c}</td></tr>`).join('')}</tbody></table>
    ${tm.pairs[0] && ['23', '32'].includes(tm.pairs[0][0]) ? '<p class="ins-small">2nd and 3rd tones are the pair learners mix up most: both start low. A 2nd tone rises straight up; a 3rd tone dips first, and before another 3rd tone it is said as a 2nd.</p>' : ''}` : '<p>No tone picked wrong yet.</p>'}`
    : '<p class="muted">No tone answers yet. The tone drill and Tone Fishing show these.</p>'}</div>
  <div class="card"><h2>Typed pinyin</h2>${tp.n ? `<p class="ins-small muted">Pinyin you typed on review cards, checked whatever grade you gave.</p><table class="ins-tbl"><tbody>
    <tr><td>Right, tones too</td><td>${tp.right}</td><td>${pc(tp.right / tp.n)}</td></tr><tr><td>Right sounds, wrong tones</td><td>${tp.tones}</td><td>${pc(tp.tones / tp.n)}</td></tr><tr><td>Different sounds</td><td>${tp.other}</td><td>${pc(tp.other / tp.n)}</td></tr></tbody></table>
    ${tp.tones > tp.other && tp.tones >= 5 ? '<p class="ins-small">Most of your typed slips are tones, not sounds: the tone drill targets exactly that.</p>' : ''}`
    : '<p class="muted">No typed pinyin yet. Typing the pinyin before you reveal a card adds it here.</p>'}</div></div>`;
}
// Two words side by side, characters they share highlighted.
function compareWords(a, b) {
  const side = (x, other) => { const e = W(x); if (!e) return `<div><span class="big" lang="zh-CN">${esc(hz(x))}</span></div>`;
    const o = new Set([...other]);
    return `<div><a class="big" lang="zh-CN" href="#/w/${encodeURIComponent(x)}">${[...hz(x)].map((c, i) => o.has([...x][i]) ? `<mark>${esc(c)}</mark>` : esc(c)).join('')}</a><p>${colorPy(e.py)}</p><p class="ins-small">${esc(shortMeaning(e.m))}</p></div>`; };
  return `<div class="ins-cmp">${side(a, b)}${side(b, a)}</div>`;
}
// Review these: the items' started cards, as a review session right now (it counts as a normal review).
function practiceItems(items) {
  const keys = [];
  for (const it of items) for (const k of it.startsWith('g:') ? [it] : [id(it), 'p:' + it]) if (S.cards[k]?.reps) keys.push(k);
  if (!keys.length) return 0;
  session = { l: 0, queue: shuffle(keys).slice(0, 60), done: 0 };
  location.hash = '#/review/insights';
  return keys.length;
}
let insMod = null;
const insSite = () => ({ app, esc, describe: describeItem, label: itemLabel, href: itemHref, lang: 'zh-CN',
  family: { level: 'HSK level', length: 'Word length', char: 'Characters', tone: 'Tones', tonepair: 'Tone pairs', grammar: 'Grammar', time: 'Time of day', session: 'Long sessions' },
  kind: { r: 'Review: read it', p: 'Review: say it in Chinese', g: 'Review: grammar sentences', meaning: 'Meanings (games)', tone: 'Tones (drill and games)', write: 'Writing', build: 'Sentence building', match: 'Word Match', readq: 'Reading questions', placement: 'Placement test' },
  intro: 'What your mistakes have in common: characters, tones, tone pairs, HSK levels, grammar lessons, time of day and more, from every answer you give (reviews, drills, games, writing and reading questions).',
  examples: 'groups you miss more often than your mix of exercises predicts (words with a 3rd tone, say, or with one character), the tones you mix up, words you pick for each other',
  isItem: x => !!W(x), itemOf: x => W(x) ? x : null, compare: compareWords, extras: insightsExtras, practice: practiceItems });
pages.insights = async ([p]) => { insMod ||= await import('./inspage.js'); return insMod.render(insSite(), p); };
pages.insights.after = () => insMod?.after(insSite());

// ---- tone drill ----
let drill = { n: 0, right: 0 };
function toneQuestion() {
  const learned = Object.keys(S.cards).map(k => W(k.slice(2))).filter(Boolean);
  const pool = learned.length >= 20 ? learned : rows.filter(r => r[4] >= 1 && r[4] <= Math.max(2, S.level)).map(r => W(r[0]));
  let e;
  do { e = pool[Math.floor(Math.random() * pool.length)]; } while (!/^[a-zü āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/i.test(e.py) || syllables(e.py).length > 3);
  const base = syllables(e.py).map(s => plain(s));
  const right = syllables(e.py).map(toneOf);
  const opts = new Set([right.join('')]);
  while (opts.size < 4) {
    const t = right.map(x => Math.random() < 0.6 ? (1 + Math.floor(Math.random() * 4)) : x);
    opts.add(t.join(''));
  }
  return { e, base, right: right.join(''), opts: [...opts].sort(() => Math.random() - 0.5) };
}
pages.tones = () => {
  drill.q = toneQuestion();
  const { e, base, opts } = drill.q;
  const show = t => [...t].map((x, i) => `<span class="t${x}">${esc(mark(base[i], Number(x)))}</span>`).join(' ');
  return `<h1>Tone drill</h1><p class="muted">Pick the right tones. ${hasVoice() ? 'Tap 🔊 to hear it.' : 'Your browser has no Chinese voice, so this drill is by sight.'} Score: ${drill.right} / ${drill.n}</p>
    <div class="card front"><div class="big" lang="zh-CN">${esc(e.s)}</div><p>${esc(e.m.split(';')[0])} ${sayBtn(e.s)}</p>
    <div class="toneopts">${opts.map(o => `<button data-t="${o}">${show(o)}</button>`).join('')}</div>
    <div id="tfb" style="margin-top:.8rem"></div></div>
    <p class="note">Tones: <span class="t1">1st high ā</span> · <span class="t2">2nd rising á</span> · <span class="t3">3rd dipping ǎ</span> · <span class="t4">4th falling à</span> · <span class="t5">neutral a</span>. Marks show each syllable's own tone; in speech, tone changes (like 你好 nǐ hǎo said as ní hǎo) apply.</p>`;
};
pages.tones.after = () => {
  say(drill.q.e.s); const t0 = Date.now();
  const answer = b => {
    const ok = b.dataset.t === drill.q.right;
    Log.add({ id: drill.q.e.s, kind: 'tone', score: ok, ms: Date.now() - t0, given: b.dataset.t, want: drill.q.right });
    drill.n++; if (ok) drill.right++;
    app.querySelectorAll('[data-t]').forEach(x => { x.disabled = true; if (x.dataset.t === drill.q.right) x.classList.add('right'); });
    if (!ok) b.classList.add('wrong');
    $('#tfb').innerHTML = `<p class="${ok ? 'ok' : 'no'}">${ok ? '✓ Right' : 'Not this one'}: ${colorPy(drill.q.e.py)}</p><button class="pri" id="nextq">Next</button>`;
    $('#nextq').onclick = () => show(); $('#nextq').focus();
  };
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => answer(b));
};

// ---- reader ----
// One syllable over each character when the counts line up; otherwise over the whole word.
function rubyWord(w, py) {
  const ch = [...w], sy = syllables(py);
  if (ch.length !== sy.length) return `<ruby>${esc(w)}<rt>${esc(py)}</rt></ruby>`;
  return ch.map((c, i) => `<ruby>${esc(c)}<rt>${esc(sy[i])}</rt></ruby>`).join('');
}
// A text's own names (places, people) sit on top of the HSK list.
const textDicts = {};
function textDict(t) {
  if (textDicts[t.id]) return textDicts[t.id];
  const d = { ...dict, byWord: new Map(dict.byWord) };
  for (const [s, py, m] of t.names || []) d.byWord.set(s, { s, t: '', py, m, lv: 0, ol: 0, f: 0, other: [] });
  return textDicts[t.id] = d;
}
pages.read = ([tid]) => {
  if (!tid) return `<h1>Read</h1><p class="muted">Short original texts by level. Tap any word for its meaning; pinyin can be hidden.</p>` +
    [1, 2, 3, 4].map(l => `<h2>${lvName(l)}</h2><div class="grid">${texts.filter(t => t.lv === l).map(t =>
      `<a class="tile" href="#/read/${t.id}"><b lang="zh-CN">${esc(hz(t.title))}</b><small>${esc(t.en_title)}${S.read[t.id] ? ' · ✓ read' : ''}</small></a>`).join('')}</div>`).join('');
  const t = texts.find(x => x.id === tid);
  if (!t) return notFound();
  const paras = t.text.split('\n').map(p => '<p>' + segment(p, textDict(t)).map(s => s.py
    ? `<span class="w" data-w="${esc(s.text)}">${rubyWord(hz(s.text), s.py)}</span>` : esc(s.text)).join('') + '</p>').join('');
  const qs = t.qs.map((q, i) => {
    const order = q.o.map((o, j) => j).sort(() => Math.random() - 0.5);
    return `<div class="card"><p lang="zh-CN"><b>${i + 1}.</b> ${esc(q.q)}</p><div class="choices">${order.map(j => `<button data-q="${i}" data-c="${j}" lang="zh-CN">${esc(q.o[j])}</button>`).join('')}</div></div>`;
  }).join('');
  return `<p class="tag">${lvName(t.lv)} · <a href="#/read">all texts</a></p><h1 lang="zh-CN">${esc(hz(t.title))} <small class="muted" lang="en">${esc(t.en_title)}</small></h1>
    <div class="row"><label><input type="checkbox" id="pyon" ${S.hidePy ? '' : 'checked'}> Pinyin</label><label><input type="checkbox" id="trad" ${S.trad ? 'checked' : ''}> Traditional</label>${hasVoice() ? `<button id="readall">🔊 Listen</button>` : ''}<button id="entog">Show English</button></div>
    <div class="text${S.hidePy ? ' nopy' : ''}" id="txt" lang="zh-CN">${paras}</div>
    <div id="pop" class="pop" hidden></div>
    <div id="en" class="card" hidden>${t.en.split('\n').map(p => `<p>${esc(p)}</p>`).join('')}</div>
    <h2>Questions</h2>${qs}
    <div class="row"><button id="done" class="${S.read[t.id] ? '' : 'pri'}">${S.read[t.id] ? '✓ Read' : 'Mark as read'}</button>${flagButton('Text ' + t.id)}</div>
    <p class="note">Pinyin shows each word's dictionary tones; tone changes in speech (一, 不 and two third tones in a row) are not marked.</p>`;
};
pages.read.after = ([tid]) => {
  if (!tid) return;
  const t = texts.find(x => x.id === tid); if (!t) return;
  $('#pyon').onchange = e => { S.hidePy = !e.target.checked; save(); $('#txt').classList.toggle('nopy', S.hidePy); };
  $('#trad').onchange = e => { S.trad = e.target.checked; save(); show(); };
  $('#entog').onclick = e => { const en = $('#en'); en.hidden = !en.hidden; e.target.textContent = en.hidden ? 'Show English' : 'Hide English'; };
  const ra = $('#readall'); if (ra) ra.onclick = () => say(t.text.replace(/[AB]：/g, ''), 0.75);
  $('#txt').onclick = ev => {
    const r = ev.target.closest('.w'); if (!r) return;
    app.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel')); r.classList.add('sel');
    const w = r.dataset.w, e = textDict(t).byWord.get(w), pop = $('#pop');
    pop.hidden = false;
    pop.innerHTML = e ? `<b lang="zh-CN" style="font-size:1.4rem">${colorHz(hz(e.s), e.py)}</b> ${colorPy(e.py)} ${sayBtn(e.s)} ${micBtn(e.s)} <span class="tag">${e.lv ? lvName(e.lv) : ''}</span><br>${esc(e.m)}
      <div class="row" style="margin-top:.3rem">${W(e.s) ? `<a href="#/w/${encodeURIComponent(e.s)}">Strokes</a>` : '<span class="muted">Name</span>'}${!W(e.s) ? '' : S.cards[id(e.s)] ? '<span class="muted">In your reviews</span>' : `<button class="link" id="addw">Add to reviews</button>`}<button class="link" id="closep">Close</button></div>`
      : `<b lang="zh-CN">${esc(w)}</b> ${esc(dict.charPy.get(w) || '')} <button class="link" id="closep">Close</button>`;
    say(w);
    const a = $('#addw'); if (a) a.onclick = () => { S.cards[id(w)] = newCard(); save(); updateDue(); a.replaceWith(Object.assign(document.createElement('span'), { className: 'muted', textContent: 'Added' })); };
    $('#closep').onclick = () => { pop.hidden = true; r.classList.remove('sel'); };
  };
  app.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const ok = b.dataset.c === '0';
    Log.add({ id: 'text:' + t.id, kind: 'readq', score: ok, extra: { q: Number(b.dataset.q) } });
    app.querySelectorAll(`[data-q="${b.dataset.q}"]`).forEach(x => { x.disabled = true; if (x.dataset.c === '0') x.classList.add('right'); });
    if (!ok) b.classList.add('wrong');
  });
  $('#done').onclick = () => { S.read[t.id] = !S.read[t.id]; if (!S.read[t.id]) delete S.read[t.id]; save(); show(); };
};

// ---- about ----
pages.about = () => {
  const n = learnedCount(), r = rankOf(n);
  return `<h1>About Xiaoli <span lang="zh-CN">小鲤</span></h1>
  <p>In the legend, a carp that leaps the Dragon Gate waterfall becomes a dragon (<span lang="zh-CN">鲤鱼跃龙门</span>). You start as a fry and climb rank by rank as you learn words.</p>
  <div class="ranks">${RANKS.map((x, i) => `<span class="${i === r ? 'on' : ''}"><span lang="zh-CN">${x[1]}</span> ${x[2]} · ${x[0]}</span>`).join('')}</div>
  <h2>Theme</h2>
  <div class="themes">${THEMES.map(([k, name, ic, sw]) => `<button data-theme-pick="${k}" class="${curTheme() === k ? 'pri' : ''}">${ic} <span lang="zh-CN">${name}</span><span class="sw">${sw.map(c => `<i style="background:${c}"></i>`).join('')}</span></button>`).join('')}</div>
  <h2>Customize</h2>${prefs.panel()}
  <h2>Settings</h2>
  <div class="card settings">
  <label>New words come from <select id="lvsel">${LEVELS.map(l => `<option value="${l}"${l === S.level ? ' selected' : ''}>${lvName(l)}</option>`).join('')}</select> and below (<a href="#/placement">placement test</a>)</label>
  <label>New cards per day <input type="number" id="npd" min="0" max="100" value="${S.newPerDay}"></label>
  <label><input type="checkbox" id="prod" ${S.produce ? 'checked' : ''}> Also practice learned words the other way (English → Chinese)</label>
  <label><input type="checkbox" id="tradset" ${S.trad ? 'checked' : ''}> Show traditional characters (繁體)</label>
  <label>Target recall <input type="range" id="ret" min="0.8" max="0.97" step="0.01" value="${S.retention}"> <span id="retv">${Math.round(S.retention * 100)}%</span></label>
  <p class="note">Higher recall means more frequent reviews; 90% is a good balance.</p>
  <label>Longest interval (days) <input type="number" id="maxivl" min="7" max="3650" value="${S.maxIvl}"></label>
  </div>
  <h2>How scheduling works</h2>
  <p>Reviews use FSRS, the scheduler modern Anki uses: each card has a stability (how long until you'd likely forget it) and a difficulty, both updated from your answers. New cards step through 1 and 10 minutes before their first day-long interval.</p>
  <h2>Accuracy</h2>
  <p>Texts and questions were written for this site; word data comes from the sources below. No native-speaker teacher has reviewed them yet. If something looks wrong, use a <b>Flag</b> button. Flags stay in this browser until you send them with the <a href="#/feedback">Feedback</a> page.</p>
  <div>${S.flags.length ? `<ol>${S.flags.map((f, i) => `<li><b>${esc(f.where)}</b>${f.note ? ': ' + esc(f.note) : ''} <span class="muted">(${esc(f.at)})</span> <a href="#/feedback" data-sendflag="${i}">Send</a></li>`).join('')}</ol>
    <div class="row">${S.flags.length > 1 ? '<a class="btn" href="#/feedback" data-sendflag="all">Send all</a>' : ''}<button id="copyflags">Copy flags</button><button id="clearflags">Clear flags</button></div>` : '<p class="muted">No flags yet.</p>'}</div>
  <h2>Your data</h2>
  <p>Progress is saved only in this browser, with no account. Visits are counted anonymously with <a href="https://www.goatcounter.com/" target="_blank" rel="noopener">GoatCounter</a>: no cookies, and nothing that identifies you or what you type. Speech uses your device's own voices.</p>
  <p>If you send a message from the <a href="#/feedback">Feedback</a> page, it goes to Google Firebase, where only the site's owner can read it. It contains your message, the page you came from, the site's version and your email address if you add one. Nothing is sent to Firebase unless you press Send.</p>
  <p>Moving to another device: export here, then import there. The 🎤 check does two things at once. Tone checking runs entirely on your device: the recording is analyzed in the page and never saved or sent. Syllable checking uses your browser's speech recognition where it exists, which may send audio to the browser maker (Google for Chrome, Apple for Safari).</p>
  <div class="row"><button id="export">Export progress</button><label class="btn">Import progress<input type="file" id="import" accept="application/json" hidden></label><button id="offline">Save the site for offline use</button><button id="wipe">Reset all progress</button></div>
  <p id="datamsg" class="note"></p>
  <h2>Credits and licenses</h2>
  <ul><li>HSK 3.0 and 2.0 word lists: <a href="https://github.com/drkameleon/complete-hsk-vocabulary" target="_blank" rel="noopener">complete-hsk-vocabulary</a> (MIT).</li>
  <li>Meanings and pinyin: <a href="https://www.mdbg.net/chinese/dictionary?page=cc-cedict" target="_blank" rel="noopener">CC-CEDICT</a>, licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. The site's word file (<code>data/words.json</code>) is shared under the same license.</li>
  <li>Stroke order: <a href="https://hanziwriter.org/" target="_blank" rel="noopener">Hanzi Writer</a> (MIT), with character data from Make Me a Hanzi under the Arphic Public License.</li>
  <li>Scheduling: <a href="https://github.com/open-spaced-repetition" target="_blank" rel="noopener">FSRS</a> formulas and default weights (MIT).</li>
  <li>Texts, grammar lessons and example sentences were written for this site.</li></ul>`;
};
pages.about.after = () => {
  prefs.bindPanel(show, TKEY);
  app.querySelectorAll('[data-theme-pick]').forEach(b => b.onclick = () => { applyTheme(b.dataset.themePick); app.querySelectorAll('[data-theme-pick]').forEach(x => x.classList.toggle('pri', x === b)); });
  $('#lvsel').onchange = e => { S.level = Number(e.target.value); save(); };
  $('#npd').onchange = e => { S.newPerDay = Math.max(0, Math.min(100, Number(e.target.value) || 0)); save(); };
  $('#maxivl').onchange = e => { S.maxIvl = Math.max(7, Math.min(3650, Number(e.target.value) || 365)); save(); };
  $('#prod').onchange = e => { S.produce = e.target.checked; save(); };
  $('#tradset').onchange = e => { S.trad = e.target.checked; save(); };
  $('#ret').oninput = e => { $('#retv').textContent = Math.round(e.target.value * 100) + '%'; };
  $('#ret').onchange = e => { S.retention = Number(e.target.value); save(); };
  $('#import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const o = JSON.parse(await f.text()); if (!o || typeof o.cards !== 'object') throw 0; const { log, ...rest } = o; replaceAll(rest); if (log) Log.importAll(log); updateDue(); $('#datamsg').textContent = 'Progress imported.'; }
    catch { $('#datamsg').textContent = "That file isn't a Xiaoli progress file."; }
  };
  $('#offline').onclick = async () => {
    const msg = $('#datamsg');
    if (!('caches' in window)) { msg.textContent = "This browser can't store the site offline."; return; }
    msg.textContent = 'Saving…';
    try { const list = await fetch('offline.json').then(r => r.json()); const c = await caches.open('xiaoli'); await c.addAll(list); msg.textContent = `Saved ${list.length} files. Words, reviews, grammar and reading now work offline; stroke order works offline for characters you've already opened.`; }
    catch { msg.textContent = 'Saving failed. Try again on a steady connection.'; }
  };
  const copy = $('#copyflags');
  if (copy) copy.onclick = () => navigator.clipboard.writeText(S.flags.map(f => `${f.where}${f.note ? ': ' + f.note : ''} (${f.at})`).join('\n')).then(() => copy.textContent = 'Copied');
  const clear = $('#clearflags'); if (clear) clear.onclick = () => { S.flags = []; save(); show(); };
  $('#export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...S, log: Log.exportAll() }, null, 1)], { type: 'application/json' }));
    a.download = `xiaoli-progress-${new Date().toLocaleDateString('en-CA')}.json`; a.click();
  };
  $('#wipe').onclick = e => {
    if (e.target.dataset.sure) { reset(); Log.clear(); updateDue(); show(); }
    else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to erase everything'; }
  };
};

// ---- writing practice ----
// Write characters from memory with Hanzi Writer checking each stroke. Characters come from words
// you've studied, or from your level's list if you haven't studied any yet.
let writeQ = null;
function writePool() {
  const studied = Object.keys(S.cards).filter(k => (k.startsWith('w:') || k.startsWith('p:')) && S.cards[k].reps).map(k => k.slice(2));
  const words = studied.length >= 5 ? studied : rows.filter(r => r[4] >= 1 && r[4] <= Math.max(1, S.level)).slice(0, 150).map(r => r[0]);
  const chars = new Map();
  for (const w of words) for (const c of w) if (/[㐀-鿿]/.test(c) && !chars.has(c)) chars.set(c, w);
  return [...chars];
}
function pickWrite() {
  const pool = writePool(), sc = c => { const r = S.writes?.[c]; return r ? r.clean / (r.tries + 1) : -1; };
  return pool.map(([c, w]) => [sc(c) + Math.random() * 0.5, c, w]).sort((a, b) => a[0] - b[0])[0];
}
pages.write = () => {
  if (!writeQ || writeQ.done) { const [, c, w] = pickWrite(); writeQ = { c, w, done: false, score: writeQ?.score || [0, 0] }; }
  const { c, w } = writeQ, e = W(w), sy = syllables(e.py)[[...w].indexOf(c)] || e.py;
  return `<h1>Writing practice</h1><p class="muted">Write the character from memory, stroke by stroke. After 3 misses on a stroke, a hint appears. ${writeQ.score[1] ? `Clean this session: ${writeQ.score[0]} / ${writeQ.score[1]}.` : ''}</p>
    <div class="card" style="text-align:center"><p class="py" style="font-size:1.6rem">${colorPy(sy)} ${sayBtn(c)}</p>
    <p>${[...w].length > 1 ? `in <b lang="zh-CN">${esc(hz(w).replace(hz(c), '＿'))}</b> (${colorPy(e.py)}): ` : ''}${esc(shortMeaning(e.m))}</p>
    <div class="box" id="wbox" style="margin:0 auto" lang="zh-CN"></div>
    <div class="row" style="justify-content:center;margin-top:.5rem"><button id="wout">Show outline</button><button id="wgive">Show me</button></div>
    <div id="wfb"></div></div>
    <p class="note">Stroke data loads from the Hanzi Writer project. Characters you've already opened work offline.</p>`;
};
pages.write.after = async () => {
  let HW; try { HW = await loadWriter(); } catch { $('#wfb').innerHTML = '<p class="err">The stroke-order tool failed to load.</p>'; return; }
  const c = hz(writeQ.c);
  const wr = HW.create('wbox', c, { width: 220, height: 220, padding: 10, showOutline: false, showCharacter: false, showHintAfterMisses: 3,
    ...brush(),
    onLoadCharDataError: () => { $('#wfb').innerHTML = `<p class="no">No stroke data for ${esc(c)}, or you're offline.</p><button class="pri" id="wnext">Next</button>`; $('#wnext').onclick = () => { writeQ.done = true; show(); }; } });
  const finish = (clean, msg) => {
    if (writeQ.done) return;
    Log.add({ id: writeQ.c, kind: 'write', score: clean });
    writeQ.done = true; S.writes ||= {}; const r = S.writes[writeQ.c] ||= { tries: 0, clean: 0 };
    r.tries++; if (clean) r.clean++; writeQ.score[1]++; if (clean) writeQ.score[0]++; save();
    $('#wfb').innerHTML = `${msg}<div class="row" style="justify-content:center"><button class="pri" id="wnext">Next character</button><a class="btn" href="#/w/${encodeURIComponent(writeQ.w)}">Word page</a></div>`;
    $('#wnext').onclick = () => show(); $('#wnext').focus();
  };
  wr.quiz({ onComplete: s => finish(s.totalMistakes <= 1, `<p class="${s.totalMistakes <= 1 ? 'ok' : 'no'}">${s.totalMistakes ? `Done with ${s.totalMistakes} miss${s.totalMistakes > 1 ? 'es' : ''}.` : '✓ Perfect.'}</p>`) });
  $('#wout').onclick = e => { wr.showOutline(); e.target.disabled = true; };
  $('#wgive').onclick = () => { wr.cancelQuiz(); wr.showCharacter(); wr.animateCharacter(); finish(false, '<p class="no">Watch the stroke order, then try it again later.</p>'); };
};

// ---- games and challenges ----
const seeded = seed => { let a = 0; for (const ch of seed) a = Math.imul(a ^ ch.codePointAt(0), 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuffle = (arr, rnd = Math.random) => arr.map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const todayKey = () => new Date().toLocaleDateString('en-CA');
const gamePool = () => {
  const studied = Object.keys(S.cards).filter(k => k.startsWith('w:') && S.cards[k].reps).map(k => W(k.slice(2))).filter(Boolean);
  return studied.length >= 30 ? studied : rows.filter(r => r[4] >= 1 && r[4] <= Math.max(2, S.level) && !/surname|variant/i.test(r[3])).map(r => W(r[0]));
};
function meaningQ(pool, rnd = Math.random) {
  const pick = shuffle(pool, rnd).slice(0, 12), right = pick[0], opts = [shortMeaning(right.m)], who = new Map([[opts[0], right.s]]);
  for (const e of pick.slice(1)) { const m = shortMeaning(e.m); if (!opts.includes(m)) { opts.push(m); who.set(m, e.s); } if (opts.length === 4) break; }
  return { kind: 'meaning', who, e: right, prompt: `<div class="big" lang="zh-CN">${esc(hz(right.s))}</div>`, opts: shuffle(opts, rnd), right: opts[0] };
}
function toneQ(pool, rnd) {
  let e; do { e = pool[Math.floor(rnd() * pool.length)]; } while (!/^[a-zü āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+$/i.test(e.py) || syllables(e.py).length > 3);
  const base = syllables(e.py).map(s => plain(s)), right = syllables(e.py).map(toneOf).join(''), opts = new Set([right]);
  while (opts.size < 4) opts.add([...right].map(x => rnd() < 0.6 ? 1 + Math.floor(rnd() * 4) : x).join(''));
  const label = t => [...t].map((x, i) => mark(base[i], Number(x))).join(' ');
  const digits = new Map([...opts].map(t => [label(t), t]));
  return { kind: 'tone', digits, e, prompt: `<div class="big" lang="zh-CN">${esc(hz(e.s))}</div><p>Which tones? ${sayBtn(e.s)}</p>`, opts: shuffle([...opts], rnd).map(label), right: label(right) };
}
// A multiple-choice answer for the log: the word picked (meanings) or the tones picked (tones).
function logChoice(q, picked, ok, ms) {
  const tone = q.kind === 'tone';
  Log.add({ id: q.e.s, kind: q.kind, score: ok, ms, given: tone ? q.digits.get(picked) : q.who?.get(picked), want: tone ? q.digits.get(q.right) : q.e.s });
}
const mcq = q => `${q.prompt}<div class="choices col">${q.opts.map(o => `<button data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
function bindMcq(q, done) {
  const t0 = Date.now();
  app.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const ok = b.dataset.o === q.right;
    logChoice(q, b.dataset.o, ok, Date.now() - t0);
    app.querySelectorAll('[data-o]').forEach(x => { x.disabled = true; if (x.dataset.o === q.right) x.classList.add('right'); });
    if (!ok) b.classList.add('wrong');
    done(ok);
  });
}
function dailyStreak() { const has = d => S.daily?.[d]; let n = 0, i = has(todayKey()) ? 0 : 1; while (has(new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA'))) { n++; i++; } return n; }
const BADGES = [
  ['初', 'First splash', 'Answer your first review', () => S.hist.length >= 1],
  ['百', 'Hundred reviews', 'Answer 100 reviews', () => S.hist.length >= 100],
  ['恒', 'Week of practice', 'Review 7 days in a row', () => stats().streak >= 7],
  ['读', 'Reader', 'Read 5 texts', () => Object.keys(S.read).length >= 5],
  ['书', 'Bookshelf', 'Read every text', () => Object.keys(S.read).length >= texts.length],
  ['一', 'HSK 1 done', 'Learn every HSK 1 word', () => rows.filter(r => r[4] === 1).every(r => isLearned(S.cards[id(r[0])]))],
  ['龙', 'Dragon Gate', 'Learn 2,500 words', () => learnedCount() >= 2500],
  ['笔', 'Brush hand', 'Write 20 characters with at most one miss', () => Object.values(S.writes || {}).reduce((s, r) => s + r.clean, 0) >= 20],
  ['法', 'Grammar builder', 'Add 10 grammar lessons to your reviews', () => grammar.filter(g => g.ex.some(([zh]) => S.cards['g:' + zh])).length >= 10],
  ['快', 'Quick eyes', 'Score 20 in Word Rush', () => (S.best?.rush || 0) >= 20],
  ['配', 'Matchmaker', 'Finish Word Match in under 30 s', () => S.best?.match && S.best.match < 30],
  ['日', 'Daily habit', 'Finish 3 daily challenges', () => Object.keys(S.daily || {}).length >= 3],
  ['满', 'Perfect day', 'Get 5 / 5 on a daily challenge', () => Object.values(S.daily || {}).some(d => d.score === 5)],
  ['喂', 'Koi feeder', 'Feed 20 koi in one game of Koi Pond', () => (S.best?.pond || 0) >= 20],
  ['钓', 'Angler', 'Catch 15 fish in one game of Tone Fishing', () => (S.best?.fishing || 0) >= 15],
  ['跃', 'Leaper', 'Reach the Dragon Gate in 14 answers or fewer', () => S.best?.leap && S.best.leap <= 14],
];
pages.play = ([game]) => {
  if (game === 'daily') return dailyPage();
  if (game === 'rush') return rushPage();
  if (game === 'match') return matchPage();
  if (game === 'pond') return pondPage();
  if (game === 'fishing') return fishingPage();
  if (game === 'leap') return leapPage();
  const d = S.daily?.[todayKey()], st = dailyStreak();
  return `<h1>Play</h1><div class="grid">
    <a class="tile" href="#/play/daily"><b>📅 Daily challenge</b><small>Five questions, the same for everyone today: meanings, tones, writing and grammar.${d ? ` Done today: ${d.score} / 5.` : ''} Streak: ${st} day${st === 1 ? '' : 's'}.</small></a>
    <a class="tile fishy" href="#/play/pond"><b>🪷 Koi Pond</b><small>Feed the koi carrying the right word. Best: ${S.best?.pond || 0}.</small></a>
    <a class="tile fishy" href="#/play/fishing"><b>🎣 Tone Fishing</b><small>Hear a word, hook the fish wearing its tones. Best: ${S.best?.fishing || 0}.</small></a>
    <a class="tile fishy" href="#/play/leap"><b>🌊 Dragon Gate Leap</b><small>Leap ten ledges up the waterfall and become a dragon. Best: ${S.best?.leap ? S.best.leap + ' answers' : '–'}.</small></a>
    <a class="tile" href="#/play/rush"><b>⚡ Word Rush</b><small>60 seconds of characters → meanings. Best: ${S.best?.rush || 0}.</small></a>
    <a class="tile" href="#/play/match"><b>🧩 Word Match</b><small>Pair six words with their meanings against the clock. Best: ${S.best?.match ? S.best.match + ' s' : '–'}.</small></a>
    <a class="tile" href="#/write"><b>🖌️ Writing practice</b><small>Write characters from memory, stroke by stroke.</small></a>
    <a class="tile" href="#/tones"><b>🎵 Tone drill</b><small>Pick the right tones for a word.</small></a>
  </div>
  <h2>Seals</h2><p class="muted">Each badge is a red seal, stamped when you earn it. ${BADGES.filter(b => { try { return b[3](); } catch { return false; } }).length} of ${BADGES.length} stamped.</p>
  <div class="seals">${BADGES.map(([c, t, how, test]) => { let on = false; try { on = !!test(); } catch {} return `<div class="seal${on ? ' on' : ''}" title="${esc(how)}"><span class="stamp" lang="zh-CN">${c}</span><b>${esc(t)}</b><small>${esc(how)}</small></div>`; }).join('')}</div>`;
};
pages.play.after = ([game]) => ({ daily: dailyAfter, rush: rushAfter, match: matchAfter, pond: pondAfter, fishing: fishingAfter, leap: leapAfter }[game] || (() => {}))();

// ---- fish games ----
const hearts = n => '🐟'.repeat(Math.max(0, n)) + '<span class="gone">🐟</span>'.repeat(Math.max(0, 3 - n));
function koiRound(pool, n = 5) {
  const pick = shuffle(pool), right = pick[0], out = [right], seen = new Set([shortMeaning(right.m), right.s]);
  for (const e of pick.slice(1)) { const m = shortMeaning(e.m); if (seen.has(m) || seen.has(e.s)) continue; seen.add(m); seen.add(e.s); out.push(e); if (out.length === n) break; }
  return { right, fish: shuffle(out) };
}
function endGame(key, score, higherIsBetter = true) {
  S.best ||= {};
  const old = S.best[key], better = old == null || (higherIsBetter ? score > old : score < old);
  if (better && (score > 0 || !higherIsBetter)) { S.best[key] = score; save(); }
  return better && (score > 0 || !higherIsBetter);
}
const gameStart = (title, intro, mood, id, last) => `<h1>${title}</h1>${liSays(intro, mood, 68)}
  <div class="card">${last ? `<p>${last}</p>` : ''}<button class="pri" id="${id}">${last ? 'Play again' : 'Start'}</button> <a class="btn" href="#/play">All games</a></div>`;

// Koi Pond: read the meaning, feed the koi carrying that word.
let pond = null;
function pondPage() {
  if (!pond || pond.over) return gameStart('🪷 Koi Pond', ['喂鱼吧！', 'wèi yú ba!', "Let's feed the fish! Tap the koi carrying the word that means what you see."], 'happy', 'kgo',
    pond?.over ? `You fed <b>${pond.score}</b> koi.${pond.best ? ' New best!' : ` Best: ${S.best?.pond || 0}.`}` : '');
  return `<h1>🪷 Koi Pond</h1><div class="gamebar"><span>Fed: <b id="kscore">${pond.score}</b></span><span class="lives" id="klives" aria-label="${pond.lives} lives left">${hearts(pond.lives)}</span></div>
    <p class="pondq">Feed the koi that means: <b id="kq"></b></p><canvas id="pond" class="pondcv" aria-label="Koi pond: tap a fish"></canvas><p id="kfb" class="muted" aria-live="polite">&nbsp;</p>`;
}
function pondAfter() {
  const go = $('#kgo');
  if (go) { go.onclick = () => { pond = { score: 0, lives: 3, pool: gamePool() }; show(); }; return; }
  let busy = false;
  const P = createPond($('#pond'), { onTap: f => {
    if (busy) return;
    Log.add({ id: pond.q.right.s, kind: 'meaning', score: f.e === pond.q.right, given: f.e.s, want: pond.q.right.s });
    if (f.e === pond.q.right) {
      busy = true; P.feed(f); pond.score++; $('#kscore').textContent = pond.score;
      $('#kfb').innerHTML = `✓ <span lang="zh-CN">${esc(hz(f.e.s))}</span> ${esc(f.e.py)}: ${esc(shortMeaning(f.e.m))}`;
      setTimeout(() => { if ($('#pond')) round(); }, 900);
    } else {
      P.scare(f); pond.lives--; $('#klives').innerHTML = hearts(pond.lives);
      $('#kfb').innerHTML = `✗ <span lang="zh-CN">${esc(hz(f.e.s))}</span> means “${esc(shortMeaning(f.e.m))}”. Swim on!`;
      if (pond.lives <= 0) { busy = true; pond.over = true; pond.best = endGame('pond', pond.score); setTimeout(() => { if ($('#pond')) show(); }, 1300); }
    }
  } });
  function round() {
    busy = false; pond.q = koiRound(pond.pool);
    $('#kq').textContent = shortMeaning(pond.q.right.m);
    P.setFish(pond.q.fish.map(e => ({ e, label: hz(e.s), font: [...e.s].length > 2 ? 18 : 22 })));
  }
  requestAnimationFrame(round);
}

// Tone Fishing: hear the word, hook the fish wearing the right tones.
let fishing = null;
function fishingPage() {
  if (!fishing || fishing.over) return gameStart('🎣 Tone Fishing', ['钓鱼去！', 'diào yú qù!', "Let's go fishing! Each fish wears a pinyin spelling. Hook the one with the right tones."], 'wow', 'fgo',
    fishing?.over ? `You caught <b>${fishing.score}</b> fish.${fishing.best ? ' New best!' : ` Best: ${S.best?.fishing || 0}.`}` : '');
  return `<h1>🎣 Tone Fishing</h1><div class="gamebar"><span>Caught: <b id="fscore">${fishing.score}</b></span><span class="lives" id="flives">${hearts(fishing.lives)}</span></div>
    <div class="pondq"><span class="big" lang="zh-CN" id="fw"></span> <span id="fsay"></span> <small class="muted" id="fm"></small></div>
    <canvas id="pond" class="pondcv" aria-label="Pond: tap the fish with the right pinyin"></canvas><p id="ffb" class="muted" aria-live="polite">&nbsp;</p>`;
}
function fishingAfter() {
  const go = $('#fgo');
  if (go) { go.onclick = () => { fishing = { score: 0, lives: 3, pool: gamePool() }; show(); }; return; }
  let busy = false;
  const P = createPond($('#pond'), { onTap: f => {
    if (busy) return;
    logChoice(fishing.q, f.label, f.label === fishing.q.right, 0);
    if (f.label === fishing.q.right) {
      busy = true; P.hook(f); fishing.score++; $('#fscore').textContent = fishing.score;
      $('#ffb').innerHTML = `✓ Hooked it! <span lang="zh-CN">${esc(hz(fishing.q.e.s))}</span> is ${esc(fishing.q.right)}.`;
      setTimeout(() => { if ($('#pond')) round(); }, 1300);
    } else {
      P.scare(f); fishing.lives--; $('#flives').innerHTML = hearts(fishing.lives);
      $('#ffb').textContent = `✗ Not ${f.label}. Listen again and try another fish.`;
      if (fishing.lives <= 0) { busy = true; fishing.over = true; fishing.best = endGame('fishing', fishing.score); setTimeout(() => { if ($('#pond')) show(); }, 1300); }
    }
  } });
  function round() {
    busy = false; fishing.q = toneQ(fishing.pool, Math.random);
    $('#fw').textContent = hz(fishing.q.e.s); $('#fsay').innerHTML = sayBtn(fishing.q.e.s); $('#fm').textContent = shortMeaning(fishing.q.e.m);
    P.setFish(fishing.q.opts.map(o => ({ label: o, font: o.length > 9 ? 16 : 19 })));
    if (hasVoice()) say(fishing.q.e.s);
  }
  requestAnimationFrame(round);
}

// Dragon Gate Leap: each right answer jumps one ledge up the waterfall; a wrong one slips down.
let leap = null;
const LEDGES = 10;
function leapPage() {
  if (!leap || leap.over) return gameStart('🌊 Dragon Gate Leap', ['跳龙门！', 'tiào lóng mén!', 'Answer right to leap up the waterfall. Ten ledges to the Dragon Gate, and a wrong answer slips you down one.'], 'happy', 'lgo',
    leap?.over ? `🐉 You became a dragon in <b>${leap.n}</b> answers.${leap.best ? ' New best!' : ` Best: ${S.best?.leap} answers.`}` : '');
  const q = leap.q;
  return `<h1>🌊 Dragon Gate Leap</h1><div class="leapwrap">
    <div class="falls" aria-label="Ledge ${leap.lv} of ${LEDGES}"><div class="gate2">龙门</div>${Array.from({ length: LEDGES }, (_, i) => `<div class="ledge${i < leap.lv ? ' passed' : ''}" style="bottom:${(i + 1) * 100 / (LEDGES + 1)}%"></div>`).join('')}
      <div class="spray"></div><div class="carp${leap.anim ? ' ' + leap.anim : ''}" style="bottom:${leap.lv * 100 / (LEDGES + 1)}%">${leap.lv >= LEDGES ? '🐉' : li(leap.anim === 'slip' ? 'sad' : 'happy', 46)}</div></div>
    <div><p class="muted">Ledge ${leap.lv} / ${LEDGES} · ${leap.n} answers so far</p>${mcq(q)}<div id="lfb" aria-live="polite"></div></div></div>`;
}
function leapAfter() {
  const go = $('#lgo');
  if (go) { go.onclick = () => { leap = { lv: 0, n: 0, pool: gamePool() }; leap.q = meaningQ(leap.pool); show(); }; return; }
  leap.anim = null;
  bindMcq(leap.q, ok => {
    leap.n++;
    if (ok) leap.lv++; else leap.lv = Math.max(0, leap.lv - 1);
    leap.anim = ok ? 'jump' : 'slip';
    if (!ok) $('#lfb').innerHTML = `<p class="no">${esc(hz(leap.q.e.s))} ${esc(leap.q.e.py)}: ${esc(shortMeaning(leap.q.e.m))}</p>`;
    setTimeout(() => {
      if (!location.hash.startsWith('#/play/leap')) return;
      if (leap.lv >= LEDGES) { leap.over = true; leap.best = endGame('leap', leap.n, false); toast('🐉 你变成龙了！ You became a dragon!'); show(); return; }
      leap.q = Math.random() < 0.65 ? meaningQ(leap.pool) : toneQ(leap.pool, Math.random);
      show();
    }, ok ? 500 : 1500);
  });
}

// Daily: 2 meanings, 1 tone, 1 written character, 1 sentence to build. Same for everyone on a date (HSK 1–3).
let daily = null;
function dailyPage() {
  const date = todayKey();
  if (S.daily?.[date] && (!daily || daily.date !== date || daily.i >= 5)) {
    const d = S.daily[date];
    return `<h1>Daily challenge</h1><div class="card"><p>Today's score: <b>${d.score} / 5</b>${d.score === 5 ? ' · 完美！' : ''}</p><div class="daily-dots">${d.res.map(x => `<i class="${x ? 'ok' : 'no'}"></i>`).join('')}</div>
      <p>Streak: ${dailyStreak()} day${dailyStreak() === 1 ? '' : 's'}. A new challenge comes tomorrow.</p><div class="row"><button id="dshare">Copy result</button><a class="btn" href="#/play">More games</a></div></div>`;
  }
  if (!daily || daily.date !== date) {
    const rnd = seeded('xl-daily-' + date), pool = rows.filter(r => r[4] >= 1 && r[4] <= 3 && !/surname|variant/i.test(r[3])).map(r => W(r[0]));
    const hsk1 = rows.filter(r => r[4] === 1 && [...r[0]].length === 1).map(r => W(r[0]));
    const ex = shuffle(grammar.flatMap(g => g.ex), rnd)[0];
    daily = { date, i: 0, res: [], qs: [meaningQ(pool, rnd), meaningQ(pool, rnd), toneQ(pool, rnd)], write: shuffle(hsk1, rnd)[0], ex };
  }
  const i = daily.i, dots = `<div class="daily-dots">${[0, 1, 2, 3, 4].map(k => `<i class="${k < daily.res.length ? (daily.res[k] ? 'ok' : 'no') : ''}"></i>`).join('')}</div>`;
  let body;
  if (i < 3) body = (i < 2 ? '<p>What does this mean?</p>' : '') + mcq(daily.qs[i]);
  else if (i === 3) body = `<p>Write the character for <b>${colorPy(daily.write.py)}</b>: ${esc(shortMeaning(daily.write.m))}</p><div class="box" id="wbox" style="margin:0 auto" lang="zh-CN"></div>`;
  else body = `<p>Build the sentence: “${esc(daily.ex[1])}”</p><div id="built" class="built" lang="zh-CN"></div><div id="tiles" class="choices" lang="zh-CN"></div>`;
  return `<h1>Daily challenge</h1><p class="muted">Question ${i + 1} of 5 · ${date}</p>${dots}<div class="card">${body}<div id="dfb" style="margin-top:.5rem"></div></div>`;
}
async function dailyAfter() {
  const share = $('#dshare');
  if (share) { share.onclick = () => { const d = S.daily[todayKey()]; navigator.clipboard.writeText(`小鲤 Xiaoli daily ${todayKey()}: ${d.score}/5 ${d.res.map(x => x ? '🟩' : '🟥').join('')}`).then(() => share.textContent = 'Copied'); }; return; }
  const fb = $('#dfb');
  const step = (ok, msg) => {
    if (fb.querySelector('#dnext')) return;
    if (daily.i === 3) Log.add({ id: daily.write.s, kind: 'write', score: ok });
    if (daily.i === 4) Log.add({ id: 'g:' + daily.ex[0], kind: 'build', score: ok });
    daily.res.push(ok); daily.i++;
    fb.innerHTML = msg + `<button class="pri" id="dnext">${daily.i < 5 ? 'Next' : 'See score'}</button>`;
    if (daily.i === 5) { S.daily ||= {}; S.daily[daily.date] = { score: daily.res.filter(Boolean).length, res: daily.res }; save(); }
    $('#dnext').onclick = () => show(); $('#dnext').focus();
  };
  if (daily.i < 3) { const q = daily.qs[daily.i]; if (daily.i === 2) say(q.e.s); return bindMcq(q, ok => step(ok, ok ? `<p class="ok">✓ ${esc(hz(q.e.s))} ${colorPy(q.e.py)}: ${esc(shortMeaning(q.e.m))}</p>` : `<p class="no">${esc(hz(q.e.s))} ${colorPy(q.e.py)}: ${esc(shortMeaning(q.e.m))}</p>`)); }
  if (daily.i === 3) {
    let HW; try { HW = await loadWriter(); } catch { step(false, '<p class="err">The stroke tool failed to load.</p>'); return; }
      const wr = HW.create('wbox', hz(daily.write.s), { width: 200, height: 200, padding: 10, showOutline: false, showCharacter: false, showHintAfterMisses: 3,
      ...brush(),
      onLoadCharDataError: () => step(false, "<p class=\"no\">Couldn't load the stroke data; you're probably offline.</p>") });
    wr.quiz({ onComplete: s => step(s.totalMistakes <= 3, s.totalMistakes <= 3 ? `<p class="ok">✓ ${esc(hz(daily.write.s))}, ${s.totalMistakes} miss${s.totalMistakes === 1 ? '' : 'es'}</p>` : `<p class="no">Finished with ${s.totalMistakes} misses. Practice it in Writing practice.</p>`) });
    return;
  }
  const [zh] = daily.ex, parts = segment(zh.replace(/[。！？]$/, ''), dict).map(x => x.text).filter(x => x.trim());
  const order = shuffle(parts.map((_, k) => k)); let picked = [];
  const draw = () => {
    $('#built').innerHTML = picked.map(k => `<span>${esc(hz(parts[k]))}</span>`).join('') || '<span class="muted">…</span>';
    $('#tiles').innerHTML = order.map(k => `<button data-p="${k}"${picked.includes(k) ? ' disabled' : ''}>${esc(hz(parts[k]))}</button>`).join('');
    $('#tiles').querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
      picked.push(Number(b.dataset.p)); draw();
      if (picked.length === parts.length) { const ok = picked.map(k => parts[k]).join('') === parts.join(''); say(zh); step(ok, ok ? `<p class="ok">✓ ${esc(hz(zh))}</p>` : `<p class="no">The sentence: <span lang="zh-CN">${esc(hz(zh))}</span></p>`); }
    });
  };
  draw();
}

let rush = null;
function rushPage() {
  if (!rush || rush.over) {
    return `<h1>⚡ Word Rush</h1><div class="card"><p>60 seconds: pick the meaning of each word. A wrong answer costs 3 seconds. Words come from what you've studied (or HSK 1–${Math.max(2, S.level)} until you've studied 30).</p>
      ${rush?.over ? `<p>Score: <b>${rush.score}</b>${rush.best ? ' · new best!' : ` · best ${S.best?.rush || 0}`}</p>${rush.missed.length ? `<details><summary>Words you missed</summary>${wordTable(rush.missed)}</details>` : ''}` : ''}
      <button class="pri" id="rgo">${rush?.over ? 'Play again' : 'Start'}</button> <a class="btn" href="#/play">All games</a></div>`;
  }
  rush.q = meaningQ(rush.pool);
  return `<h1>⚡ Word Rush</h1><p class="row" style="justify-content:space-between"><span class="timer" id="rt">${Math.ceil(rush.left())}s</span><span>Score: <b>${rush.score}</b></span></p><div class="card">${mcq(rush.q)}</div>`;
}
function rushAfter() {
  const go = $('#rgo');
  if (go) { go.onclick = () => { rush = { score: 0, missed: [], pool: gamePool(), end: Date.now() + 60000, left: () => Math.max(0, (rush.end - Date.now()) / 1000) }; show(); }; return; }
  const end = () => { rush.over = true; S.best ||= {}; rush.best = rush.score > (S.best.rush || 0); if (rush.best) S.best.rush = rush.score; save(); };
  const tick = setInterval(() => {
    if (!location.hash.startsWith('#/play/rush')) return clearInterval(tick);
    const el = $('#rt'); if (el) el.textContent = Math.ceil(rush.left()) + 's';
    if (rush.left() <= 0) { clearInterval(tick); end(); show(); }
  }, 250);
  bindMcq(rush.q, ok => {
    if (ok) rush.score++; else { rush.end -= 3000; if (!rush.missed.includes(rush.q.e)) rush.missed.push(rush.q.e); }
    setTimeout(() => { clearInterval(tick); if (!rush.over && rush.left() <= 0) end(); show(); }, ok ? 250 : 900);
  });
}

let match = null;
function matchPage() {
  if (!match || match.over) {
    return `<h1>🧩 Word Match</h1><div class="card"><p>Pair six words with their meanings as fast as you can. Tap a word, then its meaning. Each miss adds 2 seconds.</p>
      ${match?.over ? `<p>Time: <b>${match.time} s</b>${match.best ? ' · new best!' : ` · best ${S.best.match} s`}</p>` : ''}
      <button class="pri" id="mgo">${match?.over ? 'Play again' : 'Start'}</button> <a class="btn" href="#/play">All games</a></div>`;
  }
  return `<h1>🧩 Word Match</h1><p class="row" style="justify-content:space-between"><span class="timer" id="mt">0s</span><span>Misses: ${match.miss}</span></p>
    <div class="matchgrid">${match.left.map((e, i) => `<button data-l="${i}" lang="zh-CN" style="font-size:1.4rem">${esc(hz(e.s))}</button><button data-r="${i}">${esc(shortMeaning(match.right[i].m))}</button>`).join('')}</div>`;
}
function matchAfter() {
  const go = $('#mgo');
  if (go) { go.onclick = () => {
    const pick = []; const seenM = new Set();
    for (const e of shuffle(gamePool())) { const m = shortMeaning(e.m); if (!seenM.has(m)) { seenM.add(m); pick.push(e); } if (pick.length === 6) break; }
    match = { left: pick, right: shuffle(pick), done: 0, miss: 0, start: Date.now() }; show(); }; return; }
  const tick = setInterval(() => { if (!location.hash.startsWith('#/play/match') || match.over) return clearInterval(tick); const el = $('#mt'); if (el) el.textContent = Math.floor((Date.now() - match.start) / 1000) + 's'; }, 250);
  let sel = null;
  app.querySelectorAll('[data-l],[data-r]').forEach(b => b.onclick = () => {
    const side = b.dataset.l != null ? 'l' : 'r', e = side === 'l' ? match.left[b.dataset.l] : match.right[b.dataset.r];
    if (side === 'l') say(e.s);
    if (!sel || sel.side === side) { app.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); sel = { side, e, b }; b.classList.add('sel'); return; }
    const word = side === 'l' ? e : sel.e, meant = side === 'l' ? sel.e : e;
    Log.add({ id: word.s, kind: 'match', score: sel.e === e, given: meant.s, want: word.s });
    if (sel.e === e) {
      sel.b.classList.add('gone'); b.classList.add('gone'); sel = null;
      if (++match.done === 6) { clearInterval(tick); match.over = true; match.time = Math.round((Date.now() - match.start) / 1000) + match.miss * 2; S.best ||= {}; match.best = !S.best.match || match.time < S.best.match; if (match.best) S.best.match = match.time; save(); show(); }
    } else { match.miss++; [sel.b, b].forEach(x => { x.classList.remove('sel'); x.classList.add('bad'); setTimeout(() => x.classList.remove('bad'), 300); }); sel = null; }
  });
}

// ---- flags ----
function flagButton(where) { return `<span class="flagwrap"><button class="link" data-flag="${esc(where)}">Flag a mistake</button></span>`; }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-flag]'); if (!b) return;
  const w = b.closest('.flagwrap');
  w.innerHTML = `<input type="text" placeholder="What looks wrong? (optional)" style="width:16rem"> <button class="link">Save flag</button>`;
  const inp = w.querySelector('input'); inp.focus();
  const done = () => { S.flags.push({ where: b.dataset.flag.slice(0, 160), note: inp.value.trim().slice(0, 300), at: new Date().toLocaleDateString('en-CA') }); save(); w.innerHTML = `<span class="muted">Flagged and saved in this browser. <a href="#/feedback" data-sendflag="${S.flags.length - 1}">Send it to the site's owner</a> now, or later from About.</span>`; };
  w.querySelector('button').onclick = done;
  inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } };
});

// ---- feedback ----
pages.feedback = () => Feedback.page(show).html;
pages.feedback.after = () => Feedback.page(show).bind(app);
document.addEventListener('click', e => {
  const a = e.target.closest('[data-sendflag]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  Feedback.pick(a.dataset.sendflag === 'all' ? [...S.flags] : [S.flags[a.dataset.sendflag]].filter(Boolean));
});

// ---- router ----
const notFound = () => `<h1>Not found</h1>${liSays(['咦？', 'yí?', "Huh? This page swam away."], 'wow', 72)}<p><a href="#/">Home</a></p>`;
let keyHandler = null;
document.addEventListener('keydown', e => keyHandler && keyHandler(e));
async function show() {
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  keyHandler = null;
  const page = pages[name] || notFound;
  app.innerHTML = await page(args);
  prefs.markNav(a => { const h = a.getAttribute('href').replace(/^#\/?/, '').split('/')[0]; return h === name || (h === 'hsk' && name === 'w'); });
  const titles = { '': '', hsk: 'Words', w: args[0] ? decodeURIComponent(args[0]) : '', review: 'Review', tones: 'Tones', read: args[0] ? texts.find(t => t.id === args[0])?.title : 'Read',
    grammar: args[0] ? grammar.find(g => g.id === args[0])?.t : 'Grammar', play: 'Play', write: 'Writing practice', placement: 'Placement test', stats: 'Stats', insights: 'Insights', about: 'About', feedback: 'Feedback' };
  document.title = (titles[name] ? titles[name] + ' · ' : '') + 'Xiaoli 小鲤';
  if (page.after) await page.after(args);
}
addEventListener('hashchange', e => { Feedback.track(e.oldURL); if (!location.hash.startsWith('#/review')) session = null; if (!location.hash.startsWith('#/placement')) place = null; if (!location.hash.startsWith('#/play/rush') && !rush?.over) rush = null; if (!location.hash.startsWith('#/play/match') && !match?.over) match = null; if (!location.hash.startsWith('#/play/leap') && !leap?.over) leap = null; if (!location.hash.startsWith('#/play/pond') && !pond?.over) pond = null; if (!location.hash.startsWith('#/play/fishing') && !fishing?.over) fishing = null; if (!location.hash.startsWith('#/write')) writeQ = writeQ && { ...writeQ, done: true }; show().then(() => app.focus({ preventScroll: true })); scrollTo(0, 0); });
Promise.all([loadData(), voiceReady]).then(() => { updateDue(); return show(); }).catch(e => { app.innerHTML = `<p>Couldn't load the word list (${esc(e.message)}).</p>`; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
