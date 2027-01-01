// Quarteirão: abre, escolhe, muda andares e cor, grava, exporta, entra nos prédios e volta
const { chromium } = require('playwright'), V = require('gltf-validator'), fs = require('fs'); let falhas = 0; const ok = (n, v, x = '') => { if (!v) falhas++; console.log(v ? 'ok ' : 'FALHOU', n, x); };
(async () => {
  fs.mkdirSync('saida', { recursive: true }); const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const abre = async (v, busca = '') => { const c = await b.newContext({ viewport: v }), p = await c.newPage(); p.on('pageerror', e => ok('sem erro de script', false, e.stack)); await p.goto('http://127.0.0.1:8123/' + busca); await p.waitForFunction('window.editor', null, { timeout: 60000 }); return p; };
  const quadra = async p => { await p.click('#abrequarteirao'); await p.waitForFunction(() => !document.querySelector('#quarteirao').hidden && document.querySelector('#qnomes').children.length, null, { timeout: 60000 }); }, est = p => p.evaluate(async () => (await import('./quarteirao.js')).estado());
  const plantas = await abre({ width: 800, height: 600 });
  for (const id of ['azul', 'esquina', 'marrom', 'creme1', 'creme2', 'branca1', 'branca2', 'bege']) {
    const r = await plantas.evaluate(async id => { const { planta } = await import('./quarteirao.js'), l = []; let n = 0; for (const k of id === 'bege' ? [0, 1, 2, 3] : [0, 1, 2, 3, 11]) { const a = planta(id, k, 'TESTE'), falta = a.rel; if (falta.length) l.push(k + ': ' + falta.join('; ')); n += a.estado.objetos.length; } return { l, n, igual: JSON.stringify(planta(id, 1, 'TESTE').estado) === JSON.stringify(planta(id, 1, 'TESTE').estado) }; }, id);
    ok(`andares de ${id}`, !r.l.length && r.igual, JSON.stringify(r.l) + ' ' + r.n + ' objetos');
  }
  await plantas.context().close();
  {
    const p = await abre({ width: 1300, height: 850 }); await quadra(p); const e = await est(p); ok('oito prédios com nome', await p.locator('#qnomes button').count() === 8); ok('peso', e.triangulos < 400000, e.triangulos + ' triângulos');
    await p.locator('#qnomes button', { hasText: 'Torre da esquina' }).click(); ok('ficha', /13 pavimentos, 39 m|13 pavimentos, 40 m/.test(await p.textContent('#qficha')), await p.textContent('#qficha .med'));
    await p.fill('#qandares', '20'); await p.locator('#qficha .cores button').nth(4).click(); ok('mudou', (await est(p)).mudou.esquina?.andares === 20 && !!(await est(p)).mudou.esquina?.cor);
    await p.waitForTimeout(1200); await p.screenshot({ path: 'saida/quarteirao-ficha.png' });
    const bytes = await p.evaluate(async () => { const g = await (await import('./quarteirao.js')).glb(); let s = ''; for (let i = 0; i < g.length; i += 32768) s += String.fromCharCode(...g.subarray(i, i + 32768)); return btoa(s); }), g = Buffer.from(bytes, 'base64'), r = await V.validateBytes(new Uint8Array(g)); fs.writeFileSync('saida/quarteirao.glb', g); ok('GLB válido', r.issues.numErrors === 0, `${(g.length / 1e6).toFixed(1)} MB, ${r.issues.numErrors} erros, ${r.issues.numWarnings} avisos`);
    await p.reload(); await p.waitForFunction('window.editor', null, { timeout: 60000 }); await quadra(p); ok('gravou', (await est(p)).mudou.esquina?.andares === 20);
    const c0 = (await est(p)).codigo; await p.click('#qsorteia'); await p.waitForFunction(async c => (await import('./quarteirao.js')).estado().codigo !== c, c0); ok('sorteou e manteve as mudanças', (await est(p)).mudou.esquina?.andares === 20);
    await p.locator('#qnomes button', { hasText: 'Torre da esquina' }).click(); await p.locator('#qficha button', { hasText: 'Voltar ao original' }).click(); ok('original', !(await est(p)).mudou.esquina); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); ok('Esc fecha', await p.locator('#quarteirao').isHidden());
    await p.context().close();
  }
  {
    const p = await abre({ width: 1300, height: 850 }); await quadra(p); await p.locator('#qnomes button', { hasText: 'Torre azul' }).click(); const t = Date.now(); await p.getByText('Ver por dentro').click(); const pronto = async k => { for (let i = 0; i < 600; i++) { const d = (await est(p)).dentro; if (d?.k === k && d.pronto) return; await p.waitForTimeout(100); } throw Error('o andar ' + k + ' não abriu'); };
    await pronto(5); ok('abre no 5º andar', /5º andar, 2 apartamentos/.test(await p.textContent('#qficha')), ((Date.now() - t) / 1000).toFixed(1) + ' s'); const d5 = JSON.stringify((await est(p)).dentro.piso);
    await p.click('#qsobe'); await pronto(6); const d6 = JSON.stringify((await est(p)).dentro.piso); ok('subiu, com outra mobília', d5 !== d6); await p.keyboard.press('ArrowDown'); await pronto(5); await p.waitForTimeout(800); const e = await est(p); ok('só um andar desenhado', e.desenhados < 3e6, e.desenhados + ' triângulos'); await p.screenshot({ path: 'saida/quarteirao-dentro.png' });
    await p.fill('#qpiso', '0'); await p.locator('#qpiso').dispatchEvent('change'); await pronto(0); ok('térreo', /áreas comuns/.test(await p.textContent('#qficha')) && await p.locator('#qdesce').isDisabled()); await p.fill('#qpiso', '22'); await p.locator('#qpiso').dispatchEvent('change'); await pronto(22); ok('último andar', await p.locator('#qsobe').isDisabled());
    await p.click('#qap1'); ok('abre o apartamento', await p.locator('#qnomes b', { hasText: 'Cozinha' }).count() === 1); await p.click('#qgira2'); await p.waitForTimeout(500); await p.keyboard.press('Escape'); ok('Esc volta ao andar', (await est(p)).dentro?.foco === 0);
    await p.click('#qedita'); const x = await p.evaluate(() => ({ nome: editor.estado().nome, ruins: editor.estado().objetos.filter(o => !editor.cabe(o.id)).length })); ok('andar no editor, nada sobreposto', x.nome === 'Torre azul, 22º andar' && !x.ruins, JSON.stringify(x));
    await p.click('#volta'); await p.waitForSelector('#quarteirao', { state: 'visible', timeout: 15000 }).catch(() => { }); ok('volta ao quarteirão', await p.locator('#quarteirao').isVisible()); await p.click('#qsai'); ok('sai do prédio', !(await est(p)).dentro && await p.locator('#qnomes button').count() === 8);
    const v = await p.evaluate(async () => { let n = 0; const m = await import('./quarteirao.js'); (await m.glb()); for (const b of document.querySelectorAll('#qnomes button')) n++; return n; }); ok('exporta depois de sair', v === 8);
   
    await p.context().close();
  }
  { const p = await abre({ width: 390, height: 800 }); await quadra(p); await p.locator('#qnomes button', { hasText: 'Torre azul' }).click(); await p.waitForTimeout(1200); await p.screenshot({ path: 'saida/quarteirao-celular.png' }); ok('celular sem rolagem lateral', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.context().close(); }
  // Liga só a fusão, mesmo com WebGL por software, para verificar os buffers entre visitas.
  const p = await abre({ width: 640, height: 480 }, '?qualidade=baixa&so=materiais'); await quadra(p);
  await p.waitForFunction('window.fx?.predef === "baixa"');
  const otimizacao = await p.evaluate(async () => {
    const { Vista } = await import('./efeitos/visibilidade.js'), v = new Vista();
    const cam = new fx.T.OrthographicCamera(-2, 2, 2, -2, .1, 100);
    const mundo = new fx.T.Group(), dentro = { id: 'azul', k: 22 };
    const itens = [0, 5, 15].map(x => ({ x0: x, x1: x + 1, y0: 0, y1: 1, z0: -3, z1: -2 }));
    function lista(x) {
      cam.position.x = x; cam.updateMatrixWorld(); v.poe(cam, mundo, 300);
      return v.estaticos(itens, dentro);
    }
    const a = lista(0), b = lista(4), c = lista(15);
    const janela = a === b && a.length === 2 && c.length === 1 && c[0] === itens[2] && v.estaticos(itens, null) === itens;
    const modo = document.querySelector('#fxmovel'), antes = fx.movel, resolucao = fx.q.resolucao;
    modo.click();
    const ligou = fx.movel !== antes && modo.ariaChecked === String(!antes) && fx.q.resolucao === resolucao;
    modo.click();
    return { janela, alterna: ligou && fx.movel === antes && fx.q.resolucao === resolucao };
  });
  ok('o recorte acompanha a câmera e some na rua', otimizacao.janela);
  ok('a otimização para celular é reversível sem mudar a resolução', otimizacao.alterna);
  const cache = await p.evaluate(async () => {
    const { abrePredio } = await import('./quarteirao.js');
    const abre = async k => { await abrePredio('azul', k); return fx.S.dentro.malhas.get(k + '/muros'); };
    const g = await abre(5), m = g.children.find(o => o.name === 'fundido_piso');
    let descartou = false; m.geometry.addEventListener('dispose', () => { descartou = true; });
    await abre(0); const saiu = !g.parent && !descartou;
    const voltou = await abre(5) === g && m.parent === g && !descartou;
    await abre(0); fx.poeQualidade('desligada');
    return { saiu, voltou, descartou };
  });
  ok('reusa o piso fora da cena e libera a reserva ao desligar os efeitos', cache.saiu && cache.voltou && cache.descartou, JSON.stringify(cache));
  await b.close(); console.log(falhas ? falhas + ' falhas' : 'tudo certo'); process.exitCode = falhas ? 1 : 0;
})();
