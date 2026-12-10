// A little koi pond on a canvas: drawn fish that swim around carrying labels, lily pads, ripples,
// food pellets, a fishing line, and tap detection. Used by Koi Pond and Tone Fishing.
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const KOI = [['#e8552d', '#fff'], ['#fff3e0', '#e8552d'], ['#f2a33a', '#1b1b1b'], ['#d93a2b', '#f6d27a'], ['#f8f8f2', '#1b1b1b'], ['#ffb347', '#c8372d']];

export function createPond(canvas, { onTap = () => {} } = {}) {
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, fish = [], fx = [], raf = 0, last = performance.now(), alive = true;
  const pads = Array.from({ length: 5 }, (_, i) => ({ x: Math.random(), y: Math.random(), r: 16 + Math.random() * 14, a: Math.random() * 6.28, flower: i % 2 === 0 }));
  const sparkles = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6.28 }));

  function resize() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; canvas.width = W * dpr; canvas.height = H * dpr;
  }
  resize();
  const ro = new ResizeObserver(resize); ro.observe(canvas);

  function setFish(list) {
    fish = list.map((f, i) => {
      const [body, spot] = KOI[i % KOI.length];
      const a = Math.random() * 6.28;
      return { ...f, x: 50 + Math.random() * (W - 100), y: 50 + Math.random() * (H - 100), a, v: 28 + Math.random() * 22, tx: 0, ty: 0, body, spot, size: 1, state: 'swim', t: Math.random() * 6, alpha: 0 };
    });
    fish.forEach(pickTarget);
  }
  function pickTarget(f) { f.tx = 50 + Math.random() * (W - 100); f.ty = 60 + Math.random() * (H - 110); }

  function step(dt) {
    for (const f of fish) {
      f.t += dt * (f.state === 'fed' ? 3 : 1);
      f.alpha = Math.min(1, f.alpha + dt * 2);
      if (f.state === 'scared') { f.v = Math.min(260, f.v + 500 * dt); f.alpha = Math.max(0, f.alpha - dt * 1.4 - dt * 2); }
      if (f.state === 'hooked') { f.y -= 150 * dt; f.a += (-Math.PI / 2 - f.a) * Math.min(1, dt * 6); continue; }
      if (f.state === 'fed') { f.size = Math.min(1.3, f.size + dt * 0.8); f.a += dt * 6; continue; }
      const want = Math.atan2(f.ty - f.y, f.tx - f.x);
      let d = want - f.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      f.a += Math.max(-1.8 * dt, Math.min(1.8 * dt, d));
      const sp = (still ? 0.35 : 1) * f.v;
      f.x += Math.cos(f.a) * sp * dt; f.y += Math.sin(f.a) * sp * dt;
      if (Math.hypot(f.tx - f.x, f.ty - f.y) < 30) pickTarget(f);
      // Keep apart so labels stay readable.
      for (const g of fish) if (g !== f && g.state === 'swim') { const dx = f.x - g.x, dy = f.y - g.y, dd = Math.hypot(dx, dy); if (dd < 70 && dd > 0) { f.x += dx / dd * 30 * dt; f.y += dy / dd * 30 * dt; } }
      if (f.state === 'swim') { f.x = Math.max(36, Math.min(W - 36, f.x)); f.y = Math.max(40, Math.min(H - 30, f.y)); }
    }
    fish = fish.filter(f => !(f.state === 'scared' && f.alpha <= 0) && !(f.state === 'hooked' && f.y < -40));
    for (const e of fx) e.t += dt;
    fx = fx.filter(e => e.t < e.life);
  }

  function drawFish(f) {
    ctx.save(); ctx.globalAlpha = f.alpha; ctx.translate(f.x, f.y); ctx.rotate(f.a); ctx.scale(f.size, f.size);
    const wig = Math.sin(f.t * (f.state === 'scared' ? 22 : 8)) * 0.35;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(-4, 6, 26, 10, 0, 0, 6.28); ctx.fill();
    // tail
    ctx.save(); ctx.translate(-22, 0); ctx.rotate(wig);
    ctx.fillStyle = f.body; ctx.globalAlpha *= 0.9; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-14, -16, -22, -12); ctx.quadraticCurveTo(-14, 0, -22, 12); ctx.quadraticCurveTo(-14, 16, 0, 0); ctx.fill(); ctx.restore();
    // fins
    ctx.fillStyle = f.body; ctx.globalAlpha = f.alpha * 0.75;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(4, s * 10, 8, 4, s * (0.7 + wig * 0.5), 0, 6.28); ctx.fill(); }
    ctx.globalAlpha = f.alpha;
    // body
    ctx.fillStyle = f.body; ctx.beginPath(); ctx.ellipse(0, 0, 26, 10.5, 0, 0, 6.28); ctx.fill();
    ctx.fillStyle = f.spot; ctx.globalAlpha = f.alpha * 0.9;
    ctx.beginPath(); ctx.ellipse(4, -2, 7, 4.5, 0.4, 0, 6.28); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-10, 2, 5, 3.5, -0.3, 0, 6.28); ctx.fill();
    ctx.globalAlpha = f.alpha;
    // head and eyes
    ctx.fillStyle = '#111'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(18, s * 5, 1.8, 0, 6.28); ctx.fill(); }
    ctx.strokeStyle = f.body; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(25, -2); ctx.quadraticCurveTo(31, -6, 32, -10); ctx.moveTo(25, 2); ctx.quadraticCurveTo(31, 6, 32, 10); ctx.stroke();
    ctx.restore();
  }
  function drawLabel(f) {
    if (f.label && f.state !== 'scared') {
      // Upright label tag riding above the fish.
      ctx.save(); ctx.globalAlpha = f.alpha;
      ctx.font = `600 ${f.font || 22}px "PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif`;
      const w = ctx.measureText(f.label).width + 16, h = (f.font || 22) + 12, x = f.x - w / 2, y = f.y - 22 - h;
      ctx.fillStyle = f.state === 'fed' ? css('--gold') || '#f2c14e' : 'rgba(255,253,246,.94)';
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(f.x - 5, y + h); ctx.lineTo(f.x, y + h + 6); ctx.lineTo(f.x + 5, y + h); ctx.fill();
      ctx.fillStyle = '#2a1d17'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(f.label, f.x, y + h / 2 + 1);
      f.box = { x, y, w, h };
      ctx.restore();
    }
  }

  function draw(now) {
    const w1 = css('--water1') || '#9fd0e6', w2 = css('--water2') || '#2f6f9e';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, w1); g.addColorStop(1, w2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // caustic sparkles
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    for (const s of sparkles) { const r = 1 + 1.2 * Math.sin(now / 900 + s.p); if (r > 0) { ctx.beginPath(); ctx.arc(s.x * W, s.y * H, r, 0, 6.28); ctx.fill(); } }
    // pebbles in the corners
    ctx.fillStyle = 'rgba(0,0,0,.12)';
    for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.ellipse((i * 97) % W, H - 8 - (i % 3) * 6, 9, 5, 0, 0, 6.28); ctx.fill(); }
    for (const e of fx) if (e.kind === 'ripple') {
      const k = e.t / e.life; ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(e.x, e.y, 6 + 50 * k, 3 + 22 * k, 0, 0, 6.28); ctx.stroke();
    }
    for (const f of fish) drawFish(f);
    for (const e of fx) {
      const k = e.t / e.life;
      if (e.kind === 'food') { ctx.fillStyle = '#8a5a2b'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(e.x + Math.cos(i) * 10 * k + (i - 3) * 3, e.y - 30 * (1 - k) + Math.sin(i * 2) * 5, 2.6, 0, 6.28); ctx.fill(); } }
      if (e.kind === 'heart') { ctx.globalAlpha = 1 - k; ctx.font = '20px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(e.ch || '❤', e.x + Math.sin(e.t * 6) * 6, e.y - 50 * k); ctx.globalAlpha = 1; }
      if (e.kind === 'line') {
        const f = e.fish; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(e.x, -5); ctx.quadraticCurveTo(e.x + 20, (f.y) / 2, f.x, f.y - 8); ctx.stroke();
        ctx.fillStyle = '#c8372d'; ctx.beginPath(); ctx.arc(f.x, f.y - 8, 3, 0, 6.28); ctx.fill();
      }
    }
    // lily pads above the fish
    for (const p of pads) {
      const x = p.x * W, y = p.y * H;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.a + Math.sin(now / 3000 + p.a) * 0.05);
      ctx.fillStyle = '#3f8a4c'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, p.r, 0.35, 6.0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 1; i < 6; i++) { ctx.moveTo(0, 0); ctx.lineTo(Math.cos(i) * p.r * 0.9, Math.sin(i) * p.r * 0.9); } ctx.stroke();
      if (p.flower) { ctx.fillStyle = '#f7b7c8'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.ellipse(Math.cos(i) * 5, Math.sin(i) * 5, 6, 3, i, 0, 6.28); ctx.fill(); } ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 6.28); ctx.fill(); }
      ctx.restore();
    }
    for (const f of fish) drawLabel(f);
  }

  function loop(now) {
    if (!alive) return;
    if (!canvas.isConnected) { destroy(); return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    step(dt); draw(now);
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);
  // Ambient ripples
  const amb = setInterval(() => { if (W) fx.push({ kind: 'ripple', x: Math.random() * W, y: Math.random() * H, t: 0, life: 2.5 }); }, 1400);

  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    fx.push({ kind: 'ripple', x, y, t: 0, life: 1.2 });
    // Prefer the label tag; fall back to the body.
    let hit = fish.find(f => f.state === 'swim' && f.box && x >= f.box.x - 4 && x <= f.box.x + f.box.w + 4 && y >= f.box.y - 4 && y <= f.box.y + f.box.h + 8);
    if (!hit) { let best = 40; for (const f of fish) { if (f.state !== 'swim') continue; const d = Math.hypot(f.x - x, f.y - y); if (d < best) { best = d; hit = f; } } }
    if (hit) onTap(hit);
  });

  function destroy() { alive = false; cancelAnimationFrame(raf); clearInterval(amb); ro.disconnect(); }
  return {
    setFish,
    fish: () => fish,
    feed(f) { f.state = 'fed'; fx.push({ kind: 'food', x: f.x, y: f.y, t: 0, life: 0.6 }); for (let i = 0; i < 3; i++) fx.push({ kind: 'heart', x: f.x + (i - 1) * 14, y: f.y - 20, t: -i * 0.12, life: 1.2 }); },
    scare(f) { f.state = 'scared'; f.a = Math.atan2(f.y - H / 2, f.x - W / 2); fx.push({ kind: 'ripple', x: f.x, y: f.y, t: 0, life: 1 }); },
    hook(f) { f.state = 'hooked'; fx.push({ kind: 'line', x: f.x - 30, fish: f, t: 0, life: 1.6 }); fx.push({ kind: 'heart', ch: '✨', x: f.x, y: f.y, t: 0, life: 1 }); },
    splash(x, y) { fx.push({ kind: 'ripple', x, y, t: 0, life: 1.2 }); },
    destroy,
  };
}
