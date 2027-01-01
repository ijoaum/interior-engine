// Cache no navegador (efeitos/cache.js): guarda, lê, descarta versão antiga e registro estragado, respeita o limite e segue sem IndexedDB. Sobe o próprio servidor.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'); let falhas = 0; const ok = (n, v, x = '') => { if (!v) falhas++; console.log(v ? 'ok ' : 'FALHOU', n, x); };
const RAIZ = path.join(__dirname, '../site');
(async () => {
  const s = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<!doctype html><title>cache</title>'); } fs.readFile(path.join(RAIZ, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': 'text/javascript' }); r.end(e ? '' : d); }); }); await new Promise(f => s.listen(0, '127.0.0.1', f));
  const b = await chromium.launch(), x = await b.newContext(), URL = `http://127.0.0.1:${s.address().port}/`, abre = async antes => { const p = await x.newPage(); p.on('pageerror', e => ok('sem erro de script', false, e.stack)); if (antes) await p.addInitScript(antes); await p.goto(URL); return p; };
  // Roda no navegador: quantas vezes calculou e se o valor voltou igual
  const conta = (p, versao, teto) => p.evaluate(async ([v, teto]) => {
    const { chaveDe, guardado } = await import('./efeitos/cache.js'); let n = 0; const faz = () => { n++; return { v, lista: [1, 2, 3], m: new Float32Array(1000).map((_, i) => i * v) }; };
    const r = await guardado(chaveDe('teste', ['conta ' + v], 'QUADRA', 2), faz, teto ? { teto } : {}); await new Promise(f => setTimeout(f, 200)); return { n, certo: r.v === v && r.m instanceof Float32Array && r.m[999] === 999 * v && r.lista.join() === '1,2,3' };
  }, [versao, teto]);
  const chaves = p => p.evaluate(() => new Promise(f => { const q = indexedDB.open('editor-efeitos'); q.onsuccess = () => { const d = q.result, r = d.transaction('dados').objectStore('dados').getAllKeys(); r.onsuccess = () => { d.close(); f(r.result); }; }; }));
  let p = await abre(), r = await conta(p, 1); ok('calcula na primeira vez', r.n === 1 && r.certo); r = await conta(p, 1); ok('lê na segunda', r.n === 0 && r.certo);
  await p.close(); p = await abre(); r = await conta(p, 1); ok('lê na visita seguinte', r.n === 0 && r.certo);
  const velha = (await chaves(p))[0]; r = await conta(p, 2); const l = await chaves(p); ok('versão nova calcula de novo e apaga a antiga', r.n === 1 && r.certo && l.length === 1 && l[0] !== velha, l.join());
  await p.evaluate(() => new Promise(f => { const q = indexedDB.open('editor-efeitos'); q.onsuccess = () => { const d = q.result, t = d.transaction('dados', 'readwrite'), o = t.objectStore('dados'); o.openCursor().onsuccess = e => { const c = e.target.result; if (c) { c.value.m[5] = -1; c.update(c.value); } }; t.oncomplete = () => { d.close(); f(); }; }; }));
  r = await conta(p, 2); ok('registro estragado calcula de novo', r.n === 1 && r.certo); r = await conta(p, 2); ok('e volta a guardar', r.n === 0 && r.certo);
  r = await p.evaluate(async () => { const { chaveDe, guardado } = await import('./efeitos/cache.js'), faz = () => new Uint8Array(4000); for (const k of ['a', 'b', 'c']) { await guardado(chaveDe('n' + k, [], 0), faz, { teto: 9000 }); await new Promise(f => setTimeout(f, 60)); } return 1; }); const s3 = await chaves(p); ok('passou do limite: sai o mais antigo', s3.length === 2 && s3.every(k => /^n[bc]\//.test(k)), s3.join());
  const niveis = altura => p.evaluate(async h => {
    const w = new Worker('./lod-worker.js', { type: 'module' });
    try {
      const item = { k: 'mesa', P: Float32Array.of(0,0,0, 1,0,0, 0,h,0), N: Float32Array.of(0,0,1, 0,0,1, 0,0,1), U: new Float32Array(6), I: Uint16Array.of(0,1,2) };
      const resposta = new Promise((ok, erro) => { w.onmessage = e => ok(e.data); w.onerror = erro; });
      w.postMessage({ vez: 1, malhas: [item] }); const { r } = await resposta;
      // O Worker responde sem esperar o disco. Ler na mesma loja espera a transação antes de encerrá-lo.
      await new Promise((ok, erro) => { const q = indexedDB.open('editor-efeitos'); q.onerror = erro; q.onsuccess = () => { const t = q.result.transaction('dados'); t.objectStore('dados').count(); t.oncomplete = ok; t.onabort = erro; q.result.close(); }; });
      return r[0]?.n.length;
    } finally { w.terminate(); }
  }, altura);
  const lod = async () => (await chaves(p)).filter(c => c.startsWith('lod/')).length;
  ok('versões leves persistem entre Workers', await niveis(1) === 4 && await niveis(1) === 4 && await lod() === 1);
  ok('mesmo id com outros vértices não reutiliza o lote anterior', await niveis(2) === 4 && await lod() === 2);
  const indices = await p.evaluate(async () => {
    const w = new Worker('./lod-worker.js', { type: 'module' });
    try {
      const velha = Uint16Array.of(1, 2, 0), bloco = { velha, partes: [[{ k: null, i0: 0, v0: 0, n: 3 }]], ini: Uint32Array.of(0), qtd: Uint32Array.of(3) };
      const retorno = new Promise((ok, erro) => { w.onmessage = e => ok(e.data.resultado); w.onerror = erro; });
      w.postMessage({ vez: 2, bloco }); const r = await retorno;
      return velha.length === 3 && r.niveis === 5 && !r.I && r.ini.every(i => !i) && r.qtd.every(n => n === 3);
    } finally { w.terminate(); }
  });
  ok('Worker reaproveita os índices intactos nos cinco níveis', indices);
  await p.close(); p = await abre(() => { IDBFactory.prototype.open = () => { throw new DOMException('negado', 'SecurityError'); }; }); r = await conta(p, 3); ok('sem IndexedDB calcula e segue', r.n === 1 && r.certo); await p.close();
  p = await abre(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; }); r = await conta(p, 4); ok('disco cheio não atrapalha', r.n === 1 && r.certo);
  r = await p.evaluate(async () => { const { guardado } = await import('./efeitos/cache.js'); return guardado('teste/0/erro', () => { throw Error('da conta'); }).then(() => '', e => e.message); }); ok('erro da conta chega a quem pediu', r === 'da conta');
  await b.close(); s.close(); s.closeAllConnections(); console.log(falhas ? falhas + ' falhas' : 'tudo certo'); process.exitCode = falhas ? 1 : 0;
})();
