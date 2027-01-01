// Gera uma vez todos os andares dos prédios do quarteirão e dos modelos de torre do bairro e grava em site/andares/. Rode com o editor servido na porta 8123.
// Refaça depois de mudar o gerador, as plantas ou os papéis do catálogo de modelos.
// Com LEVE=1, usa só os móveis desenhados por código, sem os modelos de site/modelos/. É o conjunto da versão para celular, que fica em site/andares-celular/: lá cada andar é um arquivo, já sem o que não coube, e os térreos ficam juntos em terreos.json.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), DESTINO = path.resolve(process.argv[2] || path.join(__dirname, process.env.LEVE ? '../site/andares-celular' : '../site/andares'));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], ...(process.env.CHROME && { executablePath: process.env.CHROME }) }); fs.mkdirSync(DESTINO, { recursive: true });
  let total = 0, ruins = 0; const terreos = {}, fila = ['azul', 'esquina', 'marrom', 'creme1', 'creme2', 'branca1', 'branca2', 'bege', ...['h20', 'h26', 'h28', 'duo18', 'duo21', 'duo25', 'largo30', 'largo37'].map(m => 'modelo-' + m)].filter(id => !process.argv[3] || id.startsWith(process.argv[3]));      // os modelos são das torres do bairro; o 2º parâmetro filtra pelo começo do nome
  const trabalha = async () => {
    const p = await b.newPage(); p.on('pageerror', e => { throw e; }); if (process.env.LEVE) await p.route('**/modelos/catalogo.json', r => r.fulfill({ json: [] })); await p.goto(process.env.EDITOR || 'http://127.0.0.1:8123/'); await p.waitForFunction('window.editor', null, { timeout: 90000 });
    await p.click('#abrequarteirao'); await p.waitForSelector('#qnomes button', { timeout: 60000 }); await p.click('#qjoga'); await p.waitForFunction('window.jogo', null, { timeout: 60000 });      // o jogo confere se dá para andar por todos os cômodos
    for (let id; (id = fila.shift());) {
      const r = await p.evaluate(async ([id, leve]) => {
        const { planta } = await import('./quarteirao.js'), { MODELOS } = await import('./bairro-modelos.js'), { desobstrui } = await import('./jogo.js'), { QUARTEIRAO: Q } = await import('./quarteirao-dados.js'), { MODULOS } = await import('./modulos.js'), pisos = [], rel = [], tirados = [], vazio = o => !Object.keys(o || {}).length;
        for (let k = 0; k < [...Q.predios, ...Object.values(MODELOS)].find(b => b.id === id).andares; k++) { const a = planta(id, k, 'QUADRA'); for (const t of a.rel) rel.push(`${id} ${k}: ${t}`); const d = await desobstrui(id, k, a.estado); for (const s of d.ruins) rel.push(`${id} ${k}: não se chega em ${s.nome} (${Math.round(s.parte * 100)}%)`); tirados.push(...d.tirados); const e = leve ? await editor.preparaPiso(d.e) : d.e; pisos.push({ salas: a.estado.salas, objetos: e.objetos.map(({ medidas, materiais, ...o }) => ({ ...o, ...(!vazio(medidas) && { medidas }), ...(!vazio(materiais) && { materiais }) })) }); }
        return { rel, tirados, texto: JSON.stringify({ codigo: 'QUADRA', conjunto: Object.values(MODULOS).filter(m => m.papel?.length).length, pisos }), n: pisos.length };
      }, [id, !!process.env.LEVE]);
      if (process.env.LEVE) JSON.parse(r.texto).pisos.forEach((a, k) => k ? fs.writeFileSync(path.join(DESTINO, `${id}-${k}.json`), JSON.stringify(a)) : terreos[id] = a); else fs.writeFileSync(path.join(DESTINO, id + '.json'), r.texto); total += r.texto.length; ruins += r.rel.length; console.log(id, r.n, 'andares', Math.round(r.texto.length / 1024), 'KB', r.tirados.length, 'móveis tirados do caminho', r.rel.join('; '));
    }
  };
  await Promise.all(Array.from({ length: 4 }, trabalha));
  if (process.env.LEVE) { const q = path.join(DESTINO, 'terreos.json'); fs.writeFileSync(q, JSON.stringify({ ...(process.argv[3] && fs.existsSync(q) ? JSON.parse(fs.readFileSync(q)) : {}), ...terreos })); }
  console.log((total / 1e6).toFixed(1), 'MB'); await b.close(); process.exitCode = ruins ? 1 : 0;
})();
