// A freehand scratch pad: pen, eraser and clear. For drawing mechanisms, structures or characters
// before checking an answer. Nothing is saved.
export function createPad(host, { height = 260 } = {}) {
  host.innerHTML = `<div class="row pad-tools"><button type="button" data-m="pen" class="pri">Pen</button><button type="button" data-m="erase">Eraser</button><button type="button" data-m="clear">Clear</button></div><canvas class="pad" style="height:${height}px"></canvas>`;
  const cv = host.querySelector('canvas'), ctx = cv.getContext('2d');
  let mode = 'pen', last = null;
  const fit = () => {
    const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    const keep = cv.width ? ctx.getImageData(0, 0, cv.width, cv.height) : null;
    cv.width = r.width * dpr; cv.height = r.height * dpr; ctx.scale(dpr, dpr);
    if (keep) ctx.putImageData(keep, 0, 0);
  };
  requestAnimationFrame(fit);
  const ink = () => document.documentElement.classList.contains('dark') ? '#f2efe6' : '#1d2a24';
  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); last = at(e); });
  cv.addEventListener('pointermove', e => {
    if (!last) return;
    const p = at(e);
    ctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ink(); ctx.lineWidth = mode === 'erase' ? 22 : (e.pressure && e.pointerType === 'pen' ? 1.5 + 3 * e.pressure : 2.6);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p;
  });
  const end = () => { last = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  host.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
    if (b.dataset.m === 'clear') { ctx.clearRect(0, 0, cv.width, cv.height); return; }
    mode = b.dataset.m; host.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('pri', x.dataset.m === mode && x.dataset.m !== 'clear'));
  });
  return { clear: () => ctx.clearRect(0, 0, cv.width, cv.height) };
}
