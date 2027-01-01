// Gestos na tela: toque curto, segurar e arrastar (o personagem segue o dedo), e dois dedos para aproximar e girar.
const SEGURA = 320, FOLGA = 14, GIRO = Math.PI / 7;
export function gestos(alvo, { toca, segue, solta, zoom, gira }) {
  const dedos = new Map(); let g = null, espera = 0;
  const par = () => { const [a, b] = [...dedos.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  const seguir = () => { if (g?.modo === 'toque') { g.modo = 'segue'; segue(g.x, g.y); } }, fim = () => { clearTimeout(espera); if (g?.modo === 'segue') solta(); };
  const desce = e => {
    if (e.button) return; e.preventDefault(); try { alvo.setPointerCapture(e.pointerId); } catch { } dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (dedos.size === 1) { g = { modo: 'toque', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; clearTimeout(espera); espera = setTimeout(seguir, SEGURA); }
    else if (dedos.size === 2) { fim(); g = { modo: 'dois' }; [g.d, g.a] = par(); }
  };
  const move = e => {
    if (!dedos.has(e.pointerId) || !g) return; dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (g.modo === 'dois') { if (dedos.size !== 2) return; const [d, a] = par(); if (g.d > 20 && d > 20) zoom(d / g.d); g.d = d; const v = Math.atan2(Math.sin(a - g.a), Math.cos(a - g.a)); if (Math.abs(v) > GIRO) { gira(Math.sign(v)); g.a = a; } return; }
    g.x = e.clientX; g.y = e.clientY; if (g.modo === 'toque' && Math.hypot(g.x - g.x0, g.y - g.y0) > FOLGA) { clearTimeout(espera); seguir(); } else if (g.modo === 'segue') segue(g.x, g.y);
  };
  const sobe = e => { if (!dedos.delete(e.pointerId)) return; if (!g) return; const era = g.modo; if (era === 'dois') { if (!dedos.size) g = null; return; } fim(); g = null; if (era === 'toque' && e.type === 'pointerup') toca(e.clientX, e.clientY); };
  const roda = e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0012)); };
  const l = { pointerdown: desce, pointermove: move, pointerup: sobe, pointercancel: sobe, wheel: roda }; for (const [n, f] of Object.entries(l)) alvo.addEventListener(n, f, { passive: false });
  return () => { clearTimeout(espera); for (const [n, f] of Object.entries(l)) alvo.removeEventListener(n, f); };
}
