const { chromium } = require('playwright');
const fs = require('fs');
const assert = require('node:assert/strict');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const c = await b.newContext({ viewport: { width: 1300, height: 850 } }),
      p = await c.newPage();
    p.on('pageerror', (error) => {
      console.error(error);
      process.exitCode = 1;
    });
    await p.goto('http://127.0.0.1:8123/');
    await p.waitForFunction('window.editor', null, { timeout: 20000 });
    const readLayout = () => p.evaluate(() => JSON.stringify(editor.estado())),
      waitForGeneration = () =>
        p.waitForFunction(
          () => /^Pronto/.test(document.querySelector('#aviso').textContent),
          null,
          { timeout: 30000 },
        ),
      readSeed = () => p.inputValue('#g-codigo'),
      generate = async () => {
        await p.evaluate(() => {
          document.querySelector('#aviso').textContent = '';
        });
        await p.click('#gerar .pe button');
        await waitForGeneration();
      };
    const original = await readLayout();
    await generate();
    const a = await readLayout(),
      firstSeed = await readSeed();
    await generate();
    const secondLayout = await readLayout(),
      secondSeed = await readSeed();
    console.log('Seeds', firstSeed, secondSeed, 'different', a !== secondLayout);
    await p.fill('#g-codigo', firstSeed);
    await generate();
    assert.ok(a === (await readLayout()), 'Same seed reproduces the result');
    await p.uncheck('#g-manter');
    await p.fill('#g-quartos', '5');
    await p.dispatchEvent('#g-quartos', 'change');
    await generate();
    console.log(await p.evaluate(() => editor.estado().nome));
    await p.click('#desfazer');
    assert.ok(a === (await readLayout()), 'Undo restores the previous result');
    await p.click('#desfazer');
    await p.click('#desfazer');
    await p.click('#desfazer');
    assert.ok(original === (await readLayout()), 'Undo restores the original layout');
    await p.click('#g-que-predio');
    await generate();
    await p.waitForTimeout(800);
    await p.screenshot({ path: 'output/h1.png' });
    const g = await p.evaluate(async () => {
      const u = await editor.glb();
      let s = '';
      for (let i = 0; i < u.length; i += 32766)
        s += btoa(String.fromCharCode(...u.subarray(i, i + 32766)));
      return s;
    });
    fs.writeFileSync('output/ger.glb', Buffer.from(g, 'base64'));
    console.log('glb MB', fs.statSync('output/ger.glb').size / 1e6);
    const j = await readLayout();
    await p.reload();
    await p.waitForFunction('window.editor', null, { timeout: 20000 });
    assert.ok(j === (await readLayout()), 'Reload preserves the layout');
    await p.setViewportSize({ width: 390, height: 800 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: 'output/h2.png' });
    await generate();
    console.log(
      'Generator closes on mobile',
      await p.isHidden('#gerar'),
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    );
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
  }
})();
