// Modos de parede (Inteiras, Automático, Cortadas e Baixas) no editor, dentro de um prédio do quarteirão e no jogo
const { chromium } = require('playwright'); let falhas = 0; const ok = (n, v, x = '') => { if (!v) falhas++; console.log(v ? 'ok ' : 'FALHOU', n, x); };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), CASA = 'Casa de 2 quartos (1 suíte)', CHAVE = 'editor-paredes-v1';
  // cego: não desenha, só simula, porque o desenho por software é lento
  const abre = async (v = { width: 1200, height: 800 }, guardado, op = {}) => {
    const p = await (await b.newContext({ viewport: v, ...op })).newPage(); p.on('pageerror', e => ok('sem erro de script', false, e.stack));
    await p.addInitScript(([k, m]) => { if (m && !localStorage.getItem(k)) localStorage.setItem(k, m); for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = WebGL2RenderingContext.prototype[n]; WebGL2RenderingContext.prototype[n] = function (...a) { if (!window.cego) return f.apply(this, a); }; } }, [CHAVE, guardado]);
    await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.editor', null, { timeout: 60000 }); await p.evaluate(async () => { window.cego = true; const { Muros } = await import('./modulos.js'), f = Muros.prototype.poe; Muros.prototype.poe = function (...a) { if (this.tampa || !window.dentro) { window.muros = this; window.dentro = !!this.tampa; } return f.apply(this, a); }; }); return p;
  };
  // muros: o conjunto do editor ou, depois de entrar num prédio, o do andar (o editor continua vivo por trás).
  // alturas das paredes desse conjunto, depois da transição
  const calma = p => p.waitForFunction('!window.muros || [...muros.por.values()].every(w => w.v === w.alvo)', null, { timeout: 20000 }), modo = async (p, m) => { await p.evaluate(m => editor.paredes(m), m); await calma(p); };
  const alturas = p => p.evaluate(() => { const l = muros.fixos.filter(w => w.paredes.length); return { total: l.length, baixas: l.filter(w => !w.v).length, some: l.every(w => w.objs.every(q => q.o.visible === w.v > 0)), rodape: muros.g.visible }; });
  const menu = async (p, botao, nome) => { await p.click(botao); await p.locator(botao + '-menu [role=menuitemradio]', { hasText: nome }).click(); await calma(p); };

  const editor = async () => {
    const p = await abre(); await p.evaluate(n => editor.monta(n), CASA); await calma(p); ok('começa no Automático', (await p.evaluate(() => editor.paredes().modo)) === 'automatico');
    const auto = await alturas(p); ok('automático: as da frente baixam e as de trás ficam', auto.baixas > 0 && auto.baixas < auto.total && auto.some && auto.rodape, JSON.stringify(auto));
    await modo(p, 'inteiras'); const cheias = await alturas(p), glb = () => p.evaluate(async () => { const g = new Uint8Array(await editor.glb()); return [g.length, ...new Uint8Array(await crypto.subtle.digest('SHA-1', g))].join(); }), antes = await glb(); ok('inteiras: nenhuma baixa', cheias.baixas === 0, JSON.stringify(cheias));
    const sob = () => p.evaluate(() => editor.estado().objetos.map(o => { const [x, y] = editor.tela(o.id); return editor.sob(x, y).objeto === o.id ? o.id : ''; })), atras = await sob();
    await modo(p, 'baixas'); const planta = await alturas(p), livre = await sob(), ganhou = livre.filter((o, i) => o && !atras[i]).length; ok('baixas: todas no rodapé', planta.baixas === planta.total && planta.some, JSON.stringify(planta)); ok('parede em pé tapa o clique, parede baixa não', ganhou > 5 && atras.some(Boolean), ganhou + ' móveis liberados');
    await modo(p, 'cortadas'); ok('cortadas: sem os rodapés novos', !(await alturas(p)).rodape); ok('o GLB não muda com o modo', await glb() === antes);
    // cada parede anda aos poucos, sem pular
    await modo(p, 'inteiras'); const passos = await p.evaluate(async () => { const v = []; editor.paredes('baixas'); const w = muros.fixos[0]; while (w.v !== w.alvo) { v.push(w.v); await new Promise(f => requestAnimationFrame(f)); } return [...v, w.v]; }); ok('a transição é gradual', passos.some(v => v > 0 && v < 1) && passos.every((v, i) => !i || v <= passos[i - 1]), passos.map(v => v.toFixed(2)).join(' '));
    const base = await p.evaluate(() => {
      const w = muros.fixos.find(w => w.paredes.some(m => m.cheios.length));
      const m = w.paredes.find(m => m.cheios.length), t = muros.pes.instanceMatrix.array, k = m.ip * 16;
      const antes = w.v;
      try {
        for (const v of [.01, .25, .5, .9, 1]) {
          w.v = v; muros.aplica(w);
          if (v === 1 ? t[k + 5] !== 0 : Math.abs(t[k + 13] + t[k + 5] / 2 + .08 * w.objs[0].o.scale.y) > 1e-6) return false;
        }
        w.v = 0; muros.aplica(w);
        return Math.abs(t[k + 13] + t[k + 5] / 2 - .11) < 1e-6;
      } finally { w.v = antes; muros.aplica(w); }
    });
    ok('durante a transição o pé termina onde a parede começa', base);
    // um cômodo só: baixam duas paredes em cada uma das quatro posições da câmera
    await modo(p, 'automatico'); await p.evaluate(() => editor.abre('q2')); const giros = []; for (let i = 0; i < 4; i++) { await calma(p); giros.push((await p.evaluate(() => editor.paredes().baixas)).filter(k => k.startsWith('q2:')).map(k => k.split(':')[1]).sort().join('+')); await p.click('#gira2'); await p.waitForTimeout(400); } ok('girar troca as duas da frente', new Set(giros).size === 4 && giros.every(g => g.split('+').length === 2), giros.join(' '));
    await p.evaluate(() => editor.abre(null)); const sala = await p.evaluate(() => { const s = editor.estado().salas.find(s => s.id === 'q2'); return editor.ponto(s.x + s.largura / 2, s.y + s.profundidade / 2); }); await p.mouse.move(...sala, { steps: 3 }); await p.waitForTimeout(600); await calma(p); const um = await alturas(p); ok('com o cursor num cômodo, só baixam as que tapam ele', um.baixas > 0 && um.baixas < auto.baixas, um.baixas + ' de ' + um.total);
    // menu pelo teclado e escolha gravada
    await p.focus('#paredes'); await p.keyboard.press('Enter'); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await calma(p); ok('menu pelo teclado', (await p.evaluate(k => [editor.paredes().modo, localStorage.getItem(k), document.querySelector('#paredes').ariaLabel].join(), CHAVE)) === 'baixas,baixas,Paredes: Baixas');
    await p.reload(); await p.waitForFunction('window.editor', null, { timeout: 60000 }); ok('a escolha fica gravada', (await p.evaluate(() => editor.paredes().modo)) === 'baixas'); await p.close();
  };
  const guardado = async () => {
    const p = await abre({ width: 390, height: 844 }, 'qualquer', { reducedMotion: 'reduce' }); ok('valor gravado inválido vira Automático', (await p.evaluate(() => editor.paredes().modo)) === 'automatico'); await p.evaluate(n => editor.monta(n), CASA);
    ok('com menos movimento, sem transição', await p.evaluate(() => { editor.paredes('baixas'); return muros.fixos.every(w => w.v === 0); })); await p.evaluate(() => { document.querySelector('#gerar').hidden = true; }); await p.click('#paredes'); ok('menu cabe no celular', await p.evaluate(() => { const r = document.querySelector('#paredes-menu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && document.documentElement.scrollWidth <= innerWidth; })); await p.close();
  };
  const jogo = async () => {
    const p = await abre({ width: 1000, height: 700 }); await p.click('#abrequarteirao'); await p.waitForSelector('#qnomes button', { timeout: 60000 }); await p.evaluate(async () => (await import('./quarteirao.js')).abrePredio('azul', 5)); await p.waitForFunction('window.dentro', null, { timeout: 60000 }); await calma(p);
    const conta = async nome => { await menu(p, '#qparedes', nome); return alturas(p); }, auto = await alturas(p), cheias = await conta('Inteiras'), planta = await conta('Baixas'); ok('dentro do prédio', auto.baixas > 0 && auto.baixas < auto.total && !cheias.baixas && planta.baixas === planta.total && planta.some, [auto.baixas, cheias.baixas, planta.baixas, 'de', planta.total, 'grupos'].join(' ')); await menu(p, '#qparedes', 'Automático');
    await p.click('#qjoga'); await p.waitForFunction('window.jogo?.terreos.size === 8', null, { timeout: 60000 }); await p.evaluate(async () => { jogo.rapido = 4; const e = jogo.entradas.get('azul'), q = jogo.rotaAte(e.x, e.z).at(-1); jogo.pos.x = q[0]; jogo.pos.z = q[1]; await new Promise(f => setTimeout(f, 500)); const s = jogo.terreos.get('azul').infos.find(i => i.o.modulo === 'elevador'), r = jogo.rotaAte(s.X + 1.3 * Math.sin(s.t), s.Z + 1.3 * Math.cos(s.t)).at(-1); jogo.pos.x = r[0]; jogo.pos.z = r[1]; });
    await p.waitForFunction('jogo.infos.length && jogo.andar', null, { timeout: 30000 }); await p.waitForTimeout(900); await calma(p); const l = []; for (let i = 0; i < 4; i++) { const r = await alturas(p); l.push([await p.evaluate(async () => (await import('./modulos.js')).modoParede()), r.baixas, r.total, r.rodape, r.some]); await p.keyboard.press('p'); await p.waitForTimeout(900); await calma(p); }
    const por = Object.fromEntries(l.map(([m, ...r]) => [m, r])); ok('tecla P no jogo passa pelos quatro modos', Object.keys(por).length === 4 && por.inteiras[0] === 0 && por.baixas[0] === por.baixas[1] && por.automatico[0] > 0 && por.automatico[0] === por.cortadas[0] && !por.cortadas[2] && l.every(r => r[4]), JSON.stringify(por));
    ok('portas somem com a parede', await p.evaluate(async () => { const { mudaParede } = await import('./modulos.js'); mudaParede('baixas'); await new Promise(f => setTimeout(f, 1500)); const baixas = jogo.portas.every(p => !p.g.visible) && jogo.lotesPortas.every(q => !q.count); mudaParede('inteiras'); await new Promise(f => setTimeout(f, 1500)); return jogo.portas.length > 0 && baixas && jogo.portas.every(p => p.g.visible) && jogo.lotesPortas.length > 0 && jogo.lotesPortas.every(q => q.count === q.instanceMatrix.count); })); await p.close();
  };
  await editor(); await guardado(); await jogo(); await b.close(); console.log(falhas ? falhas + ' falhas' : 'tudo certo'); process.exit(falhas ? 1 : 0);
})();
