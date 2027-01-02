// Checks each floor type for collisions, overlapping rooms, and blocked windows, then captures screenshots.
const { chromium } = require('playwright');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const openPage = async () => {
      const p = await b.newPage({ viewport: { width: 1500, height: 1000 } });
      p.on('pageerror', (error) => {
        console.error(error);
        process.exitCode = 1;
      });
      await p.goto('http://127.0.0.1:8123/');
      await p.waitForFunction('window.editor', null, { timeout: 15000 });
      await p.addStyleTag({
        content:
          'claude-header{visibility:hidden}footer,#cam,#ficha,#aviso{display:none!important}',
      });
      return p;
    };
    const p0 = await openPage();
    const ids = await p0
      .evaluate(async () =>
        Object.keys((await import('./src/generation/building-assembly.js')).ANDARES),
      )
      .then((l) => (process.argv[2] ? l.filter((x) => process.argv[2].split(',').includes(x)) : l));
    const p = p0;
    while (ids.length) {
      const id = ids.shift();
      console.log(
        id,
        await p.evaluate(async (id) => {
          const { montaAndar } = await import('./src/generation/building-assembly.js'),
            { MODULOS, medidasDe } = await import('./src/assets/catalog.js');
          const A = montaAndar(id);
          editor.troca({
            versao: 3,
            estilo: 'atlas',
            nome: A.nome,
            comodo: { largura: 1000, profundidade: 1000, altura: 270 },
            salas: A.salas,
            objetos: A.objetos,
          });
          const e = editor.estado(),
            out = [A.salas.length + ' salas ' + e.objetos.length + '/' + A.objetos.length];
          const misplaced = e.objetos.filter((o) => !editor.cabe(o.id));
          if (misplaced.length)
            out.push(
              'DOES NOT FIT ' +
                misplaced.map((o) => o.modulo + '@' + (o.sala || o.sobre)).join(','),
            );
          const rooms = e.salas;
          for (let i = 0; i < rooms.length; i++)
            for (let j = 0; j < i; j++) {
              const a = rooms[i],
                b = rooms[j];
              if (
                a.x < b.x + b.largura + 9 &&
                b.x < a.x + a.largura + 9 &&
                a.y < b.y + b.profundidade + 9 &&
                b.y < a.y + a.profundidade + 9
              )
                out.push('OVERLAP ' + a.id + ' ' + b.id);
            }
          for (const o of e.objetos)
            if (MODULOS[o.modulo].apoio === 'abertura') {
              const s = rooms.find((s) => s.id === o.sala),
                L = medidasDe(o).largura / 2,
                g = o.giro,
                d = g === 0 ? [0, -1] : g === 180 ? [0, 1] : g === 90 ? [-1, 0] : [1, 0],
                x = s.x + (g === 90 ? 0 : g === 270 ? s.largura : o.x),
                y = s.y + (g === 0 ? 0 : g === 180 ? s.profundidade : o.y);
              let distance = 999;
              for (let k = 8; k < 200 && distance === 999; k += 4)
                for (const t of [-L + 4, 0, L - 4]) {
                  const X = x + d[0] * k + (d[1] ? t : 0),
                    Y = y + d[1] * k + (d[0] ? t : 0);
                  if (
                    rooms.some(
                      (q) =>
                        q !== s &&
                        X > q.x &&
                        X < q.x + q.largura &&
                        Y > q.y &&
                        Y < q.y + q.profundidade,
                    )
                  ) {
                    distance = k;
                    break;
                  }
                }
              const isWindow = /^janela/.test(o.modulo);
              if (isWindow && distance < 90)
                out.push('BLOCKED WINDOW ' + o.sala + ' ' + g + ' at ' + distance);
              if (!isWindow && distance > 12 && !/terreo/.test(id))
                out.push(
                  'DOOR LEADS OUTSIDE ' + o.modulo + ' ' + o.sala + ' ' + g + ' ' + distance,
                );
            }
          return out.join('\n   ');
        }, id),
      );
      await p.waitForTimeout(500);
      await p.screenshot({ path: `output/andar-${id}.png`, timeout: 60000 });
    }
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
