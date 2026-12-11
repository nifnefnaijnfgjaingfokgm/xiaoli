// The answer log: every answer you give, kept in this browser only, for the Insights page.
// Reviews, drills, games, placement and reader questions all add to it. The same file is used by Xiaoli and
// Hydride & Seek; init() names the storage key.
//
// Each entry is a short array, so thousands fit in local storage:
//   [time (ms), item id, kind, score, answer time (ms), your answer, the right answer, extra]
//   kind    a one-letter flashcard kind (the site says which), or an exercise name: tone, meaning, write, rank …
//   score   flashcards: the grade, 1 (Again) to 4 (Easy); exercises: 1 right, 0 wrong
//   extra   an object: st = card state before (0 new, 2 reviewed before), and so on
// The newest MAX entries are kept (older ones are dropped, 10% at a time). The progress file includes the log.

export const MAX = 8000;
let KEY = 'answer-log', entries = null, timer = null, dirty = false, wiped = false;
const dropped = new Set();
const clip = (s, n = 60) => s == null ? undefined : String(s).slice(0, n);
const valid = e => Array.isArray(e) && typeof e[0] === 'number' && typeof e[1] === 'string' && typeof e[2] === 'string';

const keyOf = e => e[0] + '|' + e[1] + '|' + e[2];
const stored = () => { try { const x = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(x?.e) ? x.e.filter(valid) : []; } catch { return []; } };
/** Choose the storage key (once, before the first answer). */
export function init(key) { KEY = key; entries = null; dirty = wiped = false; dropped.clear(); }
function load() { return entries ??= stored(); }
const trim = () => { if (entries.length > MAX) entries.splice(0, entries.length - Math.floor(MAX * 0.9)); };
/**
 * Write the log now (it also saves itself a moment after each answer, and when the page is hidden). Only when this
 * page added or removed something, and merged with what is saved: another tab may have added answers meanwhile.
 */
export function flush() {
  clearTimeout(timer); timer = null; if (!entries || !dirty) return;
  if (!wiped) {
    const have = new Set(entries.map(keyOf)), more = stored().filter(e => !have.has(keyOf(e)) && !dropped.has(keyOf(e)));
    if (more.length) { entries.push(...more); entries.sort((a, b) => a[0] - b[0]); trim(); }
  }
  dirty = wiped = false; dropped.clear();
  for (let i = 0; i < 3; i++) {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, e: entries })); return; }
    catch { entries.splice(0, entries.length >> 1); } // storage full: keep the newer half
  }
}
const saveSoon = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 1500); };
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', flush);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}

/** Add one answer: { id, kind, score, ms, given, want, extra, t }. Returns the entry. */
export function add({ id, kind, score, ms = 0, given, want, extra, t = Date.now() }) {
  if (!id || !kind) return null;
  const e = [t, String(id), String(kind), +score || 0, Math.max(0, Math.min(36e5, Math.round(+ms || 0)))];
  const g = clip(given), w = clip(want), x = extra && Object.keys(extra).length ? extra : undefined;
  if (g !== undefined || w !== undefined || x) e.push(g ?? null, w ?? null);
  if (x) e.push(x);
  load().push(e); trim(); saveSoon();
  return e;
}
/** Take an entry back out (when an answer is undone). */
export function drop(e) {
  if (!e) return; const l = load(), k = keyOf(e); let i = l.length - 1; while (i >= 0 && keyOf(l[i]) !== k) i--;
  if (i >= 0) { l.splice(i, 1); dropped.add(k); saveSoon(); }
}
/** All entries, oldest first: read again from storage (another tab may have added some), unless this page has unsaved ones. */
export const all = () => { if (!dirty) entries = stored(); return load(); };
/** Whether an entry is a mistake: Again on a flashcard, 0 in an exercise. */
export const wrong = e => e[2].length === 1 ? e[3] === 1 : !e[3];

/** For the progress file. */
export const exportAll = () => ({ v: 1, e: load() });
/** From a progress file: entries not already here are added, in time order. Returns how many were added. */
export function importAll(x) {
  const list = Array.isArray(x?.e) ? x.e.filter(valid) : [], l = load();
  const have = new Set(l.map(keyOf)), add = list.filter(e => !have.has(keyOf(e)));
  l.push(...add); l.sort((a, b) => a[0] - b[0]); trim(); dirty = true; flush();
  return add.length;
}
/** Erase the log (with "reset everything"). */
export function clear() { entries = []; dirty = wiped = true; dropped.clear(); flush(); }
