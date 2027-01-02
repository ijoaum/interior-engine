const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const baseUrl = 'http://127.0.0.1:8123/celular.html';

async function measure(browser, effects) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /shader|webglprogram|^efeitos?\b/i.test(message.text()))
      errors.push(message.text());
  });
  try {
    // Three.js exposes renderer instances through its devtools event even on the effects-off path.
    await page.addInitScript(() => {
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => {
        if (detail.domElement?.id !== 'qcena' || !detail.isWebGLRenderer) return;
        window.budgetRenderer = detail;
        const setAnimationLoop = detail.setAnimationLoop;
        detail.setAnimationLoop = function (callback) {
          if (callback === null) return setAnimationLoop.call(this, null);
          return setAnimationLoop.call(this, (now, frame) => {
            const game = window.jogo;
            // Give the sampled walk the same simulation step on fast and slow runners.
            if (game?.teclas.has('w')) game.antes = now - 1000 / 60;
            callback(now, frame);
          });
        };
      });
    });
    await page.goto(effects ? baseUrl + '?qualidade=alta&hora=16&chuva=1' : baseUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 15000,
    });
    await page.waitForFunction(
      () =>
        window.jogo &&
        document.querySelector('#abre').hidden &&
        !document.querySelector('#quarteirao').inert,
      null,
      { timeout: 40000 },
    );

    const capture = await page.evaluateHandle((effects) => {
      const game = window.jogo;
      const fx = window.fx;
      if (effects) {
        if (fx?.predef !== 'alta' || fx.hora !== 16 || fx.chuva !== 1)
          throw new Error('Alta and the weather overrides must be active');
        // Restore the preset's full render quality if startup already adapted it.
        fx.poeQualidade({ auto: false });
        // Begin from the requested steady weather and a fresh reflection cycle at the spawn.
        fx.u.uChuva.value = fx.u.uMolhado.value = fx.chuva;
        fx.modulos.reflexos.refez();
      } else if (fx || localStorage.getItem('bairro-visual-v1') !== null) {
        throw new Error('The default standalone page must start without effects or saved settings');
      }
      const renderer = effects ? fx.S.render : window.budgetRenderer;
      if (!renderer) throw new Error('Could not observe the game renderer');
      const gl = renderer.getContext();
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      if (!(gl instanceof WebGL2RenderingContext) || !/swiftshader/i.test(gpu))
        throw new Error(`Expected WebGL2 on SwiftShader, got ${gpu}`);
      if (!renderer.info.autoReset) throw new Error('Expected Three.js per-render counters');

      const mainCamera = effects ? fx.S.cam : game.iso;
      const mainScene = effects ? fx.S.cena : game.camada.parent;
      const frames = [];
      let mirrors = [];
      let cubeFaces = [];
      // The city cubemap can take up to three main passes per face once a receiver is visible.
      const frameCount = effects ? 24 : 3;
      const render = renderer.render;
      const startX = game.pos.x;
      const startZ = game.pos.z;
      // An upper bound alone would also accept a capture that lost the neighborhood.
      let drewNeighborhood = false;
      const batches = effects ? [...fx.S.bairro.batches.values()].map(({ o }) => o) : [];
      for (const batch of batches)
        batch.onAfterRender = function () {
          if (this._multiDrawCount > 0) drewNeighborhood = true;
        };
      renderer.render = function (scene, camera) {
        const target = this.getRenderTarget();
        const face = this.getActiveCubeFace();
        drewNeighborhood = false;
        const result = render.call(this, scene, camera);
        if (scene !== mainScene || !game.teclas.has('w') || frames.length >= frameCount)
          return result;
        // r188 runs scene.onBeforeRender (including nested reflections) before resetting the
        // outer render's counters. Each read therefore describes this call, including its shadows.
        const { calls, triangles } = this.info.render;
        if (camera === mainCamera) {
          frames.push({ main: { calls, triangles }, mirrors, cubeFaces });
          mirrors = [];
          cubeFaces = [];
        } else if (target?.isWebGLCubeRenderTarget) {
          cubeFaces.push({ face, calls, triangles, neighborhood: drewNeighborhood });
        } else if (target) {
          mirrors.push({ calls, triangles });
        }
        return result;
      };
      return {
        frames,
        frameCount,
        report: () => ({
          frames,
          programs: renderer.info.programs.length,
          moved: game.pos.x !== startX || game.pos.z !== startZ,
        }),
        restore: () => {
          renderer.render = render;
          for (const batch of batches) delete batch.onAfterRender;
        },
      };
    }, effects);
    try {
      await page.keyboard.down('w');
      await page.waitForFunction((sample) => sample.frames.length === sample.frameCount, capture, {
        timeout: effects ? 30000 : 10000,
      });
      const report = await capture.evaluate(({ report }) => report());
      assert.deepEqual(errors, [], 'Expected no page, shader, or effects errors');
      assert.ok(report.moved, 'Expected keyboard input to move the character');
      assert.ok(report.programs > 0, 'Expected compiled WebGL programs');
      return report;
    } finally {
      try {
        await page.keyboard.up('w');
      } finally {
        await capture.evaluate(({ restore }) => restore());
        await capture.dispose();
      }
    }
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const on = await measure(browser, true);
    console.log(JSON.stringify({ scenario: 'effects-on-passes', frames: on.frames }));
    const off = await measure(browser, false);
    console.log(
      JSON.stringify({
        scenario: 'effects-off',
        frames: off.frames.map(({ main }) => main),
        programs: off.programs,
      }),
    );
    console.log(JSON.stringify({ scenario: 'effects-on-programs', programs: on.programs }));

    assert.ok(
      on.frames.some(({ mirrors }) => mirrors.length),
      'Expected a planar mirror capture',
    );
    const faces = new Set(on.frames.flatMap(({ cubeFaces }) => cubeFaces.map(({ face }) => face)));
    assert.equal(faces.size, 6, 'Expected all six faces of a city cubemap capture');
    assert.ok(
      on.frames.some(({ cubeFaces }) => cubeFaces.some(({ neighborhood }) => neighborhood)),
      'Expected the city cubemap to include the surrounding neighborhood',
    );
    for (const [index, { main, mirrors, cubeFaces }] of on.frames.entries()) {
      assert.ok(main.calls > 0 && main.triangles > 0, `Empty main pass in frame ${index + 1}`);
      // A recropped mirror can see some additional geometry; catch the previous near-2x cost.
      for (const { triangles } of mirrors)
        assert.ok(
          triangles <= main.triangles * 1.2,
          `Frame ${index + 1} mirror: ${triangles} triangles; main: ${main.triangles} triangles`,
        );
      // Each face should cull distant geometry instead of submitting the old ~650k triangles.
      for (const { face, triangles } of cubeFaces)
        assert.ok(
          triangles < 450000,
          `Frame ${index + 1} cube face ${face}: ${triangles} triangles`,
        );
    }
    // Keep the default mobile scene within the draw-call budget without the effects pipeline.
    for (const [index, { main }] of off.frames.entries())
      assert.ok(
        main.calls > 0 && main.calls < 200 && main.triangles > 0,
        `Effects-off frame ${index + 1}: ${main.calls} calls, ${main.triangles} triangles`,
      );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
