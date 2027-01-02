const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '../..');
const models = path.join(root, 'assets/models');

function jsonChunk(bytes) {
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

function withUnsupportedExtension(bytes) {
  const oldLength = bytes.readUInt32LE(12);
  const json = jsonChunk(bytes);
  json.extensionsUsed = [...(json.extensionsUsed || []), 'TEST_unsupported'];
  const raw = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 32)]);
  const header = Buffer.from(bytes.subarray(0, 20));
  header.writeUInt32LE(20 + chunk.length + bytes.length - 20 - oldLength, 8);
  header.writeUInt32LE(chunk.length, 12);
  return Buffer.concat([header, chunk, bytes.subarray(20 + oldLength)]);
}

test('optimizer handles cold, warm, missing texture and unsupported sources', () => {
  const catalogFile = path.join(models, 'catalog.json');
  const catalogBytes = fs.readFileSync(catalogFile);
  const catalog = JSON.parse(catalogBytes);
  const fixture = catalog.find(({ arquivo }) => {
    const bytes = fs.readFileSync(path.join(models, arquivo));
    return (jsonChunk(bytes).images || []).some((image) => image.bufferView !== undefined);
  });
  assert.ok(fixture, 'Catalog must contain a GLB with an embedded image');
  const sourceFile = path.join(models, fixture.arquivo);
  const source = fs.readFileSync(sourceFile);
  fs.mkdirSync(path.join(root, 'output'), { recursive: true });
  const temp = fs.mkdtempSync(path.join(root, 'output', 'optimization-contract-'));
  try {
    const tempModels = path.join(temp, 'assets/models');
    const output = path.join(temp, 'site/optimized-models');
    const copiedSource = path.join(tempModels, fixture.arquivo);
    fs.mkdirSync(path.dirname(copiedSource), { recursive: true });
    fs.mkdirSync(path.join(temp, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(temp, 'site'), { recursive: true });
    fs.writeFileSync(copiedSource, source);
    fs.writeFileSync(path.join(tempModels, 'unsupported.glb'), withUnsupportedExtension(source));
    fs.writeFileSync(path.join(tempModels, 'catalog.json'), catalogBytes);
    fs.copyFileSync(
      path.join(root, 'tools/optimize-models.mjs'),
      path.join(temp, 'tools/optimize-models.mjs'),
    );
    const run = (...args) =>
      execFileSync(process.execPath, [path.join(temp, 'tools/optimize-models.mjs'), ...args], {
        encoding: 'utf8',
      });
    const index = () => JSON.parse(fs.readFileSync(path.join(output, 'index.json'), 'utf8'));
    const optimizedFile = path.join(output, fixture.arquivo);

    assert.match(run(), /1 rebuilt, 1 optimized models/);
    const coldIndex = index();
    assert.match(coldIndex[fixture.arquivo], /^[a-f0-9]{16}$/);
    assert.equal(coldIndex['unsupported.glb'], undefined);
    const coldGlb = fs.readFileSync(optimizedFile);
    const image = jsonChunk(coldGlb).images.find((item) => item.uri);
    assert.ok(image, 'Optimized model must reference a shared texture');
    const texture = path.resolve(path.dirname(optimizedFile), image.uri);
    const textureBytes = fs.readFileSync(texture);
    run('--check');

    assert.match(run(), /0 rebuilt, 1 optimized models/);
    assert.deepEqual(index(), coldIndex);
    assert.deepEqual(fs.readFileSync(optimizedFile), coldGlb);
    assert.deepEqual(fs.readFileSync(texture), textureBytes);

    fs.unlinkSync(texture);
    assert.match(run(), /1 rebuilt, 1 optimized models/);
    assert.deepEqual(index(), coldIndex);
    assert.deepEqual(fs.readFileSync(texture), textureBytes);
    run('--check');
    assert.deepEqual(fs.readFileSync(copiedSource), source);
    assert.deepEqual(fs.readFileSync(sourceFile), source);
    assert.deepEqual(fs.readFileSync(catalogFile), catalogBytes);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
