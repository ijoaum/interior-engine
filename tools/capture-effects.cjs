// Capture the city block with effects enabled. Arguments: output path, query, optional jogo mode, wait in ms, and JavaScript.
// Set PORTA to override the editor port (8123 by default).
const { chromium } = require('playwright');
(async () => {
  const [
      ,
      ,
      destination = 'output/efeitos.png',
      query = '',
      mode = '',
      delayMs = '2500',
      script = '',
    ] = process.argv,
    b = await chromium.launch({
      channel: 'chrome',
      args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
    });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 760 } });
    p.on('pageerror', (e) => console.log('ERROR', e.stack));
    p.on(
      'console',
      (m) =>
        ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 1500)),
    );
    await p.goto(
      `http://127.0.0.1:${process.env.PORTA || 8123}/?` +
        (/(visual|qualidade)=/.test(query) ? '' : 'visual=2&') +
        query,
    );
    await p.waitForFunction('window.editor', null, { timeout: 60000 });
    await p.click('#abrequarteirao');
    await p.waitForFunction('window.fx?.refez', null, { timeout: 60000 });
    if (mode === 'jogo') {
      await p.click('#qjoga');
      await p.waitForFunction('window.jogo?.entradas.size > 0', null, { timeout: 60000 });
      await p.evaluate(() => {
        const a = document.querySelector('#jajuda');
        if (a) a.hidden = true;
      });
    }
    if (script) console.log(await p.evaluate(script));
    await p.waitForTimeout(+delayMs);
    console.log(
      await p.evaluate(() => ({
        gpu: ((g) =>
          g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL))(
          fx.S.render.getContext(),
        ),
        fps: fx.fps,
        escala: fx.escala,
        chamadas: fx.S.render.info.render.calls,
        quebrados: Object.entries(fx.modulos)
          .filter(([, m]) => m.quebrou)
          .map(([k]) => k),
      })),
    );
    await p.screenshot({ path: destination });
  } finally {
    await b.close();
  }
})();
