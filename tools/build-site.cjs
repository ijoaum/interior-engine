const fs = require('node:fs');
const path = require('node:path');
const { assertCacheStamp } = require('./stamp-cache.cjs');

const ROOT = fs.realpathSync(path.join(__dirname, '..'));
const SITE = path.join(ROOT, 'site');
const MODELS = path.join(ROOT, 'assets', 'models');
const OPTIMIZED = path.join(SITE, 'optimized-models');
const DIST = path.join(ROOT, 'dist');
const STATIC_FILES = [
  'index.html',
  'celular.html',
  'manifest.webmanifest',
  'sw.js',
  'data/character.glb',
  'data/atlas/atlas.json',
  'data/atlas/meshes.json',
  'data/neighborhood/neighborhood.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-apple-180.png',
  'icons/icon-mask-512.png',
  'vendor/BufferGeometryUtils.js',
  'vendor/GLTFExporter.js',
  'vendor/GLTFLoader.js',
  'vendor/LICENSE',
  'vendor/RoundedBoxGeometry.js',
  'vendor/SkeletonUtils.js',
  'vendor/meshopt_decoder.module.js',
  'vendor/meshopt_simplifier.js',
  'vendor/three.module.min.js',
];

function checkedPath(base, relative, type) {
  const target = path.join(base, relative);
  const real = fs.realpathSync(target);
  if (real !== target || !fs.statSync(real)[type]()) {
    throw new Error(
      `Expected a regular publishable ${type === 'isFile' ? 'file' : 'directory'}: ${target}`,
    );
  }
  return real;
}

function* staticGroup(directory, extensions, recursive = false) {
  const source = checkedPath(SITE, directory, 'isDirectory');
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory() && recursive) yield* staticGroup(relative, extensions, true);
    if (extensions.includes(path.extname(entry.name))) yield relative;
  }
}

function modelPath(relative) {
  if (typeof relative !== 'string' || !/^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.glb$/.test(relative)) {
    throw new Error(`Invalid model path: ${JSON.stringify(relative)}`);
  }
  return relative;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function optimizedTextures(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(20);
    if (
      fs.readSync(fd, header, 0, header.length, 0) !== header.length ||
      header.toString('ascii', 0, 4) !== 'glTF' ||
      header.readUInt32LE(4) !== 2 ||
      header.readUInt32LE(8) !== fs.fstatSync(fd).size ||
      header.toString('ascii', 16, 20) !== 'JSON'
    ) {
      throw new Error(`Invalid optimized GLB header: ${file}`);
    }
    const length = header.readUInt32LE(12);
    if (length > header.readUInt32LE(8) - header.length) {
      throw new Error(`Invalid optimized GLB JSON size: ${file}`);
    }
    const json = Buffer.alloc(length);
    if (fs.readSync(fd, json, 0, length, header.length) !== length) {
      throw new Error(`Incomplete optimized GLB JSON: ${file}`);
    }
    const model = JSON.parse(json.toString('utf8'));
    if (model.buffers?.some((buffer) => buffer.uri !== undefined)) {
      throw new Error(`Unexpected external buffer in ${file}`);
    }
    return (model.images || []).flatMap(({ uri }) => {
      if (uri === undefined) return [];
      if (typeof uri !== 'string' || !/^\.\.\/texturas\/[a-f0-9]{16}\.(?:jpg|png)$/.test(uri)) {
        throw new Error(`Invalid optimized texture URI in ${file}: ${JSON.stringify(uri)}`);
      }
      return [uri.slice(3)];
    });
  } finally {
    fs.closeSync(fd);
  }
}

function collectFiles() {
  const files = new Map();
  for (const relative of [
    ...STATIC_FILES,
    ...staticGroup('src', ['.js', '.css'], true),
    ...staticGroup('data/floors', ['.json']),
    ...staticGroup('data/mobile-floors', ['.json']),
    ...staticGroup('data/rooms', ['.webp']),
  ]) {
    files.set(relative, checkedPath(SITE, relative, 'isFile'));
  }

  const catalogFile = checkedPath(MODELS, 'catalog.json', 'isFile');
  const indexFile = checkedPath(OPTIMIZED, 'index.json', 'isFile');
  files.set('models/catalog.json', catalogFile);
  files.set('optimized-models/index.json', indexFile);
  const catalog = readJson(catalogFile);
  const index = readJson(indexFile);
  if (!Array.isArray(catalog) || !index || typeof index !== 'object' || Array.isArray(index)) {
    throw new Error('Expected a model catalog array and an optimized index object');
  }

  const originals = new Map();
  for (const entry of catalog) {
    const relative = modelPath(entry?.arquivo);
    originals.set(relative, checkedPath(MODELS, relative, 'isFile'));
  }
  for (const [key, fingerprint] of Object.entries(index)) {
    const relative = modelPath(key);
    if (
      !originals.has(relative) ||
      typeof fingerprint !== 'string' ||
      !/^[a-f0-9]{16}$/.test(fingerprint)
    ) {
      throw new Error(`Invalid optimized index entry: ${relative}`);
    }
    const optimizedFile = checkedPath(OPTIMIZED, relative, 'isFile');
    files.set(`optimized-models/${relative}`, optimizedFile);
    for (const texture of optimizedTextures(optimizedFile)) {
      const destination = `optimized-models/${texture}`;
      if (!files.has(destination)) {
        files.set(destination, checkedPath(OPTIMIZED, texture, 'isFile'));
      }
    }
    originals.delete(relative);
  }
  for (const [relative, file] of originals) files.set(`models/${relative}`, file);
  return files;
}

function removeOutput(directory) {
  const real = fs.realpathSync(directory);
  if (real !== directory || path.dirname(real) !== ROOT || !fs.statSync(real).isDirectory()) {
    throw new Error(`Unsafe output directory: ${directory}`);
  }
  fs.rmSync(real, { recursive: true });
}

function buildSite() {
  assertCacheStamp(SITE, MODELS);
  const files = collectFiles();
  const staging = fs.mkdtempSync(path.join(ROOT, '.dist-'));
  try {
    for (const [relative, source] of files) {
      const target = path.join(staging, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
    if (fs.lstatSync(DIST, { throwIfNoEntry: false })) removeOutput(DIST);
    fs.renameSync(staging, DIST);
  } finally {
    if (fs.existsSync(staging)) removeOutput(staging);
  }
  console.log(`Staged ${files.size} files in dist/`);
}

buildSite();
