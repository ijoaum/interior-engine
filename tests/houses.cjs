const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const openPage = async (v) => {
      const p = await b.newPage(v);
      p.on('pageerror', (error) => {
        console.error(error);
        process.exitCode = 1;
      });
      p.on('console', (m) => m.type() == 'error' && !/404/.test(m.text()) && console.log(m.text()));
      await p.goto('http://127.0.0.1:8123/');
      await p.waitForFunction('window.editor', null, { timeout: 30000 });
      return p;
    };
    const findMisplaced = (p) =>
      p.evaluate(() =>
        editor
          .estado()
          .objetos.filter((o) => !editor.cabe(o.id))
          .map((o) => o.modulo),
      );
    await (async () => {
      const p = await openPage({ viewport: { width: 1300, height: 900 } });
      const houseName = 'Casa de 2 quartos (1 suíte)';
      await p.evaluate((n) => editor.monta(n), houseName);
      await p.waitForTimeout(1200);
      await p.screenshot({ path: 'output/u0.png' });
      // Open the room using its label, then drag the sofa.
      await p.click('#nomes button[data-s=q2]');
      await p.waitForTimeout(700);
      console.log('Focused room', await p.evaluate(() => editor.foco()));
      await p.screenshot({ path: 'output/u1.png' });
      const teddyBear = await p.evaluate(() => {
        const o = editor.estado().objetos.find((o) => o.modulo === 'urso');
        return { id: o.id, x: o.x, y: o.y, t: editor.tela(o.id) };
      });
      await p.mouse.move(...teddyBear.t);
      await p.mouse.down();
      await p.mouse.move(teddyBear.t[0] + 20, teddyBear.t[1] - 20, { steps: 3 });
      await p.mouse.move(teddyBear.t[0] + 40, teddyBear.t[1] - 8, { steps: 5 });
      await p.mouse.up();
      console.log(
        'Teddy bear',
        teddyBear.x,
        teddyBear.y,
        '->',
        await p.evaluate((id) => {
          const o = editor.estado().objetos.find((o) => o.id === id);
          return [o.x, o.y, o.sala];
        }, teddyBear.id),
      );
      await p.keyboard.press('Escape');
      await p.keyboard.press('Escape');
      await p.waitForTimeout(300);
      console.log('Returned to house view', await p.evaluate(() => editor.foco()));
      // Add an object inside a room using the keyboard.
      await p.evaluate(() => editor.abre('banho2'));
      await p.fill('#busca', 'lixeira');
      await p.evaluate(() => document.querySelector('[data-m=lixeira]').click());
      console.log(
        'Trash can placed in',
        await p.evaluate(() => editor.estado().objetos.at(-1).sala),
        await findMisplaced(p),
      );
      // Drag an item from the catalog into the whole-house view.
      await p.evaluate(() => editor.abre(null));
      await p.fill('#busca', 'puff');
      await p.fill('#busca', 'pufe');
      const c = await (await p.$('[data-m=puff]')).boundingBox();
      const target = await p.evaluate(() => editor.ponto(830, 800));
      await p.mouse.move(c.x + 40, c.y + 40);
      await p.mouse.down();
      await p.mouse.move(c.x + 40, c.y - 80, { steps: 4 });
      await p.mouse.move(target[0], target[1], { steps: 8 });
      await p.waitForTimeout(200);
      await p.mouse.up();
      console.log(
        'Ottoman',
        JSON.stringify(await p.evaluate(() => editor.estado().objetos.at(-1))),
      );
      await p.click('#desfazer');
      await p.click('#desfazer');
      await p.click('#desfazer');
      console.log('After undo', await p.evaluate(() => editor.estado().objetos.length));
      const s = await p.evaluate(
        () =>
          JSON.stringify(editor.estado()) ===
          JSON.stringify(editor.limpar(JSON.parse(JSON.stringify(editor.estado())))),
      );
      await p.reload();
      await p.waitForFunction('window.editor');
      console.log(
        'Reopening preserves the layout',
        s,
        'Reload preserves the layout',
        await p.evaluate(() => [editor.estado().salas.length, editor.estado().objetos.length]),
      );
      await p.click('#gira2');
      await p.waitForTimeout(1500);
      await p.screenshot({ path: 'output/u2.png' });
      await p.click('#gira2');
      await p.waitForTimeout(1500);
      await p.screenshot({ path: 'output/u3.png' });
      const g = await p.evaluate(async () => {
        const u = await editor.glb();
        let s = '';
        for (let i = 0; i < u.length; i += 8192)
          s += String.fromCharCode(...u.subarray(i, i + 8192));
        return btoa(s);
      });
      fs.writeFileSync('output/comodo.glb', Buffer.from(g, 'base64'));
      console.log('glb MB', (g.length * 0.75) / 1e6);
      await p.click('#novo');
      console.log(
        'Clears the layout',
        await p.evaluate(() => [...new Set(editor.estado().objetos.map((o) => o.modulo))]),
      );
      await p.context().close();
    })();
    await (async () => {
      const p = await openPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      await p.evaluate(() => editor.monta('Casa de 1 suíte e lavabo'));
      await p.waitForTimeout(4000);
      await p.screenshot({ path: 'output/u4.png' });
      console.log(
        'Horizontal overflow',
        await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      );
      await p.evaluate(() => editor.monta('Sala de TV'));
      console.log(
        'Room after house',
        await p.evaluate(() => [
          !!editor.estado().salas,
          document.getElementById('nomes').children.length,
        ]),
        await findMisplaced(p),
      );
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
