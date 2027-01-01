const { chromium } = require('playwright');

async function captureTemplates({ modulePath, exportName, timeout }) {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    page.on('pageerror', (error) => console.log(error.stack));
    await page.goto('http://127.0.0.1:8123/');
    await page.waitForFunction('window.editor', null, { timeout });
    await page.addStyleTag({
      content:
        'claude-header{visibility:hidden}header,footer,#cam,#ficha,#aviso,#galeria{display:none!important}',
    });
    await page.evaluate(() => {
      editor.nomes(false);
      dispatchEvent(new Event('resize'));
    });

    const names = process.argv[2]
      ? process.argv[2].split(';')
      : await page.evaluate(
          async ([modulePath, exportName]) => Object.keys((await import(modulePath))[exportName]),
          [modulePath, exportName],
        );
    for (const name of names) {
      await page.evaluate((name) => editor.monta(name), name);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: 'output/' + name + '.png' });
      console.log(
        name,
        await page.textContent('#conta'),
        'draw calls',
        await page.evaluate(() => editor.chama()),
      );
    }
  } finally {
    await browser.close();
  }
}

module.exports = { captureTemplates };
