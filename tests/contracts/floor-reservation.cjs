const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');
const test = require('node:test');

const threePath = require.resolve('../../site/vendor/three.module.min.js');
let Group, createFloorSession;

test.before(async () => {
  // Resolve Three.js the same way the site's import map does.
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      return nextResolve(
        specifier === 'three' ? pathToFileURL(threePath).href : specifier,
        context,
      );
    },
  });
  try {
    ({ Group } = await import(pathToFileURL(threePath).href));
    ({ createFloorSession } = await import('../../site/src/world/floor-session.js'));
  } finally {
    hooks.deregister();
  }
});

function mobileFloor(loader) {
  const project = {};
  const interior = {
    id: 'tower',
    n: 2,
    vez: 0,
    caixa: [0, 0, 1, 1],
    pisos: new Map([[1, project]]),
    malhas: new Map(),
  };
  const state = { dentro: interior, jogo: {}, cena: new Group(), render: {} };
  const noop = () => {};
  const session = createFloorSession({
    state,
    getEditor: () => ({ celular: true }),
    loader,
    createSlab: () => {
      const slab = new Group();
      slab.userData.fachada = true;
      return slab;
    },
    floorHeight: () => 3,
    updatePanel: noop,
    updateLight: noop,
    updateLabels: noop,
    invalidateShadows: noop,
    showNotice: noop,
  });
  return { project, interior, state, goToFloor: session.goToFloor };
}

test('mobile floor navigation takes the reservation before effects can dispose it', async (t) => {
  const reserved = new Group();
  let available = reserved;
  const loader = {
    reservedMesh: t.mock.fn((_project, take) => {
      const mesh = available;
      if (take) available = null;
      return mesh;
    }),
    prewarmFloor: t.mock.fn(),
    takePrewarmedMesh: t.mock.fn(),
  };
  const { project, interior, state, goToFloor } = mobileFloor(loader);

  const visit = goToFloor(1);
  available = null;
  assert.equal(await visit, true);
  assert.deepEqual(
    loader.reservedMesh.mock.calls.map((call) => call.arguments),
    [[project, true]],
  );
  assert.equal(loader.prewarmFloor.mock.callCount(), 0);
  assert.equal(loader.takePrewarmedMesh.mock.callCount(), 0);
  assert.equal(interior.malhas.get('1/jogo'), reserved);
  assert.equal(reserved.parent, state.cena);
});

test('mobile floor navigation takes a prewarmed mesh once when effects have cleared reservations', async (t) => {
  const prewarmed = new Group();
  const loader = {
    reservedMesh: () => undefined,
    prewarmFloor: t.mock.fn(),
    takePrewarmedMesh: t.mock.fn(() => prewarmed),
  };
  const { interior, goToFloor } = mobileFloor(loader);

  assert.equal(await goToFloor(1), true);
  assert.equal(loader.prewarmFloor.mock.callCount(), 1);
  assert.equal(loader.takePrewarmedMesh.mock.callCount(), 1);
  assert.equal(interior.malhas.get('1/jogo'), prewarmed);
});

test('a stale mobile floor visit lets the loader retain ownership of the prewarmed mesh', async (t) => {
  const pending = Promise.withResolvers();
  const loader = {
    reservedMesh: () => undefined,
    prewarmFloor: () => pending.promise,
    takePrewarmedMesh: t.mock.fn(),
  };
  const { state, goToFloor } = mobileFloor(loader);

  const visit = goToFloor(1);
  state.dentro = null;
  pending.resolve();
  assert.equal(await visit, undefined);
  assert.equal(loader.takePrewarmedMesh.mock.callCount(), 0);
  assert.equal(state.cena.children.length, 0);
});
