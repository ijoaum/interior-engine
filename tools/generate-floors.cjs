// Generate floor data for the city block and neighborhood tower models. Serve the editor first.
// Regenerate after changing generation rules, layouts, or catalog roles.
// Pass --mobile for procedural furniture and split floor files.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const mobile = args.includes('--mobile');
const [output, prefix] = args.filter((arg) => arg !== '--mobile');
const destination = path.resolve(
  output || path.join(__dirname, '../site/data', mobile ? 'mobile-floors' : 'floors'),
);
const buildingIds = [
  'azul',
  'esquina',
  'marrom',
  'creme1',
  'creme2',
  'branca1',
  'branca2',
  'bege',
  ...['h20', 'h26', 'h28', 'duo18', 'duo21', 'duo25', 'largo30', 'largo37'].map(
    (id) => 'modelo-' + id,
  ),
].filter((id) => !prefix || id.startsWith(prefix));

async function generateFloors({ buildingId, mobile }) {
  const { planta: generateLayout } = await import('./src/world/city-block.js');
  const { MODELOS: towerModels } = await import('./src/world/building-models.js');
  const { desobstrui: clearPaths } = await import('./src/game/session.js');
  const { QUARTEIRAO: cityBlock } = await import('./src/world/city-block-data.js');
  const { MODULOS: furniture } = await import('./src/assets/catalog.js');
  const floors = [];
  const issues = [];
  let removedCount = 0;
  const hasEntries = (object) => Object.keys(object || {}).length > 0;
  const building = [...cityBlock.predios, ...Object.values(towerModels)].find(
    (building) => building.id === buildingId,
  );
  for (let floor = 0; floor < building.andares; floor++) {
    const { estado: project, rel: layoutIssues } = generateLayout(buildingId, floor, 'QUADRA');
    for (const issue of layoutIssues) issues.push(buildingId + ' ' + floor + ': ' + issue);
    const result = await clearPaths(buildingId, floor, project);
    for (const room of result.ruins) {
      issues.push(
        buildingId +
          ' ' +
          floor +
          ': Cannot reach ' +
          room.nome +
          ' (' +
          Math.round(room.parte * 100) +
          '%)',
      );
    }
    removedCount += result.tirados.length;
    const prepared = mobile ? await window.editor.preparaPiso(result.e) : result.e;
    floors.push({
      salas: project.salas,
      objetos: prepared.objetos.map(({ medidas, materiais, ...object }) => ({
        ...object,
        ...(hasEntries(medidas) && { medidas }),
        ...(hasEntries(materiais) && { materiais }),
      })),
    });
  }
  const text = JSON.stringify({
    codigo: 'QUADRA',
    conjunto: Object.values(furniture).filter((model) => model.papel?.length).length,
    pisos: floors,
  });
  return { issues, removedCount, text, floorCount: floors.length };
}

function writeMobileFloors(id, text, groundFloors) {
  const [groundFloor, ...upperFloors] = JSON.parse(text).pisos;
  groundFloors[id] = groundFloor;
  for (const [index, floor] of upperFloors.entries()) {
    fs.writeFileSync(path.join(destination, `${id}-${index + 1}.json`), JSON.stringify(floor));
  }
}

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    ...(process.env.CHROME && { executablePath: process.env.CHROME }),
  });
  try {
    fs.mkdirSync(destination, { recursive: true });
    let totalLength = 0;
    let issueCount = 0;
    if (buildingIds.length) {
      const groundFile = path.join(destination, 'terreos.json');
      const groundFloors =
        mobile && prefix && fs.existsSync(groundFile)
          ? JSON.parse(fs.readFileSync(groundFile, 'utf8'))
          : {};
      const page = await browser.newPage(mobile ? { serviceWorkers: 'block' } : {});
      page.on('pageerror', (error) => {
        throw error;
      });
      if (mobile)
        await page.route('**/models/catalog.json', (route) => route.fulfill({ json: [] }));
      await page.goto(process.env.EDITOR || 'http://127.0.0.1:8123/');
      await page.waitForFunction('window.editor', null, { timeout: 90000 });
      await page.click('#abrequarteirao');
      await page.waitForSelector('#qnomes button', { timeout: 60000 });
      // The game checks whether every room is reachable.
      await page.click('#qjoga');
      await page.waitForFunction('window.jogo', null, { timeout: 60000 });
      for (const id of buildingIds) {
        const result = await page.evaluate(generateFloors, { buildingId: id, mobile });
        if (mobile) writeMobileFloors(id, result.text, groundFloors);
        else fs.writeFileSync(path.join(destination, id + '.json'), result.text);
        totalLength += result.text.length;
        issueCount += result.issues.length;
        console.log(
          id,
          result.floorCount,
          'floors',
          Math.round(result.text.length / 1024),
          'KB',
          result.removedCount,
          'furniture items cleared from paths',
          result.issues.join('; '),
        );
      }
      if (mobile) fs.writeFileSync(groundFile, JSON.stringify(groundFloors));
    }
    console.log((totalLength / 1e6).toFixed(1), 'MB');
    process.exitCode = issueCount ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main();
