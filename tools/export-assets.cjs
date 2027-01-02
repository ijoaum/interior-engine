// Export built-in furniture as GLB with its default finishes. Serve the editor on port 8123.
// The origin is at the center of the base, including ceiling fixtures. +Z is forward. Units are meters.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const exportDirectory = path.resolve('exports');
const categoryDirectories = new Map([
  ['Atlas', 'atlas'],
  ['Banheiro', 'bathroom'],
  ['Cozinha', 'kitchen'],
  ['Decoração', 'decor'],
  ['Escritório', 'office'],
  ['Iluminação', 'lighting'],
  ['Infantil', 'kids-room'],
  ['Lavanderia', 'laundry'],
  ['Lazer', 'recreation'],
  ['Portas e janelas', 'doors-and-windows'],
  ['Prédio', 'building'],
  ['Quarto', 'bedroom'],
  ['Sala de estar', 'living-room'],
  ['Sala de jantar', 'dining-room'],
  ['Varanda e jardim', 'balcony-and-garden'],
]);

async function readFurniture(page) {
  return page.evaluate(async () => {
    const { MODULOS } = await import('./src/assets/catalog.js');
    return Object.entries(MODULOS)
      .filter(([, model]) => !model.oculto && !model.arquivo)
      .map(([id, model]) => ({
        id,
        name: model.nome,
        category: model.grupo,
        mount: model.apoio,
        dimensions: model.medidas,
      }));
  });
}

async function exportFurniture(page, id) {
  return page.evaluate(async (id) => {
    const { Box3, Vector3 } = await import('three');
    const { criarModulo, compacta } = await import('./src/assets/catalog.js');
    const { GLTFExporter } = await import('./vendor/GLTFExporter.js');
    const { garante } = await import('./src/assets/model-loader.js');
    await garante([id]);
    const mesh = compacta(criarModulo({ id: 1, modulo: id }));
    mesh.name = id.replace(/^atlas-/, '');

    let instances = 0;
    let triangles = 0;
    mesh.traverse((object) => {
      if (object.isInstancedMesh) instances++;
      if (object.isMesh) {
        triangles += (object.geometry.index || object.geometry.attributes.position).count / 3;
      }
    });

    mesh.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(mesh);
    const size = bounds.getSize(new Vector3()).toArray();
    const bytes = new Uint8Array(await new GLTFExporter().parseAsync(mesh, { binary: true }));
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 32768) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
    }
    return { base64: btoa(binary), triangles, instances, size, baseHeight: bounds.min.y };
  }, id);
}

async function main() {
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => {
      console.error(error.stack);
      process.exitCode = 1;
    });
    await page.goto('http://127.0.0.1:8123/');
    await page.waitForFunction('window.editor', null, { timeout: 60000 });

    const requestedIds = process.argv[2]?.split(',');
    const furniture = (await readFurniture(page)).filter(
      ({ id }) => !requestedIds || requestedIds.includes(id),
    );
    const catalog = [];
    const exportedFiles = new Set();
    for (const model of furniture) {
      const category = categoryDirectories.get(model.category);
      if (!category) throw new Error('Unknown export category: ' + model.category);
      // The atlas catalog and its published exports use the ID without the runtime namespace.
      const file = category + '/' + model.id.replace(/^atlas-/, '') + '.glb';
      const result = await exportFurniture(page, model.id);
      const bytes = Buffer.from(result.base64, 'base64');
      fs.mkdirSync(path.join(exportDirectory, category), { recursive: true });
      fs.writeFileSync(path.join(exportDirectory, file), bytes);
      exportedFiles.add(file);

      const [width, height, depth] = result.size.map((meters) => +(meters * 100).toFixed(1));
      const { largura, altura, profundidade } = model.dimensions;
      const difference = Math.max(
        Math.abs(width - largura),
        Math.abs(height - altura),
        Math.abs(depth - profundidade),
      );
      if (result.instances || difference > 6) {
        console.log(
          'Review',
          model.id,
          'instances',
          result.instances,
          'catalog',
          largura,
          altura,
          profundidade,
          'mesh',
          width,
          height,
          depth,
          'base',
          result.baseHeight.toFixed(2),
        );
      }
      // Keep the export catalog's field names and category labels stable for consumers.
      catalog.push({
        arquivo: file,
        nome: model.name,
        grupo: model.category,
        apoio: model.mount,
        medidas_cm: { largura: width, altura: height, profundidade: depth },
        triangulos: result.triangles,
        bytes: bytes.length,
      });
    }

    if (!requestedIds) {
      for (const category of categoryDirectories.values()) {
        const directory = path.join(exportDirectory, category);
        if (!fs.existsSync(directory)) continue;
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
          if (
            entry.isFile() &&
            entry.name.endsWith('.glb') &&
            !exportedFiles.has(category + '/' + entry.name)
          ) {
            fs.unlinkSync(path.join(directory, entry.name));
          }
        }
      }
      fs.mkdirSync(exportDirectory, { recursive: true });
      fs.writeFileSync(
        path.join(exportDirectory, 'catalog.json'),
        JSON.stringify(catalog, null, 1),
      );
    }
    const sizeMb = (catalog.reduce((sum, entry) => sum + entry.bytes, 0) / 1e6).toFixed(1);
    const largest = catalog
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 6)
      .map(
        (entry) => entry.arquivo + ' ' + (entry.bytes / 1e6).toFixed(1) + 'MB ' + entry.triangulos,
      );
    console.log(catalog.length, 'files', sizeMb, 'MB', largest);
  } finally {
    await browser.close();
  }
}

main();
