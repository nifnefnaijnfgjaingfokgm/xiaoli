// The feedback page (js/feedback.js). Nothing here is really sent: a stand-in takes the message.
import { test, eq, ok } from './t.js';
import * as Fb from '../js/feedback.js';

const SITE = 'xiaoli';
// The inbox's Firestore rules, apart from the time: a message that breaks one is refused.
const allowed = m => Object.keys(m).every(k => ['type', 'text', 'email', 'page', 'version'].includes(k)) &&
  ['suggestion', 'bug', 'data', 'other'].includes(m.type) && m.text.length >= 5 && m.text.length <= 2000 &&
  m.page.length <= 200 && m.version.length <= 40;

test('feedback: the page is sent with the site’s name and readable characters', () => {
  eq(Fb.pageLabel('#/w/%E5%AD%A6%E4%B9%A0'), SITE + ' #/w/学习'); eq(Fb.pageLabel(''), SITE + ' #/');
  eq(Fb.pageLabel('#/w/%E5%'), SITE + ' #/w/%E5%', 'a broken address is kept as it is');
  ok(Fb.pageLabel('#/' + 'x'.repeat(500)).length === 200, 'at most 200 characters');
});

test('feedback: the version names the site and fits the inbox’s limit', () => {
  eq(Fb.version('2026-12-26T18:30:59Z'), SITE + '-2026-12-26T18:30Z'); eq(Fb.version('?'), SITE + '-unknown');
});

test('feedback: short messages and odd email addresses are caught first', () => {
  ok(Fb.problem({ text: ' abcd ', email: '' })); ok(Fb.problem({ text: '😀😀😀', email: '' }), 'counts characters, not code units');
  ok(Fb.problem({ text: 'abcde', email: 'me@' })); eq(Fb.problem({ text: 'abcde', email: ' me@example.com ' }), '');
});

test('feedback: a flag fills in the message', () => {
  eq(Fb.flagText([{ where: 'Item 1', note: 'typo' }, { where: 'Item 2' }]), 'Item 1: typo\nItem 2: ');
  ok(Fb.flagText(Array(50).fill({ where: 'w'.repeat(160), note: 'n'.repeat(300) })).length <= Fb.MAX, 'cut to the limit');
});

test('feedback: the form sends only what the inbox allows, and only when asked', async () => {
  const from = '#/w/%E5%AD%A6', flags = [{ where: 'Item <1>', note: 'typo' }], got = [], key = SITE + '-feedback-at';
  const kept = sessionStorage.getItem(key); sessionStorage.removeItem(key);
  const root = document.createElement('div'), $ = q => root.querySelector(q), wait = () => new Promise(r => setTimeout(r, 20));
  const go = () => { $('#fbf').dispatchEvent(new Event('submit', { cancelable: true })); return wait(); };
  let fail = true;
  try {
    root.innerHTML = Fb.feedbackHTML(from, flags);
    Fb.bindFeedback(root, { from, again() {}, deliver: async m => { if (fail) throw new Error('offline'); await Fb.send(m, { db: 'db', F: { collection: (d, n) => d + '/' + n, serverTimestamp: () => 'now', addDoc: async (c, d) => got.push([c, d]) } }); } });
    eq($('#fbt').value, 'data'); eq($('#fbx').value, 'Item <1>: typo');
    ok(/Google Firebase/.test(root.textContent) && root.textContent.includes(Fb.pageLabel(from)), 'says what is sent and where');
    $('#fbx').value = 'abc'; await go(); eq(got, []); ok(/at least 5/.test($('#fbm').textContent));
    $('#fbx').value = 'A real message'; await go(); eq(got, []);
    ok(/couldn’t be sent/.test($('#fbm').textContent) && $('#fbx').value === 'A real message' && !$('[type=submit]').disabled, 'a failure keeps the text');
    fail = false; $('#fbe').value = 'me@example.com'; await go();
    const [[to, { at, ...m }]] = got; eq([got.length, to, at], [1, 'db/feedback', 'now']); ok(allowed(m), JSON.stringify(m));
    eq([m.type, m.text, m.email, m.page], ['data', 'A real message', 'me@example.com', Fb.pageLabel(from)]);
    ok(/Your message was sent/.test(root.textContent), 'thanks');
    root.innerHTML = Fb.feedbackHTML(from); Fb.bindFeedback(root, { from, again() {}, deliver: async m => got.push(m) });
    eq([$('#fbt').value, $('#fbx').value], ['suggestion', '']);
    $('#fbx').value = 'Another one'; await go(); eq(got.length, 1, 'a second message has to wait'); ok(/wait \d+ seconds/.test($('#fbm').textContent));
  } finally { kept == null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, kept); }
}, { browser: true });
