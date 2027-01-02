const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { registerHooks } = require('node:module');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const site = path.resolve(__dirname, '../site');
const durations = {
  abraca: 3,
  aceno: 2,
  alcanca: 2,
  alongar: 4.6,
  andar: 32 / 30,
  banho: 2,
  bebe: 2.4,
  cocar: 4,
  correr: 0.8,
  deitado: 4,
  digita: 2,
  digitaSentado: 2,
  lava: 2,
  le: 4,
  leSentado: 4,
  monta: 2,
  nada: 1.6,
  olhar: 5.6,
  parado: 4,
  pedala: 0.9,
  peso: 2.4,
  segura: 4,
  sentado: 104 / 30,
  taco: 2,
  troca: 5,
  violao: 2.2,
};
const sides = ['E', 'D'];
const chains = sides.flatMap((side) => [
  ['quadril', `perna${side}`, `joelho${side}`, `pe${side}`],
  ['tronco', `braco${side}`, `cotovelo${side}`, `mao${side}`],
  ['cabeca', `olho${side}`, `iris${side}`],
]);
chains.push(['quadril', 'tronco', 'cabeca', 'frente']);

let bytes, gltf, bin, three, GLTFLoader, ROUPAS, carGeometry;
test.before(async () => {
  bytes = readFileSync(path.join(site, 'data/character.glb'));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  assert.equal(bytes.toString('ascii', 16, 20), 'JSON');
  assert.equal(bytes.toString('ascii', jsonEnd + 4, jsonEnd + 8), 'BIN\0');
  bin = bytes.subarray(jsonEnd + 8);
  assert.equal(bytes.readUInt32LE(jsonEnd), bin.length);
  gltf = JSON.parse(bytes.toString('utf8', 20, jsonEnd));
  assert.equal(gltf.buffers.length, 1);
  assert.equal(gltf.buffers[0].uri, undefined);

  // Use the same vendored modules as the site's import map, without a browser.
  const threeUrl = pathToFileURL(path.join(site, 'vendor/three.module.min.js')).href;
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      return nextResolve(specifier === 'three' ? threeUrl : specifier, context);
    },
  });
  try {
    three = await import(threeUrl);
    ({ GLTFLoader } = await import('../site/vendor/GLTFLoader.js'));
    ({ ROUPAS } = await import('../site/src/game/character.js'));
    carGeometry = await import('../site/src/world/block-geometry.js');
  } finally {
    hook.deregister();
  }
});

function floatRows(index, type, width, label) {
  const accessor = gltf.accessors[index];
  assert.equal(accessor.type, type, label);
  assert.equal(accessor.componentType, 5126, label);
  assert.equal(accessor.sparse, undefined, label);
  const view = gltf.bufferViews[accessor.bufferView];
  const viewOffset = view.byteOffset ?? 0;
  const offset = accessor.byteOffset ?? 0;
  const size = width * 4;
  const stride = view.byteStride ?? size;
  assert.ok(stride >= size && accessor.count > 0, label);
  assert.ok(offset + (accessor.count - 1) * stride + size <= view.byteLength, label);
  assert.ok(viewOffset + view.byteLength <= bin.length, label);
  const rows = Array.from({ length: accessor.count }, (_, row) =>
    Array.from({ length: width }, (_, col) =>
      bin.readFloatLE(viewOffset + offset + row * stride + col * 4),
    ),
  );
  assert.ok(
    rows.every((row) => row.every(Number.isFinite)),
    `${label} contains non-finite data`,
  );
  return rows;
}

test('character keeps the named joints and skinned outfits used by the game', () => {
  const nodeIndex = new Map(gltf.nodes.map(({ name }, index) => [name, index]));
  const skinned = gltf.nodes.filter((node) => node.skin !== undefined);
  assert.ok(skinned.length > 0);
  for (const node of skinned) {
    const skin = gltf.skins[node.skin];
    for (const chain of chains) {
      for (const [index, name] of chain.entries()) {
        const joint = nodeIndex.get(name);
        assert.ok(skin.joints.includes(joint), `${node.name} is missing joint ${name}`);
        if (index > 0) {
          const parent = gltf.nodes[nodeIndex.get(chain[index - 1])];
          assert.ok(
            parent.children?.includes(joint),
            `${name} must remain a child of ${parent.name}`,
          );
        }
      }
    }
  }
  const skinnedMaterials = (nodes) =>
    nodes.flatMap((node) =>
      gltf.meshes[node.mesh].primitives.map(({ material }) => gltf.materials[material]?.name),
    );
  const materials = skinnedMaterials(skinned);
  for (const name of ['calca', 'sapato']) assert.ok(materials.includes(name), `Missing ${name}`);
  for (const { corte } of ROUPAS) {
    const shirt = skinned.filter(
      (node) =>
        node.name?.startsWith(corte) ||
        gltf.nodes[nodeIndex.get(corte)]?.children?.includes(nodeIndex.get(node.name)),
    );
    assert.ok(skinnedMaterials(shirt).includes('camisa'), `Missing skinned shirt ${corte}`);
  }
});

test('character clips keep their durations, ordered inputs and matching loop endpoints', () => {
  const clips = gltf.animations.map(({ name }) => name);
  assert.equal(clips.length, new Set(clips).size, 'Duplicate clip names');
  for (const name of Object.keys(durations))
    assert.ok(clips.includes(name), `Missing clip ${name}`);

  for (const { name, channels, samplers } of gltf.animations) {
    assert.ok(channels.length > 0, `${name} has no animated channels`);
    let end = 0;
    for (const { sampler, target } of channels) {
      const node = gltf.nodes[target.node];
      const label = `${name}/${node.name}/${target.path}`;
      const { input, output, interpolation = 'LINEAR' } = samplers[sampler];
      const times = floatRows(input, 'SCALAR', 1, label).map(([time]) => time);
      assert.equal(times[0], 0, `${label} must start at zero`);
      assert.ok(
        times.every((time, i) => i === 0 || time > times[i - 1]),
        `${label} times overlap`,
      );
      end = Math.max(end, times.at(-1));

      const rotation = target.path === 'rotation';
      assert.ok(rotation || ['translation', 'scale'].includes(target.path), label);
      const values = floatRows(output, rotation ? 'VEC4' : 'VEC3', rotation ? 4 : 3, label);
      const cubic = interpolation === 'CUBICSPLINE';
      assert.equal(values.length, times.length * (cubic ? 3 : 1), label);
      // Spline tangents are derivatives. Only the middle row of each key is a pose.
      const keys = cubic ? values.filter((_, i) => i % 3 === 1) : values;
      const first = keys[0];
      const last = keys.at(-1);
      if (rotation) {
        assert.ok(
          keys.every((key) => Math.abs(Math.hypot(...key) - 1) < 1e-4),
          `${label} has non-unit quaternions`,
        );
        const dot = first.reduce((sum, component, i) => sum + component * last[i], 0);
        assert.ok(Math.abs(dot) > 1 - 1e-5, `${label} jumps in orientation at the loop seam`);
      } else {
        assert.ok(
          first.every((component, i) => Math.abs(component - last[i]) < 1e-4),
          `${label} jumps at the loop seam`,
        );
      }
    }
    assert.ok(end > 0, `${name} has no duration`);
    if (Object.hasOwn(durations, name)) {
      assert.ok(Math.abs(end - durations[name]) < 1e-4, `${name} duration changed to ${end}s`);
    }
  }
});

test('baked idle keeps the feet planted and gait moves each foot through its stride', async () => {
  const { scene, animations } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  const mixer = new three.AnimationMixer(scene);
  const clips = new Map(animations.map((clip) => [clip.name, clip]));

  for (const [name, contact, halfStride] of [
    ['parado', 0, 0],
    ['andar', 0.52, 0.375],
    ['correr', 0.27, 0.33],
  ]) {
    const clip = clips.get(name);
    mixer.clipAction(clip).play();
    for (const [index, side] of sides.entries()) {
      const foot = scene.getObjectByName(`pe${side}`);
      const position = new three.Vector3();
      const sample = (phase) => {
        mixer.setTime(((phase - index * 0.5 + 1) % 1) * clip.duration);
        return foot.getWorldPosition(position).clone();
      };
      const samples = Array.from({ length: 32 }, (_, frame) => sample(frame / 32));
      if (contact === 0) {
        const origin = samples[0];
        assert.ok(
          samples.every((point) => origin.distanceTo(point) < 0.035),
          `${name}/${side}: standing foot moved more than 3.5 cm`,
        );
      } else {
        // In the middle of stance each foot travels back relative to the character's root.
        const front = sample(contact * 0.25);
        const back = sample(contact * 0.75);
        assert.ok(
          Math.abs(front.z - back.z - halfStride) < 0.09,
          `${name}/${side}: planted foot no longer follows the authored stride`,
        );
        const highest = Math.max(...samples.map((point) => point.y));
        assert.ok(
          highest - Math.min(front.y, back.y) > 0.025,
          `${name}/${side}: missing foot lift`,
        );
      }
    }
    mixer.stopAllAction();
  }
});

test('parked cars repeat geometry and preserve the random draws and collision footprint', () => {
  const { carro, Peca, semSolidos, sorteio } = carGeometry;
  const [x, y, angle, height] = [3, -5, Math.PI / 7, 0.2];
  for (const seed of ['carro0/0', 'carro4/1', 'carro14/3']) {
    const generate = () => {
      const geometry = new Peca();
      const rng = sorteio(seed);
      const obstacles = semSolidos(() => carro(geometry, rng, x, y, angle, height));
      return { geometry: geometry.v, obstacles, nextDraw: rng.n() };
    };
    const car = generate();
    assert.deepEqual(car, generate(), seed);
    assert.ok(car.geometry.size > 1, `${seed}: missing geometry`);
    for (const coordinates of car.geometry.values()) {
      assert.ok(coordinates.length > 0 && coordinates.length % 9 === 0, seed);
      assert.ok(coordinates.every(Number.isFinite), seed);
    }

    const expected = sorteio(seed);
    expected.n(); // Paint selection.
    const roofHeight = expected.chance(0.3) ? 1.68 : 1.46;
    const length = expected.de(1.95, 2.2);
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    assert.equal(car.nextDraw, expected.n(), `${seed}: car consumed a different number of draws`);
    assert.deepEqual(car.obstacles, [
      {
        t: 'barra',
        d: [x - dx, y - dy, x + dx, y + dy, 1.72],
        que: 'carro',
        x,
        y,
        ang: angle,
        L: length,
        W: 0.86,
        A: roofHeight,
        h: height,
      },
    ]);
  }
});
