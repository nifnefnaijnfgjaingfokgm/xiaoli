// Insights statistics (engine/insights.js) on simulated learners whose items differ in difficulty, as real ones do.
// The answers to the same item are not independent evidence; these tests check that hard items alone don't produce
// "patterns", that real ones are still found, and the newer measures (overlap, overcome, time of day, slow passes).
import { test, eq, ok } from './t.js';
import * as I from '../js/insights.js';

const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const normal = r => { let u = 0; for (let k = 0; k < 6; k++) u += r(); return (u - 3) / Math.sqrt(0.5); };
const KINDS = [['r', 0.15], ['w', 0.35], ['quiz', 0.12], ['c', 0.25]];
const logit = p => Math.log(p / (1 - p));

/**
 * A learner: 150 items, each with 1–3 of 40 parts (some parts much commoner, as with real radicals); items differ in
 * difficulty by itemSd on the log-odds scale, days by daySd. weak: items with that part get effect added.
 */
function learner(seed, { n = 900, days = 12, itemSd = 1.5, daySd = 0.4, weak = null, effect = 0, feats = null } = {}) {
  const r = rng(seed), items = Array.from({ length: 150 }, (_, i) => ({ id: 'i' + i, parts: [...new Set(Array.from({ length: 1 + Math.floor(r() * 3) }, () => 'p' + Math.floor(r() ** 1.6 * 40)))], d: normal(r) * itemSd }));
  const dayEff = Array.from({ length: days }, () => normal(r) * daySd), t0 = new Date(2026, 0, 5, 9).getTime(), out = [];
  for (let k = 0; k < n; k++) {
    const it = items[Math.floor(r() * items.length)], [kind, p] = KINDS[Math.floor(r() * 4)], day = Math.floor(k / n * days);
    const lo = logit(p) + it.d + dayEff[day] + (weak && (typeof weak === 'function' ? weak(it) : it.parts.includes(weak)) ? effect : 0);
    out.push({ t: t0 + day * 864e5 + (day % 3) * 4 * 3600e3 + (k % 80) * 15e3, id: it.id, kind, wrong: r() < 1 / (1 + Math.exp(-lo)), ms: 3000, x: {} });
  }
  const by = new Map(items.map(i => [i.id, i]));
  return { answers: out, items, describe: feats ? id => feats(by.get(id)) : id => ({ features: by.get(id).parts.map(p => [p, 'part ' + p, 'part']) }) };
}
const shown = ts => ts.filter(t => t.sig && t.z > 0 && !t.overlap);

test('insights: hard items alone don\'t make patterns (items differ in difficulty)', () => {
  // Before answers were grouped per item, about 4 in 5 of these learners (with no weakness at all) were shown one.
  let any = 0; const N = 16;
  for (let s = 1; s <= N; s++) { const L = learner(s); if (shown(I.patterns(L.answers, L.describe)).some(t => t.family === 'part')) any++; }
  ok(any <= 4, `learners with a false pattern: ${any} of ${N} (about 10% expected)`);
});

test('insights: a real weakness is still found among hard and easy items', () => {
  let found = 0; const N = 8;
  for (let s = 1; s <= N; s++) { const L = learner(100 + s, { n: 1500, itemSd: 0.8, weak: 'p1', effect: 1.3 }); if (shown(I.patterns(L.answers, L.describe)).some(t => t.key === 'part:p1')) found++; }
  ok(found >= 6, `found in ${found} of ${N}`);
});

test('insights: a pattern explained by a stronger one is folded under it', () => {
  // Items 0–9 have kanji K (and part P); 10–39 have part P only; the rest part Q. Only the K items are hard.
  const feats = it => { const i = +it.id.slice(1); return { features: [...(i < 10 ? [['K', 'kanji K', 'kanji']] : []), i < 40 ? ['P', 'part P', 'part'] : ['Q', 'part Q', 'part']] }; };
  let ok_ = 0; const N = 6;
  for (let s = 1; s <= N; s++) {
    const L = learner(200 + s, { n: 1500, itemSd: 0.5, weak: it => +it.id.slice(1) < 10, effect: 1.6, feats }), ts = I.patterns(L.answers, L.describe);
    const K = ts.find(t => t.key === 'kanji:K'), P = ts.find(t => t.key === 'part:P');
    if (K?.sig && !K.overlap && (!P.sig || P.overlap === 'kanji:K')) ok_++;
  }
  ok(ok_ >= 5, `K shown and P folded or not shown in ${ok_} of ${N}`);
});

test('insights: of two groups with mostly the same items, the narrower one leads', () => {
  // "Level" holds items 0–11, "part N" items 0–9; only 0–9 are hard, so the level is explained by the part, not the
  // other way round, even when the bigger group happens to score higher.
  const feats = it => { const i = +it.id.slice(1); return { features: [...(i < 12 ? [['L', 'level L', 'level']] : []), ...(i < 10 ? [['N', 'part N', 'part']] : [])] }; };
  let ok_ = 0; const N = 6;
  for (let s = 1; s <= N; s++) {
    const L = learner(300 + s, { n: 1500, itemSd: 0.4, weak: it => +it.id.slice(1) < 10, effect: 1.6, feats }), ts = I.patterns(L.answers, L.describe);
    const n = ts.find(t => t.key === 'part:N'), l = ts.find(t => t.key === 'level:L');
    if (n.sig && !n.overlap && l.overlap === 'part:N') ok_++;
  }
  ok(ok_ >= 5, `part leads, level folded under it, in ${ok_} of ${N}`);
});

test('insights: a group resting on one very hard item is not shown as a pattern', () => {
  // Part Z: items 0–4, of which only item 0 is very hard (otherwise every item alike, so the spread between items is
  // small and the group as a whole often tests significant). Without item 0 there is nothing left.
  let hidden = 0, rule = 0; const N = 12;
  for (let seed = 401; seed < 401 + N; seed++) {
    const r = rng(seed), out = [];
    for (let k = 0; k < 3000; k++) { const i = Math.floor(r() * 150); out.push({ t: new Date(2026, 0, 5 + Math.floor(k / 250), 9).getTime() + (k % 250) * 1e4, id: 'i' + i, kind: 'r', wrong: r() < 1 / (1 + Math.exp(-(logit(0.15) + (i === 0 ? 3 : 0)))), ms: 3000 }); }
    const z = I.patterns(out, id => ({ features: +id.slice(1) < 5 ? [['Z', 'part Z', 'part']] : [['Y', 'part Y', 'part']] })).find(t => t.key === 'part:Z');
    if (!z.sig) hidden++; if (z.oneItem) rule++;
  }
  ok(hidden >= 10 && rule >= 5, `not shown in ${hidden} of ${N}; hidden by the one-item rule in ${rule}`);
});

test('insights: patterns carry a range for the ratio and every missed item', () => {
  const L = learner(7, { n: 1500, itemSd: 0.8, weak: 'p1', effect: 1.3 }), t = I.patterns(L.answers, L.describe).find(t => t.key === 'part:p1');
  ok(t.lo <= t.ratio && t.ratio <= t.hi && t.lo < t.hi, `range ${t.lo}–${t.hi} around ${t.ratio}`);
  ok(t.missed.length >= t.examples.length && t.examples.every(([id]) => t.missed.includes(id)), 'examples come from the missed items');
});

test('insights: mistakes overcome', () => {
  const d = k => new Date(2026, 0, 5 + k, 10).getTime(), A = (id, k, wrong, m = 0) => ({ id, t: d(k) + m * 6e4, kind: 'r', wrong });
  const a = [
    A('x', 0, true), A('x', 0, true, 1), A('x', 1, false), A('x', 2, false), A('x', 3, false), // missed twice, then right on 3 days
    A('y', 0, true), A('y', 0, true, 1), A('y', 1, false), A('y', 1, false, 1), A('y', 1, false, 2), // right 3 times, but all on one day
    A('z', 0, true), A('z', 1, false), A('z', 2, false), A('z', 3, false), // missed only once
    A('w', 0, true), A('w', 0, true, 1), A('w', 1, false), A('w', 2, false), A('w', 3, true), // missed again at the end
  ];
  eq(I.overcome(a).map(o => [o.id, o.missed, o.streak, o.days]), [['x', 2, 3, 3]], 'only x');
});

test('insights: time-of-day profile finds a bad hour and allows for bad days', () => {
  const r = rng(3), out = [];
  for (let day = 0; day < 20; day++) for (const h of [8, 14, 19, 23]) for (let k = 0; k < 20; k++) {
    const p = h === 23 ? 0.35 : 0.15; out.push({ id: 'i' + Math.floor(r() * 80), kind: 'r', t: new Date(2026, 0, 5 + day, h, k).getTime(), wrong: r() < p, ms: 3000 });
  }
  const prof = I.profile(out, 'time'), night = prof.find(x => x.key === 'night'), morning = prof.find(x => x.key === 'morning');
  ok(night.lo > 1, `night clearly worse: ${night.ratio.toFixed(2)} (${night.lo.toFixed(2)}–${night.hi.toFixed(2)})`);
  ok(morning.hi > morning.ratio && morning.ratio < 1, 'morning below 1× with a range');
  eq(I.profile(out, 'session').map(x => x.key), ['1', '2', '3'], 'session stretches');
});

test('insights: slow passes forgotten more often show up; usual speed doesn\'t', () => {
  const r = rng(9), mk = slowBad => { const out = []; let t = new Date(2026, 0, 5, 9).getTime();
    for (let i = 0; i < 60; i++) { let lastSlow = false;
      for (let k = 0; k < 6; k++) { t += 3600e3; const slow = r() < 0.3, wrong = r() < (lastSlow && slowBad ? 0.45 : 0.12);
        out.push({ id: 'i' + i, kind: 'r', t, wrong, ms: slow ? 12000 : 3000 }); lastSlow = slow && !wrong; } }
    return I.speed(out).slowPass; };
  const bad = mk(true), fine = mk(false);
  ok(bad.n >= 30 && bad.rate > bad.usual && bad.p < 0.05, `slow passes forgotten more: ${bad.rate.toFixed(2)} vs ${bad.usual.toFixed(2)} (p ${bad.p.toFixed(3)})`);
  ok(fine.p > 0.05, `no difference when there is none (p ${fine.p.toFixed(3)})`);
});

test('insights: since() keeps a period', () => {
  const a = [{ t: 1 }, { t: 5 }, { t: 9 }];
  eq(I.since(a, 5).map(x => x.t), [5, 9]); eq(I.since(a, 0).length, 3);
});
