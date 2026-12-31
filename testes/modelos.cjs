// Abre o editor, coloca cada modelo de site/modelos/ num cômodo e fotografa de frente e de lado em saida/modelos-N.png
const { chromium } = require('playwright'), fs = require('fs'), cat = JSON.parse(fs.readFileSync('site/modelos/catalogo.json')); fs.mkdirSync('saida', { recursive: true });
(async () => {
  const so = process.argv[2]?.split(','), b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1200, height: 900 } }); let ruim = 0; const mal = (...t) => { ruim++; console.log('ERRO', ...t); };
  p.on('pageerror', e => mal(e.message)); p.on('console', m => m.type() === 'error' && !/fonts\.g|ERR_|favicon/.test(m.text() + m.location().url) && mal(m.text()));
  await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.editor', null, { timeout: 60000 });
  const r = await p.evaluate(async cat => {
    const T = await import('three'), { MODULOS, criarModulo, medidasDe } = await import('./modulos.js'), { garante } = await import('./modelos.js'), saida = [];
    for (const f of cat) {
      const m = f.substitui || 'modelo-' + f.id; try { if (!MODULOS[m]) throw Error('não entrou no catálogo'); await garante([m]); } catch (x) { saida.push([f.id, x.message]); continue; }
      const g = criarModulo({ id: 'x', modulo: m }), c = new T.Box3().setFromObject(g), t = c.getSize(new T.Vector3()), d = medidasDe({ modulo: m }), dif = Math.max(Math.abs(t.x * 100 - d.largura), Math.abs(t.z * 100 - d.profundidade), Math.abs(t.y * 100 - d.altura), Math.abs(c.min.y * 100));
      if (dif > 1) { saida.push([f.id, `a malha difere ${dif.toFixed(1)} cm das medidas`]); continue; } editor.troca({ versao: 3, comodo: { largura: 800, profundidade: 800, altura: 300 }, objetos: [{ id: 'a', modulo: m, x: 400, y: 400, giro: 0 }] }); const n = (await editor.glb()).length; saida.push([f.id, '', n]);
    } return saida;
  }, cat.filter(f => !so || so.includes(f.id)));
  for (const [id, x] of r) x ? mal(id, x) : console.log('ok', id);
  // folha de fotos: 6 modelos por imagem; em cima, de três quartos; embaixo, de frente
  const bons = r.filter(q => !q[1]).map(q => cat.find(f => f.id === q[0])); await p.setViewportSize({ width: 1200, height: 640 });
  for (let i = 0; i < bons.length; i += 6) {
    await p.evaluate(async l => {
      const T = await import('three'), { criarModulo, medidasDe } = await import('./modulos.js'), R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(1200, 640); R.setClearColor('#dfe3e6'); R.autoClear = false; R.setScissorTest(true); document.getElementById('folha')?.remove(); const F = document.createElement('div'); F.id = 'folha'; F.style = 'position:fixed;inset:0;z-index:99;color:#111;background:#fff;font:14px sans-serif'; F.append(R.domElement); document.body.append(F);
      l.forEach((f, k) => { const m = f.substitui || 'modelo-' + f.id, s = new T.Scene(), g = criarModulo({ id: 'x', modulo: m }), d = medidasDe({ modulo: m }), c = new T.Vector3(0, d.altura / 200, 0), q = Math.hypot(d.largura, d.profundidade, d.altura) / 200 * 1.05, sol = new T.DirectionalLight('#fff4e6', 1.7); sol.position.set(.6, 3, 2.2); s.add(g, sol, new T.HemisphereLight('#fff', '#b9b2a8', 2.3)); [[10, 8.2, 10], [0, 0, 10]].forEach((v, n) => { const cam = new T.OrthographicCamera(-q, q, q * 1.5, -q * 1.5, .01, 99); cam.position.set(...v).add(c); cam.lookAt(c); R.setViewport(k * 200, n ? 10 : 330, 200, 300); R.setScissor(k * 200, n ? 10 : 330, 200, 300); R.clear(); R.render(s, cam); }); const t = document.createElement('div'); t.style = `position:absolute;left:${k * 200 + 6}px;top:4px;width:188px`; t.textContent = `${f.nome} (${[d.largura, d.profundidade, d.altura].join(' x ')} cm)`; F.append(t); });
      R.forceContextLoss && setTimeout(() => R.dispose(), 0);
    }, bons.slice(i, i + 6)); await p.screenshot({ path: `saida/modelos-${i / 6 + 1}.png` });
  }
  console.log(`${bons.length} modelos certos, ${ruim} erros. Fotos em saida/modelos-*.png`); process.exitCode = ruim ? 1 : 0; await b.close();
})();
