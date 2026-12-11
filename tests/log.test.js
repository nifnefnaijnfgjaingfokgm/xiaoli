// The answer log (js/log.js): what goes in, what counts as a miss, undo, backups and the size cap.
// It uses its own storage key, so saved progress and your real log are never touched.
import { test, eq, ok } from './t.js';
import * as Log from '../js/log.js';

const KEY = 'answer-log-test';
const fresh = () => { Log.init(KEY); Log.clear(); };

test('log: an answer is stored as a short array, and read back after a reload', () => {
  fresh();
  const e = Log.add({ id: 'w1', kind: 'tone', score: false, ms: 1234.6, given: '32', want: '23', t: 1000 });
  eq(e, [1000, 'w1', 'tone', 0, 1235, '32', '23']);
  Log.flush(); Log.init(KEY);
  eq(Log.all(), [[1000, 'w1', 'tone', 0, 1235, '32', '23']], 'after reload');
  Log.clear(); localStorage.removeItem(KEY);
});

test('log: what counts as a miss', () => {
  ok(Log.wrong([0, 'a', 'r', 1]), 'Again on a review'); ok(!Log.wrong([0, 'a', 'r', 2]), 'Hard is not a miss');
  ok(Log.wrong([0, 'a', 'tone', 0]), 'wrong exercise'); ok(!Log.wrong([0, 'a', 'tone', 1]), 'right exercise');
});

test('log: undo takes the answer back out; nothing is stored without an id or kind', () => {
  fresh();
  Log.add({ id: 'a', kind: 'r', score: 3, t: 1 }); const e = Log.add({ id: 'b', kind: 'r', score: 1, t: 2 });
  Log.drop(e); eq(Log.all().map(x => x[1]), ['a']);
  eq(Log.add({ kind: 'r', score: 1 }), null); eq(Log.add({ id: 'x', score: 1 }), null); eq(Log.all().length, 1);
  Log.clear(); localStorage.removeItem(KEY);
});

test('log: saving keeps answers another tab saved meanwhile, and a page with nothing new saves nothing', () => {
  fresh();
  Log.add({ id: 'mine', kind: 'r', score: 3, t: 20 });
  localStorage.setItem(KEY, JSON.stringify({ v: 1, e: [[10, 'other-tab', 'tone', 1, 0]] })); // written by another tab
  Log.flush(); eq(Log.all().map(x => x[1]), ['other-tab', 'mine'], 'merged');
  localStorage.setItem(KEY, JSON.stringify({ v: 1, e: [[5, 'seeded', 'r', 3, 0]] }));
  Log.flush(); eq(JSON.parse(localStorage.getItem(KEY)).e.map(x => x[1]), ['seeded'], 'nothing new here, so storage is left alone');
  eq(Log.all().map(x => x[1]), ['seeded'], 'and the page sees what is stored');
  Log.clear(); localStorage.removeItem(KEY);
});

test('log: importing a progress file adds only new answers, in time order', () => {
  fresh();
  Log.add({ id: 'a', kind: 'r', score: 3, t: 10 }); Log.add({ id: 'b', kind: 'r', score: 3, t: 30 });
  const n = Log.importAll({ v: 1, e: [[10, 'a', 'r', 3, 0], [20, 'c', 'tone', 1, 0], ['bad'], [40, 'd', 'r', 1, 0]] });
  eq(n, 2, 'added'); eq(Log.all().map(x => x[1]), ['a', 'c', 'b', 'd']);
  eq(Log.exportAll().e.length, 4, 'export holds them all');
  Log.clear(); localStorage.removeItem(KEY);
});

test('log: the oldest answers go first once the log is full', () => {
  fresh();
  for (let i = 0; i < Log.MAX + 5; i++) Log.add({ id: 'i' + i, kind: 'r', score: 3, t: i });
  const l = Log.all(); ok(l.length <= Log.MAX && l.length >= Log.MAX * 0.9, `kept ${l.length}`);
  eq(l[l.length - 1][1], 'i' + (Log.MAX + 4), 'newest kept');
  Log.clear(); localStorage.removeItem(KEY);
});
