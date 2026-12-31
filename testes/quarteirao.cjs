// Quarteirão: abre, escolhe, muda andares e cor, grava, exporta, entra nos prédios e volta
const { chromium } = require('playwright'), V = require('gltf-validator'), fs = require('fs'); let falhas = 0; const ok = (n, v, x = '') => { if (!v) falhas++; console.log(v ? 'ok ' : 'FALHOU', n, x); };
(async () => {
  fs.mkdirSync('saida', { recursive: true }); const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const abre = async v => { const c = await b.newContext({ viewport: v }), p = await c.newPage(); p.on('pageerror', e => ok('sem erro de script', false, e.stack)); await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.editor', null, { timeout: 60000 }); return p; };
  const quadra = async p => { await p.click('#abrequarteirao'); await p.waitForFunction(() => !document.querySelector('#quarteirao').hidden && document.querySelector('#qnomes').children.length, null, { timeout: 60000 }); }, est = p => p.evaluate(async () => (await import('./quarteirao.js')).estado());
  await Promise.all([(async () => {
    const p = await abre({ width: 1300, height: 850 }); await quadra(p); const e = await est(p); ok('oito prédios com nome', await p.locator('#qnomes button').count() === 8); ok('peso', e.triangulos < 400000, e.triangulos + ' triângulos');
    await p.locator('#qnomes button', { hasText: 'Torre da esquina' }).click(); ok('ficha', /13 pavimentos, 39 m|13 pavimentos, 40 m/.test(await p.textContent('#qficha')), await p.textContent('#qficha .med'));
    await p.fill('#qandares', '20'); await p.locator('#qficha .cores button').nth(4).click(); ok('mudou', (await est(p)).mudou.esquina?.andares === 20 && !!(await est(p)).mudou.esquina?.cor);
    await p.waitForTimeout(1200); await p.screenshot({ path: 'saida/quarteirao-ficha.png' });
    const bytes = await p.evaluate(async () => { const g = await (await import('./quarteirao.js')).glb(); let s = ''; for (let i = 0; i < g.length; i += 32768) s += String.fromCharCode(...g.subarray(i, i + 32768)); return btoa(s); }), g = Buffer.from(bytes, 'base64'), r = await V.validateBytes(new Uint8Array(g)); fs.writeFileSync('saida/quarteirao.glb', g); ok('GLB válido', r.issues.numErrors === 0, `${(g.length / 1e6).toFixed(1)} MB, ${r.issues.numErrors} erros, ${r.issues.numWarnings} avisos`);
    await p.reload(); await p.waitForFunction('window.editor', null, { timeout: 60000 }); await quadra(p); ok('gravou', (await est(p)).mudou.esquina?.andares === 20);
    const c0 = (await est(p)).codigo; await p.click('#qsorteia'); await p.waitForFunction(async c => (await import('./quarteirao.js')).estado().codigo !== c, c0); ok('sorteou e manteve as mudanças', (await est(p)).mudou.esquina?.andares === 20);
    await p.locator('#qnomes button', { hasText: 'Torre da esquina' }).click(); await p.locator('#qficha button', { hasText: 'Voltar ao original' }).click(); ok('original', !(await est(p)).mudou.esquina); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); ok('Esc fecha', await p.locator('#quarteirao').isHidden());
  })(), (async () => {
    const p = await abre({ width: 1300, height: 850 }); await quadra(p); await p.locator('#qnomes button', { hasText: 'Torre azul' }).click(); const t = Date.now(); await p.getByText('Ver por dentro').click(); await p.waitForFunction(() => editor.estado().nome === 'Torre azul', null, { timeout: 120000 });
    const e = await p.evaluate(() => ({ n: editor.estado().predio.pilha.length, o: editor.estado().objetos.length, ruins: editor.estado().objetos.filter(o => !editor.cabe(o.id)).length })); ok('interior com 23 pavimentos', e.n === 23, JSON.stringify(e) + ` ${((Date.now() - t) / 1000).toFixed(1)} s`); ok('nada sobreposto', e.ruins === 0); await p.waitForTimeout(3000); await p.screenshot({ path: 'saida/quarteirao-dentro.png' });
    await p.click('#volta'); await p.waitForSelector('#quarteirao', { state: 'visible', timeout: 15000 }).catch(() => { }); ok('volta ao quarteirão', await p.locator('#quarteirao').isVisible());
   
  })(), (async () => { const p = await abre({ width: 390, height: 800 }); await quadra(p); await p.locator('#qnomes button', { hasText: 'Torre azul' }).click(); await p.waitForTimeout(1200); await p.screenshot({ path: 'saida/quarteirao-celular.png' }); ok('celular sem rolagem lateral', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); })()]);
  await b.close(); console.log(falhas ? falhas + ' falhas' : 'tudo certo'); process.exitCode = falhas ? 1 : 0;
})();
