// Scheduling (js/store.js): FSRS-5 with its published default weights. Only next() and preview() are used here,
// which don't save, so saved progress is never touched.
import { test, eq, ok } from './t.js';
import { S, next, preview } from '../js/store.js';

const DAY = 864e5, MIN = 6e4, NOW = Date.UTC(2026, 0, 5, 9);
const F = 19 / 81, C = -0.5, ivl = s => Math.min(S.maxIvl, Math.max(1, Math.round(s / F * (Math.pow(S.retention, 1 / C) - 1))));

test('store: a new card goes through two short learning steps', () => {
  const again = next(null, 1, NOW), good = next(null, 3, NOW), hard = next(null, 2, NOW);
  eq([again.step, again.due - NOW], [0, 1 * MIN], 'Again: 1 min');
  eq([hard.step, hard.due - NOW], [0, 6 * MIN], 'Hard: 6 min');
  eq([good.step, good.due - NOW], [1, 10 * MIN], 'Good: 10 min, then one more step');
  const grad = next(good, 3, NOW + 10 * MIN);
  ok(grad.step == null && grad.ivl >= 1, 'Good again graduates it');
});

test('store: Easy on a new card uses the initial stability for Easy (15.7 days)', () => {
  const c = next(null, 4, NOW);
  eq(c.s, 15.69105); eq(c.step, null); eq(c.ivl, ivl(15.69105)); eq(c.due, NOW + c.ivl * DAY);
});

test('store: on a review, Again < Hard < Good < Easy, and Again is a lapse', () => {
  const c = { reps: 4, lapses: 0, s: 10, d: 5, step: null, last: NOW, ivl: 10, due: NOW + 10 * DAY }, t = NOW + 10 * DAY;
  const r = [1, 2, 3, 4].map(g => next(c, g, t));
  ok(r[0].due < r[1].due && r[1].due < r[2].due && r[2].due < r[3].due, 'due dates in order');
  ok(r[2].s > c.s, 'Good on time raises stability');
  eq([r[0].lapses, r[0].step], [1, 0], 'Again: a lapse, back to relearning');
  ok(r[0].s < c.s, 'Again lowers stability');
  ok(r[0].d > c.d && r[3].d < c.d, 'difficulty rises after Again and falls after Easy');
});

test('store: the four buttons show their wait times', () => {
  const p = preview('no-such-card', NOW);
  eq(p.slice(0, 3), ['1 min', '6 min', '10 min']); ok(/ d$|mo$/.test(p[3]), 'Easy: days');
});
