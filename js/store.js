// Everything a learner does is kept in this browser only.
// Scheduling is FSRS (Free Spaced Repetition Scheduler, version 5 formulas with its published
// default weights): each card has a stability (days until recall drops to 90%) and a difficulty.
const KEY = 'xiaoli-1';
const EXTRA = { level: 1, hidePy: false, trad: false, produce: true, placed: 0 };
const blank = () => ({ cards: {}, read: {}, flags: [], newPerDay: 10, newLog: {}, retention: 0.9, maxIvl: 365, hist: [], own: [], ...structuredClone(EXTRA) });

export const S = Object.assign(blank(), (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
})());

export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
export function reset() { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, blank()); save(); }
export function replaceAll(obj) { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, blank(), obj); migrate(); save(); }

export const today = () => new Date().toLocaleDateString('en-CA');
const DAY = 864e5, MIN = 6e4;

export function cardId(text) {
  let h = 2166136261;
  for (const c of text) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// ---- FSRS ----
const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const F = 19 / 81, C = -0.5;
const clampD = d => Math.min(10, Math.max(1, d));
const d0 = g => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
const recall = (t, s) => Math.pow(1 + F * t / s, C);
const ivlFor = s => Math.min(S.maxIvl, Math.max(1, Math.round(s / F * (Math.pow(S.retention, 1 / C) - 1))));
// Difficulty moves by grade, damped near the top (FSRS-5), then drifts back toward the default.
const nextD = (d, g) => { const dd = d + (-W[6] * (g - 3)) * (10 - d) / 9; return clampD(W[7] * d0(4) + (1 - W[7]) * dd); };
const sRecall = (d, s, r, g) => s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1) + 1);
const sForget = (d, s, r) => Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
const sShort = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));

// Grades: 1 Again, 2 Hard, 3 Good, 4 Easy. Steps: new cards see 1 min and 10 min before graduating.
export function next(c, g, now = Date.now()) {
  c = c ? { ...c } : { reps: 0, lapses: 0 };
  if (c.s == null) {                               // first answer ever
    c.s = W[g - 1]; c.d = d0(g);
    c.step = g === 4 ? null : g === 3 ? 1 : 0;
  } else if (c.step != null) {                      // learning or relearning, same day
    c.s = sShort(c.s, g); c.d = nextD(c.d, g);
    if (g === 1) c.step = 0;
    else if (g === 4 || (g === 3 && c.step >= 1)) c.step = null;
    else if (g === 3) c.step = 1;
  } else {                                          // a review
    const t = Math.max(0, (now - (c.last || now)) / DAY), r = recall(t, c.s);
    if (g === 1) { c.lapses = (c.lapses || 0) + 1; c.s = sForget(c.d, c.s, r); c.step = 0; }
    else c.s = sRecall(c.d, c.s, r, g);
    c.d = nextD(c.d, g);
  }
  c.reps = (c.reps || 0) + 1; c.last = now;
  if (c.step == null) { c.ivl = ivlFor(c.s); c.due = now + c.ivl * DAY; }
  else { c.ivl = 0; c.due = now + (g === 1 ? 1 : g === 2 ? 6 : 10) * MIN; }
  return c;
}

let undoStack = [];
export function grade(id, g, now = Date.now()) {
  undoStack.push({ id, before: S.cards[id] ? { ...S.cards[id] } : null, newLog: { ...S.newLog }, hist: S.hist.length });
  if (undoStack.length > 20) undoStack.shift();
  const wasNew = !S.cards[id] || S.cards[id].reps === 0;
  S.cards[id] = next(S.cards[id]?.reps ? S.cards[id] : null, g, now);
  if (wasNew) S.newLog = { [today()]: newToday() + 1 };
  S.hist.push([now, g, wasNew ? 1 : 0]);
  if (S.hist.length > 20000) S.hist.splice(0, S.hist.length - 20000);
  save();
  return S.cards[id];
}
export function undo() {
  const u = undoStack.pop(); if (!u) return null;
  if (u.before) S.cards[u.id] = u.before; else delete S.cards[u.id];
  S.newLog = u.newLog; S.hist.length = u.hist; save();
  return u.id;
}
export const canUndo = () => undoStack.length > 0;

const fmt = ms => { const m = ms / MIN; if (m < 60) return Math.round(m) + ' min'; const h = m / 60; if (h < 24) return Math.round(h) + ' h'; const d = h / 24; return d < 30 ? Math.round(d) + ' d' : d < 365 ? Math.round(d / 30) + ' mo' : (d / 365).toFixed(1) + ' y'; };
export function preview(id, now = Date.now()) {
  const c = S.cards[id]?.reps ? S.cards[id] : null;
  return [1, 2, 3, 4].map(g => fmt(next(c, g, now).due - now));
}

// Due: answered before and its time has come. Cards added but never answered count as new.
export const isDue = (id, now = Date.now()) => S.cards[id]?.reps > 0 && S.cards[id].due <= now;
export const isQueuedNew = id => S.cards[id] && !S.cards[id].reps;
export const isLearned = c => c && c.reps > 0 && c.step == null;
export const newToday = () => S.newLog[today()] || 0;

// Cards from the first version (fixed intervals) become FSRS review cards.
function migrate() {
  for (const c of Object.values(S.cards)) {
    if (c.s == null && c.reps) { c.s = Math.max(0.5, c.ivl || 0.5); c.d = 5; c.step = c.ivl >= 1 ? null : 0; delete c.ease; }
  }
  S.hist ||= []; S.own ||= [];
}
migrate();

// ---- numbers for the stats page ----
export function stats(now = Date.now()) {
  const dayKey = t => new Date(t).toLocaleDateString('en-CA');
  const days = [...Array(30)].map((_, i) => dayKey(now - (29 - i) * DAY));
  const per = Object.fromEntries(days.map(d => [d, 0]));
  let rev = 0, ok = 0;
  for (const [t, g, n] of S.hist) {
    const k = dayKey(t); if (k in per) per[k]++;
    if (!n && now - t < 30 * DAY) { rev++; if (g > 1) ok++; }
  }
  // Reviews coming due: today (including overdue), then each of the next 13 days.
  const forecast = Array(14).fill(0);
  for (const c of Object.values(S.cards)) {
    if (!c.reps) continue;
    const i = c.due <= now ? 0 : Math.ceil((c.due - now) / DAY);
    if (i < 14) forecast[i]++;
  }
  // Days in a row with at least one review, counting back from today (or yesterday).
  const active = new Set(S.hist.map(h => dayKey(h[0])));
  let streak = 0, i = active.has(dayKey(now)) ? 0 : 1;
  while (active.has(dayKey(now - i * DAY))) { streak++; i++; }
  const cards = Object.values(S.cards).filter(c => c.reps);
  return { days, per, forecast, retention: rev ? ok / rev : null, reviews30: rev, streak,
    total: cards.length, learning: cards.filter(c => c.step != null).length, mature: cards.filter(c => c.ivl >= 21).length };
}
