// Tests the standalone touch game and full-detail floor parity with the editor.
const { mkdirSync } = require('node:fs');
const { chromium } = require('playwright');

const baseUrl = 'http://127.0.0.1:8123/';
const floorUploadBudget = 3_000_000;
let failures = 0;

function check(name, passed, details = '') {
  if (!passed) failures++;
  console.log(passed ? 'ok ' : 'FAIL', name, details);
}

async function withPage(browser, options, scenario) {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => check('No page script errors', false, error.stack));
    page.on('console', (message) => {
      if (message.type() === 'error') check('No browser console errors', false, message.text());
    });
    await scenario(page);
  } finally {
    await context.close();
  }
}

async function checkLoadingDuring(page, resource, name) {
  let blocked = false;
  await page.route(
    resource,
    async (route) => {
      try {
        blocked =
          (await page.locator('#abre').isVisible()) &&
          (await page.locator('#quarteirao').evaluate((block) => block.inert));
      } finally {
        await route.continue();
      }
    },
    { times: 1 },
  );
  return () => check(name, blocked);
}

async function waitForMobileStart(page) {
  await page.waitForFunction(
    () =>
      window.jogo &&
      document.querySelector('#abre').hidden &&
      !document.querySelector('#quarteirao').inert,
    null,
    { timeout: 60000 },
  );
  check(
    'Standalone loading releases the game after at least two canvas frames',
    await page.evaluate(() => window.startupFrames.size === 2),
  );
}

async function openMobile(page, query = '') {
  await page.addInitScript((uploadBudget) => {
    const gl = WebGL2RenderingContext.prototype;
    const bufferData = gl.bufferData;
    let uploadedBytes = 0;
    let reportPending = false;
    let uploads = [];
    let thresholdStack;
    window.peakUpload = null;
    gl.bufferData = function (target, data, ...args) {
      if (!reportPending) {
        reportPending = true;
        setTimeout(() => {
          if (uploadedBytes > (window.peakUpload?.bytes ?? 0)) {
            window.peakUpload = { bytes: uploadedBytes, uploads, thresholdStack };
          }
          uploadedBytes = 0;
          uploads = [];
          thresholdStack = undefined;
          reportPending = false;
        });
      }
      const bytes = data?.byteLength || 0;
      if (bytes) {
        uploadedBytes += bytes;
        uploads.push({ target, bytes });
        if (uploadedBytes >= uploadBudget && !thresholdStack) {
          thresholdStack = new Error('GPU buffer upload exceeded the per-frame budget').stack;
        }
      }
      return bufferData.call(this, target, data, ...args);
    };

    // Count distinct animation frames that draw to the game canvas during startup.
    const frames = (window.startupFrames = new Set());
    const restoresVisuals = localStorage.getItem('bairro-visual-v1') !== null;
    // Each new startup stage invalidates the frames from the previous preparation stage.
    document.addEventListener('DOMContentLoaded', () => {
      const stage = document.querySelector('#etapa');
      new MutationObserver(() => frames.clear()).observe(stage, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    function recordStartupFrame(context) {
      if (frames.size >= 2 || !window.jogo || context.canvas.id !== 'qcena') return;
      const time = document.timeline.currentTime;
      if (
        !frames.has(time) &&
        !window.jogo.preso &&
        (!restoresVisuals || window.fx?.visualPanel) &&
        document.querySelector('#quarteirao').inert &&
        !document.querySelector('#abre').hidden &&
        !context.getParameter(context.DRAW_FRAMEBUFFER_BINDING)
      )
        frames.add(time);
    }
    // Skip rasterization during interactions while keeping geometry uploads observable.
    for (const name of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ]) {
      const draw = gl[name];
      gl[name] = function (...args) {
        if (window.skipTestDrawing) return;
        draw.apply(this, args);
        recordStartupFrame(this);
      };
    }
    const getExtension = gl.getExtension;
    const wrapped = new WeakSet();
    gl.getExtension = function (name) {
      const context = this;
      const extension = getExtension.call(this, name);
      if (name !== 'WEBGL_multi_draw' || !extension || wrapped.has(extension)) return extension;
      for (const method of [
        'multiDrawElementsWEBGL',
        'multiDrawArraysWEBGL',
        'multiDrawElementsInstancedWEBGL',
        'multiDrawArraysInstancedWEBGL',
      ]) {
        const draw = extension[method];
        extension[method] = function (...args) {
          if (window.skipTestDrawing) return;
          draw.apply(this, args);
          recordStartupFrame(context);
        };
      }
      wrapped.add(extension);
      return extension;
    };
  }, floorUploadBudget);
  const verifyLoading = await checkLoadingDuring(
    page,
    '**/data/mobile-floors/terreos.json',
    'Standalone loading is visible and the neighborhood is inert while floor data is pending',
  );
  await page.goto(new URL(`celular.html${query}`, baseUrl).href);
  await waitForMobileStart(page);
  verifyLoading();
}

const distance = (from, to) => Math.hypot(to.x - from.x, to.z - from.z);

async function testTouch(page) {
  const modelRequests = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (/\/(?:models|optimized-models)\/.*\.glb$/i.test(pathname)) modelRequests.push(pathname);
  });
  await openMobile(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  const readGame = () =>
    page.evaluate(() => ({
      x: jogo.pos.x,
      z: jogo.pos.z,
      location: document.querySelector('#jlugar').textContent,
      pose: jogo.p.pose,
      zoom: jogo.zoomFora,
      walkable: jogo.mapa.livre(jogo.pos.x, jogo.pos.z),
    }));
  const waitForIdle = () =>
    page.waitForFunction('!jogo.tarefa && !jogo.rota', null, { timeout: 30000 });
  const screenshot = async (name) => {
    await page.evaluate(async () => {
      window.skipTestDrawing = false;
      // The standalone view stops rendering once idle, even when the canvas was last drawn in test mode.
      const { giraVista: turn } = await import('./src/world/city-block.js');
      turn(0);
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `output/celular-${name}.png` });
    await page.evaluate(() => {
      window.skipTestDrawing = true;
    });
  };
  const moveToStreetSpawn = () =>
    page.evaluate(() => {
      jogo.pos.x = 3.4;
      jogo.pos.z = 50.4;
    });

  check(
    'Standalone mobile page does not load the editor or desktop assets',
    await page.evaluate(() => {
      const desktopPath =
        /\/(?:src\/editor\/editor\.js$|data\/(?:atlas|floors)\/|(?:models|optimized-models)\/)/;
      return (
        !window.editor &&
        !performance
          .getEntriesByType('resource')
          .some(({ name }) => desktopPath.test(new URL(name).pathname))
      );
    }),
  );
  await screenshot('rua');
  await page.evaluate(() => {
    jogo.rapido = 4;
  });

  const start = await readGame();
  await page.touchscreen.tap(195, 470);
  await page.waitForFunction('jogo.rota', null, { timeout: 5000 }).catch(() => {});
  await waitForIdle();
  const afterTap = await readGame();
  check('Tap walks to a reachable point', distance(start, afterTap) > 0.8 && afterTap.walkable);
  await page.waitForFunction(
    () => document.querySelector('#dica').classList.contains('hold'),
    null,
    {
      timeout: 5000,
    },
  );
  check('Tutorial advances to the hold gesture', true);
  await screenshot('tutorial-2');

  await touch('touchStart', [195, 422]);
  await touch('touchMove', [110, 340]);
  await page.waitForTimeout(700);
  const following = await page.evaluate(() => !!jogo.guia);
  await touch('touchEnd');
  const afterDrag = await readGame();
  check(
    'Hold and drag follows the finger',
    following && distance(afterTap, afterDrag) > 0.8 && afterDrag.walkable,
  );
  await page.waitForFunction(
    () => document.querySelector('#dica').hidden && localStorage.getItem('bairro-celular-tutorial'),
    null,
    { timeout: 5000 },
  );
  check('Tutorial saves completion', true);
  await page.waitForTimeout(300);
  const released = await readGame();
  await page.waitForTimeout(300);
  const beforePinch = await readGame();
  check('Releasing the finger stops movement', distance(released, beforePinch) < 0.05);

  await touch('touchStart', [150, 420], [240, 420]);
  for (let step = 1; step < 6; step++) {
    await touch('touchMove', [150 - step * 8, 420], [240 + step * 8, 420]);
  }
  await touch('touchEnd');
  const afterPinch = await readGame();
  check(
    'Pinch zooms without walking',
    afterPinch.zoom > 1.5 && distance(beforePinch, afterPinch) < 0.05,
    afterPinch.zoom.toFixed(2),
  );

  const beforeTurn = await page.evaluate(() => jogo.volta);
  await touch('touchStart', [110, 420], [280, 420]);
  for (let step = 1; step < 7; step++) {
    const angle = step * 0.11;
    const x = 85 * Math.cos(angle);
    const y = 85 * Math.sin(angle);
    await touch('touchMove', [195 - x, 420 - y], [195 + x, 420 + y]);
  }
  await touch('touchEnd');
  check(
    'Two fingers rotate the view one quarter turn',
    (await page.evaluate(() => jogo.volta)) === (beforeTurn + 1) % 4,
  );
  await page.evaluate(() => {
    jogo.zoomFora = 1;
  });

  // Tap a visible facade outside its label, then dismiss the elevator without walking.
  await moveToStreetSpawn();
  await page.waitForTimeout(2500);
  const facade = await page.evaluate(() => {
    for (let y = 90; y < 640; y += 15) {
      for (let x = 20; x < 380; x += 20) {
        if (document.elementFromPoint(x, y)?.id === 'qcena' && jogo.torreEm(x, y)) return [x, y];
      }
    }
    return null;
  });
  check('A building facade can be reached by a screen tap', !!facade);
  if (facade) {
    await page.touchscreen.tap(...facade);
    await page.waitForFunction('jogo.andar && !jogo.tarefa', null, { timeout: 30000 });
    const inside = await readGame();
    check(
      'Tapping the facade enters the building',
      /Térreo/.test(inside.location),
      inside.location,
    );
    await page.evaluate(() => {
      void jogo.usa(jogo.infos.find((item) => item.acao === 'elevador'));
    });
    await page.waitForSelector('#jpainel button');
    const beforeClose = await readGame();
    await page.touchscreen.tap(195, 200);
    await waitForIdle();
    check(
      'Tapping outside dismisses the panel without walking',
      !(await page.isVisible('#jpainel')) && distance(beforeClose, await readGame()) < 0.05,
    );
    await moveToStreetSpawn();
    await page.waitForFunction(
      () => document.querySelector('#jlugar').textContent === 'Na rua',
      null,
      { timeout: 15000 },
    );
  }

  await page.waitForFunction(() =>
    [...document.querySelectorAll('#jnomes button')].some((button) => button.e.id === 'azul'),
  );
  await page.evaluate(() => {
    window.peakUpload = null;
    [...document.querySelectorAll('#jnomes button')]
      .find((button) => button.e.id === 'azul')
      .click();
  });
  await page.waitForFunction('jogo.andar && !jogo.tarefa', null, { timeout: 30000 });
  const ground = await readGame();
  check(
    'Building label leads inside Torre Azul',
    /Torre azul.*Térreo · \S/.test(ground.location),
    ground.location,
  );
  await screenshot('terreo');

  await page.evaluate(() => {
    void jogo.usa(jogo.infos.find((item) => item.acao === 'elevador'));
  });
  await page.waitForSelector('#jpainel button');
  await screenshot('elevador');
  check(
    'Elevator panel fits the screen and its floor buttons are at least 44px tall',
    await page.evaluate(() => {
      const bounds = document.querySelector('#jpainel').getBoundingClientRect();
      return (
        bounds.bottom <= innerHeight + 1 &&
        bounds.left >= 0 &&
        bounds.right <= innerWidth &&
        [...document.querySelectorAll('.jandares button')].every(
          (button) => button.offsetHeight >= 44,
        )
      );
    }),
  );
  await page.locator('.jandares button', { hasText: /^5$/ }).evaluate((button) => button.click());
  await page.waitForFunction(
    () => /5º andar/.test(document.querySelector('#jlugar').textContent) && !jogo.tarefa,
    null,
    { timeout: 40000 },
  );
  check('Elevator reaches the fifth floor', true);
  const peakUpload = await page.evaluate(() => window.peakUpload);
  const uploadedBytes = peakUpload?.bytes ?? 0;
  check(
    'Incremental floor construction uploads less than 3 MB per frame',
    uploadedBytes > 0 && uploadedBytes < floorUploadBudget,
    `${(uploadedBytes / 1e6).toFixed(1)} MB`,
  );
  if (uploadedBytes >= floorUploadBudget) {
    console.log(
      'Peak flush buffer uploads (WebGL target and bytes)',
      JSON.stringify(peakUpload.uploads),
    );
    console.log(peakUpload.thresholdStack);
  }

  const lighting = await page.evaluate(async () => {
    const { criarModulo } = await import('./src/assets/catalog.js');
    const rooms = jogo.iluminacao.salas;
    const wallSwitch = jogo.infos.find(
      ({ o, acao }) =>
        o.modulo === 'modelo-il-interruptor' &&
        acao === 'interruptor' &&
        rooms.get(o.sala)?.sala.ap === 1 &&
        rooms.get(o.sala)?.nivel === 0,
    );
    if (!wallSwitch) return { found: false };

    const model = criarModulo(wallSwitch.o);
    let hasGeometry = false;
    model.traverse((object) => {
      if (!object.isMesh) return;
      hasGeometry ||=
        object.material.opacity === 1 && object.geometry.attributes.position.count > 0;
      if (!object.geometry.userData.fixa) object.geometry.dispose();
    });

    const target = rooms.get(wallSwitch.o.sala);
    const others = [...rooms.values()].filter((room) => room !== target);
    const before = others.map((room) => room.nivel);
    await jogo.usa(wallSwitch);
    const switchedOn = target.nivel === 1;
    const isolated = others.every((room, index) => room.nivel === before[index]);
    await jogo.usa(wallSwitch);
    return {
      found: true,
      id: target.sala.id,
      hasGeometry,
      switchedOn,
      isolated,
      restored: target.nivel === 0,
    };
  });
  check(
    'Standalone switch has local geometry and toggles only its room without model GLB requests',
    lighting.found &&
      lighting.hasGeometry &&
      lighting.switchedOn &&
      lighting.isolated &&
      lighting.restored &&
      modelRequests.length === 0,
    JSON.stringify({ ...lighting, modelRequests }),
  );
  if (lighting.found) {
    const previousPosition = await page.evaluate(() => [jogo.pos.x, jogo.pos.z]);
    const roomLevels = () =>
      page.evaluate(() => Array.from(jogo.iluminacao.salas, ([id, room]) => [id, room.nivel]));
    const manualLevels = await roomLevels();
    const otherRoom = manualLevels.find(([id, level]) => id !== lighting.id && level === 0)[0];
    const enterRoom = async (id) => {
      await page.evaluate((id) => {
        const [left, near, right, far] = jogo.iluminacao.salas.get(id).sala.r;
        jogo.pos.x = (left + right) / 2;
        jogo.pos.z = (near + far) / 2;
      }, id);
      await page.waitForFunction((id) => jogo.sala?.id === id, id);
    };
    const lightMode = page.locator('#jlightmode');
    const onlyRoomLit = async (id) =>
      (await roomLevels()).every(([room, level]) => level === (room === id ? 1 : 0));
    const circuitLevel = () =>
      page.evaluate((id) => jogo.iluminacao.salas.get(id).nivel, lighting.id);
    await enterRoom(lighting.id);
    await page.tap('#babre');
    await lightMode.selectOption('auto');
    check('Automatic mode lights only the occupied room', await onlyRoomLit(lighting.id));
    await enterRoom(otherRoom);
    check(
      'Automatic mode lights the second room on entry and turns every other room off',
      (await lightMode.inputValue()) === 'auto' && (await onlyRoomLit(otherRoom)),
    );
    await lightMode.selectOption('always');
    check(
      'Always-on lights every room on the current floor',
      (await roomLevels()).every(([, level]) => level === 1),
    );
    await lightMode.selectOption('manual');
    check(
      'Manual mode restores all previous levels',
      JSON.stringify(await roomLevels()) === JSON.stringify(manualLevels),
    );
    await enterRoom(lighting.id);
    await page.tap('#babre');

    function findFixturePoint() {
      const canvas = document.querySelector('#qcena');
      const bounds = canvas.getBoundingClientRect();
      const floor = jogo.camada.parent.children.find(
        (object) => object.visible && object.userData.teto?.visible,
      );
      if (!floor) return null;
      const offsetY = floor.position.y - jogo.andar.y;
      const room = jogo.iluminacao.salas.get(jogo.sala.id);
      for (const fixture of room.teto) {
        if (!fixture.o) continue;
        for (const box of fixture.caixas) {
          const point = jogo.pos.clone();
          const columns = [];
          const rows = [];
          for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
              for (const z of [box.min.z, box.max.z]) {
                point.set(x, y + offsetY, z).project(jogo.iso);
                columns.push(bounds.left + ((point.x + 1) * bounds.width) / 2);
                rows.push(bounds.top + ((1 - point.y) * bounds.height) / 2);
              }
            }
          }
          const left = Math.ceil(Math.max(bounds.left, Math.min(...columns)));
          const right = Math.floor(Math.min(bounds.right, Math.max(...columns)));
          const top = Math.ceil(Math.max(bounds.top, Math.min(...rows)));
          const bottom = Math.floor(Math.min(bounds.bottom, Math.max(...rows)));
          const centerX = (left + right) / 2;
          const centerY = (top + bottom) / 2;
          const candidates = [];
          for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) {
              candidates.push({ x, y, distance: (x - centerX) ** 2 + (y - centerY) ** 2 });
            }
          }
          candidates.sort((a, b) => a.distance - b.distance);
          // Several shades hang around an open center. Require nearby pixels to hit the fixture too.
          const hitsFixture = (x, y) =>
            document.elementFromPoint(x, y) === canvas && jogo.sob(x, y, true)?.i === fixture;
          for (const { x, y } of candidates) {
            if (
              hitsFixture(x, y) &&
              hitsFixture(x - 1, y) &&
              hitsFixture(x + 1, y) &&
              hitsFixture(x, y - 1) &&
              hitsFixture(x, y + 1)
            )
              return [x, y];
          }
        }
      }
      return null;
    }

    async function tapFixture() {
      // The camera eases its vertical target and orthographic zoom even after x and z settle.
      // Wait for the actual rendered camera to settle before picking each touch coordinate.
      const view = await page.evaluateHandle(() => ({ frame: -1, stable: 0, matrices: [] }));
      try {
        await page.waitForFunction((previous) => {
          if (jogo.n === previous.frame) return false;
          previous.frame = jogo.n;
          const current = [...jogo.iso.matrixWorld.elements, ...jogo.iso.projectionMatrix.elements];
          const settled = current.every(
            (value, i) => Math.abs(value - previous.matrices[i]) < 1e-5,
          );
          previous.matrices = current;
          previous.stable = settled ? previous.stable + 1 : 0;
          return previous.stable >= 6;
        }, view);
      } finally {
        await view.dispose();
      }
      const point = await page.evaluate(findFixturePoint);
      if (!point) throw new Error('No tappable ceiling fixture in the settled camera view');
      await page.touchscreen.tap(...point);
      const state = await page.evaluate(
        (id) => ({
          level: jogo.iluminacao.salas.get(id).nivel,
          mode: jogo.lightMode,
          route: jogo.rota?.length ?? 0,
          task: Boolean(jogo.tarefa),
        }),
        lighting.id,
      );
      if (state.route || state.task)
        throw new Error(
          `Ceiling fixture touch at ${point} started a task: ${JSON.stringify(state)}`,
        );
      return state;
    }

    const firstTap = await tapFixture();
    check('A ceiling fixture can be reached by a screen tap', true);
    check(
      'Tapping the ceiling fixture lights the room',
      firstTap.level === 1,
      JSON.stringify(firstTap),
    );
    await page.tap('#babre');
    await lightMode.selectOption('auto');
    await page.tap('#babre');
    const secondTap = await tapFixture();
    await page.tap('#babre');
    check(
      'Tapping the ceiling fixture returns automatic lighting to manual',
      (await lightMode.inputValue()) === 'manual' &&
        secondTap.mode === 'manual' &&
        secondTap.level === 0,
      JSON.stringify(secondTap),
    );
    await lightMode.selectOption('always');
    await page.tap('#babre');
    await page.evaluate(
      (id) =>
        jogo.usa(jogo.infos.find((item) => item.acao === 'interruptor' && item.o.sala === id)),
      lighting.id,
    );
    await page.tap('#babre');
    check(
      'Using a wall switch returns always-on lighting to manual and turns the room off',
      (await lightMode.inputValue()) === 'manual' && (await circuitLevel()) === 0,
    );
    await page.tap('#babre');
    await page.evaluate(([x, z]) => {
      jogo.pos.x = x;
      jogo.pos.z = z;
    }, previousPosition);
  }

  const sofaModule = await page.evaluate(() => {
    const sofa = jogo.infos.find((item) => /^sofa/.test(item.o.modulo) && item.acao === 'senta');
    const [x, z] = jogo
      .rotaAte(sofa.X + Math.sin(sofa.t) * 1.1, sofa.Z + Math.cos(sofa.t) * 1.1)
      .at(-1);
    jogo.pos.x = x;
    jogo.pos.z = z;
    return sofa.o.modulo;
  });
  await page.waitForFunction(() => !document.querySelector('#jacao').hidden, null, {
    timeout: 8000,
  });
  await screenshot('apto');
  check('An action button appears near usable furniture', true, await page.textContent('#jacao'));
  await page.evaluate(() => {
    // Sitting stays pending until the action button interrupts it.
    void jogo.usa(jogo.infos.find((item) => /^sofa/.test(item.o.modulo) && item.acao === 'senta'));
  });
  await page.waitForFunction(
    () =>
      jogo.p.pose.startsWith('sentado') &&
      /Levantar/.test(document.querySelector('#jacao').textContent),
    null,
    { timeout: 15000 },
  );
  await page.tap('#jacao');
  await waitForIdle();
  check(
    'Player sits on the sofa and stands up using the action button',
    (await readGame()).pose === 'parado',
    sofaModule,
  );

  const beforeTravel = await readGame();
  await page.tap('#jmapa');
  await screenshot('mapa');
  const map = await page.locator('#jmapao canvas').boundingBox();
  check(
    'Map fits the screen',
    map && map.x >= 0 && map.y >= 0 && map.x + map.width <= 390 && map.y + map.height <= 844,
  );
  await page.touchscreen.tap(map.x + map.width * 0.6, map.y + map.height * 0.5);
  await page.waitForFunction(
    () => document.querySelector('#jlugar').textContent === 'Na rua' && !jogo.viajando,
    null,
    { timeout: 30000 },
  );
  await screenshot('viagem');
  const afterTravel = await readGame();
  check(
    'Map tap travels to another walkable point',
    afterTravel.walkable && distance(beforeTravel, afterTravel) > 0.8,
  );

  const tower = await page.evaluate(() => {
    const distanceTo = (entry) => Math.hypot(entry.x - jogo.pos.x, entry.z - jogo.pos.z);
    const nearest = [...jogo.entradas.values()].sort((a, b) => distanceTo(a) - distanceTo(b))[0];
    if (!nearest) return null;
    [...document.querySelectorAll('#jnomes button')]
      .find((button) => button.e.id === nearest.id)
      .click();
    return nearest.nome;
  });
  check('A neighborhood tower is available after travel', !!tower);
  if (tower) {
    await page.waitForFunction('jogo.andar && !jogo.tarefa', null, { timeout: 40000 });
    check('The player enters a neighborhood tower', true, tower);
    await screenshot('torre');
  }

  await page.tap('#babre');
  await page.tap('#mnoite');
  check(
    'Options switch to night mode',
    (await page.getAttribute('#mnoite', 'aria-checked')) === 'true',
  );
  await page.tap('#babre');
  await screenshot('noite');
  await page.keyboard.press('Escape');
  check('Escape leaves the standalone game running', await page.evaluate(() => !!window.jogo));
}

async function testSmallScreen(page) {
  await openMobile(page);
  await page.evaluate(() => {
    window.skipTestDrawing = true;
  });
  await page.tap('#babre');
  check(
    'Small screen keeps all controls and the open menu inside the viewport',
    await page.evaluate(() =>
      ['#jlugar', '#babre', '#bgira', '#jmapa', '#jmenu'].every((selector) => {
        const bounds = document.querySelector(selector).getBoundingClientRect();
        return (
          bounds.width > 0 &&
          bounds.height > 0 &&
          bounds.left >= 0 &&
          bounds.right <= innerWidth &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight
        );
      }),
    ),
  );
}

async function testFloorParity(page) {
  await page.route('**/models/catalog.json', (route) => route.fulfill({ json: [] }));
  await page.goto(baseUrl);
  await page.waitForFunction('window.editor?.preparaPiso', null, { timeout: 60000 });
  const results = await page.evaluate(async () => {
    const { desenhaPiso: drawFloor, lePiso: readFloor } = await import('./src/mobile/floor.js');
    const loadFloor = async (key) => {
      const response = await fetch(`./data/mobile-floors/${key}.json`);
      if (!response.ok) throw new Error(`Floor ${key} returned HTTP ${response.status}`);
      return response.json();
    };
    const groundFloors = await loadFloor('terreos');
    const geometrySignature = (group) => {
      let vertices = 0;
      let weightedPositionSum = 0;
      const wallNames = group.children
        .map((mesh) => mesh.userData.muro)
        .filter(Boolean)
        .sort();
      group.traverse((object) => {
        if (!object.isMesh) return;
        const position = object.geometry.attributes.position;
        vertices += position.count;
        for (let i = 0; i < position.count; i += 7) {
          weightedPositionSum += position.getX(i) * 3 + position.getY(i) * 5 + position.getZ(i);
        }
      });
      return JSON.stringify([
        vertices,
        Math.round(weightedPositionSum),
        wallNames,
        group.userData.vistos,
        [...group.userData.donos],
      ]);
    };
    const placementSignature = (items) =>
      JSON.stringify(
        items.map(({ o, x, y, z, giro, d, caixas }) => [o.id, x, y, z, giro, d, caixas]),
      );
    const triangles = (group) => {
      let count = 0;
      group.traverse((object) => {
        if (object.isMesh)
          count += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
      });
      return count;
    };

    const comparisons = [];
    for (const name of ['azul-7', 'creme1-3', 'modelo-h26-2', 'azul']) {
      const layout = groundFloors[name] ?? (await loadFloor(name));
      const project = {
        versao: 3,
        estilo: 'atlas',
        nome: name,
        comodo: {
          largura: 1000,
          profundidade: 1000,
          altura: 270,
          piso: 'carvalho',
          parede: 'claro',
        },
        predio: { tipos: [{ nome: name, terreo: !!groundFloors[name] }], pilha: [0], andar: 0 },
        ...layout,
      };
      const prepared = await editor.preparaPiso(project);
      const start = performance.now();
      const lightweight = drawFloor(project);
      const elapsedMs = Math.round(performance.now() - start);
      const fullDetail = drawFloor(project, false);
      comparisons.push({
        name,
        objectCountDelta: prepared.objetos.length - project.objetos.length,
        geometryMatches:
          geometrySignature(fullDetail) ===
          geometrySignature(editor.desenhaPiso(prepared, 0, true)),
        placementsMatch:
          placementSignature(readFloor(project)) === placementSignature(editor.lePiso(prepared)),
        lightweightTriangles: triangles(lightweight),
        fullDetailTriangles: triangles(fullDetail),
        elapsedMs,
      });
    }
    return comparisons;
  });
  for (const result of results) {
    check(
      `Floor matches the editor: ${result.name}`,
      result.geometryMatches && result.placementsMatch && result.objectCountDelta === 0,
      JSON.stringify(result),
    );
  }
}

async function testMobileVisuals(page) {
  const desktopPreferences = JSON.stringify({ predef: 'baixa', fps: false, movel: false });
  await page.addInitScript((desktop) => {
    localStorage.setItem('bairro-celular-tutorial', '1');
    if (localStorage.getItem('editor-visual-v1') === null)
      localStorage.setItem('editor-visual-v1', desktop);
  }, desktopPreferences);
  // Keep the real scene and options panel while limiting effects under SwiftShader.
  await openMobile(page, '?so=agua,visibilidade');
  await page.evaluate(() => {
    window.skipTestDrawing = true;
  });
  const menu = page.locator('#jmenu');
  const open = menu.locator('#fxabre');
  const panel = page.locator('#fxpainel');
  const maximum = panel.locator('button[value="maxima"]');
  const resolution = panel.getByRole('group', { name: 'Resolução', exact: true });
  const half = resolution.getByRole('button', { name: '50%', exact: true });
  const mobile = panel.locator('#fxmovel');
  const auto = panel.locator('#fxauto');
  const fpsToggle = panel.locator('#fxmede');
  const fps = page.locator('#fxfps');
  const lightMode = menu.locator('#jlightmode');

  await page.tap('#babre');
  check(
    'Standalone street menu offers the global lighting mode and defaults to manual',
    (await page.locator('#jlugar').textContent()) === 'Na rua' &&
      (await lightMode.isVisible()) &&
      (await lightMode.inputValue()) === 'manual',
  );
  await lightMode.selectOption('auto');
  check(
    'Selecting a lighting mode on the street saves the preference',
    await page.evaluate(() => localStorage.getItem('interior-light-mode-v1') === 'auto'),
  );
  check(
    'Visual is available before the standalone effects registry loads',
    (await open.isVisible()) &&
      (await open.textContent()) === 'Visual' &&
      (await panel.count()) === 0 &&
      (await page.evaluate(
        () =>
          !window.fx &&
          !performance
            .getEntriesByType('resource')
            .some(({ name }) => new URL(name).pathname.endsWith('/effects/registry.js')),
      )),
  );
  const clippedRoad = await page.evaluateHandle(async () => {
    const { clipGroup, foregroundAboveFloor, restoreGroup } =
      await import('./src/world/visibility.js');
    const street = jogo.p.g.parent.getObjectByName('rua');
    let road;
    street?.traverse((object) => {
      if (
        !road &&
        object.isMesh &&
        object.material.type === 'MeshStandardMaterial' &&
        !object.userData.inteiro &&
        !Object.hasOwn(object.material, 'onBeforeCompile')
      )
        road = object;
    });
    if (!road || window.fx) throw new Error('Expected an unclipped road mesh before Visual loads');

    clipGroup(road, foregroundAboveFloor);
    try {
      return road.material;
    } finally {
      restoreGroup(road);
    }
  });
  await open.tap();
  await panel.waitFor({ state: 'visible', timeout: 60000 });
  check(
    'Visual opens the shared panel, closes the menu and defaults to Desligada',
    !(await menu.isVisible()) &&
      (await page.locator('#fxabre').count()) === 1 &&
      (await open.getAttribute('aria-controls')) === 'fxpainel' &&
      (await open.getAttribute('aria-expanded')) === 'true' &&
      (await panel.locator('#fxqual').textContent()) === 'Desligada',
  );
  check(
    'Visual panel fits the small viewport',
    await panel.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
    }),
  );
  check(
    'Opening Visual does not load the editor',
    await page.evaluate(
      () =>
        !window.editor &&
        !performance
          .getEntriesByType('resource')
          .some(({ name }) => new URL(name).pathname.endsWith('/src/editor/editor.js')),
    ),
  );

  await maximum.tap();
  try {
    const uniforms = await clippedRoad.evaluate(async (material) => {
      const { ShaderLib, UniformsUtils } = await import('three');
      const F = window.fx;
      // Call the cached road material's real shader hook after the effects patch the prototype.
      const shader = {
        ...ShaderLib.standard,
        shaderID: 'standard',
        uniforms: UniformsUtils.clone(ShaderLib.standard.uniforms),
      };
      material.onBeforeCompile(shader, F.S.render);
      return {
        clippingPlanes: material.clippingPlanes?.length,
        missing: Object.keys(F.u).filter((key) => shader.uniforms[key] !== F.u[key]),
      };
    });
    check(
      'Road materials clipped before enabling graphics receive the shared effects uniforms',
      uniforms.clippingPlanes === 2 && uniforms.missing.length === 0,
      JSON.stringify(uniforms),
    );
  } finally {
    await clippedRoad.dispose();
  }
  check(
    'Máxima activates the maximum preset with touch optimization and automatic resolution',
    (await maximum.getAttribute('aria-pressed')) === 'true' &&
      (await mobile.getAttribute('aria-checked')) === 'true' &&
      (await auto.getAttribute('aria-checked')) === 'true' &&
      (await page.evaluate(() => window.fx?.predef === 'maxima' && window.fx.nivel === 2)),
  );
  check(
    'Standalone water initializes and accepts the maximum preset',
    await page.evaluate(() => {
      const water = window.fx?.modulos.agua;
      return typeof water?.nivel === 'function' && !water.quebrou;
    }),
  );
  await half.tap();
  await mobile.tap();
  await auto.tap();
  check(
    'Custom quality applies 50% resolution and disables mobile and automatic optimization',
    (await panel.locator('#fxqual').textContent()) === 'Personalizada' &&
      (await half.getAttribute('aria-pressed')) === 'true' &&
      (await mobile.getAttribute('aria-checked')) === 'false' &&
      (await auto.getAttribute('aria-checked')) === 'false' &&
      (await page.evaluate(
        () => window.fx.q.resolucao === 0.5 && !window.fx.movel && !window.fx.q.auto,
      )),
  );
  check('FPS is hidden by default', !(await fps.isVisible()));
  await fpsToggle.tap();
  check(
    'The FPS toggle shows the counter',
    (await fpsToggle.getAttribute('aria-checked')) === 'true' && (await fps.isVisible()),
  );
  await panel.locator('#fxfecha').tap();
  check(
    'Fechar closes Visual and resets the opener state',
    !(await panel.isVisible()) && (await open.getAttribute('aria-expanded')) === 'false',
  );
  await page.tap('#babre');
  check('Game options can open again after closing Visual', await open.isVisible());
  await open.tap();
  check('Reopening Visual closes game options again', !(await menu.isVisible()));
  check(
    'Standalone preferences use their own storage key',
    await page.evaluate((desktop) => {
      const standalone = JSON.parse(localStorage.getItem('bairro-visual-v1'));
      return (
        localStorage.getItem('editor-visual-v1') === desktop &&
        standalone?.predef === 'personalizada' &&
        standalone.q?.resolucao === 0.5 &&
        standalone.q?.auto === false &&
        standalone.movel === false &&
        standalone.fps === true
      );
    }, desktopPreferences),
  );

  const advanced = panel.locator('#fxadvanced summary');
  const waterMirror = panel.locator('[data-quality="waterMirror"]').getByRole('button');
  const mirrorOff = waterMirror.first();
  const mirrorHigh = waterMirror.last();
  await advanced.tap();
  await mirrorOff.tap();
  check(
    'Advanced water mirror can be turned off',
    (await mirrorOff.getAttribute('aria-pressed')) === 'true' &&
      (await page.evaluate(() => window.fx.q.waterMirror)) === 0,
  );
  await mirrorHigh.tap();
  check(
    'Advanced water mirror can be enabled again',
    (await mirrorHigh.getAttribute('aria-pressed')) === 'true' &&
      (await page.evaluate(() => window.fx.q.waterMirror)) === 2,
  );
  await panel
    .locator('#fxadvanced [data-quality]')
    .last()
    .getByRole('button')
    .last()
    .scrollIntoViewIfNeeded();
  check(
    'Advanced controls scroll within the small viewport',
    await panel.evaluate((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return (
        left >= 0 &&
        top >= 0 &&
        right <= innerWidth &&
        bottom <= innerHeight &&
        element.scrollTop > 0 &&
        element.scrollWidth <= element.clientWidth + 1
      );
    }),
  );

  const verifyRestoredLoading = await checkLoadingDuring(
    page,
    '**/effects/registry.js',
    'Standalone loading stays visible and the game stays inert while saved graphics load',
  );
  await page.reload();
  await waitForMobileStart(page);
  verifyRestoredLoading();
  await page.evaluate(() => {
    window.skipTestDrawing = true;
  });
  check(
    'Reload restores custom settings and FPS without opening Visual',
    !(await panel.isVisible()) &&
      (await fps.isVisible()) &&
      (await page.evaluate(
        () =>
          window.fx?.predef === 'personalizada' &&
          window.fx.q.resolucao === 0.5 &&
          window.fx.q.auto === false &&
          window.fx.movel === false,
      )),
  );
  await page.tap('#babre');
  check(
    'Reload restores the street lighting mode in the menu',
    (await page.locator('#jlugar').textContent()) === 'Na rua' &&
      (await lightMode.isVisible()) &&
      (await lightMode.inputValue()) === 'auto',
  );
  await open.tap();
  check(
    'Reopened panel reflects restored controls',
    (await panel.locator('#fxqual').textContent()) === 'Personalizada' &&
      (await half.getAttribute('aria-pressed')) === 'true' &&
      (await mobile.getAttribute('aria-checked')) === 'false' &&
      (await auto.getAttribute('aria-checked')) === 'false' &&
      (await fpsToggle.getAttribute('aria-checked')) === 'true',
  );
  await fpsToggle.tap();
  check(
    'The FPS toggle hides the counter again',
    (await fpsToggle.getAttribute('aria-checked')) === 'false' && !(await fps.isVisible()),
  );
  await advanced.tap();
  check(
    'Reload restores the advanced choice and preserves desktop preferences',
    (await mirrorHigh.getAttribute('aria-pressed')) === 'true' &&
      (await page.evaluate((desktop) => {
        const standalone = JSON.parse(localStorage.getItem('bairro-visual-v1'));
        return (
          window.fx.q.waterMirror === 2 &&
          standalone?.q?.waterMirror === 2 &&
          localStorage.getItem('editor-visual-v1') === desktop
        );
      }, desktopPreferences)),
  );
}

async function main() {
  mkdirSync('output', { recursive: true });
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const touch = { hasTouch: true, isMobile: true };
    const scenarios = [
      ['Touch gameplay', { ...touch, viewport: { width: 390, height: 844 } }, testTouch],
      ['Small viewport', { ...touch, viewport: { width: 320, height: 568 } }, testSmallScreen],
      ['Editor floor parity', { serviceWorkers: 'block' }, testFloorParity],
      [
        'Standalone Visual options',
        { ...touch, viewport: { width: 320, height: 568 }, serviceWorkers: 'block' },
        testMobileVisuals,
      ],
    ];
    for (const [name, options, scenario] of scenarios) {
      try {
        await withPage(browser, options, scenario);
      } catch (error) {
        check(name, false, error.stack);
      }
    }
  } finally {
    await browser.close();
  }
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
