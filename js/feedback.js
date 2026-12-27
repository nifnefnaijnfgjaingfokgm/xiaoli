// Feedback page (#/feedback): messages go to the owner's private inbox, the `feedback` collection of the Firebase
// project "fude-kanji", which Zakodou uses too. Its rules let anyone add a message and nobody read one from a site.
// They allow only these keys: type, text, email, page, version, at, uid. `version` and `page` start with this site's
// name, so the owner can tell the sites apart. Firebase loads only when someone presses Send.
import { esc } from './zh.js';

const SITE = 'xiaoli';
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
// A Firebase web config is public by design; the security rules decide what can be done with it.
const CONFIG = { apiKey: 'AIzaSyDBauaZ-_U0nVcuYmm3VpzoFA1dP6n2cjQ', authDomain: 'fude-kanji.firebaseapp.com', projectId: 'fude-kanji',
  storageBucket: 'fude-kanji.firebasestorage.app', messagingSenderId: '329864065465', appId: '1:329864065465:web:fbed9e51529a14212e4668' };

export const TYPES = [['suggestion', 'Suggestion or idea'], ['bug', 'Something isn’t working'],
  ['data', 'A word, reading, lesson or text looks wrong'], ['other', 'Something else']];
export const MAX = 2000;
const WAIT = 60, WAIT_KEY = SITE + '-feedback-at';

// Cut to n characters without leaving half of an emoji or rare character at the end.
const cut = (s, n) => String(s).slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
/** The page as it is sent: "xiaoli #/w/学习". */
export function pageLabel(hash) {
  let h = hash || '#/';
  try { h = decodeURIComponent(h); } catch {}
  return cut(`${SITE} ${h}`, 200);
}
/** "xiaoli-2026-12-26T18:30Z": when this copy of the site was published (the server's date for the page). */
export function version(modified = document.lastModified) {
  const d = new Date(modified);
  return isNaN(d) ? SITE + '-unknown' : `${SITE}-${d.toISOString().slice(0, 16)}Z`;
}
/** The starting text for one or more flags. */
export const flagText = flags => cut(flags.map(f => `${f.where}: ${f.note || ''}`).join('\n'), MAX);
/** What is wrong with a message, or '' if it can be sent. */
export function problem({ text, email }) {
  if ([...text.trim()].length < 5) return 'Please write a little more (at least 5 characters).';
  if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'That email address doesn’t look right. You can also leave it empty.';
  return '';
}
/** The message as it is stored, without the time, which the server adds. */
export function message({ type, text, email = '', from }) {
  const m = { type, text: cut(text.trim(), MAX), page: pageLabel(from), version: version() };
  if (email.trim()) m.email = cut(email.trim(), 200);
  return m;
}
let loading = null;
const load = () => loading ??= Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-firestore-lite.js')])
  .then(([App, F]) => ({ F, db: F.getFirestore(App.initializeApp(CONFIG)) })).catch(e => { loading = null; throw e; });
export async function send(m, backend) {
  const { F, db } = backend || await load();
  await F.addDoc(F.collection(db, 'feedback'), { ...m, at: F.serverTimestamp() });
}

export const feedbackHTML = (from, flags = []) => `<h1>Feedback</h1>
  <p>Ideas, problems and mistakes in a word or text are all welcome. You don’t need an account.</p>
  <form class="card fbform" id="fbf" novalidate>
    <label for="fbt">What is it about?</label>
    <select id="fbt">${TYPES.map(([v, t]) => `<option value="${v}"${v === (flags.length ? 'data' : 'suggestion') ? ' selected' : ''}>${t}</option>`).join('')}</select>
    <label for="fbx">Your message</label>
    <textarea id="fbx" rows="7" maxlength="${MAX}" aria-describedby="fbn" required>${esc(flagText(flags))}</textarea>
    <p class="note fbcount" id="fbn"></p>
    <label for="fbe">Your email (optional, only if you’d like a reply)</label>
    <input id="fbe" type="email" autocomplete="email" maxlength="200">
    <label class="fbtrap" aria-hidden="true">Leave this empty <input id="fbh" tabindex="-1" autocomplete="off"></label>
    <p class="note"><b>What gets sent:</b> your message, your email if you add one, the page you came from (<code>${esc(pageLabel(from))}</code>) and the site’s version (<code>${esc(version())}</code>). It is stored with Google Firebase, where only the site’s owner can read it. As with any website, Google’s servers also see your IP address. Nothing is sent, and Firebase isn’t loaded, until you press Send.</p>
    <div class="row"><button class="pri" type="submit">Send</button><a class="btn" href="${esc(from)}">Back</a></div>
    <p id="fbm" role="status"></p>
  </form>`;

export function bindFeedback(root, { from, again, deliver = send }) {
  const $ = q => root.querySelector(q), form = $('#fbf'), box = $('#fbx'), out = $('#fbm');
  const say = (t, cls = '') => { out.textContent = t; out.className = cls; };
  const count = () => { $('#fbn').textContent = `${box.value.length} of ${MAX} characters`; };
  box.oninput = count; count();
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = $('[type=submit]'), draft = { type: $('#fbt').value, text: box.value, email: $('#fbe').value, from };
    if (btn.disabled) return;
    if ($('#fbh').value) return say('Thank you!', 'ok'); // only a bot fills in the hidden box
    const bad = problem(draft); if (bad) return say(bad, 'no');
    let last = 0; try { last = Number(sessionStorage.getItem(WAIT_KEY)) || 0; } catch {}
    const left = Math.ceil(WAIT - (Date.now() - last) / 1000);
    if (left > 0) return say(`Please wait ${left} seconds before sending another message.`, 'no');
    btn.disabled = true; say('Sending…');
    try {
      await deliver(message(draft));
      try { sessionStorage.setItem(WAIT_KEY, Date.now()); } catch {}
      form.innerHTML = `<h2 id="fbthanks" tabindex="-1">Thank you!</h2><p>Your message was sent.${draft.email.trim() ? ' If it needs a reply, it will go to ' + esc(draft.email.trim()) + '.' : ''}</p>
        <div class="row"><a class="btn pri" href="${esc(from)}">Back to where I was</a><button type="button" id="fbmore">Send another</button></div>`;
      $('#fbthanks').focus(); $('#fbmore').onclick = again;
    } catch (err) {
      console.warn('Feedback was not sent', err); btn.disabled = false;
      say(err?.code === 'permission-denied' ? 'The inbox didn’t accept this message. Try making it shorter.' : 'Your message couldn’t be sent. Check your internet connection and try again. Your text is still here.', 'no');
    }
  };
}

// Where the visitor was before #/feedback, and the flags they chose to send.
const state = { from: '#/', flags: [], picked: null };
export const pick = flags => { state.picked = flags; };
export function track(oldURL) {
  const old = new URL(oldURL).hash || '#/', at = h => /^#\/feedback(\/|$)/.test(h);
  if (at(location.hash)) { if (!at(old)) { state.from = old; state.flags = state.picked || []; } }
  state.picked = null;
}
export const page = again => ({ html: feedbackHTML(state.from, state.flags),
  bind: root => bindFeedback(root, { from: state.from, again: () => { state.flags = []; again(); } }) });
