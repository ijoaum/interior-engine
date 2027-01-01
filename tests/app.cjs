// Tests the manifest, install prompt, and offline use. The suite starts its own server so it can shut it down mid-test.
const { chromium } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path');
let failures = 0;
const ok = (n, v, x = '') => {
  if (!v) failures++;
  console.log(v ? 'ok ' : 'FAIL', n, x);
};
const SITE_ROOT = path.join(__dirname, '../site'),
  CONTENT_TYPES = {
    '.css': 'text/css',
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.glb': 'model/gltf-binary',
  };
(async () => {
  let browser, server;
  try {
    fs.mkdirSync('output', { recursive: true });
    const s = (server = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split('?')[0]),
        f = path.join(SITE_ROOT, u.endsWith('/') ? u + 'index.html' : u);
      fs.readFile(f, (e, d) => {
        r.writeHead(e ? 404 : 200, {
          'content-type': CONTENT_TYPES[path.extname(f)] || 'application/octet-stream',
        });
        r.end(e ? '' : d);
      });
    }));
    await new Promise((f) => s.listen(0, '127.0.0.1', f));
    const URL = `http://127.0.0.1:${s.address().port}/?app`;
    const b = (browser = await chromium.launch({
        args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      })),
      c = await b.newContext({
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
    // Wait for loaded assets to reach the cache, stop the server, then reload.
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
      await p.waitForFunction('window.jogo?.entradas.size > 0', null, { timeout: 60000 }).then(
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
