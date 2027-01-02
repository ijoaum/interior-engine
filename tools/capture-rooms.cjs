const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 880, height: 720 } });
    page.on('pageerror', (error) => console.log(error.stack));
    await page.goto('http://127.0.0.1:8123/');
    await page.waitForFunction('window.editor', null, { timeout: 40000 });
    await page.addStyleTag({
      content:
        'claude-header{visibility:hidden}footer,#cam,#ficha,#sala,#aviso,#galeria{display:none!important}',
    });
    await page.keyboard.press('g').catch(() => {});
    await page.evaluate(() => {
      const grid = document.getElementById('grade');
      if (grid.ariaPressed === 'true') grid.click();
      dispatchEvent(new Event('resize'));
    });

    const names = process.argv[2]
      ? process.argv[2].split(';')
      : await page.evaluate(async () => {
          const { GRUPOS_PRONTOS: templateGroups } =
            await import('./src/generation/templates/presets.js');
          return ['Atlas', ...Object.values(templateGroups).flat()];
        });
    for (const name of names) {
      await page.evaluate((name) => {
        if (editor.monta) return editor.monta(name);
        const templates = document.getElementById('prontos');
        templates.value = name;
        return templates.onchange();
      }, name);
      await page.waitForTimeout(700);
      await page.screenshot({ path: 'output/' + name + '.png' });
    }
  } finally {
    await browser.close();
  }
}

main();
