// Generate floor data for the city block and neighborhood tower models. Serve the editor first.
// Regenerate after changing generation rules, layouts, or catalog roles.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const destination = path.resolve(process.argv[2] || path.join(__dirname, '../site/data/floors'));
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
].filter((id) => !process.argv[3] || id.startsWith(process.argv[3]));

async function generateFloors(buildingId) {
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
    floors.push({
      salas: project.salas,
      objetos: result.e.objetos.map(({ medidas, materiais, ...object }) => ({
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
      const page = await browser.newPage();
      page.on('pageerror', (error) => {
        throw error;
      });
      await page.goto(process.env.EDITOR || 'http://127.0.0.1:8123/');
      await page.waitForFunction('window.editor', null, { timeout: 90000 });
      await page.click('#abrequarteirao');
      await page.waitForSelector('#qnomes button', { timeout: 60000 });
      // The game checks whether every room is reachable.
      await page.click('#qjoga');
      await page.waitForFunction('window.jogo', null, { timeout: 60000 });
      for (const id of buildingIds) {
        const result = await page.evaluate(generateFloors, id);
        fs.writeFileSync(path.join(destination, id + '.json'), result.text);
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
    }
    console.log((totalLength / 1e6).toFixed(1), 'MB');
    process.exitCode = issueCount ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main();
