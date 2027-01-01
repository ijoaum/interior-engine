const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const baseline = require('../fixtures/model-ids.cjs');

const root = path.resolve(__dirname, '../..');
const originals = path.join(root, 'assets/models');
const optimized = path.join(root, 'site/optimized-models');
const dist = path.join(root, 'dist');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function assertFile(base, relative) {
  assert.equal(typeof relative, 'string');
  assert.ok(
    relative && !relative.includes('\\') && !relative.startsWith('/'),
    `Invalid path: ${relative}`,
  );
  const parts = relative.split('/');
  assert.ok(
    parts.every((part) => part && part !== '.' && part !== '..'),
    `Invalid path: ${relative}`,
  );
  let current = base;
  for (const part of parts) {
    assert.ok(
      fs.readdirSync(current).includes(part),
      `Missing or incorrectly cased path: ${relative}`,
    );
    current = path.join(current, part);
  }
  assert.ok(fs.statSync(current).isFile(), `Not a file: ${relative}`);
  return current;
}

function readIndex(base, catalogPaths) {
  const index = readJson(assertFile(base, 'index.json'));
  assert.ok(
    index && typeof index === 'object' && !Array.isArray(index),
    'Expected an index object',
  );
  for (const [file, fingerprint] of Object.entries(index)) {
    assert.ok(catalogPaths.has(file), `Optimized model is missing from the catalog: ${file}`);
    assert.match(fingerprint, /^[a-f0-9]{16}$/, `Invalid optimized index fingerprint: ${file}`);
    assertFile(base, file);
  }
  return index;
}

function filesUnder(directory) {
  const files = new Set();
  for (const entry of fs.readdirSync(directory, { recursive: true, withFileTypes: true })) {
    const file = path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep);
    assert.ok(entry.isDirectory() || entry.isFile(), `Expected a regular file: ${file.join('/')}`);
    if (entry.isFile()) files.add(file.join('/'));
  }
  return files;
}

function texturePaths(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const header = Buffer.alloc(20);
    assert.equal(fs.readSync(fd, header), header.length, `Incomplete GLB header: ${file}`);
    assert.equal(header.toString('ascii', 0, 4), 'glTF', `Invalid GLB signature: ${file}`);
    assert.equal(header.readUInt32LE(4), 2, `Invalid GLB version: ${file}`);
    assert.equal(header.readUInt32LE(8), fs.fstatSync(fd).size, `Invalid GLB size: ${file}`);
    assert.equal(header.toString('ascii', 16, 20), 'JSON', `Missing GLB JSON chunk: ${file}`);
    const length = header.readUInt32LE(12);
    assert.ok(length <= header.readUInt32LE(8) - header.length, `Invalid GLB JSON size: ${file}`);
    const json = Buffer.alloc(length);
    assert.equal(fs.readSync(fd, json), length, `Incomplete GLB JSON chunk: ${file}`);
    const gltf = JSON.parse(json.toString('utf8'));
    assert.ok(
      !gltf.buffers?.some((buffer) => buffer.uri !== undefined),
      `External buffer: ${file}`,
    );
    return (gltf.images || []).flatMap(({ uri, bufferView }) => {
      if (bufferView !== undefined || uri?.startsWith('data:')) return [];
      assert.match(
        uri,
        /^\.\.\/texturas\/[a-f0-9]{16}\.(?:png|jpg)$/,
        `Invalid texture URI: ${file}`,
      );
      return [uri.slice(3)];
    });
  } finally {
    fs.closeSync(fd);
  }
}

const catalog = readJson(assertFile(root, 'assets/models/catalog.json'));
assert.ok(Array.isArray(catalog) && catalog.length > 0, 'Model catalog must be a nonempty array');
const catalogPaths = new Set(catalog.map((model) => model.arquivo));
const hasDevelopmentIndex = fs.existsSync(path.join(optimized, 'index.json'));

test('source model paths and persistent IDs are valid', () => {
  const entries = new Map();
  for (const model of catalog) {
    assert.ok(typeof model.id === 'string' && model.id.length > 0, 'Model ID must be nonempty');
    assert.ok(!entries.has(model.id), `Duplicate model ID: ${model.id}`);
    entries.set(model.id, model.substitui || `modelo-${model.id}`);
    assertFile(originals, model.arquivo);
  }
  for (const [id, savedId] of Object.entries(baseline)) {
    assert.equal(entries.get(id), savedId, `Persistent ID changed or was removed: ${id}`);
  }
  if (hasDevelopmentIndex) readIndex(optimized, catalogPaths);
});

test(
  'dist publishes the catalog and one loadable model per catalog path',
  { skip: !fs.existsSync(dist) && process.env.SITE_DIR !== 'dist' },
  () => {
    const distModels = path.join(dist, 'models');
    const distOptimized = path.join(dist, 'optimized-models');
    assert.deepEqual(readJson(assertFile(root, 'dist/models/catalog.json')), catalog);
    assertFile(dist, 'optimized-models/index.json');
    const index = readIndex(distOptimized, catalogPaths);
    if (hasDevelopmentIndex) assert.deepEqual(index, readJson(path.join(optimized, 'index.json')));

    const expectedOriginals = new Set(['catalog.json']);
    const expectedOptimized = new Set(['index.json']);
    for (const file of catalogPaths) {
      if (Object.hasOwn(index, file)) {
        expectedOptimized.add(file);
        for (const texture of texturePaths(assertFile(distOptimized, file))) {
          expectedOptimized.add(texture);
        }
      } else {
        expectedOriginals.add(file);
        const fallback = assertFile(distModels, file);
        assert.ok(
          fs.readFileSync(fallback).equals(fs.readFileSync(path.join(originals, file))),
          `Published fallback differs from its source: ${file}`,
        );
      }
    }
    assert.deepEqual(filesUnder(distModels), expectedOriginals, 'Unexpected original model files');
    assert.deepEqual(
      filesUnder(distOptimized),
      expectedOptimized,
      'Invalid optimized files or textures',
    );
  },
);
