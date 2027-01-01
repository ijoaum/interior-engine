const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const baseline = require('../fixtures/model-ids.cjs');

const root = path.resolve(__dirname, '../..');
const originals = path.join(root, 'site/models');
const optimized = path.join(root, 'site/optimized-models');
const catalog = JSON.parse(fs.readFileSync(path.join(originals, 'catalog.json'), 'utf8'));
const optimizedList = JSON.parse(fs.readFileSync(path.join(optimized, 'index.json'), 'utf8'));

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
}

assert.ok(Array.isArray(catalog) && catalog.length > 0, 'Model catalog must be a nonempty array');
const entries = new Map();
for (const model of catalog) {
  assert.ok(typeof model.id === 'string' && model.id.length > 0, 'Model ID must be nonempty');
  assert.ok(!entries.has(model.id), `Duplicate model ID: ${model.id}`);
  const savedId = model.substitui || `modelo-${model.id}`;
  entries.set(model.id, savedId);
  assertFile(originals, model.arquivo);
}
for (const [id, savedId] of Object.entries(baseline)) {
  assert.equal(entries.get(id), savedId, `Persistent ID changed or was removed: ${id}`);
}
for (const relative of Object.keys(optimizedList)) {
  assertFile(originals, relative);
  assertFile(optimized, relative);
}
console.log(
  `Validated ${entries.size} model IDs and ${Object.keys(optimizedList).length} optimized paths.`,
);
