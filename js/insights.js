// Insights: what your mistakes have in common, from the answer log (log.js). The same file is used by Xiaoli and
// Hydride & Seek (and, in its first form, by Zakodou). The page passes describe(id) → { features: [[key, label, family]] }
// for each item, from the site's own data: a word's characters, tones and HSK level; a card's topic and reaction type.
//
// The method, so a pattern shown is unlikely to be chance:
//   - A flashcard's very first showing is left out: nobody knows a card the first time.
//   - Kinds of answer differ a lot in difficulty (typing a word from memory vs a 4-way choice), so each group is
//     compared with what you'd expect from the same mix of kinds: expected misses = Σ (your miss rate for that kind).
//   - Answers are not independent: the same hard item comes back again and again, and some days go worse than others.
//     So each group's misses are summed per cluster (per item for item groups, per session for time-of-day and
//     session-length groups), and the variance adds the spread between clusters, estimated from all your answers
//     (a random-intercept score test). Without this, a group holding one or two hard items looks weak.
//   - A one-sided z-test gives each group a p-value; groups need enough answers and items. The Benjamini–Hochberg
//     procedure then keeps the false discovery rate at 10% across every group tested.
//   - A pattern has to hold without its single worst item: a group whose extra misses are mostly one hard item is
//     about that item, not about what the group has in common.
//   - A group whose extra misses all come from items already in a stronger pattern is folded under that pattern.
//   - Nothing is shown until there are MIN_ANSWERS answers on MIN_DAYS different days.

export const MIN_ANSWERS = 150, MIN_DAYS = 3, FDR = 0.1;
const DAY = 864e5, SESSION_GAP = 30 * 60e3, Z90 = 1.645;
const ANSWER_FAMILIES = new Set(['time', 'session']);

/** Standard normal upper tail, P(Z > z) (Abramowitz–Stegun 7.1.26 erf approximation, error < 1.5e-7). */
export function upper(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  const cdf = 0.5 * (1 + Math.sign(z) * y); return 1 - cdf;
}
/** Benjamini–Hochberg: marks tests with p small enough (t.sig = true), at false discovery rate q. */
export function bh(tests, q = FDR) {
  const s = [...tests].sort((a, b) => a.p - b.p), m = s.length; let k = 0;
  s.forEach((t, i) => { if (t.p <= (i + 1) / m * q) k = i + 1; });
  s.forEach((t, i) => { t.sig = i < k; });
  return tests;
}

/** Answers to analyze: { t, id, kind, wrong, ms, given, want, x } from log entries. wrong(e) decides a miss. */
export function prepare(entries, wrong) {
  const out = [];
  for (const e of entries) {
    const kind = e[2], x = e[7] || {};
    if (kind === 'lookup') continue;
    if (kind.length === 1 && x.st === 0) continue; // a flashcard's first showing
    out.push({ t: e[0], id: e[1], kind, wrong: wrong(e), ms: e[4] || 0, given: e[5] ?? null, want: e[6] ?? null, x });
  }
  return out;
}
/** Only the answers since a time (for "last 30 days" and so on). */
export const since = (answers, t) => t ? answers.filter(a => a.t >= t) : answers;
/** Enough data yet? { n, days, ready }. */
export function readiness(answers) {
  const days = new Set(answers.map(a => Math.floor(a.t / DAY))).size;
  return { n: answers.length, days, ready: answers.length >= MIN_ANSWERS && days >= MIN_DAYS };
}
/** Your miss rate for each kind of answer (smoothed a little toward the overall rate, so rare kinds aren't 0 or 1). */
export function baseRates(answers) {
  const all = answers.filter(a => a.wrong).length / Math.max(1, answers.length), by = new Map();
  for (const a of answers) { const b = by.get(a.kind) || [0, 0]; b[0]++; if (a.wrong) b[1]++; by.set(a.kind, b); }
  const out = new Map(); for (const [k, [n, w]] of by) out.set(k, (w + 2 * all) / (n + 2));
  return out;
}

/** Sessions: each answer gets a.sid (its session) and a.pos (1-based place in it); a session ends after a 30-minute gap. */
export function positions(answers) {
  const sorted = [...answers].sort((a, b) => a.t - b.t); let last = -Infinity, pos = 0, sid = 0;
  for (const a of sorted) { if (a.t - last > SESSION_GAP) { sid++; pos = 1; } else pos++; last = a.t; a.pos = pos; a.sid = sid; }
  return answers;
}
/**
 * Spread between clusters (items, or sessions) beyond what chance gives, τ², by the method of moments: with
 * r = Σ(miss − expected) and v = Σ p(1−p) per cluster, E[r²] ≈ v + τ²v², so τ² = Σ(r² − v) / Σ v² (at least 0).
 */
export function tau2(answers, base, key) {
  const m = new Map();
  for (const a of answers) { const k = key(a), p = base.get(a.kind), c = m.get(k) || [0, 0]; c[0] += (a.wrong ? 1 : 0) - p; c[1] += p * (1 - p); m.set(k, c); }
  let num = 0, den = 0; for (const [r, v] of m.values()) { num += r * r - v; den += v * v; }
  return den ? Math.max(0, num / den) : 0;
}
/** z for a set of clusters [[r, v]], with between-cluster spread t2. */
const zOf = (clusters, t2) => { let R = 0, V = 0; for (const [r, v] of clusters) { R += r; V += v + t2 * v * v; } return { R, V, z: V > 0 ? R / Math.sqrt(V) : 0 }; };

const BLOCK = h => h >= 5 && h < 11 ? ['morning', 'in the morning (5–11)'] : h >= 11 && h < 17 ? ['afternoon', 'in the afternoon (11–17)'] : h >= 17 && h < 22 ? ['evening', 'in the evening (17–22)'] : ['night', 'late at night (22–5)'];
const POS = p => p <= 20 ? ['1', 'in the first 20 answers of a session'] : p <= 60 ? ['2', 'answers 21–60 of a session'] : ['3', 'after 60 answers in a row'];
export const BLOCKS = [['morning', 'Morning (5–11)'], ['afternoon', 'Afternoon (11–17)'], ['evening', 'Evening (17–22)'], ['night', 'Night (22–5)']];
export const STRETCHES = [['1', 'Answers 1–20'], ['2', 'Answers 21–60'], ['3', 'After 60']];

/**
 * Test every group. describe(id) gives an item's features; answers also get time-of-day and session-position groups.
 * Returns [{ key, label, family, n, items, wrong, expected, ratio, lo, hi, z, p, zDrop, sig, oneItem, overlap, examples, missed }],
 * most telling first. lo–hi is a 90% range for the ratio; overlap is the key of a stronger pattern that explains this
 * one; oneItem marks a group that would have been shown but rests on one item; examples are [id, misses, answers]
 * for the 8 items missed most, missed every item missed at least once.
 */
export function patterns(answers, describe, { minN = 10, minItems = 3 } = {}) {
  const base = baseRates(answers), groups = new Map(), cache = new Map();
  positions(answers);
  const tItem = tau2(answers, base, a => a.id), tSess = tau2(answers, base, a => a.sid);
  // An item's features, each key once (a word that uses the same character twice counts once for it).
  const feats = id => { if (!cache.has(id)) { const seen = new Set(); cache.set(id, (describe(id)?.features || []).filter(([k, , f]) => !seen.has(f + k) && seen.add(f + k))); } return cache.get(id); };
  const add = (key, label, family, a, cl) => {
    let g = groups.get(key); if (!g) groups.set(key, g = { key, label, family, n: 0, wrong: 0, expected: 0, cl: new Map(), items: new Map() });
    const p = base.get(a.kind); g.n++; g.expected += p; if (a.wrong) g.wrong++;
    const c = g.cl.get(cl) || [0, 0]; c[0] += (a.wrong ? 1 : 0) - p; c[1] += p * (1 - p); g.cl.set(cl, c);
    const it = g.items.get(a.id) || [0, 0]; it[0]++; if (a.wrong) it[1]++; g.items.set(a.id, it);
  };
  for (const a of answers) {
    for (const [key, label, family] of feats(a.id)) add(family + ':' + key, label, family, a, a.id);
    const [bk, bl] = BLOCK(new Date(a.t).getHours()); add('time:' + bk, bl, 'time', a, a.sid);
    const [pk, pl] = POS(a.pos); add('pos:' + pk, pl, 'session', a, a.sid);
  }
  const tests = [];
  for (const g of groups.values()) {
    const byAnswer = ANSWER_FAMILIES.has(g.family);
    if (g.n < (byAnswer ? minN * 2 : minN) || (!byAnswer && g.items.size < minItems)) continue;
    const { V, z } = zOf(g.cl.values(), byAnswer ? tSess : tItem); if (!(V > 0)) continue;
    // The same test without the one item (or session) that adds the most misses: a pattern has to hold beyond it.
    const worst = [...g.cl.values()].reduce((b, c) => c[0] > b[0] ? c : b, [-Infinity]), zDrop = zOf([...g.cl.values()].filter(c => c !== worst), byAnswer ? tSess : tItem).z;
    const half = Z90 * Math.sqrt(V), missed = [...g.items].filter(([, [, w]]) => w).sort((a, b) => b[1][1] - a[1][1] || a[1][0] - b[1][0]);
    tests.push({ key: g.key, label: g.label, family: g.family, n: g.n, items: g.items.size, wrong: g.wrong, expected: g.expected,
      ratio: g.expected ? g.wrong / g.expected : 0, lo: Math.max(0, (g.wrong - half) / g.expected), hi: (g.wrong + half) / g.expected, z, p: upper(z),
      zDrop, oneItem: false, overlap: null, examples: missed.slice(0, 8).map(([id, [n, w]]) => [id, w, n]), missed: missed.map(([id]) => id), cl: g.cl });
  }
  bh(tests).sort((a, b) => a.p - b.p);
  // A group whose extra misses are mostly one hard item isn't a pattern (that item shows in "Missed most" instead).
  for (const t of tests) if (t.sig && t.z > 0 && t.zDrop < Z90) { t.sig = false; t.oneItem = true; }
  // Fold a pattern into a stronger one when its items outside the stronger patterns show nothing on their own. When
  // the stronger one is just as much explained by it (the two are mostly the same items), the one whose items outside
  // the other carry more of the extra misses (or the narrower one, if it lies wholly inside) is the better description
  // and leads instead: "words with 水" over "HSK 3 words" when the HSK 3 words you miss are the ones with 水.
  const kept = [], restZ = (t, without) => zOf([...t.cl].filter(([id]) => !without.has(id)).map(([, c]) => c), tItem).z;
  for (const t of tests.filter(t => t.sig && t.z > 0 && !ANSWER_FAMILIES.has(t.family)).sort((a, b) => b.z - a.z)) {
    if (!kept.length || restZ(t, new Set(kept.flatMap(k => [...k.cl.keys()]))) >= Z90) { kept.push(t); continue; }
    const share = k => [...t.cl.keys()].filter(id => k.cl.has(id)).length, k = kept.reduce((b, k) => share(k) > share(b) ? k : b);
    const kRest = restZ(k, new Set(t.cl.keys())), tOut = [...t.cl.keys()].filter(id => !k.cl.has(id));
    if (kRest < Z90 && (!tOut.length || restZ(t, new Set(k.cl.keys())) > kRest)) {
      kept[kept.indexOf(k)] = t; k.overlap = t.key;
      for (const o of tests) if (o.overlap === k.key) o.overlap = t.key;
    } else t.overlap = k.key;
  }
  for (const t of tests) delete t.cl;
  return tests;
}

/**
 * Miss rate against your mix of exercises for each value of an answer's feature (time of day, place in the session),
 * with a 90% range that allows for some sessions going worse than others: [{ key, label, n, wrong, expected, ratio, lo, hi }].
 */
export function profile(answers, which = 'time') {
  const base = baseRates(answers); positions(answers);
  const tSess = tau2(answers, base, a => a.sid), keyOf = which === 'time' ? a => BLOCK(new Date(a.t).getHours())[0] : a => POS(a.pos)[0];
  const m = new Map();
  for (const a of answers) {
    const k = keyOf(a), b = m.get(k) || { n: 0, wrong: 0, expected: 0, cl: new Map() }, p = base.get(a.kind);
    b.n++; b.expected += p; if (a.wrong) b.wrong++;
    const c = b.cl.get(a.sid) || [0, 0]; c[0] += (a.wrong ? 1 : 0) - p; c[1] += p * (1 - p); b.cl.set(a.sid, c); m.set(k, b);
  }
  return (which === 'time' ? BLOCKS : STRETCHES).map(([key, label]) => {
    const b = m.get(key); if (!b) return { key, label, n: 0, wrong: 0, expected: 0, ratio: null, lo: null, hi: null };
    const { V } = zOf(b.cl.values(), tSess), half = Z90 * Math.sqrt(V);
    return { key, label, n: b.n, wrong: b.wrong, expected: b.expected, ratio: b.wrong / b.expected, lo: Math.max(0, (b.wrong - half) / b.expected), hi: (b.wrong + half) / b.expected };
  });
}

/** By kind of answer: [{ kind, n, wrong, rate }]. */
export function byKind(answers) {
  const m = new Map(); for (const a of answers) { const b = m.get(a.kind) || { kind: a.kind, n: 0, wrong: 0 }; b.n++; if (a.wrong) b.wrong++; m.set(a.kind, b); }
  return [...m.values()].map(b => ({ ...b, rate: b.wrong / b.n })).sort((a, b) => b.n - a.n);
}

/** Items you miss most: [{ id, n, wrong, last: [given, want] }], at least 2 misses. */
export function commonMistakes(answers, top = 15) {
  const m = new Map();
  for (const a of answers) { const b = m.get(a.id) || { id: a.id, n: 0, wrong: 0, last: null, kinds: new Set() }; b.n++; if (a.wrong) { b.wrong++; b.kinds.add(a.kind); if (a.given && a.given !== '?') b.last = [a.given, a.want]; } m.set(a.id, b); }
  return [...m.values()].filter(b => b.wrong >= 2).sort((a, b) => b.wrong - a.wrong || b.wrong / b.n - a.wrong / a.n).slice(0, top);
}

/**
 * Mistakes you've overcome: items missed at least twice whose latest answers (3 or more, over at least 2 days) were
 * all right. [{ id, missed, streak, days, lastMiss }], the most often missed first.
 */
export function overcome(answers, { minMissed = 2, minStreak = 3, minDays = 2, top = 16 } = {}) {
  const by = new Map(); for (const a of answers) { const l = by.get(a.id) || []; l.push(a); by.set(a.id, l); }
  const out = [];
  for (const [id, l] of by) {
    l.sort((a, b) => a.t - b.t); let i = l.length; while (i > 0 && !l[i - 1].wrong) i--;
    const run = l.slice(i), missed = l.slice(0, i).filter(a => a.wrong).length;
    if (missed < minMissed || run.length < minStreak) continue;
    const days = new Set(run.map(a => Math.floor(a.t / DAY))).size; if (days < minDays) continue;
    out.push({ id, missed, streak: run.length, days, lastMiss: l[i - 1].t });
  }
  return out.sort((a, b) => b.missed - a.missed || b.streak - a.streak).slice(0, top);
}

/** Answers mixed up: wrong answers that were another item (a picked or typed word, reagent and so on): [{ pair: [right, given], n }]. */
export function confusions(answers, isItem = () => true) {
  const m = new Map();
  for (const a of answers) {
    if (!a.wrong || !a.given || !a.want || a.given === '?' || a.given === a.want || !isItem(a.given) || !isItem(a.want)) continue;
    const key = [a.given, a.want].sort().join('\u0000'), b = m.get(key) || { pair: [a.want, a.given], n: 0 }; b.n++; m.set(key, b);
  }
  return [...m.values()].filter(b => b.n >= 2).sort((a, b) => b.n - a.n);
}

/** Kinds of slip in typed answers: slip(right, wrong) names one or returns null. { total, kinds: [[name, n]] }. */
export function slips(answers, slip) {
  const m = new Map(); let total = 0;
  for (const a of answers) {
    if (!a.wrong || !a.given || !a.want || a.given === '?') continue;
    const k = slip(a.want, a.given); total++;
    if (k) m.set(k, (m.get(k) || 0) + 1);
  }
  return { total, kinds: [...m].sort((a, b) => b[1] - a[1]) };
}

/**
 * Speed. For each kind, an answer slower than twice its median is "slow".
 *   slowPass: flashcards you got right but slowly, and what happened the next time the same card came up, against
 *     cards you got right at your usual speed (same kind of card; the spread between items is allowed for). If slow
 *     passes are forgotten more often, grading them Hard (or Again) would bring them back sooner.
 *   hesitant: items you get right, but slowly (median time over twice the kind's median, 3+ right answers): knowledge
 *     that is there, but shaky.
 */
export function speed(answers) {
  const timed = answers.filter(a => a.ms > 0), med = new Map();
  for (const k of new Set(timed.map(a => a.kind))) { const xs = timed.filter(a => a.kind === k).map(a => a.ms).sort((a, b) => a - b); med.set(k, xs[xs.length >> 1]); }
  // Each flashcard pass with the next answer to the same card.
  const cards = timed.filter(a => a.kind.length === 1).sort((a, b) => a.t - b.t), next = new Map(), pairs = [];
  for (let i = cards.length - 1; i >= 0; i--) { const a = cards[i], k = a.kind + ':' + a.id, nx = next.get(k); if (!a.wrong && nx) pairs.push([a, nx]); next.set(k, a); }
  const usual = new Map(), slowOf = a => a.ms > 2 * med.get(a.kind);
  for (const [a, nx] of pairs) if (!slowOf(a)) { const u = usual.get(a.kind) || [0, 0]; u[0]++; if (nx.wrong) u[1]++; usual.set(a.kind, u); }
  const all = [...usual.values()].reduce((s, [n, w]) => [s[0] + n, s[1] + w], [0, 0]), p0 = new Map([...usual].map(([k, [n, w]]) => [k, (w + 2 * (all[1] / Math.max(1, all[0]))) / (n + 2)]));
  let sn = 0, sw = 0, se = 0; const cl = new Map(), resid = [];
  for (const [a, nx] of pairs) {
    const p = p0.get(a.kind) ?? (all[1] / Math.max(1, all[0])); resid.push({ id: a.id, kind: a.kind, wrong: nx.wrong });
    if (!slowOf(a)) continue;
    sn++; se += p; if (nx.wrong) sw++;
    const c = cl.get(a.id) || [0, 0]; c[0] += (nx.wrong ? 1 : 0) - p; c[1] += p * (1 - p); cl.set(a.id, c);
  }
  const t2 = tau2(resid, new Map([...new Set(resid.map(r => r.kind))].map(k => [k, p0.get(k) ?? 0.1])), r => r.id), { z } = zOf(cl.values(), t2);
  const items = new Map();
  for (const a of timed) if (!a.wrong) { const l = items.get(a.id) || []; l.push(a.ms / med.get(a.kind)); items.set(a.id, l); }
  const hesitant = [...items].filter(([, l]) => l.length >= 3).map(([id, l]) => [id, l.sort((a, b) => a - b)[l.length >> 1]]).filter(([, r]) => r > 2).sort((a, b) => b[1] - a[1]).slice(0, 16);
  return { slowPass: { n: sn, nextWrong: sw, rate: sn ? sw / sn : 0, expected: se, usual: all[0] ? all[1] / all[0] : 0, usualN: all[0], z, p: upper(z) }, hesitant, median: med };
}

/** Words looked up in the reader 3 times or more: [[id, times]] (lookups come from the raw log, not prepare()). */
export function lookups(entries) {
  const m = new Map(); for (const e of entries) if (e[2] === 'lookup') m.set(e[1], (m.get(e[1]) || 0) + 1);
  return [...m].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 20);
}
