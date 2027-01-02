const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const advancedOptions = [
  'cityReflection',
  'waterMirror',
  'wetMirror',
  'shadowDistance',
  'contact',
  'gtao',
  'sunRays',
  'corners',
  'clouds',
  'daylight',
  'wind',
  'viewDistance',
  'relief',
  'sharpness',
  'aa',
  'colors',
  'enhancement',
  'localContrast',
  'outlines',
  'stainedGlass',
  'colorMatrix',
];

async function exerciseRendering(page) {
  return page.evaluate(async (options) => {
    const F = window.fx;
    const { S } = F;
    const { cam, canvas, cena, mundo, render } = S;
    const gl = render.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo && gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    if (!(gl instanceof WebGL2RenderingContext) || !/swiftshader/i.test(renderer)) {
      throw new Error(`Expected WebGL2 on SwiftShader, got ${renderer}`);
    }
    if (F.movel || !render.debug.checkShaderErrors || F.hora !== 16 || F.chuva !== 1) {
      throw new Error('Desktop effects and URL overrides did not initialize');
    }

    const quality = F.q;
    const legacyQuality = Object.fromEntries(
      [...options, 'sombra', 'vegetacao', 'pos', 'vida', 'reflexos', 'resolucao', 'auto'].map(
        (key) => [key, quality[key]],
      ),
    );
    // Start at the requested weather equilibrium so rainfall cannot bias the color comparison.
    F.u.uChuva.value = F.u.uMolhado.value = F.chuva;

    function readPixels() {
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let redMinusBlue = 0;
      let darkest = 255;
      let brightest = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const lightness = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        redMinusBlue += pixels[i] - pixels[i + 2];
        darkest = Math.min(darkest, lightness);
        brightest = Math.max(brightest, lightness);
      }
      return { redMinusBlue: redMinusBlue / (width * height), range: brightest - darkest };
    }

    async function waitForDraw(label, ready = () => true) {
      const draw = F.desenha;
      let frames = 0;
      let timeout;
      try {
        return await new Promise((resolve, reject) => {
          timeout = setTimeout(() => {
            reject(new Error(`Timed out drawing ${label} after ${frames} frames`));
          }, 45000);
          F.desenha = function () {
            const previousFrame = render.info.render.frame;
            draw.call(this);
            const broken = Object.keys(F.modulos).filter((name) => F.modulos[name].quebrou);
            if (broken.length) {
              reject(new Error(`Effects failed to render: ${broken.join(', ')}`));
              return;
            }
            if (render.info.render.frame <= previousFrame || ++frames < 2) return;
            // Sample before the browser discards the non-preserved default framebuffer.
            const observed = ready();
            if (observed) resolve(observed);
          };
        });
      } finally {
        clearTimeout(timeout);
        F.desenha = draw;
      }
    }

    function drawQuality(update, ready) {
      F.poeQualidade(update);
      const label = JSON.stringify(update);
      if (F.q !== quality || Object.entries(update).some(([key, value]) => F.q[key] !== value)) {
        throw new Error(`Effects did not retain the requested quality: ${label}`);
      }
      return waitForDraw(label, ready);
    }

    function reflectionState() {
      const { refMapa, refMapaChao, refPlano, refPlanoMolhado } = F.u;
      const water = refMapa.value;
      const wet = refMapaChao.value;
      return {
        modes: [refPlano.value.y, refPlanoMolhado.value.y],
        strengths: [refPlano.value.z, refPlanoMolhado.value.z],
        maps: [water?.id ?? null, wet?.id ?? null],
      };
    }

    const levels = (value) => Object.fromEntries(options.map((key) => [key, value]));
    await drawQuality({ ...levels(2), pos: 2, reflexos: 2, resolucao: 0.5, auto: false });

    const { compileAsync, renderBufferDirect } = render;
    const getProgramParameter = WebGL2RenderingContext.prototype.getProgramParameter;
    const parallelCompile = render.extensions.has('KHR_parallel_shader_compile');
    const sceneCompilations = [];
    const passTargets = new Set();
    const checkRenderMethods = () => {
      if (
        gl.getProgramParameter !== getProgramParameter ||
        render.renderBufferDirect !== renderBufferDirect
      ) {
        throw new Error('Shader warm-up replaced a WebGL query or the Three.js draw method');
      }
    };
    checkRenderMethods();
    render.compileAsync = function (root, camera, targetScene) {
      checkRenderMethods();
      const compilation = compileAsync.call(this, root, camera, targetScene);
      if (root === cena || targetScene === cena) sceneCompilations.push(compilation);
      else passTargets.add(render.getRenderTarget() === null ? 'screen' : 'offscreen');
      return compilation;
    };
    try {
      if (parallelCompile) {
        await F.aquece();
        if (!sceneCompilations.length)
          throw new Error('Warm-up did not call compileAsync for the city');
        await Promise.all(sceneCompilations);
      } else {
        const immediate = await Promise.race([
          F.aquece().then(() => true),
          new Promise((resolve) => setTimeout(resolve, 0, false)),
        ]);
        if (!immediate || sceneCompilations.length || passTargets.size) {
          throw new Error('Warm-up should finish without compiling on the fallback path');
        }
      }

      passTargets.clear();
      const target = new F.T.WebGLCubeRenderTarget(8, {
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: F.T.LinearMipmapLinearFilter,
      });
      const previousTarget = render.getRenderTarget();
      const previousFace = render.getActiveCubeFace();
      const previousMip = render.getActiveMipmapLevel();
      let preparePasses;
      let restored;
      try {
        render.setRenderTarget(target, 2, 1);
        preparePasses = F.modulos.pos.prepara();
        restored =
          render.getRenderTarget() === target &&
          render.getActiveCubeFace() === 2 &&
          render.getActiveMipmapLevel() === 1;
      } finally {
        // Return the live renderer to its original state before yielding to the city loop.
        render.setRenderTarget(previousTarget, previousFace, previousMip);
        target.dispose();
      }
      await preparePasses;
      if (!restored || !passTargets.has('screen') || !passTargets.has('offscreen')) {
        throw new Error('Postprocessing warm-up did not compile both targets and restore state');
      }
      checkRenderMethods();
    } finally {
      render.compileAsync = compileAsync;
    }

    const river = F.river?.mesh;
    const riverAttached = Boolean(
      river?.isMesh &&
      river.visible &&
      river.geometry.index?.count &&
      cena.getObjectById(river.id) === river,
    );
    const { quarto, az, zoom } = S;
    const pan = S.pan.clone();
    let reflections;
    try {
      S.quarto = 2;
      S.az = (5 * Math.PI) / 4;
      S.sujo = true;
      await waitForDraw('river camera heading');

      // Frame the western riverbank with wet road also visible in the orthographic view.
      const bank = new F.T.Vector3(-86, 0, -70).applyMatrix4(mundo.matrixWorld).project(cam);
      const zoomFactor = (cam.right - cam.left) / canvas.clientWidth / 0.039;
      S.pan.set(
        -bank.x * canvas.clientWidth * 0.5 * zoomFactor,
        bank.y * canvas.clientHeight * 0.5 * zoomFactor,
      );
      S.zoom *= zoomFactor;
      S.sujo = true;
      await waitForDraw('river and wet road captures', () => {
        reflections = reflectionState();
        const { modes, strengths, maps } = reflections;
        return (
          modes[0] === 1 &&
          modes[1] === 2 &&
          strengths.every((strength) => strength > 0) &&
          maps.every((map) => map !== null) &&
          maps[0] !== maps[1]
        );
      }).catch((error) => {
        throw new Error(`${error.message}: ${JSON.stringify(reflections)}`);
      });

      const wetTexture = F.u.refMapaChao.value;
      const setRenderTarget = render.setRenderTarget;
      const visiblePan = S.pan.clone();
      let wetCaptures = 0;
      render.setRenderTarget = function (target, ...args) {
        if (target?.texture === wetTexture) wetCaptures++;
        return setRenderTarget.call(this, target, ...args);
      };
      try {
        await waitForDraw('visible wet ground capture', () => wetCaptures > 0);
        const visibleCaptures = wetCaptures;
        S.pan.x += canvas.clientWidth * 64;
        S.sujo = true;
        await waitForDraw('camera panned beyond wet ground');

        const outline = S.bairro.base.map(([x, y]) =>
          new F.T.Vector3(x, -0.02, -y).applyMatrix4(mundo.matrixWorld).project(cam),
        );
        if (!outline.length || !outline.every((point) => point.x > 1)) {
          throw new Error('Expected the entire wet ground outline outside the right view edge');
        }
        if (wetCaptures !== visibleCaptures) {
          throw new Error(
            `Off-screen wet ground produced ${wetCaptures - visibleCaptures} captures`,
          );
        }
      } finally {
        render.setRenderTarget = setRenderTarget;
        S.pan.copy(visiblePan);
        S.sujo = true;
      }

      // Keep the camera on both surfaces while checking that disabling them clears their bindings.
      await drawQuality(levels(0));
      const cleared = reflectionState();
      if (
        cleared.modes.some(Boolean) ||
        cleared.strengths.some(Boolean) ||
        cleared.maps.some((map) => map !== null)
      ) {
        throw new Error(
          `Disabled planar reflections retained captures: ${JSON.stringify(cleared)}`,
        );
      }
    } finally {
      Object.assign(S, { quarto, az, zoom, sujo: true });
      S.pan.copy(pan);
    }

    const warm = await drawQuality({ colorMatrix: 1 }, readPixels);
    const cool = await drawQuality({ colorMatrix: 2 }, readPixels);
    return { renderer, legacyQuality, riverAttached, warm, cool };
  }, advancedOptions);
}

async function exerciseControls(page) {
  await page.locator('#fxabre').click();
  const hour = page.locator('#fxhora');
  await hour.press('ArrowRight');
  assert.equal(await hour.inputValue(), '16.1');
  assert.equal(await page.evaluate(() => window.fx.hora), 16.1);
  await hour.press('ArrowLeft');
  assert.equal(await hour.inputValue(), '16');
  assert.equal(await page.evaluate(() => window.fx.hora), 16);

  await page.locator('#fxadvanced summary').click();
  const advancedRows = page.locator('#fxadvanced [data-quality]');
  assert.deepEqual(
    (await advancedRows.evaluateAll((rows) => rows.map((row) => row.dataset.quality))).sort(),
    [...advancedOptions].sort(),
  );
  const tonalities = page.locator('[data-quality="colorMatrix"]').getByRole('button');
  const waterMirror = page.locator('[data-quality="waterMirror"]').getByRole('button');
  assert.equal(await tonalities.last().getAttribute('aria-pressed'), 'true');
  assert.equal(await tonalities.last().isEnabled(), true);
  assert.equal(await waterMirror.last().isEnabled(), true);

  await page.evaluate(() => window.fx.poeQualidade({ reflexos: 0 }));
  assert.equal(await waterMirror.last().isDisabled(), true);
  assert.equal(await tonalities.last().isEnabled(), true);
  await page.evaluate(() => window.fx.poeQualidade({ pos: 0, reflexos: 2 }));
  assert.equal(await waterMirror.last().isDisabled(), true);
  assert.equal(await tonalities.last().isDisabled(), true);
  await page.evaluate(() => window.fx.poeQualidade('desligada'));
  assert.equal(await page.locator('#fxopcoes').evaluate((settings) => settings.disabled), true);
  await page.locator('#fxfecha').click();
  assert.equal(await page.locator('#fxpainel').isHidden(), true);
}

async function main() {
  const errors = new Set();
  let browser;
  let page;
  try {
    browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    page = await browser.newPage({
      viewport: { width: 480, height: 320 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(60000);
    page.on('pageerror', (error) => errors.add(error.stack || error.message));
    page.on('console', (message) => {
      const text = message.text();
      if (message.type() === 'error' && /shader|webglprogram|^efeitos?\b/i.test(text)) {
        errors.add(text);
      }
    });

    await page.goto('http://127.0.0.1:8123/?depura=1&qualidade=media&hora=16&chuva=1');
    await page.waitForFunction(() => Boolean(window.editor), null, { timeout: 30000 });
    await page.locator('#abrebairro').click();
    await page.waitForFunction(
      () =>
        window.fx?.predef === 'media' &&
        window.fx.S.bairro &&
        !document.querySelector('#quarteirao').hidden,
      null,
      { timeout: 60000 },
    );
    const { renderer, legacyQuality, riverAttached, warm, cool } = await exerciseRendering(page);
    assert.deepEqual(legacyQuality, {
      ...Object.fromEntries(advancedOptions.map((key) => [key, 1])),
      aa: 2,
      localContrast: 0,
      outlines: 0,
      stainedGlass: 0,
      colorMatrix: 0,
      sombra: 1,
      vegetacao: 1,
      pos: 1,
      vida: 1,
      reflexos: 1,
      resolucao: 1,
      auto: true,
    });
    assert.equal(riverAttached, true, 'Expected a visible river mesh attached to the scene');
    assert.ok(
      warm.range > 8 && cool.range > 8,
      `Expected scene detail in both frames: ${JSON.stringify({ warm, cool })}`,
    );
    assert.ok(
      warm.redMinusBlue - cool.redMinusBlue > 1,
      `Expected warm pixels to be redder than cool pixels: ${JSON.stringify({ warm, cool })}`,
    );
    await exerciseControls(page);
    assert.equal(errors.size, 0, 'Expected no page, shader, or effects module errors');
    console.log(
      `Advanced visuals rendered on ${renderer}; shader warm-up, legacy settings, simultaneous reflections, off-screen wet ground culling, color matrix and controls verified.`,
    );
  } finally {
    try {
      await page?.close();
    } finally {
      await browser?.close();
      for (const error of errors) console.error(error);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
