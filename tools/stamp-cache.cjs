const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const cacheDeclaration = /^const cacheName = '(interiores-[^']+)';$/m;
const placeholder = "const cacheName = 'interiores-unstamped';";
const normalized = (text) => text.replace(/\r\n?/g, '\n');

// dist/ omits originals that have optimized copies, so it also needs the source model directory.
function readCacheStamp(site, models, modelCatalog = path.join(models, 'catalog.json')) {
  const worker = path.join(site, 'sw.js');
  const script = fs.readFileSync(worker, 'utf8');
  const actual = script.match(cacheDeclaration)?.[1];
  if (!actual) throw Error(`Missing interiores- cacheName in ${worker}`);
  const manifest = script.match(/^const shell = \[[\s\S]*?^\];/m)?.[0];
  if (!manifest) throw Error(`Missing shell file list in ${worker}`);
  const shell = vm.runInNewContext(`${manifest}\nshell`, {}, { filename: worker });
  const hash = createHash('sha256');
  const add = (name, bytes) => {
    hash.update(`${name}\0${Buffer.byteLength(bytes)}\0`);
    hash.update(bytes);
  };
  // Include worker changes while keeping the stamp itself out of the hash.
  add('sw.js', normalized(script).replace(cacheDeclaration, placeholder));
  for (const entry of [...shell].sort()) {
    if (entry === 'optimized-models/index.json') continue;
    const name = entry === './' ? 'index.html' : entry;
    const file = name === 'models/catalog.json' ? modelCatalog : path.join(site, name);
    const bytes = /\.(?:css|html|js|json|webmanifest)$/.test(name)
      ? normalized(fs.readFileSync(file, 'utf8'))
      : fs.readFileSync(file);
    add(name, bytes);
  }
  // The optimizer determines the index and the GLBs generated from the source models.
  const optimizer = path.join(__dirname, 'optimize-models.mjs');
  add('optimize-models.mjs', normalized(fs.readFileSync(optimizer, 'utf8')));
  // Model paths and sizes detect replaced files without reading every GLB.
  const catalog = JSON.parse(fs.readFileSync(modelCatalog, 'utf8'));
  for (const file of catalog.map((entry) => entry.arquivo).sort()) {
    hash.update(`${file}\0${fs.statSync(path.join(models, file)).size}\0`);
  }
  return { worker, script, actual, expected: 'interiores-' + hash.digest('hex').slice(0, 12) };
}

function assertCacheStamp(site, models, modelCatalog) {
  const { actual, expected } = readCacheStamp(site, models, modelCatalog);
  if (actual !== expected) {
    throw Error(
      `The service worker cache stamp is ${actual}, expected ${expected}. Run npm run stamp.`,
    );
  }
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const { worker, script, expected } = readCacheStamp(
    path.join(root, 'site'),
    path.join(root, 'assets/models'),
  );
  fs.writeFileSync(worker, script.replace(cacheDeclaration, `const cacheName = '${expected}';`));
  console.log(expected);
}

module.exports = { assertCacheStamp };
