// Display and control preferences shared by the sites: accent color, fonts, text size, density,
// motion, header behavior, menu order, review keys, swipe to grade, custom CSS and a settings file.
// Everything lives in localStorage under `${key}-prefs`, separate from study progress.
// An inline script in index.html applies the parts that affect first paint (size, accent, density, motion).

const DEFAULTS = {
  accent: '', font: 'site', size: 100, density: 'normal', motion: 'auto', header: 'auto',
  nav: { order: [], hidden: [] }, swipe: true, css: '',
  keys: { reveal: ' ', again: '1', hard: '2', good: '3', easy: '4', undo: 'u', help: '?' },
};
const FONTS = {
  site: ['Site default', ''],
  serif: ['Book serif', '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'],
  sans: ['Clean sans', 'system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif'],
  rounded: ['Rounded', '"Nunito","Segoe UI Variable Display","Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif'],
  legible: ['Extra legible', '"Atkinson Hyperlegible",Verdana,Tahoma,sans-serif'],
};
const KEYNAMES = { reveal: 'Show answer', again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy', undo: 'Undo', help: 'Shortcut help' };
const shown = k => k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16), ch = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function createPrefs({ key, site, extraKeys = [] }) {
  const PKEY = key + '-prefs';
  let P;
  try { P = JSON.parse(localStorage.getItem(PKEY)) || {}; } catch { P = {}; }
  P = { ...structuredClone(DEFAULTS), ...P, keys: { ...DEFAULTS.keys, ...(P.keys || {}) }, nav: { ...DEFAULTS.nav, ...(P.nav || {}) } };
  const save = () => { try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch {} };
  const root = document.documentElement;
  const navEl = () => document.querySelector('.top nav');
  // Remember the site's own menu order the first time, so "reset" can restore it.
  const defaultOrder = [...(navEl()?.querySelectorAll('a') || [])].map(a => a.getAttribute('href'));

  // The site's own base size, measured without any size override.
  const base = (() => { const was = root.style.fontSize; root.style.fontSize = ''; const v = parseFloat(getComputedStyle(root).fontSize) || 16; root.style.fontSize = was; return v; })();
  function apply() {
    root.style.fontSize = P.size === 100 ? '' : (P.size / 100 * base) + 'px';
    if (P.accent) {
      root.style.setProperty('--acc', P.accent);
      root.style.setProperty('--on-acc', luminance(P.accent) > 0.4 ? '#111' : '#fff');
    } else { root.style.removeProperty('--acc'); root.style.removeProperty('--on-acc'); }
    const f = FONTS[P.font]?.[1];
    if (f) root.style.setProperty('--body', f); else root.style.removeProperty('--body');
    root.dataset.density = P.density;
    root.classList.toggle('still', P.motion === 'reduce' || (P.motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches));
    root.dataset.header = P.header;
    let st = document.getElementById('usercss');
    if (P.css) { if (!st) { st = document.createElement('style'); st.id = 'usercss'; document.head.append(st); } st.textContent = P.css; } else st?.remove();
    const nav = navEl();
    if (nav) {
      const links = [...nav.querySelectorAll('a')], by = new Map(links.map(a => [a.getAttribute('href'), a]));
      const order = [...P.nav.order.filter(h => by.has(h)), ...defaultOrder.filter(h => !P.nav.order.includes(h) && by.has(h))];
      order.forEach(h => { const a = by.get(h); a.hidden = P.nav.hidden.includes(h); nav.append(a); });
    }
  }

  // ---- header: compact on phones, hides while scrolling down, comes back when scrolling up ----
  let lastY = scrollY;
  addEventListener('scroll', () => {
    const top = document.querySelector('.top'); if (!top) return;
    const mode = P.header === 'auto' ? (innerWidth <= 720 ? 'hide' : 'pin') : P.header;
    const y = scrollY;
    top.classList.toggle('tuck', mode === 'hide' && y > lastY + 4 && y > 80);
    if (y < lastY - 4 || y < 80) top.classList.remove('tuck');
    lastY = y;
  }, { passive: true });
  function markNav(isOn) {
    const nav = navEl(); if (!nav) return;
    let on = null;
    nav.querySelectorAll('a').forEach(a => { const v = isOn(a); a.classList.toggle('on', v); if (v) { a.setAttribute('aria-current', 'page'); on = a; } else a.removeAttribute('aria-current'); });
    document.querySelector('.top')?.classList.remove('tuck');
    // Keep the current section visible in a sideways-scrolling menu.
    if (on && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: on.offsetLeft - nav.clientWidth / 2 + on.offsetWidth / 2, behavior: root.classList.contains('still') ? 'auto' : 'smooth' });
  }

  // ---- keys ----
  const is = (e, action) => e.key === P.keys[action] || (action === 'reveal' && e.key === 'Enter');
  const gradeOf = e => ['again', 'hard', 'good', 'easy'].findIndex(a => e.key === P.keys[a]) + 1;
  const keyHint = () => `Keys: ${shown(P.keys.reveal)} shows the answer, ${['again', 'hard', 'good', 'easy'].map(a => shown(P.keys[a])).join(' / ')} grade it, ${shown(P.keys.undo)} undoes, ${shown(P.keys.help)} lists every shortcut.`;
  function help() {
    let d = document.getElementById('keyhelp');
    if (!d) { d = document.createElement('dialog'); d.id = 'keyhelp'; d.className = 'keyhelp'; document.body.append(d); }
    const rows = [...Object.keys(KEYNAMES).map(k => [shown(P.keys[k]), KEYNAMES[k]]), ...extraKeys];
    d.innerHTML = `<h2>Keyboard shortcuts</h2><table>${rows.map(([k, w]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(w)}</td></tr>`).join('')}</table>
      <p class="note">Change the review keys in About → Customize.</p><form method="dialog"><button class="pri">Close</button></form>`;
    d.showModal();
  }
  document.addEventListener('keydown', e => {
    if (e.key !== P.keys.help || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
    e.preventDefault(); help();
  });

  // ---- swipe to grade (phones): left = Again, right = Good ----
  function swipe(el, canGrade, onGrade) {
    if (!P.swipe || !el) return;
    let s = null;
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || !canGrade() || e.target.closest('button,input,textarea,a,svg,canvas,select')) return; s = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    el.addEventListener('pointermove', e => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.abs(dy) > Math.abs(dx) * 1.2) { el.style.transform = ''; el.removeAttribute('data-swipe'); return; }
      el.style.transform = `translateX(${dx * 0.6}px) rotate(${dx / 60}deg)`;
      el.dataset.swipe = dx < -40 ? 'again' : dx > 40 ? 'good' : '';
    });
    const end = e => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y; s = null;
      el.style.transform = ''; el.removeAttribute('data-swipe');
      if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) onGrade(dx < 0 ? 1 : 3);
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', () => { s = null; el.style.transform = ''; });
    el.classList.add('swipeable');
  }

  // ---- settings panel (About → Customize) ----
  function panel() {
    const links = [...(navEl()?.querySelectorAll('a') || [])];
    return `<div class="card prefs">
      <h3>Accent color</h3>
      <div class="row"><input type="color" id="pf-acc" value="${P.accent || '#888888'}" aria-label="Accent color"><button id="pf-accr"${P.accent ? '' : ' disabled'}>Use the theme's color</button>
        <span class="muted">Buttons, links and highlights. Text on buttons switches between dark and light to stay readable.</span></div>
      <h3>Text</h3>
      <div class="row"><label>Font <select id="pf-font">${Object.entries(FONTS).map(([k, [n]]) => `<option value="${k}"${P.font === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Size <input type="range" id="pf-size" min="85" max="135" step="5" value="${P.size}"> <span id="pf-sizev">${P.size}%</span></label></div>
      <h3>Layout and motion</h3>
      <div class="row"><label>Spacing <select id="pf-den"><option value="normal">Comfortable</option><option value="compact"${P.density === 'compact' ? ' selected' : ''}>Compact</option><option value="roomy"${P.density === 'roomy' ? ' selected' : ''}>Roomy</option></select></label>
        <label>Top bar <select id="pf-head"><option value="auto">Hide while scrolling on phones</option><option value="hide"${P.header === 'hide' ? ' selected' : ''}>Always hide while scrolling</option><option value="pin"${P.header === 'pin' ? ' selected' : ''}>Always visible</option><option value="static"${P.header === 'static' ? ' selected' : ''}>Scrolls away with the page</option></select></label>
        <label>Animations <select id="pf-mot"><option value="auto">Follow my device</option><option value="reduce"${P.motion === 'reduce' ? ' selected' : ''}>Reduce</option><option value="full"${P.motion === 'full' ? ' selected' : ''}>Always on</option></select></label>
        <label><input type="checkbox" id="pf-swipe"${P.swipe ? ' checked' : ''}> Swipe review cards on touch screens (left: Again, right: Good)</label></div>
      <h3>Menu</h3>
      <p class="muted">Untick sections you don't use and move the rest into the order you like.</p>
      <ol class="navedit">${links.map((a, i) => `<li><label><input type="checkbox" data-nv="${esc(a.getAttribute('href'))}"${a.hidden ? '' : ' checked'}> ${esc(a.textContent.trim())}</label>
        <span><button data-up="${i}" aria-label="Move ${esc(a.textContent.trim())} up"${i ? '' : ' disabled'}>↑</button><button data-dn="${i}" aria-label="Move ${esc(a.textContent.trim())} down"${i < links.length - 1 ? '' : ' disabled'}>↓</button></span></li>`).join('')}</ol>
      <button id="pf-navr">Restore the original menu</button>
      <h3>Review keys</h3>
      <p class="muted">Click a box, then press the key you want.</p>
      <div class="keygrid">${Object.keys(KEYNAMES).map(k => `<label>${KEYNAMES[k]} <input class="keycap" data-key="${k}" value="${esc(shown(P.keys[k]))}" readonly></label>`).join('')}</div>
      <p id="pf-keymsg" class="note"></p>
      <h3>Your own CSS</h3>
      <p class="muted">For anything else. For example: <code>.card { border-radius: 0 }</code>. It applies after the site's styles.</p>
      <textarea id="pf-css" rows="5" spellcheck="false" placeholder="/* your styles */">${esc(P.css)}</textarea>
      <div class="row"><button id="pf-cssa" class="pri">Apply CSS</button><button id="pf-cssc">Clear</button></div>
      <h3>Settings file</h3>
      <p class="muted">Saves your theme and everything on this page, not your study progress (that is under Your data).</p>
      <div class="row"><button id="pf-exp">Download settings</button><label class="btn">Load settings<input type="file" id="pf-imp" accept=".json,application/json" hidden></label><button id="pf-reset">Reset all display settings</button></div>
      <p id="pf-msg" class="note" aria-live="polite"></p></div>`;
  }
  function bindPanel(rerender, themeKey) {
    const $ = s => document.querySelector(s), msg = t => { $('#pf-msg').textContent = t; };
    const set = (k, v) => { P[k] = v; save(); apply(); };
    $('#pf-acc').oninput = e => { set('accent', e.target.value); $('#pf-accr').disabled = false; };
    $('#pf-accr').onclick = e => { set('accent', ''); e.target.disabled = true; };
    $('#pf-font').onchange = e => set('font', e.target.value);
    $('#pf-size').oninput = e => { set('size', Number(e.target.value)); $('#pf-sizev').textContent = e.target.value + '%'; };
    $('#pf-den').onchange = e => set('density', e.target.value);
    $('#pf-head').onchange = e => set('header', e.target.value);
    $('#pf-mot').onchange = e => set('motion', e.target.value);
    $('#pf-swipe').onchange = e => set('swipe', e.target.checked);
    const curOrder = () => [...navEl().querySelectorAll('a')].map(a => a.getAttribute('href'));
    document.querySelectorAll('[data-nv]').forEach(c => c.onchange = () => {
      const h = c.dataset.nv, hid = new Set(P.nav.hidden);
      if (c.checked) hid.delete(h); else hid.add(h);
      if (hid.size >= curOrder().length) { c.checked = true; msg('Keep at least one menu item.'); return; }
      P.nav.hidden = [...hid]; save(); apply();
    });
    const move = (i, d) => { const o = curOrder(); [o[i], o[i + d]] = [o[i + d], o[i]]; P.nav.order = o; save(); apply(); rerender(); };
    document.querySelectorAll('[data-up]').forEach(b => b.onclick = () => move(Number(b.dataset.up), -1));
    document.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => move(Number(b.dataset.dn), 1));
    $('#pf-navr').onclick = () => { P.nav = { order: [], hidden: [] }; save(); apply(); rerender(); };
    document.querySelectorAll('.keycap').forEach(inp => inp.onkeydown = e => {
      if (e.key === 'Tab') return;
      e.preventDefault();
      if (['Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(e.key)) return;
      const clash = Object.entries(P.keys).find(([a, k]) => k === e.key && a !== inp.dataset.key);
      if (clash) { $('#pf-keymsg').textContent = `${shown(e.key)} is already used for ${KEYNAMES[clash[0]]}.`; return; }
      P.keys[inp.dataset.key] = e.key; save(); inp.value = shown(e.key); $('#pf-keymsg').textContent = `${KEYNAMES[inp.dataset.key]} is now ${shown(e.key)}.`;
    });
    $('#pf-cssa').onclick = () => { set('css', $('#pf-css').value); msg('Your CSS is applied.'); };
    $('#pf-cssc').onclick = () => { $('#pf-css').value = ''; set('css', ''); msg('Custom CSS cleared.'); };
    $('#pf-exp').onclick = () => {
      const blob = new Blob([JSON.stringify({ site, kind: 'display-settings', version: 1, theme: localStorage.getItem(themeKey) || 'auto', prefs: P }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${site}-settings.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('#pf-imp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.kind !== 'display-settings' || !d.prefs) throw new Error('not a settings file');
        P = { ...structuredClone(DEFAULTS), ...d.prefs, keys: { ...DEFAULTS.keys, ...(d.prefs.keys || {}) }, nav: { ...DEFAULTS.nav, ...(d.prefs.nav || {}) } };
        save(); if (d.theme) localStorage.setItem(themeKey, d.theme);
        location.reload();
      } catch (err) { msg(`Couldn't load that file (${err.message}).`); }
    };
    $('#pf-reset').onclick = () => { P = structuredClone(DEFAULTS); save(); localStorage.removeItem(themeKey); location.reload(); };
  }

  apply();
  return { get P() { return P; }, apply, panel, bindPanel, markNav, is, gradeOf, keyHint, help, swipe };
}
