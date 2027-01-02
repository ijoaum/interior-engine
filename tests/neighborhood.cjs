// Tests tower entry, return to the city block, walking through the neighborhood, map travel, and entry into all eight building models.
const { chromium } = require('playwright'),
  fs = require('fs');
let failures = 0;
const ok = (n, v, x = '') => {
  if (!v) failures++;
  console.log(v ? 'ok ' : 'FAIL', n, x);
};
(async () => {
  let browser;
  try {
    fs.mkdirSync('output', { recursive: true });
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const waitForTitle = (p, t) =>
        p.waitForFunction((t) => document.querySelector('#qtopo h1').textContent === t, t, {
          timeout: 60000,
        }),
      readNeighborhood = (p) =>
        p.evaluate(async () => {
          const e = (await import('./src/world/city-block.js')).estado();
          return {
            tri: e.triangulos,
            sel: e.sel,
            det: e.detalhados,
            torre: e.dentro?.id,
            k: e.dentro?.k,
          };
        });
    // Skip drawing during simulation to keep software rendering from slowing the test.
    const openPage = async (v, skipDrawing) => {
      const p = await (await b.newContext({ viewport: v })).newPage();
      p.on('pageerror', (e) => ok('No page script errors', false, e.stack));
      p.on(
        'console',
        (m) => m.type() === 'error' && ok('No browser console errors', false, m.text()),
      );
      await p.addInitScript(() => {
        const ge = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function (n) {
          const e = ge.call(this, n);
          if (n === 'WEBGL_multi_draw' && e && !e.cega) {
            e.cega = true;
            for (const k of [
              'multiDrawElementsWEBGL',
              'multiDrawArraysWEBGL',
              'multiDrawElementsInstancedWEBGL',
              'multiDrawArraysInstancedWEBGL',
            ]) {
              const f = e[k];
              e[k] = function (...a) {
                if (!window.skipTestDrawing) return f.apply(e, a);
              };
            }
          }
          return e;
        };
        for (const n of ['drawElements', 'drawArrays']) {
          const f = WebGL2RenderingContext.prototype[n];
          WebGL2RenderingContext.prototype[n] = function (...a) {
            if (!window.skipTestDrawing) return f.apply(this, a);
          };
        }
      });
      await p.goto('http://127.0.0.1:8123/');
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      if (skipDrawing)
        await p.evaluate(() => {
          window.skipTestDrawing = true;
        });
      await p.click('#abrebairro');
      await waitForTitle(p, 'Bairro');
      return p;
    };
    const startGame = async (p) => {
      await p.click('#qjoga');
      await p.waitForFunction(
        () => window.jogo?.casa.terreos.size === 8 && document.querySelector('#qloading').hidden,
        null,
        { timeout: 60000 },
      );
      await p.evaluate(() => {
        jogo.rapido = 4;
        document.querySelector('#jajuda').hidden = true;
      });
    };
    const readLocation = (p) => p.evaluate(() => document.querySelector('#jlugar').textContent),
      captureScreenshot = async (p, n) => {
        await p.evaluate(() => {
          window.skipTestDrawing = false;
        });
        await p.waitForTimeout(3500);
        await p.screenshot({ path: `output/${n}.png` });
        await p.evaluate(() => {
          window.skipTestDrawing = true;
        });
      };
    {
      const p = await openPage({ width: 1000, height: 660 });
      let e = await readNeighborhood(p);
      ok(
        'Distant view stays within the triangle budget',
        e.tri < 4e5 && e.det === 0,
        e.tri + ' triangles',
      );
      await p.waitForTimeout(1500);
      await p.screenshot({ path: 'output/bairro.png' });
      await p.evaluate(() =>
        [...document.querySelectorAll('#qnomes button')]
          .find((b) => b.dataset.id === 't40')
          .click(),
      );
      await p.locator('#quarteirao button:visible', { hasText: 'Ver por dentro' }).click();
      await p.waitForFunction(
        async () => (await import('./src/world/city-block.js')).estado().dentro?.k === 5,
        null,
        { timeout: 30000 },
      );
      e = await readNeighborhood(p);
      ok('Enters the neighborhood tower', e.torre === 't40' && e.k === 5);
      await p.waitForTimeout(1500);
      await p.screenshot({ path: 'output/bairro-dentro.png' });
      await p.locator('#quarteirao button:visible', { hasText: 'Subir' }).click();
      await p.waitForFunction(
        async () => (await import('./src/world/city-block.js')).estado().dentro?.k === 6,
        null,
        { timeout: 30000 },
      );
      ok('Goes up one floor', true);
      await p.keyboard.press('Escape');
      await p.waitForTimeout(800);
      ok('Exits the building', !(await readNeighborhood(p)).torre);
      ok(
        'Exports the neighborhood',
        await p.evaluate(async () => {
          const r = await (await import('./src/world/city-block.js')).glb();
          return (r.byteLength || r.size) > 1e7;
        }),
      );
      await p.click('#qbairro');
      await waitForTitle(p, 'Quarteirão');
      ok(
        'Returns to the city block',
        (await readNeighborhood(p)).tri < 2e5 && (await p.locator('#qnomes button').count()) === 8,
      );
      await p.context().close();
    }
    {
      const p = await openPage({ width: 1100, height: 700 }, true);
      await startGame(p);
      await captureScreenshot(p, 'bairro-jogo');
      const r = await p.evaluate(async () => {
        // Walk to a distant tower in 30-meter segments using the click-to-move routes.
        const target = (await import('./src/world/neighborhood.js')).torres()[70].mundo,
          T0 = performance.now(),
          frameTimes = [];
        let u = T0,
          ant = jogo.mapa,
          blockChanges = 0,
          blockedPositions = 0,
          attempts = 0,
          reachedTarget = false,
          finished = false;
        const recordFrameTime = () => {
          const n = performance.now();
          frameTimes.push(n - u);
          u = n;
          if (!finished) requestAnimationFrame(recordFrameTime);
        };
        recordFrameTime();
        while (performance.now() - T0 < 40000) {
          const q = jogo.quadroAtual() || { x: 0, y: 0, a: 0 },
            X = target.x - q.x,
            Y = target.y - q.y,
            C = Math.cos(q.a),
            S = Math.sin(q.a),
            dx = X * C + Y * S - jogo.pos.x,
            dz = X * S - Y * C - jogo.pos.z,
            d = Math.hypot(dx, dz);
          if (d < 30) {
            reachedTarget = true;
            break;
          }
          const g = Math.atan2(dz, dx) + (attempts % 7 ? ((attempts % 7) - 3) * 0.5 : 0),
            L = Math.min(30, d),
            l = jogo.rotaAte(jogo.pos.x + Math.cos(g) * L, jogo.pos.z + Math.sin(g) * L)?.at(-1);
          if (!l || Math.hypot(l[0] - jogo.pos.x, l[1] - jogo.pos.z) < 4) attempts++;
          else if (attempts) attempts--;
          if (l) {
            jogo.pos.x = l[0];
            jogo.pos.z = l[1];
          }
          await new Promise((f) => setTimeout(f, 400));
          if (jogo.mapa !== ant) {
            blockChanges++;
            ant = jogo.mapa;
          }
          if (!jogo.mapa.livre(jogo.pos.x, jogo.pos.z)) blockedPositions++;
        }
        finished = true;
        frameTimes.sort((a, b) => a - b);
        return {
          reachedTarget,
          blockChanges,
          blockedPositions,
          medianFrameMs: frameTimes[frameTimes.length >> 1] | 0,
        };
      });
      ok(
        'Walks across the neighborhood',
        r.reachedTarget && r.blockChanges > 2 && !r.blockedPositions,
        JSON.stringify(r),
      );
      const occlusion = await p.evaluate(async () => {
        const m = await import('./src/world/neighborhood.js'),
          t = m.torres().find((t) => t.id === 't12'),
          h = m.dados().quadras[5].casas[6],
          x = h.pm.reduce((a, q) => a + q[0] / h.pm.length, 0),
          y = h.pm.reduce((a, q) => a + q[1] / h.pm.length, 0),
          raiz = () => {
            let g = jogo.camada;
            while (g.parent) g = g.parent;
            return g;
          };
        await jogo.viaja(t.mundo.x, t.mundo.y + 22);
        let tower;
        raiz().traverse((o) => {
          if (o.name === 'predio_t12') tower = o;
        });
        for (let i = 0; i < 4 && tower.visible; i++) {
          dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' }));
          await new Promise((f) => setTimeout(f, 600));
        }
        const a = !tower.visible;
        /* Travel can leave the camera facing any direction. Rotate until the tower is in front. */ await jogo.viaja(
          x - 9,
          y + 9,
        );
        const b = [];
        raiz().traverse((o) => {
          if (o.name === 'casas' && o.userData.sumidas?.size) b.push(o.userData.sumidas.size);
        });
        return { torre: a, volta: tower.visible, casas: b.length > 0 };
      });
      ok(
        'Buildings that obscure the character on the street are fully hidden',
        occlusion.torre && occlusion.volta && occlusion.casas,
        JSON.stringify(occlusion),
      );
      await p.evaluate(() => {
        document.activeElement?.blur();
      });
      await p.keyboard.press('KeyN');
      await captureScreenshot(p, 'bairro-noite');
      await p.keyboard.press('KeyN');
      await p.keyboard.press('KeyB');
      ok('B opens the map', await p.isVisible('#jmapao'));
      const c = await p.locator('#jmapao canvas').boundingBox();
      await p.evaluate(() => {
        window.mapaAntes = jogo.mapa;
      });
      await p.mouse.click(c.x + c.width * 0.5, c.y + c.height * 0.7);
      ok(
        'Clicking the map travels to the chosen location',
        await p
          .waitForFunction(
            '!jogo.viajando && jogo.mapa !== mapaAntes && jogo.mapa.livre(jogo.pos.x, jogo.pos.z)',
            null,
            { timeout: 15000 },
          )
          .then(
            () => true,
            () => false,
          ),
      );
      await captureScreenshot(p, 'bairro-viagem');
      await p.evaluate(() => {
        document.activeElement?.blur();
      });
      await p.keyboard.press('Escape');
      await p.waitForTimeout(500);
      ok(
        'Escape exits the game',
        await p.evaluate(
          async () => !window.jogo && !(await import('./src/world/city-block.js')).estado().dentro,
        ),
      );
      await p.context().close();
    }
    {
      const p = await openPage({ width: 800, height: 600 }, true);
      await startGame(p);
      const l = await p.evaluate(async () =>
          Object.values(
            (await import('./src/world/neighborhood.js')).torres().reduce(
              (a, q) => ({
                ...a,
                [q.modelo]: a[q.modelo] || [q.id, q.mundo.x, q.mundo.y, q.nome, q.modelo],
              }),
              {},
            ),
          ),
        ),
        buildingFailures = [];
      for (const [id, x, y, name, m] of l) {
        await p.evaluate(([x, y]) => jogo.viaja(x, y), [x, y]);
        const d = await p.evaluate((id) => {
          const e = jogo.entradas.get(id),
            r = e && jogo.rotaAte(e.x, e.z)?.at(-1),
            i = jogo.terreos.get(id)?.infos.find((i) => i.o.modulo === 'escada-predio'),
            s = i && jogo.rotaAte(i.X + 2.05 * Math.sin(i.t), i.Z + 2.05 * Math.cos(i.t))?.at(-1);
          if (s) {
            jogo.pos.x = s[0];
            jogo.pos.z = s[1];
          }
          return r && s ? Math.hypot(r[0] - e.x, r[1] - e.z) : 99;
        }, id);
        if (
          d > 1.5 ||
          !(await p
            .waitForFunction(
              (n) =>
                jogo.infos.length &&
                jogo.andar &&
                document.querySelector('#jlugar').textContent.startsWith(n),
              name,
              { timeout: 15000 },
            )
            .then(
              () => true,
              () => false,
            ))
        ) {
          buildingFailures.push(m + ' could not enter');
          continue;
        }
        await p.evaluate(() => jogo.usa(jogo.infos.find((i) => i.acao === 'elevador')));
        await p
          .click('.jandares button[title="5º andar"]', { timeout: 15000 })
          .catch(() => buildingFailures.push(m + ' elevator failed'));
        await p
          .waitForFunction('!jogo.tarefa', null, { timeout: 20000 })
          .catch(() => buildingFailures.push(m + ' got stuck'));
        await p
          .waitForFunction("/5º andar/.test(document.querySelector('#jlugar').textContent)", null, {
            timeout: 5000,
          })
          .catch(() => buildingFailures.push(m + ' did not reach the floor'));
      }
      ok(
        'Enters and goes upstairs in all eight building models',
        l.length === 8 && !buildingFailures.length,
        String(buildingFailures),
      );
      await p.context().close();
    }
    {
      const p = await openPage({ width: 600, height: 450 }, true),
        r = await p.evaluate(async () => {
          const { MODULOS } = await import('./src/assets/catalog.js'),
            { MODELOS } = await import('./src/world/building-models.js'),
            { torres, dados } = await import('./src/world/neighborhood.js'),
            n = Object.values(MODULOS).filter((m) => m.papel?.length).length,
            l = [];
          for (const m of Array.isArray(MODELOS) ? MODELOS : Object.values(MODELOS)) {
            const j = await (await fetch(`data/floors/${m.id}.json`)).json();
            if (j.conjunto !== n || j.pisos.length !== 6) l.push(m.id);
          }
          return {
            l,
            torres: torres().length,
            casas: dados().quadras.reduce((a, q) => a + q.casas.length, 0),
            nomes: new Set(torres().map((q) => q.nome)).size,
          };
        });
      ok('Building model floor data is current', !r.l.length, String(r.l));
      const streetOverlaps = await p.evaluate(async () => {
        const { dados } = await import('./src/world/neighborhood.js'),
          dentro = (x, y, p) => {
            let d = false;
            for (let i = 0, k = p.length - 1; i < p.length; k = i++) {
              const [a, b] = p[i],
                [e, f] = p[k];
              if (b > y !== f > y && x < ((e - a) * (y - b)) / (f - b) + a) d = !d;
            }
            return d;
          },
          l = [];
        dados().quadras.forEach((q, i) =>
          [...q.casas, ...q.torres].forEach((c, j) => {
            if (
              c.pm.some(([x, y], n) => {
                const [a, b] = c.pm[(n + 1) % c.pm.length];
                for (let u = 0; u < 1; u += 0.05)
                  if (!dentro(x + (a - x) * u, y + (b - y) * u, q.p)) return true;
              })
            )
              l.push(i + '.' + j);
          }),
        );
        return l;
      });
      ok('No buildings overlap the street', !streetOverlaps.length, String(streetOverlaps));
      ok(
        'Towers and houses',
        r.torres === 100 && r.casas === 501 && r.nomes === 100,
        JSON.stringify(r),
      );
      await p.context().close();
    }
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
