// Run node tests/random.cjs casa|comodo|predio count to generate random parameters and look for defects.
const { chromium } = require('playwright');
(async () => {
  let browser;
  try {
    const [, , kind = 'casa', count = 60, startIndex = 0] = process.argv;
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const p = await b.newPage({ viewport: { width: 200, height: 150 } });
    p.on('pageerror', (error) => {
      console.error(error);
      process.exitCode = 1;
    });
    await p.goto('http://127.0.0.1:8123/');
    await p.waitForFunction('window.editor', null, { timeout: 20000 });
    console.log(
      await p.evaluate(
        async ([kind, count, startIndex]) => {
          const P = await import('./src/generation/procedural.js'),
            { MODULOS } = await import('./src/assets/catalog.js');
          const R = P.sorteio('fuzz' + startIndex),
            out = [],
            diagnosticCounts = {},
            t0 = performance.now();
          let ok = 0,
            completed = 0,
            slowestMs = 0,
            objectCount = 0,
            misplacedCount = 0;
          const recordIssue = (k, params) => {
            diagnosticCounts[k] = (diagnosticCounts[k] || 0) + 1;
            if (diagnosticCounts[k] <= 2) out.push(k + '  ' + JSON.stringify(params));
          };
          for (let i = 0; i < count && performance.now() - t0 < 50000; i++) {
            const base = {
              codigo: 'f' + startIndex + '-' + i,
              tema: R.de(['', ...Object.keys(P.TEMAS)]),
              mobilia: R.de(['pouca', 'media', 'cheia']),
              tamanho: R.de(['compacta', 'media', 'ampla']),
            };
            let params, r;
            const t = performance.now();
            if (kind === 'comodo') {
              const roomType = R.de(Object.keys(P.TIPOS)),
                [, w, d] = P.TIPOS[roomType];
              params = {
                ...base,
                tipo: roomType,
                largura: R.d(w * 0.8, w * 1.3),
                profundidade: R.d(d * 0.85, d * 1.3),
              };
              r = P.geraComodo(params);
            } else if (kind === 'casa') {
              const q = R.i(1, 6);
              params = {
                ...base,
                quartos: q,
                suites: R.i(0, q),
                banheiros: R.i(1, 3),
                lavabo: R.chance(0.4),
                closet: R.chance(0.4),
                escritorio: R.chance(0.4),
                despensa: R.chance(0.3),
                lavanderia: R.chance(0.8),
                varanda: R.chance(0.6),
                criancas: R.chance(0.5),
                cozinha: R.de(['aberta', 'fechada', 'sorteio']),
              };
              r = P.geraCasa(params);
            } else {
              params = {
                ...base,
                andares: R.i(1, 12),
                aptosDe: R.i(1, 8),
                aptosAte: R.i(1, 8),
                quartosDe: R.i(0, 4),
                quartosAte: R.i(0, 4),
                suitesApto: R.i(0, 2),
                criancas: R.chance(0.5),
                variacao: R.de(['iguais', 'alguns', 'todos']),
                lazer: R.chance(0.5),
              };
              r = await P.geraPredio(params);
            }
            slowestMs = Math.max(slowestMs, performance.now() - t);
            let issueCount = r.rel.length;
            for (const x of new Set(r.rel))
              recordIssue('Generator report: ' + x.replace(/ \d/g, ' #'), params);
            const e = r.estado,
              L = e.predio ? e.predio.tipos.map((t) => (t.salas ? t : e)) : [e];
            for (const t of L) {
              editor.troca({
                versao: 3,
                estilo: 'atlas',
                comodo: e.comodo,
                salas: t.salas,
                objetos: t.objetos,
              });
              const v = editor.estado();
              objectCount += v.objetos.length;
              if (v.objetos.length !== t.objetos.length)
                recordIssue('Missing objects ' + (t.objetos.length - v.objetos.length), params);
              const misplaced = v.objetos.filter((o) => !editor.cabe(o.id));
              misplacedCount += misplaced.length;
              for (const o of misplaced)
                if (/porta|janela|cama|sofa|vaso-|elevador|escada|geladeira|fogao/.test(o.modulo)) {
                  recordIssue('Does not fit ' + o.modulo, params);
                  issueCount++;
                }
              if (t.salas) {
                const rooms = t.salas;
                for (let i = 0; i < rooms.length; i++)
                  for (let j = 0; j < i; j++) {
                    const a = rooms[i],
                      b = rooms[j];
                    if (
                      a.x < b.x + b.largura + 9 &&
                      b.x < a.x + a.largura + 9 &&
                      a.y < b.y + b.profundidade + 9 &&
                      b.y < a.y + a.profundidade + 9
                    ) {
                      recordIssue('Overlapping rooms ' + a.nome + '/' + b.nome, params);
                      issueCount++;
                    }
                  }
                for (const o of v.objetos)
                  if (/^janela/.test(o.modulo)) {
                    const s = rooms.find((s) => s.id === o.sala),
                      g = o.giro,
                      d = g === 0 ? [0, -1] : g === 180 ? [0, 1] : g === 90 ? [-1, 0] : [1, 0],
                      x = s.x + (g === 90 ? 0 : g === 270 ? s.largura : o.x) + d[0] * 20,
                      y = s.y + (g === 0 ? 0 : g === 180 ? s.profundidade : o.y) + d[1] * 20;
                    if (
                      rooms.some(
                        (q) =>
                          q !== s &&
                          x > q.x &&
                          x < q.x + q.largura &&
                          y > q.y &&
                          y < q.y + q.profundidade,
                      )
                    ) {
                      recordIssue('Blocked window ' + s.nome, params);
                      issueCount++;
                    }
                  }
              }
            }
            completed++;
            if (!issueCount) ok++;
          }
          const summary =
            `${kind}: ${ok} of ${completed} passed. Slowest: ${Math.round(slowestMs)} ms. ${objectCount} objects, ${misplacedCount} small objects removed\n` +
            Object.entries(diagnosticCounts)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 30)
              .map((x) => x[1] + 'x ' + x[0])
              .join('\n') +
            '\n' +
            out.slice(0, 8).join('\n');
          if (ok !== count) throw new Error(summary);
          return summary;
        },
        [kind, +count, startIndex],
      ),
    );
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
