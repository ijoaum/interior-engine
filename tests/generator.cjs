const { chromium } = require('playwright');
const fs = require('fs');
const assert = require('node:assert/strict');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const c = await b.newContext({ viewport: { width: 1300, height: 850 } }),
      p = await c.newPage();
    p.on('pageerror', (error) => {
      console.error(error);
      process.exitCode = 1;
    });
    await p.goto('http://127.0.0.1:8123/');
    await p.waitForFunction('window.editor', null, { timeout: 20000 });
    const readLayout = () => p.evaluate(() => JSON.stringify(editor.estado())),
      waitForGeneration = () =>
        p.waitForFunction(
          () => /^Pronto/.test(document.querySelector('#aviso').textContent),
          null,
          { timeout: 30000 },
        ),
      readSeed = () => p.inputValue('#g-codigo'),
      generate = async () => {
        await p.evaluate(() => {
          document.querySelector('#aviso').textContent = '';
        });
        await p.click('#gerar .pe button');
        await waitForGeneration();
      };
    const original = await readLayout();
    await generate();
    const a = await readLayout(),
      firstSeed = await readSeed();
    const lighting = await p.evaluate(async () => {
      const { MODULOS } = await import('./src/assets/catalog.js');
      const { garante } = await import('./src/assets/model-loader.js');
      const project = editor.estado();
      const fixtures = editor.lePiso(project).filter(({ o }) => {
        const module = MODULOS[o.modulo];
        return (
          module.apoio === 'teto' &&
          (module.papel || [o.modulo]).some((role) => /^(plafon|pendente|lustre)/.test(role))
        );
      });
      const catalogFixtures = fixtures.filter(({ o }) => MODULOS[o.modulo].arquivo);
      await garante(catalogFixtures.map(({ o }) => o.modulo));
      return {
        fixtures: fixtures.length,
        mounted: fixtures.every(
          ({ d, z }) => Math.abs(z + d.altura - project.comodo.altura) < 0.01,
        ),
        catalogIds: catalogFixtures.map(({ o }) => o.id),
      };
    });
    assert.ok(
      lighting.fixtures > 0 && lighting.mounted,
      'Generated lights mount at ceiling height',
    );
    assert.ok(lighting.catalogIds.length > 0, 'The generated project uses a ceiling GLB');
    await p.evaluate(async (ids) => {
      const { Mesh } = await import('three');
      const expected = new Set(ids);
      const original = Object.getOwnPropertyDescriptor(Mesh.prototype, 'onBeforeRender');
      const beforeRender = Mesh.prototype.onBeforeRender;
      Mesh.prototype.onBeforeRender = function (
        renderer,
        scene,
        camera,
        geometry,
        material,
        group,
      ) {
        if (expected.has(this.parent?.userData.id) && material.opacity === 1) {
          window.renderedCeilingFixture = this.parent.userData.id;
        }
        return beforeRender.call(this, renderer, scene, camera, geometry, material, group);
      };
      window.restoreCeilingRenderHook = () => {
        if (original) Object.defineProperty(Mesh.prototype, 'onBeforeRender', original);
        else delete Mesh.prototype.onBeforeRender;
        delete window.renderedCeilingFixture;
        delete window.restoreCeilingRenderHook;
      };
    }, lighting.catalogIds);
    try {
      // Resizing the editor schedules a draw even if every GLB was already cached.
      await p.setViewportSize({ width: 1299, height: 850 });
      await p.waitForFunction('window.renderedCeilingFixture', null, { timeout: 15000 });
    } finally {
      await p.evaluate(() => window.restoreCeilingRenderHook());
      await p.setViewportSize({ width: 1300, height: 850 });
    }
    await generate();
    const secondLayout = await readLayout(),
      secondSeed = await readSeed();
    console.log('Seeds', firstSeed, secondSeed, 'different', a !== secondLayout);
    await p.fill('#g-codigo', firstSeed);
    await generate();
    assert.ok(a === (await readLayout()), 'Same seed reproduces the result');
    await p.uncheck('#g-manter');
    await p.fill('#g-quartos', '5');
    await p.dispatchEvent('#g-quartos', 'change');
    await generate();
    console.log(await p.evaluate(() => editor.estado().nome));
    await p.click('#desfazer');
    assert.ok(a === (await readLayout()), 'Undo restores the previous result');
    await p.click('#desfazer');
    await p.click('#desfazer');
    await p.click('#desfazer');
    assert.ok(original === (await readLayout()), 'Undo restores the original layout');
    await p.click('#g-que-predio');
    await generate();
    await p.waitForTimeout(800);
    await p.screenshot({ path: 'output/h1.png' });
    const g = await p.evaluate(async () => {
      const u = await editor.glb();
      let s = '';
      for (let i = 0; i < u.length; i += 32766)
        s += btoa(String.fromCharCode(...u.subarray(i, i + 32766)));
      return s;
    });
    fs.writeFileSync('output/ger.glb', Buffer.from(g, 'base64'));
    console.log('glb MB', fs.statSync('output/ger.glb').size / 1e6);
    const j = await readLayout();
    await p.reload();
    await p.waitForFunction('window.editor', null, { timeout: 20000 });
    assert.ok(j === (await readLayout()), 'Reload preserves the layout');
    await p.setViewportSize({ width: 390, height: 800 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: 'output/h2.png' });
    await generate();
    console.log(
      'Generator closes on mobile',
      await p.isHidden('#gerar'),
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    );
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
