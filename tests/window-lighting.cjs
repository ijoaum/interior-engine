const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function readLighting(page) {
  return page.evaluate(async () => {
    const T = await import('three');
    const { medidasDe } = await import('./src/assets/catalog.js');
    const { buildRoom, setWallHeight } = await import('./src/rendering/walls.js');
    const { buildWindowLayout } = await import('./src/rendering/lighting/window-layout.js');
    const { injectWindowLighting } = await import('./src/rendering/lighting/window-shader.js');

    const origin = new T.Vector3(-7, 9, 11);
    const comodo = {
      largura: 600,
      profundidade: 600,
      altura: 270,
      piso: 'claro',
      parede: 'claro',
    };
    const room = { ...comodo, id: 'room', x: 0, y: 0 };
    const aperture = {
      id: 'opening',
      modulo: 'janela',
      sala: room.id,
      x: 300,
      y: 0,
      giro: 0,
      elevacao: 95,
    };
    const project = { comodo, salas: [room], objetos: [aperture] };
    const layout = buildWindowLayout(project, origin.x, origin.y, origin.z);
    const { largura: width, altura: height } = medidasDe(aperture);
    const floorPlan = buildRoom(room, [
      [
        0,
        aperture.x - width / 2,
        aperture.x + width / 2,
        aperture.elevacao,
        aperture.elevacao + height,
      ],
    ]);
    floorPlan.position.copy(origin);
    const floor = floorPlan.getObjectByName('piso');
    const walls = floorPlan.children.filter((child) => child.muro);
    const layoutTextures = [];
    function createLayoutTexture({ data, width, height }) {
      const texture = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType);
      texture.minFilter = texture.magFilter = T.NearestFilter;
      texture.needsUpdate = true;
      layoutTextures.push(texture);
      return texture;
    }
    const uniforms = {
      windowLayout: { value: createLayoutTexture(layout) },
      windowGrid: {
        value: new T.Vector4(layout.x0, layout.z0, layout.cellSize, layout.gridHeight),
      },
      windowLevel: { value: new T.Vector4(layout.baseY, layout.topY, 1, 1) },
      windowSun: { value: new T.Vector3() },
    };
    function bindLayout(project) {
      const layout = buildWindowLayout(project, origin.x, origin.y, origin.z);
      uniforms.windowLayout.value = createLayoutTexture(layout);
      uniforms.windowGrid.value.set(layout.x0, layout.z0, layout.cellSize, layout.gridHeight);
    }
    const floorMaterial = new T.MeshStandardMaterial({ color: new T.Color(0.5, 0.5, 0.5) });
    floorMaterial.onBeforeCompile = (shader) => injectWindowLighting(shader, uniforms);
    const roomMaterials = new Set();
    floorPlan.traverse((object) => {
      if (!object.isMesh) return;
      roomMaterials.add(object.material);
      object.castShadow = object !== floor;
    });
    floor.material = floorMaterial;
    floor.receiveShadow = true;

    const scene = new T.Scene();
    scene.fog = new T.Fog(0x000000, 30, 50);
    const ambient = new T.AmbientLight(0xffffff, 0.5);
    const sun = new T.DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    sun.target.position.copy(origin).add(new T.Vector3(3, 0, 3));
    sun.shadow.mapSize.setScalar(1024);
    sun.shadow.normalBias = 0.025;
    const electric = new T.PointLight(0xffffff, 0, 6);
    electric.position.copy(origin).add(new T.Vector3(1.2, 1.7, 2.25));
    scene.add(floorPlan, ambient, sun, sun.target, electric);

    const size = 128;
    const camera = new T.OrthographicCamera(-3.2, 3.2, 3.2, -3.2, 0.1, 20);
    camera.position.copy(origin).add(new T.Vector3(3, 8, 3));
    camera.up.set(0, 0, -1);
    camera.lookAt(origin.clone().add(new T.Vector3(3, 0, 3)));
    camera.updateMatrixWorld();
    const renderer = new T.WebGLRenderer({ antialias: false });
    renderer.shadowMap.enabled = true;
    const target = new T.WebGLRenderTarget(size, size);
    const pixels = new Uint8Array(4 * 3 * 3);

    function sampleFloor(x, z) {
      const point = new T.Vector3(x, 0, z).add(origin).project(camera);
      const column = Math.floor((point.x * 0.5 + 0.5) * size);
      const row = Math.floor((point.y * 0.5 + 0.5) * size);
      renderer.readRenderTargetPixels(target, column - 1, row - 1, 3, 3, pixels);
      let brightness = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        brightness += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      }
      return brightness / 9;
    }

    // The facing ray reaches the wall at y = 0.7 * z; the opening spans y = 0.95–2.05 m.
    function draw(direction, { daylight = true, aboveHorizon = true, electricPower = 0 } = {}) {
      uniforms.windowSun.value.fromArray(direction).normalize();
      uniforms.windowLevel.value.w = Number(aboveHorizon);
      sun.position.copy(uniforms.windowSun.value).multiplyScalar(10).add(sun.target.position);
      sun.intensity = daylight ? 2 : 0;
      electric.intensity = electricPower;
      renderer.render(scene, camera);
      return {
        through: sampleFloor(3, 2.25),
        beside: sampleFloor(1.2, 2.25),
        belowSill: sampleFloor(3, 0.85),
        aboveLintel: sampleFloor(3, 3.65),
      };
    }

    try {
      renderer.setRenderTarget(target);
      const facing = [0, 0.7, -1];
      const away = [0, 0.7, 1];
      const fullWalls = { facing: draw(facing), away: draw(away) };
      for (const wall of walls) setWallHeight(wall, 1);
      const lowWalls = { facing: draw(facing), away: draw(away) };
      const shadowMapRendered = sun.shadow.map?.isWebGLRenderTarget === true;
      renderer.shadowMap.enabled = false;
      floorMaterial.needsUpdate = true;
      const noShadowMap = { facing: draw(facing), away: draw(away) };
      renderer.shadowMap.enabled = true;
      floorMaterial.needsUpdate = true;
      for (const wall of walls) wall.visible = false;
      const result = {
        baseline: draw(facing, { daylight: false }),
        fullWalls,
        lowWalls,
        shadowMapRendered,
        noShadowMap,
        hiddenWalls: { facing: draw(facing), away: draw(away) },
        perpendicular: draw([1, 0.7, 0]),
        overhead: draw([0, 3, -1]),
        belowHorizon: draw([0, -0.7, -1], { aboveHorizon: false }),
        sunDisabled: draw(facing, { aboveHorizon: false }),
        electric: draw(away, { electricPower: 18 }),
      };
      // An adjoining room across the wall gap makes the same window interior glazing.
      const adjoining = { ...room, id: 'neighbor', y: -room.profundidade - 10 };
      bindLayout({ ...project, salas: [room, adjoining] });
      const interiorOpening = draw(facing);
      const glassDoor = { ...aperture, modulo: 'porta-vidro', elevacao: 0 };
      bindLayout({ ...project, objetos: [glassDoor] });
      return { ...result, interiorOpening, glassDoorOnly: draw(facing) };
    } finally {
      renderer.setRenderTarget(null);
      target.dispose();
      for (const texture of layoutTextures) texture.dispose();
      floorMaterial.dispose();
      for (const material of roomMaterials) material.dispose();
      floorPlan.traverse((object) => object.geometry?.dispose());
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }
  });
}

function expectSame(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) <= 2, `${label}: got ${actual}, expected ${expected}`);
}

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const url = 'http://127.0.0.1:8123/window-lighting-test.html';
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    // Keep the existing site origin and load its modules without starting the editor render loop.
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><script type="importmap">{"imports":{"three":"./vendor/three.module.min.js"}}</script>',
      }),
    );
    await page.goto(url);
    const result = await readLighting(page);
    console.log(JSON.stringify(result, null, 2));
    assert.deepEqual(errors, [], 'The fixture rendered without browser or shader errors');
    assert.equal(result.shadowMapRendered, true, 'The directional light rendered a shadow map');

    const { baseline, fullWalls, lowWalls, hiddenWalls, noShadowMap, glassDoorOnly } = result;
    assert.ok(baseline.through > 5, 'Ambient light makes the floor visible');
    assert.ok(
      lowWalls.facing.through > baseline.through + 10,
      'Sun reaches the floor through the window',
    );
    for (const spot of ['beside', 'belowSill', 'aboveLintel']) {
      expectSame(lowWalls.facing[spot], baseline[spot], `Sun misses the opening at ${spot}`);
    }
    for (const spot of Object.keys(baseline)) {
      for (const label of ['fullWalls', 'hiddenWalls']) {
        expectSame(result[label].facing[spot], lowWalls.facing[spot], `${label} with sun facing`);
      }
      expectSame(
        noShadowMap.facing[spot],
        lowWalls.facing[spot],
        `Facing sun without shadow map at ${spot}`,
      );
      assert.equal(
        glassDoorOnly[spot],
        baseline[spot],
        `No solar light through a glass door at ${spot}`,
      );
      for (const [label, readings] of Object.entries({
        'facing away with full walls': fullWalls.away,
        'facing away with low walls': lowWalls.away,
        'facing away with hidden walls': hiddenWalls.away,
        'facing away without shadow map': noShadowMap.away,
        perpendicular: result.perpendicular,
        overhead: result.overhead,
        'below the horizon': result.belowHorizon,
        'with sunlight disabled': result.sunDisabled,
        'through interior glazing': result.interiorOpening,
      })) {
        expectSame(readings[spot], baseline[spot], `${label} at ${spot}`);
      }
    }
    assert.ok(result.electric.beside > baseline.beside + 10, 'An electric point lights the floor');
    console.log('Window lighting and wall visibility checks passed');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
