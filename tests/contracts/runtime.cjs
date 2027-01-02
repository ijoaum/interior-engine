const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { assertCacheStamp } = require('../../tools/stamp-cache.cjs');

const source = path.resolve(__dirname, '../../site');
const originals = path.resolve(__dirname, '../../assets/models');
const dist = path.resolve(__dirname, '../../dist');
const skipDist = !fs.existsSync(dist) && process.env.SITE_DIR !== 'dist';
const scope = 'https://example.test/interior-engine/';

async function assertOfflineShell(site) {
  const listeners = new Map();
  const shell = new Set();
  vm.runInNewContext(
    fs.readFileSync(path.join(site, 'sw.js'), 'utf8'),
    {
      URL,
      Request,
      self: {
        registration: { scope },
        addEventListener: (type, listener) => listeners.set(type, listener),
        skipWaiting: () => {},
      },
      caches: {
        open: async () => ({
          addAll: async (files) => {
            for (const file of files) shell.add(file.url.slice(scope.length) || './');
          },
        }),
      },
    },
    { filename: path.join(site, 'sw.js') },
  );

  let installation;
  listeners.get('install')({ waitUntil: (promise) => (installation = promise) });
  assert.ok(installation, 'The service worker must wait for the shell to be cached');
  await installation;

  assert.ok(shell.has('./'), 'The site root must be available offline');
  assert.ok(!shell.has('data/atlas/meshes.json'), 'Atlas meshes must be cached on first use');
  for (const file of [
    'manifest.webmanifest',
    'models/catalog.json',
    'optimized-models/index.json',
    'src/world/block-geometry.js',
    'src/world/coordinates.js',
    'src/game/lighting-circuits.js',
  ]) {
    assert.ok(shell.has(file), `Missing offline entry: ${file}`);
  }

  for (const entry of shell) {
    let file = entry === './' ? 'index.html' : entry;
    assert.ok(typeof file === 'string' && !file.includes('\\'), `Invalid offline entry: ${file}`);
    let current = site;
    if (site === source && file.startsWith('models/')) {
      current = originals;
      file = file.slice('models/'.length);
    }
    if (
      site === source &&
      file === 'optimized-models/index.json' &&
      !fs.existsSync(path.join(site, file))
    ) {
      // The development server supplies an empty index before optimization has run.
      continue;
    }
    // Compare directory entries so case mismatches fail on Windows as well.
    for (const segment of file.split('/')) {
      assert.ok(fs.readdirSync(current).includes(segment), `Missing published path: ${file}`);
      current = path.join(current, segment);
    }
    assert.ok(fs.statSync(current).isFile(), `Expected a published file: ${file}`);
  }

  const sourceDirectory = path.join(source, 'src');
  for (const entry of fs.readdirSync(sourceDirectory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !['.js', '.css'].includes(path.extname(entry.name))) continue;
    const relative = path.relative(source, path.join(entry.parentPath, entry.name));
    const file = relative.split(path.sep).join('/');
    assert.ok(shell.has(file), `Missing offline entry: ${file}`);
  }
}

test('the service worker precaches the complete development runtime', () =>
  assertOfflineShell(source));
test(
  'the published service worker precaches the complete runtime at exact paths',
  { skip: skipDist },
  () => assertOfflineShell(dist),
);

test('the source service worker stamp matches the shell contents', () => {
  assertCacheStamp(source, originals);
});

test('the published service worker stamp matches the shell contents', { skip: skipDist }, () => {
  assertCacheStamp(dist, originals, path.join(dist, 'models/catalog.json'));
});

test('shell caching requires a navigation check in the active worker', async () => {
  const script = fs.readFileSync(path.join(source, 'sw.js'), 'utf8');
  const workerUrl = scope + 'sw.js';
  const shellUrl = scope + 'src/editor/editor.js';
  const modelUrl = scope + 'models/chair.glb';
  const mobileUrl = scope + 'celular.html';
  const network = [];
  const saved = [];
  let workerVersion = script,
    offline = false;
  const startWorker = () => {
    let handleFetch;
    vm.runInNewContext(script, {
      URL,
      self: {
        location: new URL(workerUrl),
        registration: { scope },
        addEventListener(type, listener) {
          if (type === 'fetch') handleFetch = listener;
        },
        clients: { matchAll: async () => [] },
      },
      caches: {
        match: async (key) => new Response('cache ' + (key.url || key)),
        open: async () => ({ put: async (key) => saved.push(key.url || key) }),
      },
      fetch: async (request, options) => {
        const url = request.url || request;
        network.push(url);
        if (offline) throw Error('Offline');
        if (url === workerUrl) {
          assert.equal(options.cache, 'no-store');
          return new Response(workerVersion);
        }
        return new Response('network ' + url);
      },
    });
    return async (url, clientId, mode = 'cors') => {
      let response;
      const background = [];
      handleFetch({
        request: { url, method: 'GET', mode, headers: new Headers() },
        clientId: mode === 'navigate' ? '' : clientId,
        resultingClientId: mode === 'navigate' ? clientId : '',
        respondWith: (pending) => (response = pending),
        waitUntil: (pending) => background.push(pending),
      });
      const body = await (await response).text();
      await Promise.all(background);
      return body;
    };
  };

  const respond = startWorker();
  assert.equal(await respond(shellUrl, 'fresh'), 'network ' + shellUrl);
  network.length = 0;
  assert.equal(await respond(scope + '?app', 'desktop', 'navigate'), 'network ' + scope + '?app');
  assert.equal(await respond(shellUrl, 'desktop'), 'cache ' + shellUrl);
  assert.equal(await respond(modelUrl, 'desktop'), 'cache ' + modelUrl);
  assert.deepEqual(network, [workerUrl, scope + '?app']);
  assert.equal(await startWorker()(shellUrl, 'desktop'), 'network ' + shellUrl);

  workerVersion = "const cacheName = 'interiores-next';";
  await respond(scope, 'new-deploy', 'navigate');
  assert.equal(await respond(shellUrl, 'new-deploy'), 'network ' + shellUrl);
  assert.deepEqual(saved, [], 'A newer deploy must not overwrite the installed shell');

  offline = true;
  assert.equal(await respond(mobileUrl + '?app', 'mobile', 'navigate'), 'cache ' + mobileUrl);
  assert.equal(await respond(shellUrl, 'mobile'), 'cache ' + shellUrl);
  assert.equal(await respond(scope + '?app', 'desktop-offline', 'navigate'), 'cache ' + scope);
});

function assertPreloads(site, entry) {
  const html = fs.readFileSync(path.join(site, entry), 'utf8');
  const importMap = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const preloads = new Set(
    [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map(([, href]) => href),
  );
  const toFile = (specifier, base) => {
    const url = new URL(specifier, base);
    assert.ok(url.href.startsWith(scope), `Module outside the published site: ${url.href}`);
    const relative = url.pathname.slice(new URL(scope).pathname.length);
    let current = site;
    for (const segment of relative.split('/')) {
      assert.ok(fs.readdirSync(current).includes(segment), `Missing module: ${relative}`);
      current = path.join(current, segment);
    }
    assert.ok(fs.statSync(current).isFile(), `Expected a module file: ${relative}`);
    return relative;
  };
  assert.ok(preloads.has(importMap.imports.three), `${entry} must preload the Three.js module`);
  const modules = new Set(
    [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(([, src]) => toFile(src, scope)),
  );
  assert.ok(modules.size, `Missing module entry in ${entry}`);
  for (const file of modules) {
    const script = ts.createSourceFile(
      file,
      fs.readFileSync(path.join(site, file), 'utf8'),
      ts.ScriptTarget.Latest,
    );
    for (const node of script.statements) {
      if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
      const specifier = node.moduleSpecifier;
      if (!specifier || !ts.isStringLiteral(specifier)) continue;
      const mapped = importMap.imports[specifier.text];
      modules.add(toFile(mapped ?? specifier.text, mapped ? scope : new URL(file, scope)));
    }
  }
  const files = new Set([...preloads].map((href) => toFile(href, scope)));
  for (const file of files) {
    assert.ok(modules.has(file), `${entry} preloads ${file} outside its static module graph`);
  }
  for (const file of modules) {
    assert.ok(files.has(file), `${entry} is missing a modulepreload link for ${file}`);
  }
}

for (const entry of ['index.html', 'celular.html']) {
  test(`${entry} preloads its source static module graph`, () => assertPreloads(source, entry));
  test(`${entry} preloads its published static graph`, { skip: skipDist }, () => {
    assertPreloads(dist, entry);
  });
}

test('block and building coordinates round-trip through a translated, rotated frame', async () => {
  const { BLOCK_FRAME, fromLocalFrame, toLocalFrame } =
    await import('../../site/src/world/coordinates.js');
  const local = [2, -3];
  const world = [13, -5];
  const frame = { x: 10, y: -7, a: Math.PI / 2 };

  assert.deepEqual(toLocalFrame(local, BLOCK_FRAME), local);
  for (const [actual, expected] of [
    [fromLocalFrame(local, frame), world],
    [toLocalFrame(world, frame), local],
    [toLocalFrame(fromLocalFrame(local, frame), frame), local],
  ]) {
    assert.ok(
      Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) < 1e-10,
      `Expected [${expected}], received [${actual}]`,
    );
  }
});

test('room circuits keep independent levels, fixture assignments, and floor defaults', async () => {
  const { apartmentCircuits, createLightingCircuits } =
    await import('../../site/src/game/lighting-circuits.js');
  const floor = {
    y: 6,
    salas: [
      { id: 'hall', ap: 0, r: [0, 2, 4, 8] },
      { id: 'living', ap: 1, r: [4, 2, 8, 8] },
      { id: 'bedroom', ap: 1, r: [8, 2, 12, 8] },
    ],
    infos: [
      { o: { sala: 'living', modulo: 'ceiling-light' }, acao: 'luz' },
      { o: { sala: 'bedroom', modulo: 'janela' } },
    ],
  };
  const modules = { 'ceiling-light': { apoio: 'teto' }, janela: { apoio: 'parede' } };
  const levels = new Map([['tower/2/bedroom', 0.75]]);
  const { rooms, setLevel } = createLightingCircuits(floor, 'tower/2', levels, modules);
  const hall = rooms.get('hall');
  const living = rooms.get('living');
  const bedroom = rooms.get('bedroom');

  assert.deepEqual([hall.nivel, living.nivel, bedroom.nivel], [0.5, 0, 0.75]);
  assert.deepEqual(hall.teto, [{ X: 2, Z: 5, Y: 8.5, H: 0.1 }]);
  assert.deepEqual(living.teto, [floor.infos[0]]);
  assert.deepEqual(living.janelas, []);
  assert.deepEqual(bedroom.janelas, [floor.infos[1]]);
  assert.deepEqual(apartmentCircuits(rooms, living), [living, bedroom]);

  setLevel(living, 1);
  setLevel(hall, 0);
  assert.deepEqual([hall.nivel, living.nivel, bedroom.nivel], [0, 1, 0.75]);

  const reopened = createLightingCircuits(floor, 'tower/2', levels, modules);
  const upstairs = createLightingCircuits(floor, 'tower/3', levels, modules);
  assert.deepEqual(
    [...reopened.rooms.values()].map((circuit) => circuit.nivel),
    [0, 1, 0.75],
  );
  assert.deepEqual(
    [...upstairs.rooms.values()].map((circuit) => circuit.nivel),
    [0.5, 0, 0],
  );
});

test('seeded draws match the pre-migration sequence including accents', async () => {
  const { createSeededRandom } =
    await import('../../site/src/generation/templates/seeded-random.js');
  const draw = createSeededRandom('apartamento-ação-22');
  assert.deepEqual(
    [draw(), draw.i(1, 10), draw.de(['a', 'b', 'c']), draw.chance(0.5), draw.d(150, 800), draw()],
    [0.5929166048299521, 6, 'c', true, 270, 0.42924183909781277],
  );
});

test('editor history restores serialized projects and invalidates redo on a new edit', async () => {
  const { createHistory } = await import('../../site/src/editor/history.js');
  const history = createHistory();
  const original = JSON.stringify({ versao: 3, objetos: [] });
  const edited = { versao: 3, objetos: [{ modulo: 'modelo-il-interruptor' }] };
  history.record(original, edited);
  assert.equal(history.undo(edited), original);
  assert.equal(history.redo(JSON.parse(original)), JSON.stringify(edited));
  history.undo(edited);
  history.record(original, { ...edited, nome: 'Sala' });
  assert.equal(history.canRedo, false);
});
