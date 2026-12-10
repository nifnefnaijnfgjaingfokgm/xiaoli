// Everything a learner does is kept in this browser only.
const KEY = 'xiaoli-1';
const blank = () => ({ cards: {}, read: {}, flags: [], newPerDay: 10, newLog: {}, level: 1, starred: {} });

export const S = Object.assign(blank(), (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
})());

export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
export const reset = () => { localStorage.removeItem(KEY); Object.assign(S, blank()); S.cards = {}; S.read = {}; S.flags = []; S.newLog = {}; };

export const today = () => new Date().toLocaleDateString('en-CA');
const DAY = 864e5, MIN = 6e4;

// A card's id is a short hash of its prompt, so editing an answer keeps progress.
export function cardId(text) {
  let h = 2166136261;
  for (const c of text) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// Simple spaced repetition: intervals grow by the card's ease; "Again" relearns it today.
export function grade(id, g, now = Date.now()) {
  const c = S.cards[id] ||= { ivl: 0, ease: 2.5, reps: 0, lapses: 0, due: now };
  if (g === 0) {
    if (c.reps) c.lapses++;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.ivl = 0; c.due = now + 10 * MIN;
  } else {
    let ivl;
    if (!c.ivl) ivl = g === 1 ? 0.5 : g === 2 ? 1 : 4;
    else ivl = g === 1 ? c.ivl * 1.2 : g === 2 ? c.ivl * c.ease : c.ivl * c.ease * 1.3;
    if (g === 1) c.ease = Math.max(1.3, c.ease - 0.15);
    if (g === 3) c.ease += 0.15;
    c.ivl = Math.min(ivl, 365); c.due = now + c.ivl * DAY;
  }
  c.reps++; c.last = now;
  save();
  return c;
}

// What each button would schedule, for the labels under it.
export function preview(id) {
  const c = S.cards[id];
  const f = d => d < 1 ? (d * 24 < 1 ? '10 min' : Math.round(d * 24) + ' h') : d < 30 ? Math.round(d) + ' d' : Math.round(d / 30) + ' mo';
  if (!c || !c.ivl) return ['10 min', f(0.5), f(1), f(4)];
  return ['10 min', f(c.ivl * 1.2), f(c.ivl * c.ease), f(c.ivl * c.ease * 1.3)];
}

export const isDue = (id, now = Date.now()) => S.cards[id] && S.cards[id].due <= now;
export const newToday = () => S.newLog[today()] || 0;
export const noteNew = () => { S.newLog = { [today()]: newToday() + 1 }; save(); };
