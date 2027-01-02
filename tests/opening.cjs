const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  let browser;
  try {
    const b = (browser = await chromium.launch({
      args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
    const openPage = async (v) => {
      const c = await b.newContext({ viewport: v }),
        p = await c.newPage();
      p.on('pageerror', (error) => {
        console.error(error);
        process.exitCode = 1;
      });
      p.on(
        'console',
        (m) => m.type() == 'error' && !/404|ERR_/.test(m.text()) && console.log(m.text()),
      );
      const loadPage = async () => {
        await p.goto('http://127.0.0.1:8123/');
        await p.waitForFunction('window.editor', null, { timeout: 20000 });
      };
      await loadPage();
      return [p, loadPage];
    };
    const readEditorSummary = (p) =>
      p.evaluate(() =>
        [
          editor.estado().nome || 'room',
          editor.estado().objetos.length,
          !document.querySelector('#gerar').hidden,
          document.querySelector('#desfazer').disabled,
          editor.estado().objetos.filter((o) => !editor.cabe(o.id)).length,
          document.querySelector('#aviso').textContent,
        ].join(' | '),
      );
    await (async () => {
      const [p, loadPage] = await openPage({ width: 1300, height: 850 });
      console.log('New layout:', await readEditorSummary(p));
      await p.waitForTimeout(900);
      await p.screenshot({ path: 'output/i1.png' });
      await p.evaluate(() => editor.monta('Prédio com 1 por andar'));
      await loadPage();
      console.log('Saved layout:', await readEditorSummary(p));
      await p.evaluate(() => editor.monta('Atlas'));
      await loadPage();
      console.log('Unmodified Atlas:', await readEditorSummary(p));
      await p.evaluate(() => editor.monta('Atlas'));
      const edited = await p.evaluate(() => {
        const j = JSON.parse(JSON.stringify(editor.estado()));
        j.objetos.pop();
        editor.troca(j);
        return JSON.stringify(editor.estado());
      });
      await loadPage();
      console.log('Edited Atlas:', await readEditorSummary(p));
      await p.click('#desfazer');
      assert.equal(await p.evaluate(() => JSON.stringify(editor.estado())), edited);
      await p.waitForFunction(() => {
        const label = document.querySelector('#conta').textContent;
        const triangles = Number(label.split(', ')[1].replace(/\D/g, ''));
        return triangles > editor.estado().objetos.length * 12;
      });
      console.log('After undo:', await readEditorSummary(p));
      await p.context().close();
    })();
    await (async () => {
      const [p] = await openPage({ width: 390, height: 800 });
      console.log('Mobile:', await readEditorSummary(p));
      await p.waitForTimeout(500);
      await p.screenshot({ path: 'output/i2.png' });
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
