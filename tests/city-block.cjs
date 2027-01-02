// Opens the city block, edits and saves buildings, exports the scene, and enters and exits buildings.
const { chromium } = require('playwright'),
  V = require('gltf-validator'),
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
    const openPage = async (v, query = '') => {
      const c = await b.newContext({ viewport: v }),
        p = await c.newPage();
      p.on('pageerror', (e) => ok('No page script errors', false, e.stack));
      await p.goto('http://127.0.0.1:8123/' + query);
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      return p;
    };
    const openCityBlock = async (p) => {
        await p.click('#abrequarteirao');
        await p.waitForFunction(
          () =>
            !document.querySelector('#quarteirao').hidden &&
            document.querySelector('#qnomes').children.length,
          null,
          { timeout: 60000 },
        );
      },
      readCityBlock = (p) =>
        p.evaluate(async () => (await import('./src/world/city-block.js')).estado());
    const floorPage = await openPage({ width: 800, height: 600 });
    for (const id of [
      'azul',
      'esquina',
      'marrom',
      'creme1',
      'creme2',
      'branca1',
      'branca2',
      'bege',
    ]) {
      const r = await floorPage.evaluate(async (id) => {
        const { planta } = await import('./src/world/city-block.js'),
          l = [];
        let n = 0;
        for (const k of id === 'bege' ? [0, 1, 2, 3] : [0, 1, 2, 3, 11]) {
          const a = planta(id, k, 'TESTE'),
            missing = a.rel;
          if (missing.length) l.push(k + ': ' + missing.join('; '));
          n += a.estado.objetos.length;
        }
        return {
          l,
          n,
          igual:
            JSON.stringify(planta(id, 1, 'TESTE').estado) ===
            JSON.stringify(planta(id, 1, 'TESTE').estado),
        };
      }, id);
      ok(`Floors for ${id}`, !r.l.length && r.igual, JSON.stringify(r.l) + ' ' + r.n + ' objects');
    }
    await floorPage.context().close();
    {
      const p = await openPage({ width: 1300, height: 850 });
      await openCityBlock(p);
      const e = await readCityBlock(p);
      ok('All eight buildings have names', (await p.locator('#qnomes button').count()) === 8);
      ok('Exterior triangle budget', e.triangulos < 400000, e.triangulos + ' triangles');
      await p.locator('#qnomes button', { hasText: 'Torre da esquina' }).click();
      ok(
        'Building details',
        /13 pavimentos, 39 m|13 pavimentos, 40 m/.test(await p.textContent('#qficha')),
        await p.textContent('#qficha .med'),
      );
      await p.fill('#qandares', '20');
      await p.locator('#qficha .cores button').nth(4).click();
      ok(
        'Applies building edits',
        (await readCityBlock(p)).mudou.esquina?.andares === 20 &&
          !!(await readCityBlock(p)).mudou.esquina?.cor,
      );
      await p.waitForTimeout(1200);
      await p.screenshot({ path: 'output/quarteirao-ficha.png' });
      const bytes = await p.evaluate(async () => {
          const g = await (await import('./src/world/city-block.js')).glb();
          let s = '';
          for (let i = 0; i < g.length; i += 32768)
            s += String.fromCharCode(...g.subarray(i, i + 32768));
          return btoa(s);
        }),
        g = Buffer.from(bytes, 'base64'),
        r = await V.validateBytes(new Uint8Array(g));
      fs.writeFileSync('output/quarteirao.glb', g);
      ok(
        'Valid GLB',
        r.issues.numErrors === 0,
        `${(g.length / 1e6).toFixed(1)} MB, ${r.issues.numErrors} erros, ${r.issues.numWarnings} avisos`,
      );
      await p.reload();
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      await openCityBlock(p);
      ok('Building edits persist', (await readCityBlock(p)).mudou.esquina?.andares === 20);
      const c0 = (await readCityBlock(p)).codigo;
      await p.click('#qsorteia');
      await p.waitForFunction(
        async (c) => (await import('./src/world/city-block.js')).estado().codigo !== c,
        c0,
      );
      ok(
        'Randomizing keeps building edits',
        (await readCityBlock(p)).mudou.esquina?.andares === 20,
      );
      await p.locator('#qnomes button', { hasText: 'Torre da esquina' }).click();
      await p.locator('#qficha button', { hasText: 'Voltar ao original' }).click();
      ok('Restores the original building', !(await readCityBlock(p)).mudou.esquina);
      await p.keyboard.press('Escape');
      await p.keyboard.press('Escape');
      ok('Escape closes the city block', await p.locator('#quarteirao').isHidden());
      await p.context().close();
    }
    {
      const p = await openPage({ width: 1300, height: 850 });
      await openCityBlock(p);
      await p.locator('#qnomes button', { hasText: 'Torre azul' }).click();
      const t = Date.now();
      await p.getByText('Ver por dentro').click();
      const waitForFloor = async (k) => {
        for (let i = 0; i < 600; i++) {
          const d = (await readCityBlock(p)).dentro;
          if (d?.k === k && d.pronto) return;
          await p.waitForTimeout(100);
        }
        throw Error('Floor ' + k + ' did not open');
      };
      await waitForFloor(5);
      ok(
        'Opens the fifth floor',
        /5º andar, 2 apartamentos/.test(await p.textContent('#qficha')),
        ((Date.now() - t) / 1000).toFixed(1) + ' s',
      );
      const d5 = JSON.stringify((await readCityBlock(p)).dentro.piso);
      await p.click('#qsobe');
      await waitForFloor(6);
      const d6 = JSON.stringify((await readCityBlock(p)).dentro.piso);
      ok('The next floor has different furniture', d5 !== d6);
      await p.keyboard.press('ArrowDown');
      await waitForFloor(5);
      await p.waitForTimeout(800);
      const e = await readCityBlock(p);
      ok('Renders only one floor', e.desenhados < 3e6, e.desenhados + ' triangles');
      await p.screenshot({ path: 'output/quarteirao-dentro.png' });
      await p.waitForFunction(() => window.fx?.predef);
      const reflections = await p.evaluate(async () => {
        const { predef, q, S, modulos, u } = fx;
        const previousQuality = predef === 'personalizada' ? { ...q } : predef;
        const frame = () => S.render.info.render.frame;
        const postProcessingWorks = () =>
          q.pos === 1 && typeof modulos.pos?.desenha === 'function' && !modulos.pos.quebrou;
        const reflectionsWork = () =>
          q.reflexos === 2 &&
          typeof modulos.reflexos?.nivel === 'function' &&
          !modulos.reflexos.quebrou;
        const plane = () => u.refPlano?.value;
        const floorReflectionWorks = () => plane()?.y === 3 && plane().z > 0;
        try {
          fx.poeQualidade({
            sombra: 0,
            vegetacao: 0,
            vida: 0,
            pos: 1,
            reflexos: 2,
            resolucao: 0.5,
            auto: false,
          });
          const firstFrame = frame();
          const initializationDeadline = performance.now() + 60000;
          while (
            !floorReflectionWorks() &&
            performance.now() < initializationDeadline &&
            postProcessingWorks() &&
            reflectionsWork()
          )
            await new Promise(requestAnimationFrame);

          const reflectionStarted = floorReflectionWorks();
          const measurementDeadline = performance.now() + 15000;
          let previousFrame = frame(),
            hadFloorReflection = reflectionStarted,
            consecutiveFrames = 0;
          while (
            reflectionStarted &&
            consecutiveFrames < 3 &&
            performance.now() < measurementDeadline &&
            postProcessingWorks() &&
            reflectionsWork()
          ) {
            await new Promise(requestAnimationFrame);
            const currentFrame = frame();
            const hasFloorReflection = floorReflectionWorks();
            consecutiveFrames =
              hadFloorReflection && hasFloorReflection && currentFrame > previousFrame
                ? consecutiveFrames + 1
                : 0;
            hadFloorReflection = hasFloorReflection;
            previousFrame = currentFrame;
          }
          return {
            consecutiveFrames,
            reflectionStarted,
            renderCountDelta: frame() - firstFrame,
            postProcessing: postProcessingWorks(),
            reflections: reflectionsWork(),
            floorReflection: floorReflectionWorks(),
            reflectionMode: plane()?.y ?? null,
            reflectionStrength: plane()?.z ?? null,
          };
        } finally {
          fx.poeQualidade(previousQuality);
        }
      });
      ok(
        'Full reflections render consecutive frames inside an open building',
        reflections.consecutiveFrames >= 3 &&
          reflections.postProcessing &&
          reflections.reflections &&
          reflections.floorReflection,
        JSON.stringify(reflections),
      );
      await p.fill('#qpiso', '0');
      await p.locator('#qpiso').dispatchEvent('change');
      await waitForFloor(0);
      ok(
        'Opens the ground floor',
        /áreas comuns/.test(await p.textContent('#qficha')) &&
          (await p.locator('#qdesce').isDisabled()),
      );
      await p.fill('#qpiso', '22');
      await p.locator('#qpiso').dispatchEvent('change');
      await waitForFloor(22);
      ok('Cannot go above the top floor', await p.locator('#qsobe').isDisabled());
      await p.click('#qap1');
      ok(
        'Opens the apartment',
        (await p.locator('#qnomes b', { hasText: 'Cozinha' }).count()) === 1,
      );
      await p.click('#qgira2');
      await p.waitForTimeout(500);
      await p.keyboard.press('Escape');
      ok('Escape returns to the floor', (await readCityBlock(p)).dentro?.foco === 0);
      await p.click('#qedita');
      const x = await p.evaluate(() => ({
        name: editor.estado().nome,
        misplacedCount: editor.estado().objetos.filter((o) => !editor.cabe(o.id)).length,
      }));
      ok(
        'The floor opens in the editor without overlaps',
        x.name === 'Torre azul, 22º andar' && !x.misplacedCount,
        JSON.stringify(x),
      );
      await p.click('#volta');
      await p.waitForSelector('#quarteirao', { state: 'visible', timeout: 15000 }).catch(() => {});
      ok('Returns to the city block', await p.locator('#quarteirao').isVisible());
      await p.click('#qsai');
      ok(
        'Exits the building',
        !(await readCityBlock(p)).dentro && (await p.locator('#qnomes button').count()) === 8,
      );
      const v = await p.evaluate(async () => {
        let n = 0;
        const m = await import('./src/world/city-block.js');
        await m.glb();
        for (const b of document.querySelectorAll('#qnomes button')) n++;
        return n;
      });
      ok('Exports after leaving the building', v === 8);

      await p.context().close();
    }
    {
      const p = await openPage({ width: 390, height: 800 });
      await openCityBlock(p);
      await p.locator('#qnomes button', { hasText: 'Torre azul' }).click();
      await p.waitForTimeout(1200);
      await p.screenshot({ path: 'output/quarteirao-celular.png' });
      ok(
        'No horizontal scrolling on mobile',
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      );
      await p.context().close();
    }
    // Enable mesh merging under software WebGL to verify that buffers are reused across visits.
    const p = await openPage({ width: 640, height: 480 }, '?qualidade=baixa&so=materiais');
    await openCityBlock(p);
    await p.waitForFunction('window.fx?.predef === "baixa"');
    const optimization = await p.evaluate(async () => {
      const { Vista } = await import('./src/rendering/effects/visibility.js'),
        v = new Vista();
      const cam = new fx.T.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
      const world = new fx.T.Group(),
        dentro = { id: 'azul', k: 22 };
      const items = [0, 5, 15].map((x) => ({ x0: x, x1: x + 1, y0: 0, y1: 1, z0: -3, z1: -2 }));
      function createItems(x) {
        cam.position.x = x;
        cam.updateMatrixWorld();
        v.poe(cam, world, 300);
        return v.estaticos(items, dentro);
      }
      const a = createItems(0),
        b = createItems(4),
        c = createItems(15);
      const occlusion =
        a === b &&
        a.length === 2 &&
        c.length === 1 &&
        c[0] === items[2] &&
        v.estaticos(items, null) === items;
      const mobileMode = document.querySelector('#fxmovel'),
        wasEnabled = fx.movel,
        resolucao = fx.q.resolucao;
      mobileMode.click();
      const enabled =
        fx.movel !== wasEnabled &&
        mobileMode.ariaChecked === String(!wasEnabled) &&
        fx.q.resolucao === resolucao;
      mobileMode.click();
      return {
        occlusion,
        toggles: enabled && fx.movel === wasEnabled && fx.q.resolucao === resolucao,
      };
    });
    ok('Occlusion follows the camera and clears on the street', optimization.occlusion);
    ok('Mobile optimization toggles without changing resolution', optimization.toggles);
    const cache = await p.evaluate(async () => {
      const { abrePredio } = await import('./src/world/city-block.js');
      const openFloor = async (k) => {
        await abrePredio('azul', k);
        return fx.S.dentro.malhas.get(k + '/muros');
      };
      const g = await openFloor(5),
        m = g.children.find((o) => o.name === 'fundido_piso');
      let disposed = false;
      m.geometry.addEventListener('dispose', () => {
        disposed = true;
      });
      await openFloor(0);
      const detached = !g.parent && !disposed;
      const reused = (await openFloor(5)) === g && m.parent === g && !disposed;
      await openFloor(0);
      fx.poeQualidade('desligada');
      return { detached, reused, disposed };
    });
    ok(
      'Reuses the off-scene floor and releases it when effects are disabled',
      cache.detached && cache.reused && cache.disposed,
      JSON.stringify(cache),
    );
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
