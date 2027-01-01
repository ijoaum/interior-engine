const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const openPage = async (v) => {
      const c = await b.newContext({ viewport: v });
      const p = await c.newPage();
      p.on('pageerror', (error) => {
        console.error(error);
        process.exitCode = 1;
      });
      p.on(
        'console',
        (m) => m.type() == 'error' && !/404|ERR_/.test(m.text()) && console.log(m.text()),
      );
      await p.goto('http://127.0.0.1:8123/');
      await p.waitForFunction('window.editor', null, { timeout: 20000 });
      return p;
    };
    const readBuildingSummary = (p) =>
      p.evaluate(() => {
        const e = editor.estado(),
          q = e.predio;
        return JSON.stringify({
          stack: q.pilha,
          floor: q.andar,
          floorTypes: q.tipos.map(
            (t) => (t.nome || '').slice(0, 14) + ':' + (t.objetos?.length ?? 'open'),
          ),
          objectCount: e.objetos.length,
          misplacedCount: e.objetos.filter((o) => !editor.cabe(o.id)).length,
        });
      });
    const buildingName = 'Prédio com 2 por andar';
    await (async () => {
      const p = await openPage({ width: 1300, height: 900 });
      await p.evaluate((n) => editor.monta(n), buildingName);
      const initialSummary = await readBuildingSummary(p);
      console.log(initialSummary);
      await p.click('#desce');
      console.log('Go down', await readBuildingSummary(p));
      await p.click('.acoes button:has-text("único")');
      console.log('Single floor', await readBuildingSummary(p));
      await p.click('.acoes button:has-text("Repetir")');
      console.log('Repeat floor', await readBuildingSummary(p));
      await p.click('.acoes button:has-text("Descer")');
      console.log('Move floor down', await readBuildingSummary(p));
      await p.click('.acoes button:has-text("Remover")');
      console.log('Remove floor', await readBuildingSummary(p));
      await p.selectOption('#novoandar', 'a5');
      console.log('Add floor type a5', await readBuildingSummary(p));
      for (let i = 0; i < 5; i++) await p.click('#desfazer');
      console.log('After undo', await readBuildingSummary(p));
      await p.click('#refazer');
      console.log('After redo', await readBuildingSummary(p));
      await p.evaluate(() => editor.vai(0));
      console.log('Ground floor', await readBuildingSummary(p));
      await p.waitForTimeout(400);
      await p.screenshot({ path: 'output/p1.png' });
      await p.evaluate(() => editor.vai(3));
      await p.click('#nomes button[data-a="2"]');
      await p.waitForTimeout(600);
      await p.screenshot({ path: 'output/p2.png' });
      const s = await p.$eval('#nomes button', (b) => b.dataset.s);
      await p.click(`#nomes button[data-s=${s}]`);
      await p.waitForTimeout(500);
      await p.screenshot({ path: 'output/p3.png' });
      const f = await p.evaluate(() => editor.foco());
      const m = await p.evaluate((f) => {
        const o = editor
          .estado()
          .objetos.find((o) => o.sala === f && /poltrona|cadeira|monstera|cacto/.test(o.modulo));
        return { id: o.id, m: o.modulo, x: o.x, y: o.y, t: editor.tela(o.id) };
      }, f);
      await p.mouse.move(...m.t);
      await p.mouse.down();
      await p.mouse.move(m.t[0] + 15, m.t[1] + 10, { steps: 4 });
      await p.mouse.move(m.t[0] + 30, m.t[1] + 5, { steps: 4 });
      await p.mouse.up();
      console.log(
        'Drag furniture',
        f,
        m.m,
        m.x,
        m.y,
        await p.evaluate((id) => {
          const o = editor.estado().objetos.find((o) => o.id === id);
          return [o.x, o.y, o.sala];
        }, m.id),
        await p.textContent('#aviso'),
      );
      await p.keyboard.press('Escape');
      await p.keyboard.press('Escape');
      console.log(await p.evaluate(() => [editor.foco(), editor.aptoAtual()]));
      await p.keyboard.press('Escape');
      console.log(await p.evaluate(() => [editor.foco(), editor.aptoAtual()]));
      const a = await readBuildingSummary(p),
        k = await p.evaluate(() => {
          const j = JSON.stringify(editor.estado());
          return [j.length, JSON.stringify(editor.limpar(JSON.parse(j))) === j];
        });
      await p.reload();
      await p.waitForFunction('window.editor', null, { timeout: 20000 });
      console.log('json', k, 'Reload preserves the building', a === (await readBuildingSummary(p)));
      const t = await p.evaluate(() => {
        const t = performance.now();
        document.querySelector('#gira2').click();
        return new Promise((r) =>
          requestAnimationFrame(() => r(Math.round(performance.now() - t))),
        );
      });
      await p.waitForTimeout(2500);
      await p.screenshot({ path: 'output/p4.png' });
      console.log('Rotation time (ms)', t);
      await p.context().close();
    })();
    await (async () => {
      const p = await openPage({ width: 390, height: 800 });
      await p.evaluate(() => editor.monta('Prédio com 8 por andar'));
      await p.waitForTimeout(500);
      await p.screenshot({ path: 'output/p5.png' });
      console.log(
        'Mobile horizontal overflow',
        await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      );
      await p.context().close();
    })();
    await (async () => {
      const p = await openPage({ width: 400, height: 300 });
      for (const [n, f] of [
        [buildingName, 'output/predio.glb'],
        ['Torre mista de 1 a 9 por andar', 'output/torre.glb'],
        ['Loft aberto', 'output/comodo.glb'],
      ]) {
        await p.evaluate((n) => editor.monta(n), n);
        const s = await p.evaluate(async () => {
          const u = await editor.glb();
          let s = '';
          for (let i = 0; i < u.length; i += 32766)
            s += btoa(String.fromCharCode(...u.subarray(i, i + 32766)));
          return s;
        });
        fs.writeFileSync(f, Buffer.from(s, 'base64'));
        console.log(f, (fs.statSync(f).size / 1e6).toFixed(1) + ' MB');
      }
      await p.context().close();
    })();
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
