// Mede o desempenho do quarteirão em cenas fixas, em 1920x1080, com o Chrome e a placa de vídeo. O editor precisa estar servido.
// node tools/measure.cjs [quality] [port] [scenes]   Example: node tools/measure.cjs alta 8123 geral,rua
// Ou pelas variáveis QUALIDADE (desligada, baixa, media, alta, maxima), PORTA, CENAS, QUADROS (padrão 300), RODADAS (padrão 3) e JSON=1, que imprime também os números crus.
// Frame time is uncapped. JS measures CPU time within requestAnimationFrame. GPU timings use EXT_disjoint_timer_query_webgl2.
// O tempo da gpu vai do primeiro ao último comando do quadro: quando o processador é o limite, inclui a espera por ele.
// Cada cena roda RODADAS vezes e vale a de menor mediana, a menos atrapalhada por outros programas. Mesmo assim, compare com a máquina parada.
// Chamadas e triângulos somam o quadro inteiro, com sombras e pós-processamento, e são a média de 60 quadros.
const { chromium } = require('playwright');
const QUAL = process.argv[2] || process.env.QUALIDADE || 'maxima',
  PORTA = process.argv[3] || process.env.PORTA || 8123,
  QUADROS = +process.env.QUADROS || 300,
  RODADAS = +process.env.RODADAS || 3;
const CENAS = {
  geral: ['Overview', 'hora=17&chuva=0'],
  jogo: ['Jogo isométrico', 'hora=17&chuva=0', 'jogo'],
  rua: ['Street in third person', 'hora=17&chuva=0', 'rua'],
  chuva: ['Noite com chuva, 3ª pessoa', 'hora=22&chuva=1', 'rua'],
  andar: ['Floor interior', 'hora=17&chuva=0', 'andar'],
};
const quais = (process.argv[4] || process.env.CENAS || Object.keys(CENAS).join()).split(',');
if (
  !['desligada', 'baixa', 'media', 'alta', 'maxima'].includes(QUAL) ||
  quais.some((c) => !CENAS[c])
) {
  console.error('Unknown quality preset or scene. Scenes: ' + Object.keys(CENAS));
  process.exit(1);
}

// Roda antes da página: embrulha requestAnimationFrame para medir cada quadro
function installFrameProbe() {
  const raf = window.requestAnimationFrame.bind(window),
    M = (window.medidor = { quadros: [], js: [], gpu: [], fila: [], falta: 0, antes: 0 });
  // Mais de um pedido no mesmo quadro (o editor também anima) soma em js[t]
  window.requestAnimationFrame = (f) =>
    raf((t) => {
      if (!M.falta) {
        f(t);
        return;
      }
      const novo = t !== M.t;
      if (novo) {
        M.t = t;
        const a = performance.now();
        if (M.antes) {
          M.quadros.push(a - M.antes);
          M.js.push(0);
          M.falta--;
        }
        M.antes = a;
      }
      const { gl, ext } = M,
        q = ext && M.antes && gl.createQuery();
      if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const a = performance.now();
      try {
        f(t);
      } finally {
        if (M.js.length) M.js[M.js.length - 1] += performance.now() - a;
        if (q) {
          gl.endQuery(ext.TIME_ELAPSED_EXT);
          M.fila.push([q, M.js.length]);
        }
      }
      while (M.fila.length && gl.getQueryParameter(M.fila[0][0], gl.QUERY_RESULT_AVAILABLE))
        M.colhe();
    });
  M.colhe = () => {
    const [q, i] = M.fila.shift(),
      { gl, ext } = M;
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
      M.gpu[i] = (M.gpu[i] || 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(q);
  };
}
async function measureScene([QUADROS, RODADAS]) {
  const M = window.medidor,
    gl = (M.gl = fx.S.render.getContext());
  M.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const dorme = (ms) => new Promise((f) => setTimeout(f, ms));
  const parte = (l, p) => {
    l = l.filter(Number.isFinite).sort((a, b) => a - b);
    return l.length ? l[Math.min(l.length - 1, Math.floor(l.length * p))] : null;
  };
  let tempo = null;
  for (let r = 0; r < RODADAS; r++) {
    M.quadros = [];
    M.js = [];
    M.gpu = [];
    M.antes = 0;
    M.falta = QUADROS;
    while (M.falta) await dorme(50);
    for (let i = 0; i < 40 && M.fila.length; i++) {
      await dorme(25);
      while (M.fila.length && gl.getQueryParameter(M.fila[0][0], gl.QUERY_RESULT_AVAILABLE))
        M.colhe();
    }
    M.fila.length = 0;
    const m = {
      mediana: parte(M.quadros, 0.5),
      p95: parte(M.quadros, 0.95),
      js: parte(M.js, 0.5),
      jsP95: parte(M.js, 0.95),
      gpu: parte(M.gpu, 0.5),
      gpuP95: parte(M.gpu, 0.95),
    };
    if (!tempo || m.mediana < tempo.mediana) tempo = m;
  }
  // Contagem à parte, para não pesar no tempo
  let chamadas = 0,
    tri = 0;
  const soma = (modo, n, k = 1, chamada = true) => {
      if (chamada) chamadas++;
      if (modo === gl.TRIANGLES) tri += (n / 3) * k;
      else if (modo === gl.TRIANGLE_STRIP) tri += Math.max(0, n - 2) * k;
    },
    nomes = {
      drawElements: (a) => soma(a[0], a[1]),
      drawArrays: (a) => soma(a[0], a[2]),
      drawRangeElements: (a) => soma(a[0], a[3]),
      drawElementsInstanced: (a) => soma(a[0], a[1], a[4]),
      drawArraysInstanced: (a) => soma(a[0], a[2], a[3]),
    };
  for (const n in nomes) {
    const f = gl[n];
    gl[n] = function (...a) {
      nomes[n](a);
      return f.apply(gl, a);
    };
  }
  const multi = gl.getExtension('WEBGL_multi_draw'),
    original = multi?.multiDrawElementsWEBGL;
  if (original)
    multi.multiDrawElementsWEBGL = function (
      modo,
      contagens,
      inicio,
      tipo,
      deslocamentos,
      base,
      total,
    ) {
      chamadas++;
      for (let i = 0; i < total; i++) soma(modo, contagens[inicio + i], 1, false);
      return original.apply(this, arguments);
    };
  const desenha = fx.desenha;
  let n = 0;
  await new Promise((ok) => {
    chamadas = tri = 0;
    fx.desenha = () => {
      desenha();
      if (++n === 60) {
        fx.desenha = desenha;
        ok();
      }
    };
    fx.S.sujo = true;
    const cutuca = setInterval(() => {
      if (n >= 60) clearInterval(cutuca);
      fx.S.sujo = true;
    }, 5);
  });
  for (const k in nomes) delete gl[k];
  if (original) multi.multiDrawElementsWEBGL = original;
  const i = fx.S.render.info,
    c = fx.S.canvas;
  return {
    ...tempo,
    chamadas: Math.round(chamadas / 60),
    triangulos: Math.round(tri / 60),
    programas: i.programs.length,
    texturas: i.memory.textures,
    geometrias: i.memory.geometries,
    tela: c.width + 'x' + c.height,
    quebrados: Object.keys(fx.modulos).filter((k) => fx.modulos[k].quebrou),
  };
}
(async () => {
  const b = await chromium.launch({
      channel: 'chrome',
      args: [
        '--use-angle=d3d11',
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--disable-gpu-vsync',
        '--disable-frame-rate-limit',
      ],
    }),
    linhas = [],
    crus = {};
  let placa = '';
  try {
    for (const c of quais) {
      const [nome, q, modo] = CENAS[c],
        x = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }),
        p = await x.newPage();
      p.on('pageerror', (e) => {
        console.error('Error in ' + nome, e.stack);
        process.exitCode = 1;
      });
      await p.addInitScript(installFrameProbe);
      await p.goto(`http://127.0.0.1:${PORTA}/?qualidade=${QUAL}&${q}`);
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      await p.click('#abrequarteirao');
      await p.waitForFunction('window.fx?.predef', null, { timeout: 60000 });
      if (modo === 'jogo' || modo === 'rua') {
        await p.click('#qjoga');
        await p.waitForFunction('window.jogo?.terreos.size === 8', null, { timeout: 60000 });
        if (modo === 'rua') await p.click('#jcamera');
      }
      if (modo === 'andar') {
        await p.locator('#qnomes button', { hasText: 'Torre azul' }).evaluate((e) => e.click());
        await p.getByText('Ver por dentro').click();
        await p.waitForFunction(
          async () => (await import('./src/world/city-block.js')).estado().dentro?.pronto,
          null,
          { timeout: 60000 },
        );
      }
      // Na Desligada a página só desenha quando algo muda: aqui ela desenha sempre. A resolução fica no teto da qualidade.
      await p.evaluate(() => {
        fx.q.auto = false;
        fx.escala = fx.q.resolucao;
        fx.u.uChuva.value = fx.u.uMolhado.value = fx.nivel ? fx.chuva : 0;
        const passo = fx.passo;
        fx.passo = (t) => {
          passo(t);
          fx.S.sujo = true;
        };
      });
      await p.waitForTimeout(4000);
      const r = (crus[c] = await p.evaluate(measureScene, [QUADROS, RODADAS]));
      placa ||= await p.evaluate(() => {
        const g = fx.S.render.getContext(),
          d = g.getExtension('WEBGL_debug_renderer_info');
        return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?';
      });
      const n = (v) => (v === null ? '-' : v.toFixed(2));
      linhas.push([
        nome,
        n(r.mediana),
        n(r.p95),
        n(r.js),
        n(r.jsP95),
        n(r.gpu),
        n(r.gpuP95),
        r.chamadas,
        r.triangulos.toLocaleString('pt-BR'),
        r.programas,
        r.texturas,
        r.geometrias,
        r.tela,
      ]);
      if (r.quebrados.length) {
        console.error('Módulos quebrados em ' + nome + ': ' + r.quebrados);
        process.exitCode = 1;
      }
      await x.close();
    }
  } finally {
    await b.close();
  }
  const cab = [
      'scene',
      'frame ms',
      'p95',
      'js ms',
      'p95',
      'gpu ms',
      'p95',
      'calls',
      'triângulos',
      'progr.',
      'textures',
      'geom.',
      'drawing',
    ],
    larg = cab.map((c, i) => Math.max(c.length, ...linhas.map((l) => String(l[i]).length)));
  console.log(
    `Quality ${QUAL}, best of ${RODADAS} rounds of ${QUADROS} frames per scene, port ${PORTA}\n${placa}\n`,
  );
  for (const l of [cab, larg.map((n) => '-'.repeat(n)), ...linhas])
    console.log(
      l.map((v, i) => (i ? String(v).padStart(larg[i]) : String(v).padEnd(larg[i]))).join('  '),
    );
  if (process.env.JSON) console.log('\n' + JSON.stringify(crus, null, 1));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
