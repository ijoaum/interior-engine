// Tests the desktop view lifecycle, manifest, install prompt, and offline use.
const { chromium } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path'),
  { createRequestHandler } = require('../tools/serve.cjs');
let failures = 0;
const ok = (n, v, x = '') => {
  if (!v) failures++;
  console.log(v ? 'ok ' : 'FAIL', n, x);
};
const preview = process.env.SITE_DIR === 'dist',
  SITE_ROOT = path.join(__dirname, preview ? '../dist' : '../site');
const atlasMeshes = '/data/atlas/meshes.json';

async function checkDesktopViews(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 660 },
    reducedMotion: 'reduce',
  });
  const editorCanvas = page.locator('#cena');
  const city = page.locator('#quarteirao');
  const openNeighborhood = page.locator('#abrebairro');
  const settle = () =>
    page.evaluate(async () => {
      for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
      return window.viewProbe.editor;
    });
  try {
    page.on('pageerror', (error) => ok('No desktop script errors', false, error.stack));
    await page.goto(`${url}&qualidade=desligada`);
    await page.waitForFunction(() => window.editor?.chama() > 0, null, { timeout: 60000 });
    await page.evaluate(async () => {
      const { Scene } = await import('three');
      const probe = (window.viewProbe = { editor: { frames: 0 }, city: new Map() });
      const onAfterRender = Scene.prototype.onAfterRender;
      Scene.prototype.onAfterRender = function (renderer, scene, camera) {
        onAfterRender.call(this, renderer, scene, camera);
        const canvas = renderer.domElement;
        if (canvas.id === 'cena' && !renderer.getRenderTarget()) {
          probe.editor = {
            frames: probe.editor.frames + 1,
            triangles: renderer.info.render.triangles,
            heading: Math.atan2(camera.position.x, camera.position.z),
            width: canvas.width,
          };
        }
      };
    });

    await openNeighborhood.click();
    await page.waitForFunction(
      () => window.fx?.S.bairro && typeof window.fx.passo === 'function',
      null,
      { timeout: 60000 },
    );
    await page.evaluate(() => {
      window.viewProbe.editor = { frames: 0 };
      const effects = window.fx;
      const step = effects.passo;
      effects.passo = function (now) {
        const ticks = window.viewProbe.city;
        ticks.set(now, (ticks.get(now) || 0) + 1);
        return step.call(this, now);
      };
    });
    await page.locator('#qfecha').click();
    await editorCanvas.waitFor({ state: 'visible' });
    await page.waitForFunction(() => window.viewProbe.editor.triangles > 0);
    const beforeRotation = await settle();
    ok('Closing the neighborhood redraws the editor', await city.isHidden());

    await page.evaluate(() => {
      const rotate = document.querySelector('#gira2');
      rotate.click();
      rotate.click();
    });
    const rotated = await settle();
    ok(
      'Editor coalesces camera rotations into one visible frame',
      rotated.frames === beforeRotation.frames + 1 &&
        rotated.triangles > 0 &&
        rotated.heading !== beforeRotation.heading,
      JSON.stringify({ beforeRotation, rotated }),
    );

    await page.setViewportSize({ width: 1120, height: 720 });
    await page.waitForFunction((width) => window.viewProbe.editor.width !== width, rotated.width);
    const resized = await settle();
    ok(
      'Editor renders its resized canvas',
      resized.frames > rotated.frames && resized.width > rotated.width && resized.triangles > 0,
      JSON.stringify({ rotated, resized }),
    );
    ok('Idle editor stops drawing', (await settle()).frames === resized.frames);

    await page.evaluate(() => window.viewProbe.city.clear());
    await settle();
    ok(
      'Closed neighborhood stops ticking',
      (await page.evaluate(() => window.viewProbe.city.size)) === 0,
    );
    await openNeighborhood.click();
    await city.waitFor({ state: 'visible' });
    await settle();
    const cityTicks = await page.evaluate(() => Array.from(window.viewProbe.city.values()));
    ok(
      'Reopened neighborhood runs one city tick per animation frame',
      cityTicks.length > 0 && cityTicks.every((ticks) => ticks === 1),
      JSON.stringify(cityTicks),
    );
  } finally {
    await page.close();
  }
}

(async () => {
  let browser, server;
  try {
    fs.mkdirSync('output', { recursive: true });
    let requestPaths = [],
      atlasUnavailable = false;
    const serve = createRequestHandler({ preview });
    const s = (server = http.createServer((request, response) => {
      const pathname = request.url.split('?')[0];
      requestPaths.push(pathname);
      if (atlasUnavailable && pathname === atlasMeshes) {
        response.writeHead(503);
        response.end();
        return;
      }
      serve(request, response);
    }));
    await new Promise((f) => s.listen(0, '127.0.0.1', f));
    const URL = `http://127.0.0.1:${s.address().port}/?app`;
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    await checkDesktopViews(b, URL);
    const c = await b.newContext({
        viewport: { width: 390, height: 800 },
        hasTouch: true,
        isMobile: true,
      }),
      p = await c.newPage();
    p.on('pageerror', (e) => ok('No page script errors', false, e.stack));
    await p.goto(URL);
    await p.waitForFunction('window.editor', null, { timeout: 60000 });
    const cdp = await c.newCDPSession(p),
      m = await cdp.send('Page.getAppManifest');
    ok(
      'Valid manifest',
      m.errors.length === 0 && /Editor de interiores/.test(m.data),
      JSON.stringify(m.errors),
    );
    for (const i of JSON.parse(m.data).icons)
      ok(
        'Icon ' + i.src,
        fs.readFileSync(path.join(SITE_ROOT, i.src)).readUInt32BE(16) === parseInt(i.sizes),
      );
    const installabilityErrors = (
      await cdp.send('Page.getInstallabilityErrors')
    ).installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
    ok('Installable', !installabilityErrors.length, JSON.stringify(installabilityErrors));
    await p.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      window.installPromptCount = 0;
      e.prompt = () => {
        window.installPromptCount++;
      };
      e.userChoice = Promise.resolve({ outcome: 'dismissed' });
      dispatchEvent(e);
    });
    ok('Offers installation', await p.locator('#convite').isVisible());
    await p.screenshot({ path: 'output/app-convite.png' });
    ok(
      'No horizontal scrolling',
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    );
    await p.click('#convite .sim');
    ok(
      'Prompts the browser and closes',
      (await p.evaluate(() => window.installPromptCount)) === 1 &&
        (await p.locator('#convite').isHidden()),
    );
    // Wait for the installation and its initial assets before testing controlled reloads.
    const hasCachedResources = () =>
      p.evaluate(async () => {
        const n = [...document.scripts]
          .map((s) => s.src)
          .concat(performance.getEntriesByType('resource').map((e) => e.name))
          .filter((u) => u.startsWith(location.origin) && !/sw\.js/.test(u));
        for (const u of n) if (!(await caches.match(u))) return false;
        return !!navigator.serviceWorker.controller;
      });
    let resourcesCached = false;
    for (let i = 0; i < 60 && !resourcesCached; i++) {
      await p.waitForTimeout(1000);
      resourcesCached = await hasCachedResources();
    }
    ok('Cached files from the first visit', resourcesCached);
    ok(
      'Atlas meshes stay out of startup and installation',
      !requestPaths.includes(atlasMeshes) &&
        !(await p.evaluate(async (url) => !!(await caches.match(url)), atlasMeshes)),
    );
    requestPaths = [];
    await p.reload();
    await p.waitForFunction('window.editor', null, { timeout: 60000 });
    ok(
      'A current worker checks its stamp and serves the editor shell from cache',
      requestPaths.includes('/sw.js') &&
        !requestPaths.some((pathname) => /^\/(?:src|vendor)\/.*\.js$/.test(pathname)) &&
        !requestPaths.includes('/models/catalog.json'),
      requestPaths.join(', '),
    );

    atlasUnavailable = true;
    const unavailable = await p.evaluate(async () => {
      const mounted = editor.monta('Atlas');
      const object = editor.estado().objetos[0];
      const results = await Promise.allSettled([mounted, editor.glb(object)]);
      return object.modulo.startsWith('atlas-') && results.every((r) => r.status === 'rejected');
    });
    ok(
      'Atlas mount and export share a failed request and keep the project state',
      unavailable && requestPaths.filter((url) => url === atlasMeshes).length === 1,
    );
    atlasUnavailable = false;
    const exportedAtlas = await p.evaluate(async () => {
      const mounted = editor.monta('Atlas');
      const [bytes] = await Promise.all([editor.glb(), mounted]);
      const header = new DataView(bytes.buffer);
      const json = JSON.parse(
        new TextDecoder().decode(bytes.subarray(20, 20 + header.getUint32(12, true))),
      );
      return (
        header.getUint32(0, true) === 0x46546c67 &&
        json.materials.some((material) => material.name?.startsWith('atlas_'))
      );
    });
    ok(
      'A second Atlas request loads the actual geometry for export',
      exportedAtlas && requestPaths.filter((url) => url === atlasMeshes).length === 2,
    );
    await p.waitForFunction(async (url) => !!(await caches.match(url)), atlasMeshes);

    s.close();
    s.closeAllConnections();
    const serverOffline = await p.evaluate(() =>
      fetch('nao-existe.txt').then(
        () => false,
        () => true,
      ),
    );
    ok('Server is offline', serverOffline);
    await p.reload();
    ok(
      'Opens offline',
      await p.waitForFunction('window.editor', null, { timeout: 60000 }).then(
        () => true,
        () => false,
      ),
    );
    ok(
      'Previously used Atlas furniture opens offline',
      await p.evaluate(async () => {
        await editor.monta('Atlas');
        return (
          editor.estado().objetos.every((object) => object.modulo.startsWith('atlas-')) &&
          !document.querySelector('#aviso').textContent.includes('não carregaram')
        );
      }),
    );
    await p.click('#abrequarteirao');
    ok(
      'City block works offline',
      await p.waitForSelector('#qnomes button', { timeout: 60000 }).then(
        () => true,
        () => false,
      ),
    );
    ok(
      'Effects work offline',
      await p
        .waitForFunction('window.fx && Object.keys(fx.modulos).length === 11', null, {
          timeout: 60000,
        })
        .then(
          () => true,
          () => false,
        ),
    );
    await p.click('#qjoga');
    ok(
      'Game works offline',
      await p
        .waitForFunction(
          () => window.jogo?.entradas.size > 0 && document.querySelector('#qloading').hidden,
          null,
          { timeout: 60000 },
        )
        .then(
          () => true,
          () => false,
        ),
    );
    await p.screenshot({ path: 'output/app-sem-internet.png' });
    console.log(failures ? failures + ' failures' : 'All checks passed');
    process.exitCode = failures ? 1 : 0;
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
    if (server) {
      server.close();
      server.closeAllConnections();
    }
  }
})();
