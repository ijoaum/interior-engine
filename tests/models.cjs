// Places each catalog model in a room and saves two views to output/modelos-N.png.
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('node:path'),
  models = process.env.SITE_DIR === 'dist' ? '../dist/models' : '../assets/models',
  cat = JSON.parse(fs.readFileSync(path.join(__dirname, models, 'catalog.json'), 'utf8'));
fs.mkdirSync('output', { recursive: true });
(async () => {
  let browser;
  try {
    const requestedIds = process.argv[2]?.split(','),
      b = (browser = await chromium.launch({
        args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      })),
      p = await b.newPage({ viewport: { width: 1200, height: 900 } });
    let failures = 0;
    const reportError = (...t) => {
      failures++;
      console.log('ERROR', ...t);
    };
    p.on('pageerror', (e) => reportError(e.message));
    p.on(
      'console',
      (m) =>
        m.type() === 'error' &&
        !/fonts\.g|ERR_|favicon/.test(m.text() + m.location().url) &&
        reportError(m.text()),
    );
    await p.goto('http://127.0.0.1:8123/');
    await p.waitForFunction('window.editor', null, { timeout: 60000 });
    const r = await p.evaluate(
      async (cat) => {
        const T = await import('three'),
          { MODULOS, criarModulo, medidasDe } = await import('./src/assets/catalog.js'),
          { garante } = await import('./src/assets/model-loader.js'),
          results = [];
        for (const f of cat) {
          const m = f.substitui || 'modelo-' + f.id;
          try {
            if (!MODULOS[m]) throw Error('Model is missing from the catalog');
            await garante([m]);
          } catch (x) {
            results.push([f.id, x.message]);
            continue;
          }
          const g = criarModulo({ id: 'x', modulo: m }),
            c = new T.Box3().setFromObject(g),
            t = c.getSize(new T.Vector3()),
            d = medidasDe({ modulo: m }),
            difference = Math.max(
              Math.abs(t.x * 100 - d.largura),
              Math.abs(t.z * 100 - d.profundidade),
              Math.abs(t.y * 100 - d.altura),
              Math.abs(c.min.y * 100),
            );
          if (difference > 1) {
            results.push([
              f.id,
              `The mesh differs by ${difference.toFixed(1)} cm from the catalog dimensions`,
            ]);
            continue;
          }
          editor.troca({
            versao: 3,
            comodo: { largura: 800, profundidade: 800, altura: 300 },
            objetos: [{ id: 'a', modulo: m, x: 400, y: 400, giro: 0 }],
          });
          const n = (await editor.glb()).length;
          results.push([f.id, '', n]);
        }
        return results;
      },
      cat.filter((f) => !requestedIds || requestedIds.includes(f.id)),
    );
    for (const [id, x] of r) x ? reportError(id, x) : console.log('ok', id);
    // Capture six models per image, with three-quarter views above and front views below.
    const validModels = r.filter((q) => !q[1]).map((q) => cat.find((f) => f.id === q[0]));
    await p.setViewportSize({ width: 1200, height: 640 });
    for (let i = 0; i < validModels.length; i += 6) {
      await p.evaluate(
        async (l) => {
          const T = await import('three'),
            { criarModulo, medidasDe } = await import('./src/assets/catalog.js'),
            R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
          R.setSize(1200, 640);
          R.setClearColor('#dfe3e6');
          R.autoClear = false;
          R.setScissorTest(true);
          document.getElementById('folha')?.remove();
          const F = document.createElement('div');
          F.id = 'folha';
          F.style =
            'position:fixed;inset:0;z-index:99;color:#111;background:#fff;font:14px sans-serif';
          F.append(R.domElement);
          document.body.append(F);
          l.forEach((f, k) => {
            const m = f.substitui || 'modelo-' + f.id,
              s = new T.Scene(),
              g = criarModulo({ id: 'x', modulo: m }),
              d = medidasDe({ modulo: m }),
              c = new T.Vector3(0, d.altura / 200, 0),
              q = (Math.hypot(d.largura, d.profundidade, d.altura) / 200) * 1.05,
              keyLight = new T.DirectionalLight('#fff4e6', 1.7);
            keyLight.position.set(0.6, 3, 2.2);
            s.add(g, keyLight, new T.HemisphereLight('#fff', '#b9b2a8', 2.3));
            [
              [10, 8.2, 10],
              [0, 0, 10],
            ].forEach((v, n) => {
              const cam = new T.OrthographicCamera(-q, q, q * 1.5, -q * 1.5, 0.01, 99);
              cam.position.set(...v).add(c);
              cam.lookAt(c);
              R.setViewport(k * 200, n ? 10 : 330, 200, 300);
              R.setScissor(k * 200, n ? 10 : 330, 200, 300);
              R.clear();
              R.render(s, cam);
            });
            const t = document.createElement('div');
            t.style = `position:absolute;left:${k * 200 + 6}px;top:4px;width:188px`;
            t.textContent = `${f.nome} (${[d.largura, d.profundidade, d.altura].join(' x ')} cm)`;
            F.append(t);
          });
          R.forceContextLoss && setTimeout(() => R.dispose(), 0);
        },
        validModels.slice(i, i + 6),
      );
      await p.screenshot({ path: `output/modelos-${i / 6 + 1}.png` });
    }
    console.log(
      `${validModels.length} models passed, ${failures} errors. Screenshots in output/modelos-*.png`,
    );
    process.exitCode = failures ? 1 : 0;
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
