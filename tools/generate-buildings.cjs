const { packFurniture } = require('./pack-furniture.cjs');
const { chromium } = require('playwright');
const fs = require('node:fs');

async function generateBuildings() {
  const { gera: generate } = await import('./src/generation/index.js');
  const { BLOCOS: apartmentLayouts, ANDARES: floorLayouts } = await import('./towers.js');
  const { MODULOS: furniture } = await import('./src/assets/catalog.js');
  const report = [];

  function generateProject(id, layout) {
    const started = performance.now();
    const { rel: warnings, casa: project } = generate({ ...layout, H: 270 });
    editor.troca(project);
    const placed = editor.estado();
    const rejected = placed.objetos.filter((object) => !editor.cabe(object.id));
    const rejectedIds = new Set(rejected.map((object) => object.id));
    for (const object of project.objetos) {
      for (const [key, value] of Object.entries(object.materiais)) {
        if (furniture[object.modulo].materiais[key]?.[2].includes(value)) continue;
        if (value) report.push(key + ' material ' + object.modulo + '.' + value);
        delete object.materiais[key];
      }
    }
    report.push(
      '# ' +
        id +
        ': ' +
        project.objetos.length +
        ' objects ' +
        Math.round(performance.now() - started) +
        'ms',
      ...warnings.map((warning) => '   ' + warning),
    );
    if (rejected.length) {
      report.push(
        '   Removed ' + rejected.map((object) => object.modulo + '@' + object.sala).join(', '),
      );
    }
    const lostCount = project.objetos.length - placed.objetos.length;
    if (lostCount) report.push('   Lost ' + lostCount);
    project.objetos = project.objetos.filter(
      (object) => !rejectedIds.has(object.id) && !rejectedIds.has(object.sobre),
    );
    return project;
  }

  const apartments = {};
  const floors = {};
  for (const [id, layout] of Object.entries(apartmentLayouts)) {
    apartments[id] = { name: layout.nome, project: generateProject(id, layout) };
  }
  for (const [id, layout] of Object.entries(floorLayouts)) {
    floors[id] = {
      name: layout.nome,
      ground: layout.terreo,
      apartments: layout.aptos,
      project: generateProject(id, { ...layout, salas: layout.comuns }),
    };
  }
  return { report, apartments, floors };
}

function packProject(project) {
  return (
    'salas: ' +
    JSON.stringify(project.salas) +
    ', o: [\n' +
    packFurniture(project.objetos) +
    '\n] }'
  );
}

function serializeBuildings(apartments, floors) {
  const apartmentEntries = Object.entries(apartments).map(
    ([id, { name, project }]) => `'${id}': { nome: '${name}', ${packProject(project)}`,
  );
  const floorEntries = Object.entries(floors).map(
    ([id, floor]) =>
      `'${id}': { nome: ${JSON.stringify(floor.name)}, ${floor.ground ? 'terreo: true, ' : ''}aptos: ${JSON.stringify(floor.apartments)}, ${packProject(floor.project)}`,
  );
  return (
    '// Generated building templates. Tuple fields: module, room, x, y, rotation, dimensions, materials, elevation, stacked furniture.\n' +
    'export const BLOCOS = {\n' +
    apartmentEntries.join(',\n') +
    '\n};\n' +
    'export const ANDARES = {\n' +
    floorEntries.join(',\n') +
    '\n};\n'
  );
}

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    page.on('pageerror', (error) => console.log(error.stack));
    for (const file of ['layouts.js', 'towers.js']) {
      await page.route('**/' + file, (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: fs.readFileSync('tools/' + file),
        }),
      );
    }
    await page.route('**/building-assembly.js', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'export const PREDIOS={},ANDARES={},PE=290;export const montaPredio=0,montaAndar=0;',
      }),
    );
    await page.goto('http://127.0.0.1:8123/');
    await page.waitForFunction('window.editor', null, { timeout: 12000 });
    const { report, apartments, floors } = await page.evaluate(generateBuildings);
    console.log(report.join('\n'));
    const source = serializeBuildings(apartments, floors);
    fs.writeFileSync(
      (process.env.DESTINO || 'site/src/generation/templates') + '/blocks.js',
      source,
    );
    console.log(source.length);
  } finally {
    await browser.close();
  }
}

main();
