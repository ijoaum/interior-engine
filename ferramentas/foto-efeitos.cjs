// Foto do quarteirão com os efeitos: node ferramentas/foto-efeitos.cjs saida/x.png "hora=17&chuva=0&so=ceu" [jogo] [espera ms] [js para rodar antes da foto]
// A variável PORTA troca a porta do editor (padrão 8123).
const { chromium } = require('playwright');
(async () => {
  const [, , arq = 'saida/efeitos.png', q = '', modo = '', ms = '2500', js = ''] = process.argv, b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); p.on('pageerror', e => console.log('ERRO', e.stack)); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 1500)));
  await p.goto(`http://127.0.0.1:${process.env.PORTA || 8123}/?` + (/(visual|qualidade)=/.test(q) ? '' : 'visual=2&') + q); await p.waitForFunction('window.editor', null, { timeout: 60000 }); await p.click('#abrequarteirao'); await p.waitForFunction('window.fx?.refez', null, { timeout: 60000 });
  if (modo === 'jogo') { await p.click('#qjoga'); await p.waitForFunction('window.jogo?.entradas.size > 0', null, { timeout: 60000 }); await p.evaluate(() => { const a = document.querySelector('#jajuda'); if (a) a.hidden = true; }); }
  if (js) console.log(await p.evaluate(js)); await p.waitForTimeout(+ms); console.log(await p.evaluate(() => ({ gpu: (g => g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL))(fx.S.render.getContext()), fps: fx.fps, escala: fx.escala, chamadas: fx.S.render.info.render.calls, quebrados: Object.entries(fx.modulos).filter(([, m]) => m.quebrou).map(([k]) => k) })));
  await p.screenshot({ path: arq }); await b.close();
})();
