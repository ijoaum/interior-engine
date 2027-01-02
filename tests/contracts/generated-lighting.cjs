const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const catalog = require('../../assets/models/catalog.json');

test('lighting completion fits catalog fixtures and remains idempotent on an apartment floor', async (t) => {
  const three = pathToFileURL(require.resolve('../../site/vendor/three.module.min.js')).href;
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      return nextResolve(specifier === 'three' ? three : specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const { MODULOS, medidasDe, niveis } = await import('../../site/src/assets/catalog.js');
  const { iniciar } = await import('../../site/src/assets/model-loader.js');
  const { completeLightingLayout } = await import('../../site/src/generation/lighting-layout.js');
  const { createObject, getCollisionBoxes, getFootprint, moduleDepth } =
    await import('../../site/src/generation/placement-geometry.js');
  const fetch = t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(url === './models/catalog.json' ? catalog : {}),
  );
  await iniciar();
  fetch.mock.restore();

  const switchId = 'modelo-il-interruptor';
  const panelId = 'modelo-il-quadro-de-luz';
  const lampId = 'modelo-il-abajur-de-linho';
  const tableId = 'modelo-qt-mesa-de-cabeceira-em-ponte';
  const existingLightId = 'modelo-il-plafon-em-moldura-quadrada';
  const height = 270;
  const room = (id, x, ap) => ({ id, x, y: 0, ap, largura: 400, profundidade: 350 });
  const placed = (id, sala, module, x, y, rotation = 0) => ({
    id,
    sala,
    ...createObject(module, x, y, rotation),
  });
  const door = placed('door', 'living', 'porta', 400 - moduleDepth('porta') / 2, 170, 270);
  const project = {
    versao: 3,
    comodo: { altura: height },
    salas: [room('living', 0, 1), room('bedroom', 400, 1), room('studio', 800, 2)],
    objetos: [
      door,
      placed('luz1', 'living', tableId, 60, 60),
      placed('second-table', 'living', tableId, 60, 140),
      placed('existing-light', 'studio', existingLightId, 200, 175),
    ],
  };
  const original = structuredClone(project.objetos);
  completeLightingLayout(project);
  const firstPass = structuredClone(project.objetos);
  completeLightingLayout(project);
  assert.deepEqual(project.objetos, firstPass, 'A second pass must leave the floor unchanged');
  assert.deepEqual(firstPass.slice(0, original.length), original, 'Existing objects are preserved');
  assert.equal(
    new Set(firstPass.map(({ id }) => id)).size,
    firstPass.length,
    'Object IDs are unique',
  );

  for (const room of project.salas) {
    const objects = firstPass.filter(({ sala }) => sala === room.id);
    const ceiling = objects.filter(({ modulo }) => MODULOS[modulo].apoio === 'teto');
    assert.equal(ceiling.length, 1, `Expected one ceiling fixture in ${room.id}`);
    const [light] = ceiling;
    const registration = catalog.find(({ id }) => `modelo-${id}` === light.modulo);
    assert.equal(MODULOS[light.modulo].arquivo, light.modulo, 'Use the registered GLB module');
    assert.match(registration?.arquivo || '', /^lighting\/.*\.glb$/);
    const [left, right, near, far] = getFootprint(light);
    assert.ok(left >= 0 && right <= room.largura && near >= 0 && far <= room.profundidade);
    assert.ok(
      getCollisionBoxes(light, height).every((box) => box[2] < height && box[3] === height),
    );

    const switches = objects.filter(({ modulo }) => modulo === switchId);
    assert.equal(switches.length, 1, `Expected one switch in ${room.id}`);
    if (room.ap !== 1) continue;
    const [wallSwitch] = switches;
    const ownsDoor = room.id === door.sala;
    assert.equal(wallSwitch.giro, ownsDoor ? 270 : 90, 'The switch uses its side of the door wall');
    const switchBounds = getFootprint(wallSwitch);
    assert.equal(ownsDoor ? switchBounds[1] : switchBounds[0], ownsDoor ? room.largura : 0);
    const gap =
      Math.abs(wallSwitch.y - door.y) -
      (medidasDe(door).largura + medidasDe(wallSwitch).largura) / 2;
    assert.ok(gap >= 0 && gap <= 25, `Switch must be beside the opening, got a ${gap} cm gap`);
  }

  const roomById = new Map(project.salas.map((room) => [room.id, room]));
  const panels = firstPass.filter(({ modulo }) => modulo === panelId);
  assert.deepEqual(panels.map(({ sala }) => roomById.get(sala).ap).sort(), [1, 2]);

  const lamps = firstPass.filter(({ modulo }) => modulo === lampId);
  assert.equal(lamps.length, 1, 'One table lamp serves the room even with two suitable tables');
  const [lamp] = lamps;
  const table = firstPass.find(({ id }) => id === lamp.sobre);
  assert.equal(table?.modulo, tableId);
  const [xMin, xMax, yMin, yMax] = niveis(table)[lamp.nivel];
  const [left, right, near, far] = getFootprint(lamp);
  assert.ok(left >= xMin && right <= xMax && near >= yMin && far <= yMax);
});
