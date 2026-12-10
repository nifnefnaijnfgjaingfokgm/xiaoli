import { S, save, reset, grade, preview, isDue, newToday, noteNew } from './store.js';
import { esc, colorPy, colorHz, syllables, toneOf, plain, mark, pyMatches, makeDict, segment, addWords, voiceReady, say, hasVoice, loadWriter } from './zh.js';

const app = document.getElementById('app');
const $ = (s, el = document) => el.querySelector(s);
const LEVELS = [1, 2, 3, 4, 5, 6, 7];
const lvName = l => l === 7 ? 'HSK 7–9' : 'HSK ' + l;

// Carp → dragon: ranks by the number of words learned (reviewed at least once into a day or more).
const RANKS = [[0, '鱼苗', 'Fry'], [50, '小鲤', 'Little carp'], [150, '红鲤', 'Red carp'], [300, '金鲤', 'Golden carp'],
  [600, '逆流', 'Upstream swimmer'], [1200, '龙门', 'At the Dragon Gate'], [2500, '龙', 'Dragon']];
const learnedCount = () => Object.values(S.cards).filter(c => c.ivl >= 1).length;
const rankOf = n => { let r = 0; RANKS.forEach((x, i) => { if (n >= x[0]) r = i; }); return r; };

// ---- data ----
let rows, dict, texts;
const loadData = () => Promise.all([
  fetch('data/words.json').then(r => r.json()),
  fetch('data/texts.json').then(r => r.json())
]).then(([w, t]) => { rows = w; dict = makeDict(w); texts = t; });
const W = w => dict.byWord.get(w);
const id = w => 'w:' + w;
const dueWords = () => Object.keys(S.cards).filter(k => isDue(k)).map(k => k.slice(2));
function updateDue() { const n = dueWords().length, el = $('#due'); el.hidden = !n; el.textContent = n; }

const sayBtn = text => hasVoice() ? `<button class="say" data-say="${esc(text)}" title="Listen" aria-label="Listen to ${esc(text)}">🔊</button>` : '';
document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) say(b.dataset.say); });
const wordLink = e => `<a href="#/w/${encodeURIComponent(e.s)}" lang="zh-CN">${esc(e.s)}</a>`;

// ---- pages ----
const pages = {};

pages[''] = () => {
  const n = learnedCount(), r = rankOf(n), next = RANKS[r + 1];
  const due = dueWords().length, left = Math.max(0, S.newPerDay - newToday());
  const top = RANKS[RANKS.length - 1][0];
  const fishPos = Math.min(92, 6 + 86 * Math.log1p(n) / Math.log1p(top));
  const tiles = LEVELS.map(l => {
    const ws = rows.filter(x => x[4] === l), k = ws.filter(x => S.cards[id(x[0])]?.ivl >= 1).length;
    return `<a class="tile" href="#/hsk/${l}"><b>${lvName(l)}</b><small>${ws.length} words · ${k} learned</small><div class="bar"><i style="width:${(100 * k / ws.length).toFixed(1)}%"></i></div></a>`;
  }).join('');
  return `<section class="card hero">
    <div class="fall" aria-hidden="true"><div class="gate">龙门</div>${RANKS.slice(1).map(x => `<div class="lvl" style="bottom:${6 + 86 * Math.log1p(x[0]) / Math.log1p(top)}%"></div>`).join('')}<div class="fish" style="bottom:${fishPos}%">${r === RANKS.length - 1 ? '🐉' : '🐟'}</div></div>
    <div><h1>Xiaoli <span lang="zh-CN">小鲤</span></h1>
    <p>A carp that leaps the Dragon Gate becomes a dragon (<span lang="zh-CN">鲤鱼跃龙门</span>). Learn words, tones and characters, and swim up the waterfall.</p>
    <p><b>Rank:</b> <span lang="zh-CN">${RANKS[r][1]}</span> ${RANKS[r][2]} · ${n} words learned${next ? ` · ${next[0] - n} more to <span lang="zh-CN">${next[1]}</span> ${next[2]}` : ''}</p>
    <div class="row"><a class="btn pri" href="#/review">${due ? `Review ${due} due` : left ? `Learn new words (${lvName(S.level)})` : 'Review'}</a>
    <a class="btn" href="#/tones">Tone drill</a><a class="btn" href="#/read">Read</a></div></div></section>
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
  return `<table class="words">${list.map(e => `<tr class="${S.cards[id(e.s)]?.ivl >= 1 ? 'known' : ''}"><td lang="zh-CN"><a href="#/w/${encodeURIComponent(e.s)}">${colorHz(e.s, e.py)}</a></td><td>${colorPy(e.py)}</td><td>${esc(e.m)}</td><td class="tag">${e.lv ? lvName(e.lv) : ''}</td></tr>`).join('')}</table>`;
}

pages.hsk = ([l]) => {
  l = Number(l) || 1;
  const list = rows.filter(r => r[4] === l).map(r => W(r[0]));
  return `<h1>${lvName(l)} words</h1>
    <div class="row">${LEVELS.map(x => `<a class="btn${x === l ? ' pri' : ''}" href="#/hsk/${x}">${lvName(x)}</a>`).join('')}</div>
    <p class="muted">${list.length} words, most common first. <a href="#/review/hsk/${l}">Study this list</a></p>${wordTable(list)}`;
};

pages.w = ([w]) => {
  w = decodeURIComponent(w || '');
  const e = W(w);
  if (!e) return `<h1 lang="zh-CN">${esc(w)}</h1><p class="muted">Not in the HSK word list.</p>`;
  const contains = [...e.s].length === 1 ? rows.filter(r => r[0] !== e.s && r[0].includes(e.s)).slice(0, 12).map(r => W(r[0])) : [];
  const card = S.cards[id(e.s)];
  return `<div class="card"><div class="big" lang="zh-CN">${colorHz(e.s, e.py)} ${sayBtn(e.s)}</div>
    <div class="py">${colorPy(e.py)}</div><p>${esc(e.m)}</p>
    ${e.other.length ? `<p class="note">Other readings: ${e.other.map(esc).join(' · ')}</p>` : ''}
    <p class="tag">${e.lv ? lvName(e.lv) + ' (HSK 3.0)' : 'Not in HSK 3.0'}${e.ol ? ` · HSK ${e.ol} (2.0)` : ''}${e.t ? ` · traditional <span lang="zh-TW">${esc(e.t)}</span>` : ''}</p>
    <div class="row">${card ? `<span class="muted">In your reviews${card.ivl >= 1 ? ', learned' : ''}.</span>` : `<button id="add">Add to my reviews</button>`} ${flagButton('Word ' + e.s)}</div></div>
    <h2>Stroke order</h2>
    <div class="chars">${[...e.s].map((c, i) => `<div class="hz"><div class="box" id="hz${i}" lang="zh-CN"></div><div class="row" style="justify-content:center;margin-top:.3rem"><button data-anim="${i}">Play</button><button data-quiz="${i}">Write it</button></div></div>`).join('')}</div>
    <p class="note" id="hzmsg">Stroke data loads from the Hanzi Writer project the first time you open a character.</p>
    ${contains.length ? `<h2>Words with ${esc(e.s)}</h2>${wordTable(contains)}` : ''}`;
};
pages.w.after = async ([w]) => {
  w = decodeURIComponent(w || ''); const e = W(w); if (!e) return;
  const add = $('#add');
  if (add) add.onclick = () => { S.cards[id(e.s)] = { ivl: 0, ease: 2.5, reps: 0, lapses: 0, due: Date.now() }; save(); updateDue(); show(); };
  let HW;
  try { HW = await loadWriter(); } catch { $('#hzmsg').textContent = 'The stroke-order tool failed to load.'; return; }
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const writers = [...e.s].map((c, i) => HW.create('hz' + i, c, {
    width: 150, height: 150, padding: 8, showOutline: true, strokeAnimationSpeed: 1.2, delayBetweenStrokes: 220,
    strokeColor: dark ? '#ece6da' : '#2a1d17', outlineColor: dark ? '#2a3652' : '#e8dcc4', radicalColor: '#c8372d',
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
let session = null;
function buildQueue(l) {
  const now = Date.now();
  const due = Object.keys(S.cards).filter(k => isDue(k, now) && (!l || W(k.slice(2))?.lv === l)).sort((a, b) => S.cards[a].due - S.cards[b].due).map(k => k.slice(2));
  const fresh = rows.filter(r => !S.cards[id(r[0])] && (l ? r[4] === l : r[4] >= 1 && r[4] <= S.level)).map(r => r[0]);
  const take = Math.max(0, S.newPerDay - newToday());
  return [...due, ...fresh.slice(0, take)];
}
pages.review = ([kind, l]) => {
  l = kind === 'hsk' ? Number(l) : 0;
  if (!session || session.l !== l) session = { l, queue: buildQueue(l) };
  const w = session.queue[0];
  if (!w) {
    session = null;
    const nextDue = Object.values(S.cards).map(x => x.due).filter(d => d > Date.now()).sort((a, b) => a - b)[0];
    const left = Math.max(0, S.newPerDay - newToday());
    return `<h1>All done</h1><div class="card"><p>Nothing left to review${l ? ' in ' + lvName(l) : ''} right now.${left ? '' : ' You have learned today\'s new words; raise the daily number in About if you want more.'}</p>
      ${nextDue ? `<p class="muted">Next review: ${new Date(nextDue).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.</p>` : ''}
      <div class="row"><a class="btn pri" href="#/read">Read a text</a><a class="btn" href="#/tones">Tone drill</a></div></div>`;
  }
  const e = W(w), p = preview(id(w)), isNew = !S.cards[id(w)];
  return `<p class="tag">${l ? lvName(l) : 'Review'} · ${session.queue.length} left${isNew ? ' · <b>new word</b>' : ''}</p>
    <div class="card"><div class="front"><div class="big" lang="zh-CN">${esc(e.s)}</div></div>
    <form id="pyf" class="row"><input type="text" id="pyin" placeholder="Type the pinyin (optional): ni3 hao3 or nǐ hǎo" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1"><button class="pri" id="reveal">Show answer</button></form>
    <div id="ans" class="ans" hidden><div id="check"></div><div class="py">${colorPy(e.py)} ${sayBtn(e.s)}</div><p>${esc(e.m)}</p>
      <p class="tag"><a href="#/w/${encodeURIComponent(e.s)}">Strokes and related words</a></p>
      <div class="grades"><button class="again" data-g="0">Again<small>${p[0]}</small></button><button data-g="1">Hard<small>${p[1]}</small></button>
      <button class="pri" data-g="2">Good<small>${p[2]}</small></button><button data-g="3">Easy<small>${p[3]}</small></button></div>
      <div class="row" style="justify-content:center;margin-top:.4rem">${flagButton('Word ' + e.s)}</div></div></div>
    <p class="note">Keys: Enter shows the answer, 1–4 grade it.</p>`;
};
pages.review.after = () => {
  const w = session?.queue[0]; if (!w) return;
  const e = W(w);
  $('#pyin').focus();
  const reveal = () => {
    const v = $('#pyin').value.trim();
    if (v) $('#check').innerHTML = pyMatches(v, e.py) ? '<p class="ok">✓ Right, tones too</p>' : pyMatches(v, e.py, false) ? '<p class="no">Right sounds, check the tones</p>' : '<p class="no">Not quite</p>';
    $('#ans').hidden = false; $('#reveal').hidden = true; $('#pyin').disabled = true;
    say(e.s);
  };
  $('#pyf').onsubmit = ev => { ev.preventDefault(); reveal(); };
  const doGrade = g => {
    if (!S.cards[id(w)]) noteNew();
    grade(id(w), g); session.queue.shift();
    if (g === 0) session.queue.push(w);
    updateDue(); show();
  };
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => doGrade(Number(b.dataset.g)));
  keyHandler = ev => { if (!$('#ans').hidden && /^[1-4]$/.test(ev.key) && ev.target.tagName !== 'INPUT') doGrade(Number(ev.key) - 1); };
};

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
  say(drill.q.e.s);
  const answer = b => {
    const ok = b.dataset.t === drill.q.right;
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
    [1, 2, 3].map(l => `<h2>${lvName(l)}</h2><div class="grid">${texts.filter(t => t.lv === l).map(t =>
      `<a class="tile" href="#/read/${t.id}"><b lang="zh-CN">${esc(t.title)}</b><small>${esc(t.en_title)}${S.read[t.id] ? ' · ✓ read' : ''}</small></a>`).join('')}</div>`).join('');
  const t = texts.find(x => x.id === tid);
  if (!t) return notFound();
  const paras = t.text.split('\n').map(p => '<p>' + segment(p, textDict(t)).map(s => s.py
    ? `<span class="w" data-w="${esc(s.text)}">${rubyWord(s.text, s.py)}</span>` : esc(s.text)).join('') + '</p>').join('');
  const qs = t.qs.map((q, i) => {
    const order = q.o.map((o, j) => j).sort(() => Math.random() - 0.5);
    return `<div class="card"><p lang="zh-CN"><b>${i + 1}.</b> ${esc(q.q)}</p><div class="choices">${order.map(j => `<button data-q="${i}" data-c="${j}" lang="zh-CN">${esc(q.o[j])}</button>`).join('')}</div></div>`;
  }).join('');
  return `<p class="tag">${lvName(t.lv)} · <a href="#/read">all texts</a></p><h1 lang="zh-CN">${esc(t.title)} <small class="muted" lang="en">${esc(t.en_title)}</small></h1>
    <div class="row"><label><input type="checkbox" id="pyon" ${S.hidePy ? '' : 'checked'}> Pinyin</label>${hasVoice() ? `<button id="readall">🔊 Listen</button>` : ''}<button id="entog">Show English</button></div>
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
  $('#entog').onclick = e => { const en = $('#en'); en.hidden = !en.hidden; e.target.textContent = en.hidden ? 'Show English' : 'Hide English'; };
  const ra = $('#readall'); if (ra) ra.onclick = () => say(t.text.replace(/[AB]：/g, ''), 0.75);
  $('#txt').onclick = ev => {
    const r = ev.target.closest('.w'); if (!r) return;
    app.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel')); r.classList.add('sel');
    const w = r.dataset.w, e = textDict(t).byWord.get(w), pop = $('#pop');
    pop.hidden = false;
    pop.innerHTML = e ? `<b lang="zh-CN" style="font-size:1.4rem">${colorHz(e.s, e.py)}</b> ${colorPy(e.py)} ${sayBtn(e.s)} <span class="tag">${e.lv ? lvName(e.lv) : ''}</span><br>${esc(e.m)}
      <div class="row" style="margin-top:.3rem">${W(e.s) ? `<a href="#/w/${encodeURIComponent(e.s)}">Strokes</a>` : '<span class="muted">Name</span>'}${!W(e.s) ? '' : S.cards[id(e.s)] ? '<span class="muted">In your reviews</span>' : `<button class="link" id="addw">Add to reviews</button>`}<button class="link" id="closep">Close</button></div>`
      : `<b lang="zh-CN">${esc(w)}</b> ${esc(dict.charPy.get(w) || '')} <button class="link" id="closep">Close</button>`;
    say(w);
    const a = $('#addw'); if (a) a.onclick = () => { S.cards[id(w)] = { ivl: 0, ease: 2.5, reps: 0, lapses: 0, due: Date.now() }; save(); updateDue(); a.replaceWith(Object.assign(document.createElement('span'), { className: 'muted', textContent: 'Added' })); };
    $('#closep').onclick = () => { pop.hidden = true; r.classList.remove('sel'); };
  };
  app.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const ok = b.dataset.c === '0';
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
  <h2>Settings</h2>
  <p>New words come from <select id="lvsel">${LEVELS.map(l => `<option value="${l}"${l === S.level ? ' selected' : ''}>${lvName(l)}</option>`).join('')}</select> and below, up to
   <input type="number" id="npd" min="0" max="100" value="${S.newPerDay}" style="width:4.5rem"> a day.</p>
  <h2>Accuracy</h2>
  <p>Texts and questions were written for this site; word data comes from the sources below. No native-speaker teacher has reviewed them yet. If something looks wrong, use a <b>Flag</b> button. Flags stay in this browser; copy them below to send in.</p>
  <div>${S.flags.length ? `<ol>${S.flags.map(f => `<li><b>${esc(f.where)}</b>${f.note ? ': ' + esc(f.note) : ''} <span class="muted">(${esc(f.at)})</span></li>`).join('')}</ol>
    <div class="row"><button id="copyflags">Copy flags</button><button id="clearflags">Clear flags</button></div>` : '<p class="muted">No flags yet.</p>'}</div>
  <h2>Your data</h2>
  <p>Progress is saved only in this browser, with no account or tracking. Speech uses your device's own voices.</p>
  <div class="row"><button id="export">Export progress</button><button id="wipe">Reset all progress</button></div>
  <h2>Credits and licenses</h2>
  <ul><li>HSK 3.0 and 2.0 word lists: <a href="https://github.com/drkameleon/complete-hsk-vocabulary" target="_blank" rel="noopener">complete-hsk-vocabulary</a> (MIT).</li>
  <li>Meanings and pinyin: <a href="https://www.mdbg.net/chinese/dictionary?page=cc-cedict" target="_blank" rel="noopener">CC-CEDICT</a>, licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. The site's word file (<code>data/words.json</code>) is shared under the same license.</li>
  <li>Stroke order: <a href="https://hanziwriter.org/" target="_blank" rel="noopener">Hanzi Writer</a> (MIT), with character data from Make Me a Hanzi under the Arphic Public License.</li></ul>`;
};
pages.about.after = () => {
  $('#lvsel').onchange = e => { S.level = Number(e.target.value); save(); };
  $('#npd').onchange = e => { S.newPerDay = Math.max(0, Math.min(100, Number(e.target.value) || 0)); save(); };
  const copy = $('#copyflags');
  if (copy) copy.onclick = () => navigator.clipboard.writeText(S.flags.map(f => `${f.where}${f.note ? ': ' + f.note : ''} (${f.at})`).join('\n')).then(() => copy.textContent = 'Copied');
  const clear = $('#clearflags'); if (clear) clear.onclick = () => { S.flags = []; save(); show(); };
  $('#export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }));
    a.download = 'xiaoli-progress.json'; a.click();
  };
  $('#wipe').onclick = e => {
    if (e.target.dataset.sure) { reset(); updateDue(); show(); }
    else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to erase everything'; }
  };
};

// ---- flags ----
function flagButton(where) { return `<span class="flagwrap"><button class="link" data-flag="${esc(where)}">Flag a mistake</button></span>`; }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-flag]'); if (!b) return;
  const w = b.closest('.flagwrap');
  w.innerHTML = `<input type="text" placeholder="What looks wrong? (optional)" style="width:16rem"> <button class="link">Save flag</button>`;
  const inp = w.querySelector('input'); inp.focus();
  const done = () => { S.flags.push({ where: b.dataset.flag.slice(0, 160), note: inp.value.trim().slice(0, 300), at: new Date().toLocaleDateString('en-CA') }); save(); w.innerHTML = '<span class="muted">Flagged, thanks.</span>'; };
  w.querySelector('button').onclick = done;
  inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } };
});

// ---- router ----
const notFound = () => `<h1>Not found</h1><p><a href="#/">Home</a></p>`;
let keyHandler = null;
document.addEventListener('keydown', e => keyHandler && keyHandler(e));
async function show() {
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  keyHandler = null;
  const page = pages[name] || notFound;
  app.innerHTML = await page(args);
  document.querySelectorAll('.top nav a').forEach(a => {
    const h = a.getAttribute('href').replace(/^#\/?/, '').split('/')[0];
    a.classList.toggle('on', h === name || (h === 'hsk' && name === 'w'));
  });
  const titles = { '': '', hsk: 'Words', w: args[0] ? decodeURIComponent(args[0]) : '', review: 'Review', tones: 'Tones', read: args[0] ? texts.find(t => t.id === args[0])?.title : 'Read', about: 'About' };
  document.title = (titles[name] ? titles[name] + ' · ' : '') + 'Xiaoli 小鲤';
  if (page.after) await page.after(args);
}
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/review')) session = null; show().then(() => app.focus({ preventScroll: true })); scrollTo(0, 0); });
Promise.all([loadData(), voiceReady]).then(() => { updateDue(); return show(); }).catch(e => { app.innerHTML = `<p>Couldn't load the word list (${esc(e.message)}).</p>`; });
