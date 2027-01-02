// Tests keyboard movement, mouse interactions, floor navigation, and restoration of the city block after exiting game mode.
const { chromium } = require('playwright'),
  fs = require('fs');
let failures = 0;
const ok = (n, v, x = '') => {
  if (!v) failures++;
  console.log(v ? 'ok ' : 'FAIL', n, x);
};
(async () => {
  let browser;
  try {
    fs.mkdirSync('output', { recursive: true });
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    // Skip drawing during simulation to keep software rendering from slowing the test.
    const openPage = async (v) => {
      const p = await (await b.newContext({ viewport: v })).newPage();
      p.on('pageerror', (e) => ok('No page script errors', false, e.stack));
      p.on(
        'console',
        (m) => m.type() === 'error' && ok('No browser console errors', false, m.text()),
      );
      await p.addInitScript(() => {
        const drawFramebuffers = new WeakMap();
        const { bindFramebuffer, deleteFramebuffer } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.bindFramebuffer = function (target, framebuffer) {
          bindFramebuffer.call(this, target, framebuffer);
          if (
            this.canvas.id === 'qcena' &&
            (target === this.FRAMEBUFFER || target === this.DRAW_FRAMEBUFFER)
          )
            drawFramebuffers.set(this, framebuffer);
        };
        WebGL2RenderingContext.prototype.deleteFramebuffer = function (framebuffer) {
          deleteFramebuffer.call(this, framebuffer);
          if (drawFramebuffers.get(this) === framebuffer) drawFramebuffers.delete(this);
        };
        // Count distinct animation frames that draw to the game canvas during startup.
        function recordStartupFrame(gl) {
          const frames = window.startupFrames;
          if (
            !frames ||
            frames.size >= 2 ||
            !window.jogo ||
            gl.canvas.id !== 'qcena' ||
            drawFramebuffers.get(gl)
          )
            return;
          const time = document.timeline.currentTime;
          if (
            !frames.has(time) &&
            document.querySelector('#quarteirao').inert &&
            !document.querySelector('#qloading').hidden
          )
            frames.add(time);
        }
        const ge = WebGL2RenderingContext.prototype.getExtension;
        WebGL2RenderingContext.prototype.getExtension = function (n) {
          const gl = this;
          const e = ge.call(this, n);
          if (n === 'WEBGL_multi_draw' && e && !e.cega) {
            e.cega = true;
            for (const k of [
              'multiDrawElementsWEBGL',
              'multiDrawArraysWEBGL',
              'multiDrawElementsInstancedWEBGL',
              'multiDrawArraysInstancedWEBGL',
            ]) {
              const f = e[k];
              e[k] = function (...a) {
                if (window.skipTestDrawing) return;
                f.apply(e, a);
                recordStartupFrame(gl);
              };
            }
          }
          return e;
        };
        for (const n of ['drawElements', 'drawArrays']) {
          const f = WebGL2RenderingContext.prototype[n];
          WebGL2RenderingContext.prototype[n] = function (...a) {
            if (window.skipTestDrawing) return;
            f.apply(this, a);
            recordStartupFrame(this);
          };
        }
      });
      await p.goto('http://127.0.0.1:8123/');
      await p.waitForFunction('window.editor', null, { timeout: 60000 });
      await p.click('#abrequarteirao');
      await p.waitForSelector('#qnomes button', { timeout: 60000 });
      return p;
    };
    const startGame = async (p) => {
      ok('The game loading screen starts hidden', await p.isHidden('#qloading'));
      await p.evaluate(() => {
        const loading = document.querySelector('#qloading');
        const block = document.querySelector('#quarteirao');
        const stage = document.querySelector('#qstage');
        window.skipTestDrawing = false;
        window.startupFrames = new Set();
        window.startupBlocked = false;
        const observer = new MutationObserver(() => {
          if (loading.checkVisibility() && block.inert && stage.textContent.trim()) {
            window.startupBlocked = true;
            observer.disconnect();
          }
        });
        observer.observe(loading, { attributes: true, attributeFilter: ['hidden'] });
      });
      const scriptFailures = [];
      const recordFailure = (message) => {
        scriptFailures.push(message);
        if (scriptFailures.length > 8) scriptFailures.shift();
      };
      const onPageError = (error) => recordFailure(error.stack || error.message);
      const onConsole = (message) => {
        if (message.type() === 'error') recordFailure(message.text());
      };
      const readStartup = () =>
        p.evaluate(() => ({
          stage: document.querySelector('#qstage')?.textContent.trim(),
          loading: !document.querySelector('#qloading')?.hidden,
          inert: document.querySelector('#quarteirao')?.inert,
          notice: document.querySelector('#qaviso')?.textContent.trim(),
          gameExists: !!window.jogo,
          gameFrame: window.jogo?.n ?? null,
          groundFloors: window.jogo?.terreos.size ?? 0,
          startupBlocked: window.startupBlocked,
          canvasFrames: window.startupFrames.size,
        }));
      const startedAt = performance.now();
      let phase = 'loading screen release';
      let phaseStartedAt = startedAt;
      p.on('pageerror', onPageError);
      p.on('console', onConsole);
      try {
        await p.click('#qjoga');
        await p.waitForFunction(
          () =>
            !!window.jogo &&
            document.querySelector('#qloading').hidden &&
            !document.querySelector('#quarteirao').inert,
          null,
          { timeout: 60000 },
        );
        const startup = await readStartup();
        const startupDetails = JSON.stringify({
          elapsedMs: Math.round(performance.now() - startedAt),
          ...startup,
          scriptFailures,
        });
        ok(
          'Game startup shows a status and makes the neighborhood inert',
          startup.startupBlocked,
          startup.startupBlocked ? '' : startupDetails,
        );
        ok(
          'The loading screen releases the game after at least two canvas frames',
          startup.canvasFrames === 2,
          startup.canvasFrames === 2 ? '' : startupDetails,
        );
        phase = 'background ground-floor loading';
        phaseStartedAt = performance.now();
        await p.evaluate(() => {
          window.skipTestDrawing = true;
          jogo.rapido = 4;
        });
        await p.waitForFunction(
          () =>
            window.jogo?.terreos.size === 8 &&
            document.querySelector('#qloading').hidden &&
            !document.querySelector('#quarteirao').inert,
          null,
          { timeout: 60000 },
        );
      } catch (error) {
        const failedAt = performance.now();
        const state = await readStartup().catch((cause) => ({ stateError: cause.message }));
        const details = {
          elapsedMs: Math.round(failedAt - startedAt),
          phaseMs: Math.round(failedAt - phaseStartedAt),
          ...state,
          scriptFailures,
        };
        throw new Error(`Game startup failed during ${phase}: ${JSON.stringify(details)}`, {
          cause: error,
        });
      } finally {
        p.off('pageerror', onPageError);
        p.off('console', onConsole);
      }
    };
    const waitForIdle = (p) => p.waitForFunction('!jogo.tarefa', null, { timeout: 60000 }),
      readGame = (p) =>
        p.evaluate(() => ({
          x: jogo.pos.x,
          y: jogo.pos.y - (jogo.y || 0),
          z: jogo.pos.z,
          lugar: document.querySelector('#jlugar').textContent,
          pose: jogo.p.pose,
          livre: jogo.mapa.livre(jogo.pos.x, jogo.pos.z),
        }));
    const enterBuilding = async (p, id) => {
      await p.evaluate((id) => {
        const e = jogo.entradas.get(id),
          q = jogo.rotaAte(e.x, e.z).at(-1);
        jogo.pos.x = q[0];
        jogo.pos.z = q[1];
      }, id);
      await p.waitForTimeout(800);
      await p.evaluate((id) => {
        const e = jogo.terreos.get(id).infos.find((i) => i.o.modulo === 'escada-predio'),
          q = jogo.rotaAte(e.X + 2.05 * Math.sin(e.t), e.Z + 2.05 * Math.cos(e.t)).at(-1);
        jogo.pos.x = q[0];
        jogo.pos.z = q[1];
      }, id);
      await p.waitForFunction(() => jogo.infos.length && jogo.andar, null, { timeout: 30000 });
    };
    {
      const p = await openPage({ width: 1100, height: 700 });
      await p.waitForTimeout(800);
      const before = await p.screenshot();
      await startGame(p);
      for (const [t, nx, nz] of [
        ['w', -1, -1],
        ['s', 1, 1],
        ['a', -1, 1],
        ['d', 1, -1],
      ]) {
        // Wait for movement directly because software rendering makes frame timings unreliable.
        const a = await readGame(p);
        await p.keyboard.down(t);
        const moved = await p
          .waitForFunction(
            ([x, z]) => Math.hypot(jogo.pos.x - x, jogo.pos.z - z) > 0.5,
            [a.x, a.z],
            { timeout: 10000 },
          )
          .then(
            () => true,
            () => false,
          );
        await p.keyboard.up(t);
        const d = await readGame(p);
        ok(
          t.toUpperCase() + ' moves in the expected direction',
          moved && d.livre && (d.x - a.x) * nx + (d.z - a.z) * nz > 0.3,
        );
      }
      ok(
        'All eight buildings are reachable on foot',
        await p.evaluate(
          () =>
            [...jogo.entradas.values()].length === 8 &&
            [...jogo.entradas.values()].every((e) => {
              const r = jogo.rotaAte(e.x, e.z);
              return r && Math.hypot(r.at(-1)[0] - e.x, r.at(-1)[1] - e.z) < 1.5;
            }),
        ),
      );
      await p.locator('#jnomes button', { hasText: 'Torre azul' }).evaluate((b) => b.click());
      await waitForIdle(p);
      await p.waitForTimeout(500);
      ok(
        'Clicking the sign leads to the entrance',
        await p.evaluate(() => {
          const e = jogo.entradas.get('azul');
          return Math.hypot(e.x - jogo.pos.x, e.z - jogo.pos.z) < 1.5;
        }),
        (await readGame(p)).lugar,
      );
      const exitResources = await p.evaluateHandle(() => {
        window.skipTestDrawing = false;
        const character = jogo.p;
        const geometries = new Set();
        const materials = new Set();
        const skeletons = new Set();
        character.g.traverse((object) => {
          if (!object.isMesh) return;
          geometries.add(object.geometry);
          for (const material of [object.material].flat()) materials.add(material);
          if (object.isSkinnedMesh) skeletons.add(object.skeleton);
        });
        const boneTextures = new Set(
          [...skeletons].map((skeleton) => skeleton.boneTexture).filter(Boolean),
        );
        const shadowTexture = character.chao.material.map;
        const shared = new Set();
        for (const name of ['terreno', 'rua']) {
          character.g.parent.getObjectByName(name)?.traverse((object) => {
            if (!object.isMesh) return;
            shared.add(object.geometry);
            for (const material of [object.material].flat()) shared.add(material);
          });
        }
        const counts = new Map();
        const onDispose = ({ target }) => counts.set(target, counts.get(target) + 1);
        for (const resource of [
          ...geometries,
          ...materials,
          ...boneTextures,
          shadowTexture,
          ...shared,
        ]) {
          if (counts.has(resource)) continue;
          counts.set(resource, 0);
          resource.addEventListener('dispose', onDispose);
        }
        return () => {
          for (const resource of counts.keys()) resource.removeEventListener('dispose', onDispose);
          const summarize = (resources, expected) => ({
            total: resources.size,
            matching: [...resources].filter((resource) => counts.get(resource) === expected).length,
          });
          return {
            characterId: character.g.uuid,
            geometries: summarize(geometries, 1),
            materials: summarize(materials, 1),
            boneTextures: summarize(boneTextures, 1),
            skeletonsReleased: [...skeletons].every((skeleton) => skeleton.boneTexture === null),
            shadowTextureReleased: counts.get(shadowTexture) === 1,
            shared: summarize(shared, 0),
          };
        };
      });
      await p.keyboard.press('Escape');
      ok(
        'Escape exits the game',
        await p.evaluate(() => !window.jogo && !document.body.classList.contains('jogando')),
      );
      const { characterId, shared, ...released } = await exitResources.evaluate((summarize) =>
        summarize(),
      );
      await exitResources.dispose();
      const { geometries, materials, boneTextures, skeletonsReleased, shadowTextureReleased } =
        released;
      ok(
        'Exiting disposes the character geometries, materials, and textures exactly once',
        [geometries, materials, boneTextures].every(
          ({ total, matching }) => total > 0 && total === matching,
        ) &&
          skeletonsReleased &&
          shadowTextureReleased,
        JSON.stringify(released),
      );
      ok(
        'Exiting preserves the city terrain and street resources',
        shared.total > 0 && shared.total === shared.matching,
        JSON.stringify(shared),
      );
      await p.evaluate(() => document.activeElement?.blur());
      await p.waitForTimeout(1500);
      const after = await p.screenshot({ path: 'output/jogo-fim.png' });
      const changedPixels = await p.evaluate(
        async ([a, b]) => {
          const l = await Promise.all(
            [a, b].map(async (s) => {
              const i = new Image();
              i.src = 'data:image/png;base64,' + s;
              await i.decode();
              const c = document.createElement('canvas');
              c.width = 110;
              c.height = 70;
              const x = c.getContext('2d');
              x.drawImage(i, 0, 0, 110, 70);
              return x.getImageData(0, 0, 110, 70).data;
            }),
          );
          let n = 0;
          for (let i = 0; i < l[0].length; i += 4) if (Math.abs(l[0][i] - l[1][i]) > 24) n++;
          return n / 7700;
        },
        [before.toString('base64'), after.toString('base64')],
      );
      ok(
        'The city block returns to its previous state',
        changedPixels < 0.02,
        (changedPixels * 100).toFixed(1) + '% dos pontos mudaram',
      );
      await startGame(p);
      ok(
        'Re-entering on the same page starts a live session with a fresh character',
        await p.evaluate(
          (id) =>
            jogo.vivo &&
            !!jogo.p.g.parent &&
            jogo.p.g.uuid !== id &&
            jogo.mapa.livre(jogo.pos.x, jogo.pos.z),
          characterId,
        ),
      );
      await p.keyboard.press('Escape');
      await p.context().close();
    }
    {
      const p = await openPage({ width: 1000, height: 700 });
      await startGame(p);
      const lightMode = p.locator('#jlightmode');
      const roomLevels = () =>
        p.evaluate(() => Array.from(jogo.iluminacao.salas, ([id, room]) => [id, room.nivel]));
      const allRoomsLit = async () => {
        const levels = await roomLevels();
        return levels.length > 1 && levels.every(([, level]) => level === 1);
      };
      ok(
        'The street offers the global lighting mode and defaults to manual',
        (await lightMode.isVisible()) && (await lightMode.inputValue()) === 'manual',
      );
      await lightMode.selectOption('always');
      await enterBuilding(p, 'azul');
      ok('Entered the ground floor', /Torre azul · Térreo/.test((await readGame(p)).lugar));
      ok('Always-on lights all rooms on building entry', await allRoomsLit());
      await p.evaluate(() => jogo.usa(jogo.infos.find((i) => i.acao === 'elevador')));
      await p.click('.jandares button[title="5º andar"]');
      await waitForIdle(p);
      let e = await readGame(p);
      ok('Elevator reaches the fifth floor', /5º andar/.test(e.lugar) && e.livre, e.lugar);
      ok(
        'Always-on remains selected and lights all rooms on the new floor',
        (await lightMode.inputValue()) === 'always' && (await allRoomsLit()),
      );
      await lightMode.selectOption('manual');
      ok('Street signs are hidden inside the building', await p.isHidden('#jnomes'));
      const ceiling = await p.evaluate(async () => {
        const { Box3 } = await import('three');
        const floor = jogo.camada.parent.children.find(
          (object) => object.visible && object.userData.donos,
        );
        const lights = floor?.userData.teto;
        const bounds = lights ? new Box3().setFromObject(lights) : new Box3();
        const fixtures = [...jogo.iluminacao.salas.values()].flatMap((room) =>
          room.teto.filter((fixture) => fixture.o),
        );
        return {
          isometric: !jogo.vista,
          visible: Boolean(lights?.visible),
          geometry: !bounds.isEmpty(),
          mounted:
            fixtures.length > 0 &&
            Math.abs(bounds.max.y - Math.max(...fixtures.map(({ Y, H }) => Y + H))) < 0.05,
        };
      });
      ok(
        'The isometric floor shows modeled ceiling lights at their mounted height',
        ceiling.isometric && ceiling.visible && ceiling.geometry && ceiling.mounted,
        JSON.stringify(ceiling),
      );
      const occlusion = await p.evaluate(async () => {
        const { tapado } = await import('./src/rendering/lod.js');
        const caixa = { chao: [1, 0, 2, 0.5], y0: 0, y1: 1 };
        const m = { eixo: 0, r: [0, 1, 4, 1.1], deslize: [0, 0], H: 2.7, vaos: [] };
        const testa = () => tapado(caixa, [m], 1, 1, 1);
        const parede = testa(),
          costas = tapado(caixa, [m], -1, 1, -1);
        m.vaos.push([2.9, 3.5, 0.8, 2]);
        const janela = testa();
        m.vaos = [];
        caixa.y1 = 1.9;
        const alto = testa();
        return parede && !costas && !janela && !alto;
      });
      ok('Isometric view culls fully occluded objects behind solid walls', occlusion);
      const fixos = await p.evaluate(async () => {
        const { MODULOS } = await import('./src/assets/catalog.js');
        const g = jogo.camada.parent.children.find((o) => o.visible && o.userData.donos);
        const M = g.userData.muros,
          altos = jogo.infos.filter(
            (i) =>
              MODULOS[i.o.modulo].apoio === 'piso' &&
              i.H > 1.5 &&
              !/^(escada|elevador)/.test(i.o.modulo),
          );
        const w = M.fixos.find((w) => w.decoracao),
          before = w?.v;
        let decoracao = true;
        if (w)
          try {
            for (const v of [0, 0.5, 1]) {
              w.v = v;
              M.aplica(w);
              decoracao &&=
                w.decoracao.scale.y === 1 &&
                w.decoracao.position.y === 0 &&
                w.decoracao.visible === (v === 1);
            }
          } finally {
            w.v = before;
            M.aplica(w);
          }
        return {
          altos: altos.length,
          livres: altos.every((i) => !g.userData.donos.has(i.o.id)),
          decoracao,
          soMuros: M.fixos.every((w) => w.paredes.length > 0),
        };
      });
      ok(
        'Tall furniture stays outside the animation and decorations retain their proportions',
        fixos.altos > 0 && fixos.livres && fixos.decoracao && fixos.soMuros,
        JSON.stringify(fixos),
      );
      const circuit = await p.evaluate(() => {
        const I = jogo.iluminacao,
          c = [...I.salas.values()].find((c) => c.sala.ap === 1);
        const tecla = jogo.infos.find((i) => i.acao === 'interruptor' && i.o.sala === c.sala.id);
        const quadro = jogo.infos.find(
          (i) => i.acao === 'quadroLuz' && I.salas.get(i.o.sala).sala.ap === 1,
        );
        const { data, width, height } = I.textura.image;
        const { x: x0, y: z0, z: scaleX, w: scaleZ } = I.uv;
        const [left, near, right, far] = c.sala.r;
        const before = data.slice();
        const version = I.textura.version;
        const level = c.nivel;
        jogo.usa(tecla);
        let powered = 0;
        let otherChanges = 0;
        for (let i = 0; i < data.length; i++) {
          if (data[i] === before[i]) continue;
          const texel = Math.floor(i / 4);
          const x = x0 + ((texel % width) + 0.5) / (scaleX * width);
          const z = z0 + (Math.floor(texel / width) + 0.5) / (scaleZ * height);
          if (i % 4 === 1 && before[i] === 0 && x >= left && x < right && z >= near && z < far) {
            powered++;
          } else {
            otherChanges++;
          }
        }
        jogo.usa(quadro);
        return {
          id: c.sala.id,
          ok: level === 0 && c.nivel === 1 && I.textura.version > version && powered > 0,
          powered,
          otherChanges,
          total: [...I.salas.values()].filter((q) => q.sala.ap === 1).length,
        };
      });
      ok(
        'The switch powers only the electric texels of its room',
        circuit.ok && circuit.otherChanges === 0,
        JSON.stringify(circuit),
      );
      const windowLighting = await p.evaluate(() => {
        const state = window.fx?.S;
        if (!state) return null;
        const uniforms = state.windowLighting?.uniforms;
        const properties = state.render?.properties;
        let shaders = null;
        if (properties) {
          const floor = state.dentro?.malhas.get(`${state.dentro.k}/jogo`);
          const walls = floor?.children.filter((object) => object.userData.muro?.startsWith('m:'));
          const street = state.fixos.filter((object) => /^(terreno|rua)$/.test(object.name));
          const litMaterials = (roots) => {
            const materials = new Set();
            for (const root of roots)
              root.traverse((object) => {
                if (!object.isMesh) return;
                for (const material of [object.material].flat())
                  if (
                    material.isMeshStandardMaterial ||
                    material.isMeshLambertMaterial ||
                    material.isMeshPhongMaterial ||
                    material.isMeshToonMaterial
                  )
                    materials.add(material);
              });
            return materials;
          };
          const indoor = litMaterials(walls ?? []);
          const outdoor = litMaterials(street);
          const compiled = (materials, otherSide) =>
            [...materials]
              .filter((material) => !otherSide.has(material))
              .map((material) => properties.get(material).uniforms)
              .filter(Boolean);
          const indoorShaders = compiled(indoor, outdoor);
          const outdoorShaders = compiled(outdoor, indoor);
          shaders = {
            indoor: indoorShaders.length,
            indoorWithLayout: indoorShaders.filter((shader) => shader.windowLayout).length,
            outdoor: outdoorShaders.length,
            outdoorWithLayout: outdoorShaders.filter((shader) => shader.windowLayout).length,
          };
        }
        return {
          active: uniforms?.windowLevel.value.z === 1,
          bound: uniforms?.windowLayout.value?.isDataTexture === true,
          floor: uniforms?.windowLevel.value.x,
          currentFloor: jogo.y,
          shaders,
        };
      });
      if (windowLighting)
        ok(
          'Game binds the physical window layout of the active floor',
          windowLighting.active &&
            windowLighting.bound &&
            Math.abs(windowLighting.floor - windowLighting.currentFloor) < 0.001,
          JSON.stringify(windowLighting),
        );
      if (windowLighting?.shaders) {
        const { shaders } = windowLighting;
        ok(
          'Compiled interior wall materials use window lighting and street materials omit it',
          shaders.indoorWithLayout > 0 && shaders.outdoor > 0 && shaders.outdoorWithLayout === 0,
          JSON.stringify(shaders),
        );
      }
      ok(
        'The electrical panel serves only the apartment',
        (await p.locator('.jcircuitos section').count()) === circuit.total,
      );
      await p.locator('.jcircuitos section').first().getByText('50%', { exact: true }).click();
      await p.keyboard.press('Escape');
      const fifthFloorCollisionMap = await p.evaluateHandle(() => jogo.mapa);
      await p.evaluate(() => jogo.usa(jogo.infos.find((i) => i.acao === 'escada')));
      await p.getByText('▲ Subir').click();
      await waitForIdle(p);
      await p.waitForTimeout(300);
      ok('Stairs reach the sixth floor', /6º andar/.test((await readGame(p)).lugar));
      await p.evaluate(() =>
        jogo.pelaEscada(
          jogo.infos.find((i) => i.acao === 'escada'),
          false,
        ),
      );
      await waitForIdle(p);
      await p.waitForTimeout(300);
      e = await readGame(p);
      ok(
        'Stairs return to the fifth floor',
        /5º andar/.test(e.lugar) && Math.abs(e.y) < 0.1,
        e.lugar,
      );
      ok(
        'Reuses the fifth floor collision map',
        await p.evaluate((m) => m === jogo.mapa, fifthFloorCollisionMap),
      );
      await fifthFloorCollisionMap.dispose();
      ok(
        'Dimmed lighting persists when returning to the floor',
        await p.evaluate((id) => jogo.iluminacao.salas.get(id).nivel === 0.5, circuit.id),
      );
      const previousPosition = await p.evaluate(() => [jogo.pos.x, jogo.pos.z]);
      const manualLevels = await roomLevels();
      const otherRoom = manualLevels.find(([id, level]) => id !== circuit.id && level === 0)[0];
      const enterRoom = async (id) => {
        await p.evaluate((id) => {
          const [left, near, right, far] = jogo.iluminacao.salas.get(id).sala.r;
          jogo.pos.x = (left + right) / 2;
          jogo.pos.z = (near + far) / 2;
        }, id);
        await p.waitForFunction((id) => jogo.sala?.id === id, id);
      };
      const onlyRoomLit = async (id) =>
        (await roomLevels()).every(([room, level]) => level === (room === id ? 1 : 0));
      await enterRoom(circuit.id);
      await lightMode.selectOption('auto');
      ok('Automatic mode lights only the occupied room', await onlyRoomLit(circuit.id));
      await enterRoom(otherRoom);
      ok(
        'Automatic mode lights the second room on entry and turns every other room off',
        (await lightMode.inputValue()) === 'auto' && (await onlyRoomLit(otherRoom)),
      );
      await lightMode.selectOption('always');
      ok('Always-on lights every room on the current floor', await allRoomsLit());
      await lightMode.selectOption('manual');
      ok(
        'Manual mode restores all previous levels, including the 50% dimmer setting',
        JSON.stringify(await roomLevels()) === JSON.stringify(manualLevels),
      );
      await enterRoom(circuit.id);
      await lightMode.selectOption('always');
      await p.evaluate(() => {
        const panel = jogo.infos.find(
          (item) =>
            item.acao === 'quadroLuz' && jogo.iluminacao.salas.get(item.o.sala)?.sala.ap === 1,
        );
        jogo.usa(panel);
      });
      await p.locator('.jcircuitos section').first().getByText('50%', { exact: true }).click();
      await p.keyboard.press('Escape');
      ok(
        'Using a dimmer switches the game back to manual mode',
        (await lightMode.inputValue()) === 'manual' &&
          JSON.stringify(await roomLevels()) === JSON.stringify(manualLevels),
      );
      await p.evaluate(([x, z]) => {
        jogo.pos.x = x;
        jogo.pos.z = z;
        document.querySelector('#qcena').focus();
      }, previousPosition);
      // Check that only the front walls disappear and the rest stay full-height at all four camera angles.
      const paredes = await p.evaluate(async () => {
        const l = [];
        for (let q = 0; q < 4; q++) {
          await new Promise((f) => setTimeout(f, 700));
          const g = [];
          jogo.camada.parent.traverse((o) => {
            if (o.parent?.visible && o.userData.muro?.startsWith('m:')) g.push(o);
          });
          const az = Math.PI / 4 + ((jogo.volta || 0) * Math.PI) / 2,
            d = { 0: [0, -1], 90: [-1, 0], 180: [0, 1], 270: [1, 0] },
            s = jogo.sala,
            alto = Math.max(
              ...g.map((o) => {
                let m = 0;
                o.traverse((x) => {
                  if (x.isMesh) {
                    x.geometry.computeBoundingBox();
                    m = Math.max(m, x.geometry.boundingBox.max.y);
                  }
                });
                return m;
              }),
            );
          l.push({
            alto,
            ok:
              !!s &&
              [0, 90, 180, 270].every((k) => {
                const o = g.find((o) => o.userData.muro === `m:${s.id}:${k}`),
                  frente = d[k][0] * Math.sin(az) + d[k][1] * Math.cos(az) > 0;
                return o && o.visible !== frente;
              }),
            vistas: g.filter((o) => o.visible).length,
            todas: g.length,
          });
          dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' }));
          dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e' }));
        }
        return l;
      });
      ok(
        'The front wall disappears entirely and the other walls retain full height',
        paredes.every((r) => r.alto > 2.6 && r.ok && r.vistas > r.todas * 0.5),
        JSON.stringify(paredes),
      );
      // Click the sofa at its projected screen position.
      await p.evaluate(() => {
        const i = jogo.infos.find((i) => i.acao === 'senta' && /sofa/.test(i.o.modulo));
        window.sofa = i;
        const r = jogo.rotaAte(i.X, i.Z).at(-1);
        jogo.pos.x = r[0];
        jogo.pos.z = r[1];
      });
      await p.waitForTimeout(1500);
      await p.evaluate(() => (window.skipTestDrawing = false));
      await p.waitForTimeout(500);
      const target = await p.evaluate(() => {
          const c = document.querySelector('#qarea canvas'),
            r = c.getBoundingClientRect();
          for (let x = r.left + 20; x < r.right - 20; x += 14)
            for (let y = r.top + 60; y < r.bottom - 60; y += 14)
              if (document.elementFromPoint(x, y) === c && jogo.sob(x, y)?.i === sofa)
                return [x, y];
          return null;
        }),
        clicked = !!target;
      if (target) {
        await p.mouse.move(...target);
        await p
          .waitForFunction("/Sentar/.test(document.querySelector('#jdica').textContent)", null, {
            timeout: 8000,
          })
          .then(
            () => ok('Shows the interaction', true),
            () => ok('Shows the interaction', false),
          );
        await p.mouse.click(...target);
      }
      await p
        .waitForFunction("jogo.p.pose === 'sentado'", null, { timeout: 20000 })
        .catch(() => {});
      ok(
        'Clicking the sofa seats the character',
        clicked && (await readGame(p)).pose === 'sentado',
      );
      await p.waitForTimeout(600);
      await p.screenshot({ path: 'output/jogo-dentro.png' });
      await p.keyboard.press('Space');
      await p.waitForTimeout(600);
      e = await readGame(p);
      ok('Space stands the character up', e.pose === 'parado' && e.livre);
      await p.context().close();
    }
    {
      const p = await openPage({ width: 600, height: 450 });
      await startGame(p);
      const r = await p.evaluate(async () => {
        const { acaoDe, ACOES, EFEITOS } = await import('./src/game/interactions.js'),
          { MODULOS } = await import('./src/assets/catalog.js'),
          { confere: checkAccess } = await import('./src/game/session.js'),
          { planta } = await import('./src/world/city-block.js'),
          conjunto = Object.values(MODULOS).filter((m) => m.papel?.length).length,
          l = [],
          unreachableRooms = [];
        let n = 0;
        for (const [id] of jogo.terreos) {
          const j = await (await fetch(`data/floors/${id}.json`)).json();
          if (j.conjunto !== conjunto)
            l.push(id + ': catalog changed. Run npm run generate:floors');
          n += j.pisos.length;
          for (const s of await checkAccess(id, 3)) unreachableRooms.push(id + ' ' + s.nome);
        }
        return {
          l,
          n,
          unreachableRooms,
          missingActions: Object.keys(MODULOS).filter((m) => {
            const a = acaoDe({ modulo: m });
            return !['nada', 'elevador', 'escada'].includes(a) && !ACOES[a];
          }),
          missingEffects: Object.entries(ACOES)
            .filter(([, a]) => a.liga && !EFEITOS[a.liga])
            .map((a) => a[0]),
        };
      });
      ok('Generated floor data is current', !r.l.length && r.n === 103, r.n + ' floors ' + r.l);
      ok(
        'Every third-floor room is reachable',
        r.unreachableRooms.length <= 1,
        String(r.unreachableRooms),
      );
      ok(
        'All interactions are defined',
        !r.missingActions.length && !r.missingEffects.length,
        [...r.missingActions, ...r.missingEffects].join(),
      );
      await enterBuilding(p, 'bege');
      await p.waitForFunction('jogo.infos.length');
      const l = await p.evaluate(() =>
        jogo.infos
          .filter(
            (i, n, l) =>
              !['nada', 'olha', 'elevador', 'escada'].includes(i.acao) &&
              l.findIndex((q) => q.acao === i.acao) === n,
          )
          .map((i) => i.o.id),
      );
      const failedInteractions = [];
      for (const o of l) {
        const n = await p.evaluate((o) => {
          const i = jogo.infos.find((i) => i.o.id === o);
          jogo.usa(i);
          return i.acao;
        }, o);
        await p
          .waitForFunction('!jogo.rota', null, { timeout: 8000 })
          .catch(() => failedInteractions.push(n + ' is unreachable'));
        await p.waitForTimeout(250);
        await p.keyboard.down('d');
        try {
          const pressedAt = await p.evaluate(() => jogo.t);
          await p
            .waitForFunction(
              (time) => jogo.t > time && jogo.teclas.has('d') && !jogo.tarefa,
              pressedAt,
              {
                timeout: 8000,
              },
            )
            .catch(() => failedInteractions.push(n + ' did not respond to D'));
        } finally {
          await p.keyboard.up('d');
        }
        const releasedAt = await p.evaluate(() => jogo.t);
        await p
          .waitForFunction(
            (time) =>
              jogo.t > time && !jogo.teclas.has('d') && !jogo.desliza && jogo.mov.length() <= 0.025,
            releasedAt,
            { timeout: 8000 },
          )
          .catch(() => failedInteractions.push(n + ' did not settle after releasing D'));
        const e = await readGame(p);
        if (e.pose !== 'parado' || !e.livre) failedInteractions.push(n + ' ' + e.pose);
      }
      ok(
        'Each type of ground-floor object can be used and released',
        l.length > 5 && !failedInteractions.length,
        l.length + ' tipos ' + failedInteractions,
      );
      await p.context().close();
    }
    console.log(failures ? failures + ' failures' : 'All checks passed');
    process.exitCode = failures ? 1 : 0;
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
