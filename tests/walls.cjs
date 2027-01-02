// Tests all four wall modes in the editor, inside a city-block building, and in game mode.
const { chromium } = require('playwright');
let failures = 0;
const ok = (n, v, x = '') => {
  if (!v) failures++;
  console.log(v ? 'ok ' : 'FAIL', n, x);
};
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
        args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      })),
      HOUSE = 'Casa de 2 quartos (1 suíte)',
      WALL_MODE_KEY = 'editor-paredes-v1';
    // Skip drawing during simulation to keep software rendering from slowing the test.
    const openPage = async (v = { width: 1200, height: 800 }, savedMode, options = {}) => {
      const p = await (await b.newContext({ viewport: v, ...options })).newPage();
      p.on('pageerror', (e) => ok('No page script errors', false, e.stack));
      await p.addInitScript(
        ([k, m]) => {
          if (m && !localStorage.getItem(k)) localStorage.setItem(k, m);
          for (const n of [
            'drawElements',
            'drawArrays',
            'drawElementsInstanced',
            'drawArraysInstanced',
          ]) {
            const f = WebGL2RenderingContext.prototype[n];
            WebGL2RenderingContext.prototype[n] = function (...a) {
              if (!window.skipTestDrawing) return f.apply(this, a);
            };
          }
        },
        [WALL_MODE_KEY, savedMode],
      );
      await p.goto('http://127.0.0.1:8123/');
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      await p.evaluate(async () => {
        window.skipTestDrawing = true;
        const { Muros } = await import('./src/assets/catalog.js'),
          f = Muros.prototype.poe;
        Muros.prototype.poe = function (...a) {
          if (this.tampa || !window.dentro) {
            window.muros = this;
            window.dentro = !!this.tampa;
          }
          return f.apply(this, a);
        };
      });
      return p;
    };
    // Use the editor walls initially and the floor walls after entering a building. The editor stays active in the background.
    // Read wall heights after the transition finishes.
    const waitForWalls = (p) =>
        p.waitForFunction(
          '!window.muros || [...muros.por.values()].every(w => w.v === w.alvo)',
          null,
          { timeout: 20000 },
        ),
      setWallMode = async (p, m) => {
        await p.evaluate((m) => editor.paredes(m), m);
        await waitForWalls(p);
      };
    const readWallHeights = (p) =>
      p.evaluate(() => {
        const l = muros.fixos.filter((w) => w.paredes.length);
        return {
          total: l.length,
          baixas: l.filter((w) => !w.v).length,
          some: l.every((w) => w.objs.every((q) => q.o.visible === w.v > 0)),
          rodape: muros.g.visible,
        };
      });
    const menu = async (p, button, label) => {
      await p.click(button);
      await p.locator(button + '-menu [role=menuitemradio]', { hasText: label }).click();
      await waitForWalls(p);
    };

    const checkEditor = async () => {
      const p = await openPage();
      await p.evaluate((n) => editor.monta(n), HOUSE);
      await waitForWalls(p);
      ok(
        'Defaults to Automatic mode',
        (await p.evaluate(() => editor.paredes().modo)) === 'automatico',
      );
      const auto = await readWallHeights(p);
      ok(
        'Automatic mode lowers front walls and keeps rear walls up',
        auto.baixas > 0 && auto.baixas < auto.total && auto.some && auto.rodape,
        JSON.stringify(auto),
      );
      await setWallMode(p, 'inteiras');
      const fullHeight = await readWallHeights(p),
        glb = () =>
          p.evaluate(async () => {
            const g = new Uint8Array(await editor.glb());
            return [g.length, ...new Uint8Array(await crypto.subtle.digest('SHA-1', g))].join();
          }),
        previousExport = await glb();
      ok('Full mode keeps every wall up', fullHeight.baixas === 0, JSON.stringify(fullHeight));
      const clickableFurniture = () =>
          p.evaluate(() =>
            editor.estado().objetos.map((o) => {
              const [x, y] = editor.tela(o.id);
              return editor.sob(x, y).objeto === o.id ? o.id : '';
            }),
          ),
        atras = await clickableFurniture();
      await setWallMode(p, 'baixas');
      const lowWalls = await readWallHeights(p),
        livre = await clickableFurniture(),
        unblocked = livre.filter((o, i) => o && !atras[i]).length;
      ok(
        'Low mode lowers every wall to its base',
        lowWalls.baixas === lowWalls.total && lowWalls.some,
        JSON.stringify(lowWalls),
      );
      ok(
        'Lowering walls makes blocked furniture clickable',
        unblocked > 5 && atras.some(Boolean),
        unblocked + ' furniture items made clickable',
      );
      await setWallMode(p, 'cortadas');
      ok('Cut mode omits the new wall bases', !(await readWallHeights(p)).rodape);
      ok('GLB export is identical across wall modes', (await glb()) === previousExport);
      // Each wall moves smoothly without jumping.
      await setWallMode(p, 'inteiras');
      const samples = await p.evaluate(async () => {
        const v = [];
        editor.paredes('baixas');
        const w = muros.fixos[0];
        while (w.v !== w.alvo) {
          v.push(w.v);
          await new Promise((f) => requestAnimationFrame(f));
        }
        return [...v, w.v];
      });
      ok(
        'Wall heights transition gradually',
        samples.some((v) => v > 0 && v < 1) && samples.every((v, i) => !i || v <= samples[i - 1]),
        samples.map((v) => v.toFixed(2)).join(' '),
      );
      const base = await p.evaluate(() => {
        const w = muros.fixos.find((w) => w.paredes.some((m) => m.cheios.length));
        const m = w.paredes.find((m) => m.cheios.length),
          t = muros.pes.instanceMatrix.array,
          k = m.ip * 16;
        const previousHeight = w.v;
        try {
          for (const v of [0.01, 0.25, 0.5, 0.9, 1]) {
            w.v = v;
            muros.aplica(w);
            if (
              v === 1
                ? t[k + 5] !== 0
                : Math.abs(t[k + 13] + t[k + 5] / 2 + 0.08 * w.objs[0].o.scale.y) > 1e-6
            )
              return false;
          }
          w.v = 0;
          muros.aplica(w);
          return Math.abs(t[k + 13] + t[k + 5] / 2 - 0.11) < 1e-6;
        } finally {
          w.v = previousHeight;
          muros.aplica(w);
        }
      });
      ok('The wall base meets the wall through the transition', base);
      // In a single room, two walls lower at each of the four camera angles.
      await setWallMode(p, 'automatico');
      await p.evaluate(() => editor.abre('q2'));
      const orientations = [];
      for (let i = 0; i < 4; i++) {
        await waitForWalls(p);
        orientations.push(
          (await p.evaluate(() => editor.paredes().baixas))
            .filter((k) => k.startsWith('q2:'))
            .map((k) => k.split(':')[1])
            .sort()
            .join('+'),
        );
        await p.click('#gira2');
        await p.waitForTimeout(400);
      }
      ok(
        'Rotating changes which two walls are in front',
        new Set(orientations).size === 4 && orientations.every((g) => g.split('+').length === 2),
        orientations.join(' '),
      );
      await p.evaluate(() => editor.abre(null));
      const room = await p.evaluate(() => {
        const s = editor.estado().salas.find((s) => s.id === 'q2');
        return editor.ponto(s.x + s.largura / 2, s.y + s.profundidade / 2);
      });
      await p.mouse.move(...room, { steps: 3 });
      await p.waitForTimeout(600);
      await waitForWalls(p);
      const hoveredRoom = await readWallHeights(p);
      ok(
        'Hovering a room lowers only the walls that obscure it',
        hoveredRoom.baixas > 0 && hoveredRoom.baixas < auto.baixas,
        hoveredRoom.baixas + ' de ' + hoveredRoom.total,
      );
      // Check keyboard operation and persistence of the wall mode.
      await p.focus('#paredes');
      await p.keyboard.press('Enter');
      await p.keyboard.press('End');
      await p.keyboard.press('Enter');
      await waitForWalls(p);
      ok(
        'Wall mode menu works with the keyboard',
        (await p.evaluate(
          (k) =>
            [
              editor.paredes().modo,
              localStorage.getItem(k),
              document.querySelector('#paredes').ariaLabel,
            ].join(),
          WALL_MODE_KEY,
        )) === 'baixas,baixas,Paredes: Baixas',
      );
      await p.reload();
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      ok(
        'Wall mode selection persists',
        (await p.evaluate(() => editor.paredes().modo)) === 'baixas',
      );
      await p.context().close();
    };
    const checkSavedMode = async () => {
      const p = await openPage({ width: 390, height: 844 }, 'qualquer', {
        reducedMotion: 'reduce',
      });
      ok(
        'An invalid saved mode falls back to Automatic',
        (await p.evaluate(() => editor.paredes().modo)) === 'automatico',
      );
      await p.evaluate((n) => editor.monta(n), HOUSE);
      ok(
        'Reduced motion disables wall transitions',
        await p.evaluate(() => {
          editor.paredes('baixas');
          return muros.fixos.every((w) => w.v === 0);
        }),
      );
      await p.evaluate(() => {
        document.querySelector('#gerar').hidden = true;
      });
      await p.click('#paredes');
      ok(
        'Wall mode menu fits on mobile',
        await p.evaluate(() => {
          const r = document.querySelector('#paredes-menu').getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
      );
      await p.context().close();
    };
    const checkGame = async () => {
      const p = await openPage({ width: 1000, height: 700 });
      await p.click('#abrequarteirao');
      await p.waitForSelector('#qnomes button', { timeout: 60000 });
      await p.evaluate(async () =>
        (await import('./src/world/city-block.js')).abrePredio('azul', 5),
      );
      await p.waitForFunction('window.dentro', null, { timeout: 60000 });
      await waitForWalls(p);
      const readMode = async (label) => {
          await menu(p, '#qparedes', label);
          return readWallHeights(p);
        },
        auto = await readWallHeights(p),
        fullHeight = await readMode('Inteiras'),
        lowWalls = await readMode('Baixas');
      ok(
        'Inside the building',
        auto.baixas > 0 &&
          auto.baixas < auto.total &&
          !fullHeight.baixas &&
          lowWalls.baixas === lowWalls.total &&
          lowWalls.some,
        [auto.baixas, fullHeight.baixas, lowWalls.baixas, 'of', lowWalls.total, 'groups'].join(' '),
      );
      await menu(p, '#qparedes', 'Automático');
      await p.click('#qjoga');
      await p.waitForFunction('window.jogo?.terreos.size === 8', null, { timeout: 60000 });
      await p.evaluate(async () => {
        jogo.rapido = 4;
        const e = jogo.entradas.get('azul'),
          q = jogo.rotaAte(e.x, e.z).at(-1);
        jogo.pos.x = q[0];
        jogo.pos.z = q[1];
        await new Promise((f) => setTimeout(f, 500));
        const s = jogo.terreos.get('azul').infos.find((i) => i.o.modulo === 'elevador'),
          r = jogo.rotaAte(s.X + 1.3 * Math.sin(s.t), s.Z + 1.3 * Math.cos(s.t)).at(-1);
        jogo.pos.x = r[0];
        jogo.pos.z = r[1];
      });
      await p.waitForFunction('jogo.infos.length && jogo.andar', null, { timeout: 30000 });
      await p.waitForTimeout(900);
      await waitForWalls(p);
      const l = [];
      for (let i = 0; i < 4; i++) {
        const r = await readWallHeights(p);
        l.push([
          await p.evaluate(async () => (await import('./src/assets/catalog.js')).modoParede()),
          r.baixas,
          r.total,
          r.rodape,
          r.some,
        ]);
        await p.keyboard.press('p');
        await p.waitForTimeout(900);
        await waitForWalls(p);
      }
      const byMode = Object.fromEntries(l.map(([m, ...r]) => [m, r]));
      ok(
        'P cycles through all four wall modes in game',
        Object.keys(byMode).length === 4 &&
          byMode.inteiras[0] === 0 &&
          byMode.baixas[0] === byMode.baixas[1] &&
          byMode.automatico[0] > 0 &&
          byMode.automatico[0] === byMode.cortadas[0] &&
          !byMode.cortadas[2] &&
          l.every((r) => r[4]),
        JSON.stringify(byMode),
      );
      ok(
        'Doors disappear with their wall',
        await p.evaluate(async () => {
          const { mudaParede } = await import('./src/assets/catalog.js');
          mudaParede('baixas');
          await new Promise((f) => setTimeout(f, 1500));
          const baixas =
            jogo.portas.every((p) => !p.g.visible) && jogo.lotesPortas.every((q) => !q.count);
          mudaParede('inteiras');
          await new Promise((f) => setTimeout(f, 1500));
          return (
            jogo.portas.length > 0 &&
            baixas &&
            jogo.portas.every((p) => p.g.visible) &&
            jogo.lotesPortas.length > 0 &&
            jogo.lotesPortas.every((q) => q.count === q.instanceMatrix.count)
          );
        }),
      );
      await p.context().close();
    };
    await checkEditor();
    await checkSavedMode();
    await checkGame();
    console.log(failures ? failures + ' failures' : 'All checks passed');
    process.exitCode = failures ? 1 : 0;
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
