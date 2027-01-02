const { chromium } = require('playwright');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
    }));
    const p = await b.newPage();
    p.on('pageerror', (error) => {
      console.error(error);
      process.exitCode = 1;
    });
    await p.goto('http://127.0.0.1:8123/');
    await p.waitForFunction('window.editor', null, { timeout: 30000 });
    console.log(
      await p.evaluate(async () => {
        const { PRONTOS, GRUPOS_PRONTOS } = await import('./src/generation/templates/presets.js'),
          { MODULOS } = await import('./src/assets/catalog.js');
        const s = document.getElementById('prontos'),
          out = [],
          u = new Set();
        const galleryEntries = Object.values(GRUPOS_PRONTOS).flat();
        out.push(
          'Missing from the gallery: ' +
            Object.keys(PRONTOS).filter((x) => !galleryEntries.includes(x)) +
            ' / Missing presets: ' +
            galleryEntries.filter((x) => !PRONTOS[x]),
        );
        for (const [n, f] of Object.entries(PRONTOS)) {
          const preset = f();
          preset.objetos.forEach((o) => {
            u.add(o.modulo);
            if (!MODULOS[o.modulo]) out.push('MISSING MODULE ' + o.modulo);
            for (const [k, v] of Object.entries(o.materiais))
              if (!MODULOS[o.modulo].materiais[k]?.[2].includes(v))
                out.push(`${n} material ${o.modulo}.${k}=${v}`);
          });
          editor.monta(n);
          await new Promise((r) => setTimeout(r, 30));
          const e = editor.estado();
          if (e.objetos.length !== preset.objetos.length)
            out.push(
              n +
                ' lost ' +
                preset.objetos
                  .filter((o) => !e.objetos.some((q) => q.id === o.id))
                  .map((o) => o.modulo),
            );
          const misplaced = e.objetos.filter((o) => !editor.cabe(o.id));
          if (misplaced.length) {
            const d = misplaced.map(
              (o) =>
                `${o.modulo}@${Math.round(o.x)},${Math.round(o.y)}${o.sobre ? '^' + e.objetos.find((q) => q.id === o.sobre).modulo : ''}`,
            );
            out.push(n + ': ' + d.join('  '));
          }
        }
        out.push(
          'UNUSED MODULES ' +
            Object.entries(MODULOS)
              .filter(([i, M]) => !M.oculto && !M.atlas && !u.has(i))
              .map((x) => x[0]),
        );
        out.push(Object.keys(PRONTOS).length + ' rooms');
        return out.join('\n');
      }),
    );
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
