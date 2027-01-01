// Capture generated rooms, houses, or buildings with their models loaded.
// Arguments: comodo|casa|predio seed[,seed] [type,type] [JSON overrides].
const { chromium } = require('playwright');
const fs = require('node:fs');

const defaultRoomTypes = [
  'sala',
  'jantar',
  'cozinha',
  'casal',
  'solteiro',
  'infantil',
  'irmaos',
  'bebe',
  'banheiro',
  'lavanderia',
  'closet',
  'escritorio',
  'estudio',
  'varanda',
  'academia',
  'jogos',
  'festas',
  'cowork',
  'brinca',
];

async function prepareScene([kind, seed, type, overrides]) {
  const generator = await import('./src/generation/procedural.js');
  const models = await import('./src/assets/model-loader.js');
  const options = {
    codigo: seed,
    tema: '',
    mobilia: 'media',
    tamanho: 'media',
    quartos: 3,
    suites: 1,
    banheiros: 2,
    lavanderia: true,
    varanda: true,
    andares: 4,
    aptosDe: 2,
    aptosAte: 4,
    quartosDe: 1,
    quartosAte: 3,
    suitesApto: 1,
    variacao: 'todos',
    cozinha: 'sorteio',
    tipo: type,
    ...(type && { largura: generator.TIPOS[type][1], profundidade: generator.TIPOS[type][2] }),
    ...overrides,
  };
  const result =
    kind === 'comodo'
      ? generator.geraComodo(options)
      : kind === 'casa'
        ? generator.geraCasa(options)
        : await generator.geraPredio(options);
  const objects = [
    ...(result.estado.objetos || []),
    ...(result.estado.predio?.tipos || []).flatMap((floor) => floor.objetos || []),
  ];
  const modelIds = [...new Set(objects.map((object) => object.modulo))];
  await models.garante(modelIds);
  await editor.troca(result.estado);
  const modelCount = objects.filter((object) => object.modulo.startsWith('modelo-')).length;
  return (
    seed +
    ' ' +
    type +
    ': ' +
    objects.length +
    ' objects, ' +
    modelCount +
    ' models, ' +
    result.rel.join('; ')
  );
}

async function main() {
  const [, , kind = 'comodo', seeds = 'a', types = '', overrides = '{}'] = process.argv;
  const roomTypes = types ? types.split(',') : kind === 'comodo' ? defaultRoomTypes : [''];
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    fs.mkdirSync('output', { recursive: true });
    const viewport =
      kind === 'comodo' ? { width: 760, height: 620 } : { width: 1500, height: 1000 };
    const page = await browser.newPage({ viewport });
    page.on('pageerror', (error) => console.log(error.stack));
    await page.goto('http://127.0.0.1:8123/');
    await page.waitForFunction('window.editor', null, { timeout: 40000 });
    await page.addStyleTag({
      content:
        'claude-header{visibility:hidden}footer,#cam,#ficha,#sala,#aviso,#galeria{display:none!important}',
    });
    await page.evaluate(() => {
      const grid = document.getElementById('grade');
      if (grid.ariaPressed === 'true') grid.click();
      for (const button of document.querySelectorAll('button')) {
        if (button.textContent === 'Fechar' && button.offsetParent) button.click();
      }
      dispatchEvent(new Event('resize'));
    });
    const options = JSON.parse(overrides);
    for (const seed of seeds.split(',')) {
      for (const type of roomTypes) {
        console.log(await page.evaluate(prepareScene, [kind, seed, type, options]));
        await page.waitForTimeout(900);
        const filename = kind + '-' + seed + (type ? '-' + type : '') + '.png';
        await page.screenshot({ path: 'output/' + filename });
      }
    }
  } finally {
    await browser.close();
  }
}

main();
