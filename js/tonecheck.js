// Tone check: records the learner, tracks pitch, splits the recording into syllables and compares
// each syllable's pitch contour with the tone it should have. Runs entirely in the browser.
//
// Pitch: the YIN method on 40 ms frames every 10 ms, after downsampling to about 16 kHz.
// Pitch is converted to semitones and then to the five-level scale tone charts use
// (5 = top of the speaker's range, 1 = bottom), using the speaker's own range in this recording.
// Matching: each syllable's contour is compared with tone templates by shape; pitch height is also
// counted once the recording has enough range to judge it (two or more syllables spanning 5+ semitones).

const TEMPLATES = {
  1: [[5, 5, 5, 5, 5]],
  2: [[3, 3.1, 3.6, 4.3, 5]],
  3: [[2, 1.4, 1, 1, 1], [2, 1.3, 1, 2.2, 3.6]], // half third (before another syllable) and full 214
  4: [[5, 4.2, 3.2, 2.1, 1]],
};
const NAMES = { 1: 'high and level', 2: 'rising', 3: 'low (dipping)', 4: 'falling', 5: 'neutral' };

// Tone changes in connected speech: 不 before a fourth tone becomes second; 一 becomes second before
// a fourth tone and fourth before other tones; in a run of third tones all but the last become second.
export function surfaceTones(chars, tones) {
  const t = [...tones];
  for (let i = 0; i < t.length - 1; i++) {
    if (chars[i] === '不' && tones[i + 1] === 4) t[i] = 2;
    if (chars[i] === '一' && tones[i + 1] !== 5) t[i] = tones[i + 1] === 4 ? 2 : 4;
  }
  for (let i = t.length - 2; i >= 0; i--) if (t[i] === 3 && t[i + 1] === 3) {
    let j = i; while (j > 0 && t[j - 1] === 3) j--;
    for (let k = j; k <= i; k++) t[k] = 2;
    i = j;
  }
  return t;
}

// ---- pitch ----
function yin(x, sr, fmin = 70, fmax = 450) {
  const W = x.length >> 1, tMin = Math.floor(sr / fmax), tMax = Math.min(W - 1, Math.ceil(sr / fmin));
  const d = new Float32Array(tMax + 1);
  for (let tau = 1; tau <= tMax; tau++) { let s = 0; for (let i = 0; i < W; i++) { const v = x[i] - x[i + tau]; s += v * v; } d[tau] = s; }
  let run = 0; const c = new Float32Array(tMax + 1); c[0] = 1;
  for (let tau = 1; tau <= tMax; tau++) { run += d[tau]; c[tau] = run ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = tMin; t <= tMax; t++) if (c[t] < 0.15) { while (t + 1 <= tMax && c[t + 1] < c[t]) t++; tau = t; break; }
  if (tau < 0) { let best = tMin; for (let t = tMin; t <= tMax; t++) if (c[t] < c[best]) best = t; if (c[best] > 0.35) return [0, 1]; tau = best; }
  const a = c[tau - 1] ?? c[tau], b = c[tau], e = c[tau + 1] ?? c[tau], den = a + e - 2 * b;
  const ref = den ? tau + (a - e) / (2 * den) : tau;
  return [sr / ref, c[tau]];
}
function downsample(buf, sr) {
  const f = Math.max(1, Math.round(sr / 16000)), out = new Float32Array(Math.floor(buf.length / f));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let k = 0; k < f; k++) s += buf[i * f + k]; out[i] = s / f; }
  return [out, sr / f];
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

export function analyze(samples, sampleRate) {
  const [x, sr] = downsample(samples, sampleRate);
  const hop = Math.round(sr * 0.01), win = Math.round(sr * 0.04) * 2;
  const frames = [];
  for (let i = 0; i + win <= x.length; i += hop) {
    const f = x.subarray(i, i + win); let e = 0; for (let k = 0; k < win; k++) e += f[k] * f[k];
    frames.push({ rms: Math.sqrt(e / win), f0: 0, ap: 1 });
  }
  const maxR = Math.max(0, ...frames.map(f => f.rms)), gate = Math.max(0.006, maxR * 0.1);
  frames.forEach((fr, n) => { if (fr.rms >= gate) { const [f0, ap] = yin(x.subarray(n * hop, n * hop + win), sr); fr.f0 = f0; fr.ap = ap; } });
  frames.forEach(fr => { fr.v = fr.f0 > 0 && fr.ap < 0.3 && fr.rms >= gate; fr.st = fr.v ? 12 * Math.log2(fr.f0 / 100) : NaN; });
  // Octave jumps: fold a frame back if it is about an octave away from both neighbors.
  for (let i = 1; i < frames.length - 1; i++) { const p = frames[i - 1], c = frames[i], q = frames[i + 1];
    if (c.v && p.v && q.v) for (const k of [12, -12]) if (Math.abs(c.st - k - p.st) < 3 && Math.abs(c.st - k - q.st) < 3) c.st -= k; }
  return { frames, maxR };
}

// Voiced runs, then merged or split until there is one per syllable.
export function syllableSegments(frames, n) {
  let runs = [], cur = null;
  frames.forEach((f, i) => {
    if (f.v) { if (cur && i - cur.e <= 3) cur.e = i; else { cur = { s: i, e: i }; runs.push(cur); } }
  });
  runs = runs.filter(r => r.e - r.s >= 4);
  if (!runs.length || !n) return [];
  while (runs.length > n) { // merge across the smallest gap
    let k = 0; for (let i = 1; i < runs.length - 1; i++) if (runs[i + 1].s - runs[i].e < runs[k + 1].s - runs[k].e) k = i;
    runs.splice(k, 2, { s: runs[k].s, e: runs[k + 1].e });
  }
  while (runs.length < n) { // split the longest run at its deepest energy dip in the middle 60%
    let k = 0; runs.forEach((r, i) => { if (r.e - r.s > runs[k].e - runs[k].s) k = i; });
    const r = runs[k], len = r.e - r.s; if (len < 10) break;
    let cut = r.s + Math.round(len / 2), lo = Infinity;
    for (let i = r.s + Math.round(len * 0.2); i <= r.e - Math.round(len * 0.2); i++) { const e = (frames[i - 1].rms + frames[i].rms + frames[i + 1].rms) / 3; if (e < lo) { lo = e; cut = i; } }
    runs.splice(k, 1, { s: r.s, e: cut - 1 }, { s: cut + 1, e: r.e });
  }
  return runs;
}

// Five points (start → end) on the 1–5 scale, plus the raw semitone track for drawing.
function contour(frames, r, base, range) {
  let st = []; for (let i = r.s; i <= r.e; i++) if (frames[i].v) st.push(frames[i].st);
  if (st.length < 4) return null;
  st = st.map((_, i) => median(st.slice(Math.max(0, i - 2), i + 3))); // median smoothing
  const trim = Math.floor(st.length * 0.12); st = st.slice(trim, st.length - trim || undefined);
  const lv = st.map(v => Math.max(0.5, Math.min(5.5, 1 + 4 * (v - base) / range)));
  const pts = [0, 1, 2, 3, 4].map(k => { const a = Math.floor(k * lv.length / 5), b = Math.max(a + 1, Math.floor((k + 1) * lv.length / 5)); return lv.slice(a, b).reduce((x, y) => x + y, 0) / (b - a); });
  return { pts, track: lv };
}
function fit(pts, tone, useHeight) {
  return Math.min(...TEMPLATES[tone].map(t => {
    const off = pts.reduce((s, v, i) => s + v - t[i], 0) / 5;
    const shape = pts.reduce((s, v, i) => s + Math.abs(v - off - t[i]), 0) / 5;
    return shape + (useHeight ? 0.45 * Math.abs(off) : 0);
  }));
}

// Scores a recording against the expected surface tones.
export function scoreTones(samples, sampleRate, tones) {
  const { frames } = analyze(samples, sampleRate);
  const segs = syllableSegments(frames, tones.length);
  if (segs.length !== tones.length) return { error: segs.length ? `I could only find ${segs.length} of ${tones.length} syllables. Speak a little slower, with each syllable voiced.` : "I couldn't hear a voice clearly. Try again a little louder, closer to the microphone." };
  const voiced = frames.filter(f => f.v).map(f => f.st);
  const lo = pct(voiced, 0.08), hi = pct(voiced, 0.92), raw = hi - lo;
  const range = Math.max(raw, 4), base = (lo + hi) / 2 - range / 2;
  const useHeight = tones.length >= 2 && raw >= 5;
  const out = segs.map((r, i) => {
    const want = tones[i], c = contour(frames, r, base, range);
    if (!c) return { want, ok: null, heard: 0 };
    if (want === 5) return { want, ok: true, heard: 5, ...c };
    const fits = [1, 2, 3, 4].map(t => [t, fit(c.pts, t, useHeight)]).sort((a, b) => a[1] - b[1]);
    const mine = fits.find(f => f[0] === want)[1];
    return { want, heard: fits[0][0], ok: mine <= fits[0][1] + 0.3, ...c };
  });
  return { syls: out, useHeight };
}

// ---- drawing ----
function chart(res, sylls) {
  const W = 92, H = 96, pad = 8, y = v => pad + (5 - v) * (H - 2 * pad) / 4.5;
  return `<div class="tonechart">${res.syls.map((s, i) => {
    const tmpl = TEMPLATES[s.want]?.[s.want === 3 && i < res.syls.length - 1 ? 0 : TEMPLATES[s.want]?.length - 1];
    const tpath = tmpl ? tmpl.map((v, k) => `${k ? 'L' : 'M'}${pad + k * (W - 2 * pad) / 4} ${y(v)}`).join('') : '';
    const tr = s.track || [], upath = tr.map((v, k) => `${k ? 'L' : 'M'}${(pad + k * (W - 2 * pad) / Math.max(1, tr.length - 1)).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    return `<figure class="${s.ok ? 'tok' : s.ok === false ? 'tno' : ''}"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
      ${[1, 2, 3, 4, 5].map(v => `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`).join('')}
      ${tpath ? `<path d="${tpath}" class="want"/>` : ''}${upath ? `<path d="${upath}" class="you"/>` : ''}</svg>
      <figcaption><b>${sylls[i] || ''}</b> ${s.ok ? '✓' : s.ok === false ? `✗ <small>sounded ${NAMES[s.heard]}</small>` : '<small>not heard</small>'}</figcaption></figure>`;
  }).join('')}</div>`;
}
export function renderScore(res, sylls, wantTones, baseTones) {
  if (res.error) return `<p class="no">${res.error}</p>`;
  const scored = res.syls.filter(s => s.want !== 5), ok = scored.filter(s => s.ok).length;
  const changed = wantTones.some((t, i) => t !== baseTones[i]);
  return `<p class="${ok === scored.length ? 'ok' : 'no'}">Tones: ${ok} of ${scored.length} matched.</p>${chart(res, sylls)}
    <p class="note">Dashed line: the expected tone${changed ? ' (after tone changes in connected speech)' : ''}. Solid line: your pitch.${res.useHeight ? '' : ' With this little speech, only the shape of each tone is judged, not how high it is.'}</p>`;
}

// ---- recording ----
// Resolves with { samples, sampleRate }. Stops after ~0.8 s of quiet once speech has started, or at maxMs.
export async function record({ maxMs = 4000, stream = null, onLevel = () => {} } = {}) {
  const own = !stream;
  stream ||= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  await ctx.resume();
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(2048, 1, 1), sink = ctx.createGain();
  sink.gain.value = 0; src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
  const chunks = []; let heard = false, quiet = 0, peak = 0, stopNow;
  const t0 = performance.now();
  const done = new Promise(ok => { stopNow = ok; });
  proc.onaudioprocess = e => {
    const d = new Float32Array(e.inputBuffer.getChannelData(0)); chunks.push(d);
    let s = 0; for (const v of d) s += v * v; const r = Math.sqrt(s / d.length); peak = Math.max(peak, r); onLevel(r);
    if (r > Math.max(0.01, peak * 0.15)) { heard = true; quiet = 0; } else if (heard) quiet += d.length / ctx.sampleRate;
    if ((heard && quiet > 0.8) || performance.now() - t0 > maxMs) stopNow();
  };
  const api = { stop: () => stopNow() };
  record.current = api;
  await done;
  proc.disconnect(); src.disconnect(); if (own) stream.getTracks().forEach(t => t.stop());
  const sampleRate = ctx.sampleRate; ctx.close();
  const n = chunks.reduce((a, c) => a + c.length, 0), samples = new Float32Array(n);
  let o = 0; for (const c of chunks) { samples.set(c, o); o += c.length; }
  return { samples, sampleRate };
}
record.current = null;
