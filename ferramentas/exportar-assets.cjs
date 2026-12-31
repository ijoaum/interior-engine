// Exporta cada móvel como um .glb em assets/, com acabamento padrão. Precisa do editor servido na porta 8123.
// Origem no centro da base (também nas peças de teto), frente para +z, escala em metros.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const limpo = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
  p.on('pageerror', e => { console.error(e.stack); process.exitCode = 1; });
  await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.editor', null, { timeout: 60000 });
  const lista = await p.evaluate(async () => { const { MODULOS } = await import('./modulos.js'); return Object.entries(MODULOS).filter(([, m]) => !m.oculto && !m.arquivo).map(([id, m]) => ({ id, nome: m.nome, grupo: m.grupo, apoio: m.apoio, medidas: m.medidas })); });
  const so = process.argv[2]?.split(','), catalogo = []; if (!so) for (const d of fs.existsSync('assets') ? fs.readdirSync('assets') : []) if (d !== 'previa.png') fs.rmSync('assets/' + d, { recursive: true });
  for (const m of lista) {
    if (so && !so.includes(m.id)) continue;
    const r = await p.evaluate(async id => {
      const T = await import('three'), { criarModulo, compacta } = await import('./modulos.js'), { GLTFExporter } = await import('./vendor/GLTFExporter.js');
      const g = compacta(criarModulo({ id: 1, modulo: id }));
      g.name = id.replace(/^atlas-/, ''); let inst = 0, tri = 0; g.traverse(o => { if (o.isInstancedMesh) inst++; if (o.isMesh) tri += (o.geometry.index || o.geometry.attributes.position).count / 3; });
      g.updateMatrixWorld(true); const c = new T.Box3().setFromObject(g), t = c.getSize(new T.Vector3()).toArray();
      const u = new Uint8Array(await new GLTFExporter().parseAsync(g, { binary: true })); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return { b64: btoa(s), tri, inst, t, y: c.min.y };
    }, m.id);
    const pasta = limpo(m.grupo), arq = `${pasta}/${m.id.replace(/^atlas-/, '')}.glb`; fs.mkdirSync('assets/' + pasta, { recursive: true });
    const dados = Buffer.from(r.b64, 'base64'); fs.writeFileSync('assets/' + arq, dados);
    const cm = r.t.map(v => +(v * 100).toFixed(1)), { largura: L, profundidade: P, altura: H } = m.medidas;
    const dif = Math.max(Math.abs(cm[0] - L), Math.abs(cm[1] - H), Math.abs(cm[2] - P));
    if (r.inst || dif > 6) console.log('ver', m.id, 'inst', r.inst, 'catálogo', L, H, P, 'malha', ...cm, 'base', r.y.toFixed(2));
    catalogo.push({ arquivo: arq, nome: m.nome, grupo: m.grupo, apoio: m.apoio, medidas_cm: { largura: cm[0], altura: cm[1], profundidade: cm[2] }, triangulos: r.tri, bytes: dados.length });
  }
  if (!so) fs.writeFileSync('assets/catalogo.json', JSON.stringify(catalogo, null, 1));
  console.log(catalogo.length, 'arquivos', (catalogo.reduce((a, c) => a + c.bytes, 0) / 1e6).toFixed(1), 'MB', catalogo.sort((a, b) => b.bytes - a.bytes).slice(0, 6).map(c => `${c.arquivo} ${(c.bytes / 1e6).toFixed(1)}MB ${c.triangulos}`)); await b.close();
})();
