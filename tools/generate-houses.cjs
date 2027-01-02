const { packFurniture } = require('./pack-furniture.cjs');
const { chromium } = require('playwright');
const fs = require('node:fs');

async function generateHouses() {
  const { gera: generate } = await import('./src/generation/index.js');
  const { PLANTAS: layouts } = await import('./layouts.js');
  const { MODULOS: furniture } = await import('./src/assets/catalog.js');
  const report = [];
  const houses = {};
  for (const layout of layouts) {
    const started = performance.now();
    const { rel: warnings, casa: project } = generate(layout);
    editor.troca(project);
    const placed = editor.estado();
    const rejected = placed.objetos.filter((object) => !editor.cabe(object.id));
    const rejectedIds = new Set(rejected.map((object) => object.id));
    const invalidMaterials = [];
    for (const object of project.objetos) {
      for (const [key, value] of Object.entries(object.materiais)) {
        if (furniture[object.modulo].materiais[key]?.[2].includes(value)) continue;
        delete object.materiais[key];
        if (value) invalidMaterials.push(object.modulo + '.' + key + '=' + value);
      }
    }
    report.push(
      '# ' +
        layout.nome +
        ': ' +
        project.salas.length +
        ' rooms, ' +
        project.objetos.length +
        ' objects, ' +
        Math.round(performance.now() - started) +
        ' ms',
      ...warnings.map((warning) => '  ' + warning),
    );
    for (const object of rejected) {
      if (!object.sobre) report.push('   ? ' + JSON.stringify(object));
    }
    if (rejected.length) {
      const removed = rejected.map(
        (object) =>
          object.modulo +
          (object.sobre
            ? '^' + placed.objetos.find((item) => item.id === object.sobre)?.modulo
            : '@' + object.sala),
      );
      report.push('  Removed: ' + removed.join(', '));
    }
    if (invalidMaterials.length)
      report.push('  Material: ' + [...new Set(invalidMaterials)].join(', '));
    project.objetos = project.objetos.filter(
      (object) => !rejectedIds.has(object.id) && !rejectedIds.has(object.sobre),
    );
    houses[layout.nome] = project;
  }
  return { report, houses };
}

function serializeHouses(houses) {
  let source =
    '// Generated house templates. Tuple fields: module, room, x, y, rotation, dimensions, materials, elevation, stacked furniture.\nconst C = {\n';
  for (const [name, house] of Object.entries(houses)) {
    source +=
      JSON.stringify(name) +
      ': { comodo: ' +
      JSON.stringify(house.comodo) +
      ', salas: ' +
      JSON.stringify(house.salas) +
      ', o: [\n' +
      packFurniture(house.objetos) +
      '\n] },\n';
  }
  return (
    source +
    `};
export const CASAS = Object.fromEntries(Object.entries(C).map(([name, house]) => ['Casa de ' + name, () => {
  let count = 0;
  const objects = [];
  for (const [modulo, sala, x, y, giro, medidas = {}, materiais = {}, elevacao, stacked = []] of house.o) {
    const id = 'c' + ++count;
    objects.push({ id, modulo, sala, x, y, giro, medidas, materiais, elevacao });
    for (const [model, x, y, rotation, level] of stacked) {
      objects.push({ id: 'c' + ++count, modulo: model, sobre: id, nivel: level, x, y, giro: rotation, medidas: {}, materiais: {} });
    }
  }
  return { versao: 3, estilo: 'atlas', nome: 'Casa de ' + name, comodo: house.comodo, salas: house.salas, objetos: objects };
}]));
`
  );
}

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    page.on('pageerror', (error) => console.log(error.stack));
    await page.route('**/layouts.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs.readFileSync('tools/layouts.js'),
      }),
    );
    await page.goto('http://127.0.0.1:8123/');
    await page.waitForFunction('window.editor', null, { timeout: 30000 });
    const { report, houses } = await page.evaluate(generateHouses);
    console.log(report.join('\n'));
    const source = serializeHouses(houses);
    fs.writeFileSync(
      (process.env.DESTINO || 'site/src/generation/templates') + '/houses.js',
      source,
    );
    console.log(source.length);
  } finally {
    await browser.close();
  }
}

main();
