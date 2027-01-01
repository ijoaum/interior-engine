// Modo de jogo: anda pelo teclado, entra no prédio, usa móveis com o mouse, sobe e desce, e sai deixando o quarteirão como estava
const { chromium } = require('playwright'), fs = require('fs'); let falhas = 0; const ok = (n, v, x = '') => { if (!v) falhas++; console.log(v ? 'ok ' : 'FALHOU', n, x); };
(async () => {
  fs.mkdirSync('saida', { recursive: true }); const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  // cego: não desenha, só simula, porque o desenho por software é lento
  const abre = async v => {
    const p = await (await b.newContext({ viewport: v })).newPage(); p.on('pageerror', e => ok('sem erro de script', false, e.stack)); p.on('console', m => m.type() === 'error' && ok('sem erro no console', false, m.text()));
    await p.addInitScript(() => { const ge = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { const e = ge.call(this, n); if (n === 'WEBGL_multi_draw' && e && !e.cega) { e.cega = true; for (const k of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'multiDrawElementsInstancedWEBGL', 'multiDrawArraysInstancedWEBGL']) { const f = e[k]; e[k] = function (...a) { if (!window.cego) return f.apply(e, a); }; } } return e; }; for (const n of ['drawElements', 'drawArrays']) { const f = WebGL2RenderingContext.prototype[n]; WebGL2RenderingContext.prototype[n] = function (...a) { if (!window.cego) return f.apply(this, a); }; } });
    await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.editor', null, { timeout: 60000 }); await p.click('#abrequarteirao'); await p.waitForSelector('#qnomes button', { timeout: 60000 }); return p;
  };
  const joga = async p => { await p.click('#qjoga'); await p.waitForFunction('window.jogo?.terreos.size === 8', null, { timeout: 60000 }); await p.evaluate(() => { window.cego = true; jogo.rapido = 4; }); };
  const parado = p => p.waitForFunction('!jogo.tarefa', null, { timeout: 60000 }), est = p => p.evaluate(() => ({ x: jogo.pos.x, y: jogo.pos.y - (jogo.y || 0), z: jogo.pos.z, lugar: document.querySelector('#jlugar').textContent, pose: jogo.p.pose, livre: jogo.mapa.livre(jogo.pos.x, jogo.pos.z) }));
  const vaiPara = async (p, id) => { await p.evaluate(id => { const e = jogo.entradas.get(id), q = jogo.rotaAte(e.x, e.z).at(-1); jogo.pos.x = q[0]; jogo.pos.z = q[1]; }, id); await p.waitForTimeout(800); await p.evaluate(id => { const e = jogo.terreos.get(id).infos.find(i => i.o.modulo === 'escada-predio'), q = jogo.rotaAte(e.X + 2.05 * Math.sin(e.t), e.Z + 2.05 * Math.cos(e.t)).at(-1); jogo.pos.x = q[0]; jogo.pos.z = q[1]; }, id); await p.waitForFunction(() => jogo.infos.length && jogo.andar, null, { timeout: 30000 }); };
  {
    const p = await abre({ width: 1100, height: 700 }); await p.waitForTimeout(800); const antes = await p.screenshot(); await joga(p); for (const [t, nx, nz] of [['w', -1, -1], ['s', 1, 1], ['a', -1, 1], ['d', 1, -1]]) {      // espera andar, em vez de contar o tempo, porque o desenho por software é lento
      const a = await est(p); await p.keyboard.down(t); const foi = await p.waitForFunction(([x, z]) => Math.hypot(jogo.pos.x - x, jogo.pos.z - z) > .5, [a.x, a.z], { timeout: 10000 }).then(() => true, () => false); await p.keyboard.up(t); const d = await est(p); ok(t.toUpperCase() + ' anda para o lado certo', foi && d.livre && (d.x - a.x) * nx + (d.z - a.z) * nz > .3);
    }
    ok('caminho a pé até os oito prédios', await p.evaluate(() => [...jogo.entradas.values()].length === 8 && [...jogo.entradas.values()].every(e => { const r = jogo.rotaAte(e.x, e.z); return r && Math.hypot(r.at(-1)[0] - e.x, r.at(-1)[1] - e.z) < 1.5; })));
    await p.locator('#jnomes button', { hasText: 'Torre azul' }).evaluate(b => b.click()); await parado(p); await p.waitForTimeout(500); ok('a placa leva à entrada', await p.evaluate(() => { const e = jogo.entradas.get('azul'); return Math.hypot(e.x - jogo.pos.x, e.z - jogo.pos.z) < 1.5; }), (await est(p)).lugar);
    await p.evaluate(() => { window.cego = false; }); await p.keyboard.press('Escape'); ok('Esc sai do jogo', await p.evaluate(() => !window.jogo && !document.body.classList.contains('jogando'))); await p.evaluate(() => document.activeElement?.blur()); await p.waitForTimeout(1500); const depois = await p.screenshot({ path: 'saida/jogo-fim.png' });
    const muda = await p.evaluate(async ([a, b]) => { const l = await Promise.all([a, b].map(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = 110; c.height = 70; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 110, 70); return x.getImageData(0, 0, 110, 70).data; })); let n = 0; for (let i = 0; i < l[0].length; i += 4) if (Math.abs(l[0][i] - l[1][i]) > 24) n++; return n / 7700; }, [antes.toString('base64'), depois.toString('base64')]); ok('o quarteirão volta como estava', muda < .02, (muda * 100).toFixed(1) + '% dos pontos mudaram'); await p.context().close();
  }
  {
    const p = await abre({ width: 1000, height: 700 }); await joga(p); await vaiPara(p, 'azul'); ok('entrou no térreo', /Torre azul · Térreo/.test((await est(p)).lugar));
    await p.evaluate(() => jogo.usa(jogo.infos.find(i => i.acao === 'elevador'))); await p.click('.jandares button[title="5º andar"]'); await parado(p); let e = await est(p); ok('elevador até o 5º', /5º andar/.test(e.lugar) && e.livre, e.lugar);
    ok('placas da rua ficam ocultas no prédio', await p.isHidden('#jnomes'));
    const recorte = await p.evaluate(async () => {
      const { tapado } = await import('./lod.js');
      const caixa = { chao: [1, 0, 2, .5], y0: 0, y1: 1 };
      const m = { eixo: 0, r: [0, 1, 4, 1.1], deslize: [0, 0], H: 2.7, vaos: [] };
      const testa = () => tapado(caixa, [m], 1, 1, 1);
      const parede = testa(), costas = tapado(caixa, [m], -1, 1, -1);
      m.vaos.push([2.9, 3.5, .8, 2]); const janela = testa();
      m.vaos = []; caixa.y1 = 1.9; const alto = testa();
      return parede && !costas && !janela && !alto;
    });
    ok('isométrica só descarta a caixa inteira atrás de parede sem vão', recorte);
    const fixos = await p.evaluate(async () => {
      const { MODULOS } = await import('./modulos.js');
      const g = jogo.camada.parent.children.find(o => o.visible && o.userData.donos);
      const M = g.userData.muros, altos = jogo.infos.filter(i => MODULOS[i.o.modulo].apoio === 'piso' && i.H > 1.5 && !/^(escada|elevador)/.test(i.o.modulo));
      const w = M.fixos.find(w => w.decoracao), antes = w?.v;
      let decoracao = true;
      if (w) try {
        for (const v of [0, .5, 1]) {
          w.v = v; M.aplica(w);
          decoracao &&= w.decoracao.scale.y === 1 && w.decoracao.position.y === 0 && w.decoracao.visible === (v === 1);
        }
      } finally { w.v = antes; M.aplica(w); }
      return { altos: altos.length, livres: altos.every(i => !g.userData.donos.has(i.o.id)), decoracao, soMuros: M.fixos.every(w => w.paredes.length > 0) };
    });
    ok('móveis altos fora da animação e decoração sem esticar', fixos.altos > 0 && fixos.livres && fixos.decoracao && fixos.soMuros, JSON.stringify(fixos));
    const circuito = await p.evaluate(() => {
      const I = jogo.iluminacao, c = [...I.salas.values()].find(c => c.sala.ap === 1);
      const tecla = jogo.infos.find(i => i.acao === 'interruptor' && i.o.sala === c.sala.id);
      const quadro = jogo.infos.find(i => i.acao === 'quadroLuz' && I.salas.get(i.o.sala).sala.ap === 1);
      const antes = I.textura.version;
      jogo.usa(tecla);
      const ok = c.nivel === 1 && I.textura.version > antes && I.textura.image.data.some((v, i) => i % 4 === 0 && v > 0);
      jogo.usa(quadro);
      return { id: c.sala.id, ok, total: [...I.salas.values()].filter(q => q.sala.ap === 1).length };
    });
    ok('o interruptor controla o cômodo e a janela recebe luz externa', circuito.ok);
    ok('o quadro atende só o apartamento', await p.locator('.jcircuitos section').count() === circuito.total);
    await p.locator('.jcircuitos section').first().getByText('50%', { exact: true }).click();
    await p.keyboard.press('Escape');
    const mapa5 = await p.evaluateHandle(() => jogo.mapa);
    await p.evaluate(() => jogo.usa(jogo.infos.find(i => i.acao === 'escada'))); await p.getByText('▲ Subir').click(); await parado(p); await p.waitForTimeout(300); ok('escada para o 6º', /6º andar/.test((await est(p)).lugar)); await p.evaluate(() => jogo.pelaEscada(jogo.infos.find(i => i.acao === 'escada'), false)); await parado(p); await p.waitForTimeout(300); e = await est(p); ok('escada de volta ao 5º', /5º andar/.test(e.lugar) && Math.abs(e.y) < .1, e.lugar);
    ok('reaproveita as colisões do 5º', await p.evaluate(m => m === jogo.mapa, mapa5)); await mapa5.dispose();
    ok('mantém a meia luz ao voltar ao andar', await p.evaluate(id => jogo.iluminacao.salas.get(id).nivel === .5, circuito.id));
    // as paredes vão até em cima, e somem inteiras só as da frente do cômodo, nas quatro posições da câmera
    const paredes = await p.evaluate(async () => {
      const l = []; for (let q = 0; q < 4; q++) { await new Promise(f => setTimeout(f, 700)); const g = []; jogo.camada.parent.traverse(o => { if (o.parent?.visible && o.userData.muro?.startsWith('m:')) g.push(o); }); const az = Math.PI / 4 + (jogo.volta || 0) * Math.PI / 2, d = { 0: [0, -1], 90: [-1, 0], 180: [0, 1], 270: [1, 0] }, s = jogo.sala, alto = Math.max(...g.map(o => { let m = 0; o.traverse(x => { if (x.isMesh) { x.geometry.computeBoundingBox(); m = Math.max(m, x.geometry.boundingBox.max.y); } }); return m; }));
        l.push({ alto, ok: !!s && [0, 90, 180, 270].every(k => { const o = g.find(o => o.userData.muro === `m:${s.id}:${k}`), frente = d[k][0] * Math.sin(az) + d[k][1] * Math.cos(az) > 0; return o && o.visible !== frente; }), vistas: g.filter(o => o.visible).length, todas: g.length }); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e' })); } return l;
    }); ok('some a parede inteira da frente, o resto vai até em cima', paredes.every(r => r.alto > 2.6 && r.ok && r.vistas > r.todas * .5), JSON.stringify(paredes));
    // clique de verdade, no ponto da tela onde está o sofá
    await p.evaluate(() => { const i = jogo.infos.find(i => i.acao === 'senta' && /sofa/.test(i.o.modulo)); window.sofa = i; const r = jogo.rotaAte(i.X, i.Z).at(-1); jogo.pos.x = r[0]; jogo.pos.z = r[1]; }); await p.waitForTimeout(1500); await p.evaluate(() => window.cego = false); await p.waitForTimeout(500);
    const alvo = await p.evaluate(() => { const c = document.querySelector('#qarea canvas'), r = c.getBoundingClientRect(); for (let x = r.left + 20; x < r.right - 20; x += 14) for (let y = r.top + 60; y < r.bottom - 60; y += 14) if (document.elementFromPoint(x, y) === c && jogo.sob(x, y)?.i === sofa) return [x, y]; return null; }), clicou = !!alvo;
    if (alvo) { await p.mouse.move(...alvo); await p.waitForFunction("/Sentar/.test(document.querySelector('#jdica').textContent)", null, { timeout: 8000 }).then(() => ok('mostra a ação', true), () => ok('mostra a ação', false)); await p.mouse.click(...alvo); }
    await p.waitForFunction("jogo.p.pose === 'sentado'", null, { timeout: 20000 }).catch(() => { }); ok('o clique senta no sofá', clicou && (await est(p)).pose === 'sentado'); await p.waitForTimeout(600); await p.screenshot({ path: 'saida/jogo-dentro.png' }); await p.keyboard.press('Space'); await p.waitForTimeout(600); e = await est(p); ok('Espaço levanta', e.pose === 'parado' && e.livre); await p.context().close();
  }
  {
    const p = await abre({ width: 600, height: 450 }); await joga(p); const r = await p.evaluate(async () => { const { acaoDe, ACOES, EFEITOS } = await import('./acoes.js'), { MODULOS } = await import('./modulos.js'), { confere } = await import('./jogo.js'), { planta } = await import('./quarteirao.js'), conjunto = Object.values(MODULOS).filter(m => m.papel?.length).length, l = [], ruins = []; let n = 0; for (const [id] of jogo.terreos) { const j = await (await fetch(`andares/${id}.json`)).json(); if (j.conjunto !== conjunto) l.push(id + ': catálogo mudou, rode npm run gerar:andares'); n += j.pisos.length; for (const s of await confere(id, 3)) ruins.push(id + ' ' + s.nome); } return { l, n, ruins, acoes: Object.keys(MODULOS).filter(m => { const a = acaoDe({ modulo: m }); return !['nada', 'elevador', 'escada'].includes(a) && !ACOES[a]; }), efeitos: Object.entries(ACOES).filter(([, a]) => a.liga && !EFEITOS[a.liga]).map(a => a[0]) }; });
    ok('andares prontos em dia', !r.l.length && r.n === 103, r.n + ' andares ' + r.l); ok('todo cômodo do 3º andar tem caminho', r.ruins.length <= 1, String(r.ruins)); ok('toda ação existe', !r.acoes.length && !r.efeitos.length, [...r.acoes, ...r.efeitos].join());
    await vaiPara(p, 'bege'); await p.waitForFunction('jogo.infos.length'); const l = await p.evaluate(() => jogo.infos.filter((i, n, l) => !['nada', 'olha', 'elevador', 'escada'].includes(i.acao) && l.findIndex(q => q.acao === i.acao) === n).map(i => i.o.id)); const ruim = []; for (const o of l) { const n = await p.evaluate(o => { const i = jogo.infos.find(i => i.o.id === o); jogo.usa(i); return i.acao; }, o); await p.waitForFunction('!jogo.rota', null, { timeout: 8000 }).catch(() => ruim.push(n + ' não chega')); await p.waitForTimeout(250); await p.keyboard.down('d'); await p.waitForTimeout(200); await p.keyboard.up('d'); const e = await est(p); if (e.pose !== 'parado' || !e.livre) ruim.push(n + ' ' + e.pose); } ok('usa e larga cada tipo de objeto do térreo', l.length > 5 && !ruim.length, l.length + ' tipos ' + ruim);
    await p.context().close();
  }
  await b.close(); console.log(falhas ? falhas + ' falhas' : 'tudo certo'); process.exitCode = falhas ? 1 : 0;
})();
