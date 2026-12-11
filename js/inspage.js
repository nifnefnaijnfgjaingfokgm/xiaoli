// The Insights page (#/insights, #/insights/90, #/insights/30), shared by Xiaoli and Hydride & Seek. The statistics
// are in insights.js; the site passes a description of its items (what each one is, what it's called, where it lives)
// and any sections of its own, and this file lays out the results. Every list can be reviewed from here.
import * as Log from './log.js';
import * as I from './insights.js';

const pc = v => Math.round(v * 100) + '%';
const num = n => n.toLocaleString('en-US');
const PERIODS = [['', 'All time', 0], ['90', 'Last 90 days', 90], ['30', 'Last 30 days', 30]];
export const CSS = `.ins-pat{border-top:1px solid var(--line);padding:.7rem 0}.ins-pat:first-of-type{border-top:0}.ins-pat p{margin:.25rem 0}
.ins-fold{font-size:.9em}.ins-prof{width:100%;border-collapse:collapse}.ins-prof td{padding:.3rem .4rem;vertical-align:middle}.ins-prof .lbl{white-space:nowrap}
.ins-scale{position:relative;height:1.1rem;min-width:6rem;background:var(--line);border-radius:.3rem}
.ins-scale .one{position:absolute;top:-.15rem;bottom:-.15rem;width:2px;background:var(--ink);opacity:.55}
.ins-scale .rng{position:absolute;top:.3rem;height:.5rem;border-radius:.25rem;background:color-mix(in srgb,var(--acc) 40%,transparent)}
.ins-scale .pt{position:absolute;top:.15rem;width:.8rem;height:.8rem;margin-left:-.4rem;border-radius:50%;background:var(--acc)}
.ins-chips{display:flex;flex-wrap:wrap;gap:.35rem;margin:.5rem 0}
.ins-chip{font-size:.9rem;text-decoration:none;border:1px solid var(--line);border-radius:1em;padding:.1rem .6rem;color:var(--ink);background:var(--card)}
.ins-period{display:flex;gap:.4rem;flex-wrap:wrap;margin:.2rem 0 .6rem}.ins-period a[aria-current]{font-weight:600}
.ins-tbl{border-collapse:collapse;width:100%}.ins-tbl td,.ins-tbl th{text-align:left;padding:.25rem .4rem;border-bottom:1px solid var(--line)}
.ins-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr));gap:0 1rem}
.ins-grid>.card{margin-top:0}.ins-cmp{display:grid;grid-template-columns:1fr 1fr;gap:.6rem;margin:.4rem 0}.ins-cmp>div{border:1px solid var(--line);border-radius:.5rem;padding:.5rem;min-width:0}
.ins-cmp .big{font-size:2rem;line-height:1.2;text-decoration:none}.ins-cmp mark{background:color-mix(in srgb,var(--acc) 30%,transparent);color:inherit;border-radius:.2rem}.ins-cmp p{margin:.2rem 0}.ins-small{font-size:.88rem}.ins-msg{margin-left:.5rem}`;

const chance = p => p < 0.001 ? 'less than 1 time in 1,000' : `about 1 time in ${num(Math.round(1 / p / (p < 0.01 ? 10 : 1)) * (p < 0.01 ? 10 : 1))}`;

/** A ratio against 1× on a 0–3× scale, with its 90% range. */
function scale(r) {
  if (r.ratio == null) return '<span class="muted ins-small">no answers</span>';
  const x = v => Math.min(100, v / 3 * 100);
  return `<div class="ins-scale" role="img" aria-label="${r.ratio.toFixed(1)} times what your mix of exercises predicts, likely between ${r.lo.toFixed(1)} and ${r.hi.toFixed(1)}">
    <span class="rng" style="left:${x(r.lo)}%;width:${Math.max(1, x(r.hi) - x(r.lo))}%"></span><span class="one" style="left:${x(1)}%"></span><span class="pt" style="left:${x(r.ratio)}%"></span></div>`;
}
const row = r => `<tr><td class="lbl">${r.label}${r.n ? `<br><span class="ins-small muted">${num(r.n)} answers</span>` : ''}</td><td style="width:100%">${scale(r)}</td></tr>`;
const profileText = rows => {
  const clear = rows.filter(r => r.n >= 40 && (r.lo > 1 || r.hi < 1));
  if (!clear.length) return 'No clear difference yet: the ranges all cross 1× (what your mix of exercises predicts).';
  return clear.map(r => `${r.label.replace(/ \(.*/, '')}: ${r.lo > 1 ? `${pc(r.ratio - 1)} more misses than expected` : `${pc(1 - r.ratio)} fewer misses than expected`}`).join('; ') + '.';
};

/**
 * Draw the page into site.app. site = { app, esc, describe(id), label(id), href(id), lang, family: {family: name},
 *   kind: {kind: name}, intro, examples (what the patterns can be), isItem(text), itemOf(text) → id, compare(a, b) → html,
 *   extras(answers) → html, practice(ids, what) → how many cards it started (0 if none) }.
 */
export function render(site, arg = '') {
  const { app, esc } = site, period = PERIODS.find(p => p[0] === String(arg || '')) || PERIODS[0];
  if (!document.getElementById('ins-css')) document.head.insertAdjacentHTML('beforeend', `<style id="ins-css">${CSS}</style>`);
  const entries = Log.all(), from = period[2] ? Date.now() - period[2] * 864e5 : 0;
  const allAnswers = I.prepare(entries, Log.wrong), answers = I.since(allAnswers, from);
  const ready = I.readiness(answers), readyAll = I.readiness(allAnswers);
  const date = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const first = answers.length ? date(Math.min(...answers.map(a => a.t))) : null;
  const lang = site.lang ? ` lang="${site.lang}"` : '';
  const chip = (id, extra, title = '') => { const h = site.href(id); return `<${h ? `a href="${h}"` : 'span'} class="ins-chip"${lang}${title ? ` title="${esc(title)}"` : ''}>${esc(site.label(id))}${extra ? ` <span class="muted ins-small" lang="en">${extra}</span>` : ''}</${h ? 'a' : 'span'}>`; };
  const pracBtn = (items, what) => items.length ? `<button class="ins-prac" data-prac="${esc(JSON.stringify(items.slice(0, 200)))}" data-what="${esc(what)}">Review these</button>` : '';
  const periods = `<nav class="ins-period" aria-label="Period">${PERIODS.map(([k, l]) => `<a class="btn" href="#/insights${k ? '/' + k : ''}"${k === period[0] ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
  const head = `<h1>Insights</h1><p class="muted">${site.intro} Worked out in this browser; the answer log never leaves it except in a progress file you export.</p>${readyAll.ready ? periods : ''}`;
  if (!ready.ready) {
    return `${head}<div class="card"><h2>Not enough answers ${period[2] ? 'in this period' : 'yet'}</h2>
      <p>Insights needs ${I.MIN_ANSWERS} answers on at least ${I.MIN_DAYS} different days, so a pattern reflects you rather than one bad session. ${period[2] ? `In the ${period[1].toLowerCase()}` : 'So far'}: <b>${num(ready.n)}</b> answers on <b>${ready.days}</b> day${ready.days === 1 ? '' : 's'}${first ? `, since ${first}` : ''}.${period[2] && readyAll.ready ? ' <a href="#/insights">See all time</a>.' : ''}</p>
      <div class="ins-scale" role="img" aria-label="${pc(Math.min(1, ready.n / I.MIN_ANSWERS))} of the answers needed"><span class="pt" style="left:${Math.min(100, ready.n / I.MIN_ANSWERS * 100)}%"></span></div>
      <p class="ins-small muted">Then it shows: ${site.examples}, mistakes you've overcome, how time of day and long sessions affect you, and items you know but answer slowly. Each list can be reviewed from here. A card's first showing isn't counted, since nobody knows a card the first time.</p></div>`;
  }
  const pats = I.patterns(answers, site.describe), lead = pats.filter(t => t.sig && t.z > 0 && !t.overlap), folded = pats.filter(t => t.sig && t.z > 0 && t.overlap);
  const watch = pats.filter(t => !t.sig && !t.oneItem && t.ratio >= 1.4 && t.p < 0.1).slice(0, 5);
  const strong = I.bh(pats.filter(t => t.z < 0).map(t => ({ ...t, p: 1 - t.p }))).filter(t => t.sig).sort((a, b) => a.p - b.p);
  const kinds = I.byKind(answers), common = I.commonMistakes(answers), mixed = I.confusions(answers, site.isItem), beaten = I.overcome(answers);
  const sp = I.speed(answers), total = answers.length, wrongAll = answers.filter(a => a.wrong).length;
  const tod = I.profile(answers, 'time'), pos = I.profile(answers, 'session');
  const byItem = f => f !== 'time' && f !== 'session';
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const pattern = t => `<div class="ins-pat"><p><b>${esc(cap(t.label))}</b> <span class="tag">${site.family[t.family] || esc(t.family)}</span></p>
    <p>Missed ${t.wrong} of ${t.n} answers (${pc(t.wrong / t.n)}), <b>${t.ratio.toFixed(1)}×</b> what your mix of exercises predicts (${t.expected.toFixed(1)}; likely between ${t.lo.toFixed(1)}× and ${t.hi.toFixed(1)}×)${byItem(t.family) ? `, across ${t.items} items` : ''}. Chance alone would give a gap this big ${chance(t.p)}.</p>
    ${t.examples.length && byItem(t.family) ? `<div class="ins-chips">${t.examples.map(([id, w, n]) => chip(id, `${w}/${n}`, `missed ${w} of ${n}`)).join('')}</div>` : ''}
    ${folded.some(f => f.overlap === t.key) ? `<p class="ins-fold muted">Explained by this: ${folded.filter(f => f.overlap === t.key).map(f => esc(f.label)).join('; ')}. Their extra misses come from the same items.</p>` : ''}
    ${byItem(t.family) ? `<p class="row">${pracBtn(t.missed, t.label)}</p>` : ''}</div>`;
  return `${head}
  <div class="card"><h2>Patterns in your mistakes</h2>
    <p class="ins-small muted">From ${num(total)} answers on ${ready.days} days${first ? ` since ${first}` : ''}; ${pc(wrongAll / total)} missed overall. Each group is compared with what you'd miss given its mix of exercises, allowing for some items being harder than others and some days going worse, and only differences unlikely to be chance are shown (false discovery rate ${pc(I.FDR)} across the ${pats.length} groups tested).</p>
    ${lead.length ? lead.map(pattern).join('') : '<p>No group stands out yet: your mistakes look spread out, with nothing in common beyond chance. That changes as answers add up.</p>'}
    ${watch.length ? `<h3>Too early to say</h3><p class="ins-small muted">Higher than expected, but not yet clear of chance.</p><ul>${watch.map(t => `<li>${esc(t.label)}: ${t.wrong} of ${t.n} missed, ${t.ratio.toFixed(1)}× expected</li>`).join('')}</ul>` : ''}
    ${strong.length ? `<h3>Your strengths</h3><ul>${strong.slice(0, 4).map(t => `<li>${esc(t.label)}: ${t.wrong} of ${t.n} missed, ${pc(1 - t.ratio)} fewer than expected</li>`).join('')}</ul>` : ''}</div>
  ${site.extras ? site.extras(answers) : ''}
  <div class="ins-grid">
    <div class="card"><h2>Mixed up</h2>${mixed.length ? `<p class="ins-small muted">Pairs where you picked one for the other at least twice (either way round).</p>
      ${mixed.slice(0, 10).map((m, i) => { const ids = m.pair.map(site.itemOf).filter(Boolean); return `<details${i ? '' : ' open'}><summary><span${lang}>${m.pair.map(esc).join(' ↔ ')}</span> <span class="muted ins-small">${m.n}×</span></summary>${site.compare ? site.compare(...m.pair) : ''}<p class="row">${pracBtn(ids, m.pair.join(' and '))}</p></details>`; }).join('')}` : `<p class="muted">No pair mixed up twice yet.</p>`}</div>
    <div class="card"><h2>Overcome</h2>${beaten.length ? `<p class="ins-small muted">Items you missed at least twice and have answered right every time since: 3 times or more, on more than one day.</p><div class="ins-chips">${beaten.map(b => chip(b.id, `${b.missed}✗ → ${b.streak}✓`, `missed ${b.missed} times, then right ${b.streak} times in a row over ${b.days} days`)).join('')}</div>`
      : `<p class="muted">Nothing yet: an item counts once you've missed it at least twice and then got it right 3 times running, on 2 or more days.</p>`}</div></div>
  <div class="ins-grid">
    <div class="card"><h2>Time of day</h2><p class="ins-small muted">Your misses against what your mix of exercises predicts (the line is 1×; the band is the likely range).</p>
      <table class="ins-prof"><tbody>${tod.map(row).join('')}</tbody></table><p class="ins-small">${profileText(tod)}</p></div>
    <div class="card"><h2>Long sessions</h2><p class="ins-small muted">The same, by how far into a session (a run of answers without a 30-minute break) the answer came.</p>
      <table class="ins-prof"><tbody>${pos.map(row).join('')}</tbody></table><p class="ins-small">${profileText(pos)}</p></div></div>
  <div class="card"><h2>Speed</h2>${sp.slowPass.n >= 15 ? `<p>When you got a review right but slowly (over twice your usual time), you missed it the next time ${pc(sp.slowPass.rate)} of the time (${sp.slowPass.nextWrong} of ${sp.slowPass.n}), against ${pc(sp.slowPass.usual)} after a pass at your usual speed${sp.slowPass.p < 0.05 && sp.slowPass.rate > sp.slowPass.usual ? ': for you, a slow answer is a warning sign, so grading it Hard brings the card back sooner' : ': no clear difference, so your grades already match how well you know a card'}.</p>`
      : '<p class="muted">Not enough slow passes yet to see whether they are forgotten more often.</p>'}
    ${sp.hesitant.length ? `<p class="ins-small muted">Right, but slow: items you answer correctly at more than twice your usual time (median of 3+ right answers). The memory is there, but shaky.</p><div class="ins-chips">${sp.hesitant.map(([id, r]) => chip(id, `${r.toFixed(1)}×`)).join('')}</div><p class="row">${pracBtn(sp.hesitant.map(([id]) => id), 'Right but slow')}</p>` : ''}</div>
  <div class="ins-grid">
    <div class="card"><h2>Missed most</h2>${common.length ? `<table class="ins-tbl"><thead><tr><th>Item</th><th>Missed</th></tr></thead><tbody>${common.map(c => `<tr><td>${chip(c.id)}</td><td>${c.wrong} of ${c.n}</td></tr>`).join('')}</tbody></table><p class="row">${pracBtn(common.map(c => c.id), 'Missed most')}</p>` : '<p class="muted">Nothing missed twice yet.</p>'}</div>
    <div class="card"><h2>By exercise</h2><table class="ins-tbl"><thead><tr><th>Exercise</th><th>Answers</th><th>Missed</th></tr></thead><tbody>${kinds.map(k => `<tr><td>${site.kind[k.kind] || esc(k.kind)}</td><td>${num(k.n)}</td><td>${pc(k.rate)}</td></tr>`).join('')}</tbody></table>
      <p class="ins-small muted">Reviews count Again as missed.</p></div></div>`;
}

/** Wire the Review buttons after the page is drawn. */
export function after(site) {
  site.app.querySelectorAll('[data-prac]').forEach(b => b.onclick = () => {
    const items = JSON.parse(b.dataset.prac);
    b.parentElement.querySelector('.ins-msg')?.remove();
    if (!site.practice(items, b.dataset.what)) b.insertAdjacentHTML('afterend', `<span class="ins-msg ins-small muted">None of these ${items.length === 1 ? 'is' : 'are'} in your reviews yet.</span>`);
  });
}
