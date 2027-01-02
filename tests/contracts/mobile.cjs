const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = path.resolve(__dirname, '../../site');
const dist = path.resolve(__dirname, '../../dist');
const entryPaths = [
  'celular.html',
  'src/mobile/main.js',
  'src/mobile/mobile.css',
  'src/mobile/floor.js',
  'src/game/touch.js',
];

function fileAt(root, relative) {
  let current = root;
  for (const part of relative.split('/')) {
    // Match published URL casing even on a case-insensitive filesystem.
    assert.ok(fs.readdirSync(current).includes(part), `Missing exact path: ${relative}`);
    current = path.join(current, part);
  }
  assert.ok(fs.statSync(current).isFile(), `Expected a file at ${relative}`);
  return current;
}

function assertMobilePaths(root) {
  for (const relative of entryPaths) fileAt(root, relative);

  const html = fs.readFileSync(fileAt(root, 'celular.html'), 'utf8');
  assert.match(html, /src="\.\/src\/mobile\/main\.js"/);
  assert.match(html, /href="\.\/src\/mobile\/mobile\.css"/);

  const readJson = (relative) => JSON.parse(fs.readFileSync(fileAt(root, relative), 'utf8'));
  const groundFloors = readJson('data/mobile-floors/terreos.json');
  const templates = fs
    .readdirSync(path.join(source, 'data/floors'))
    .filter((name) => name.endsWith('.json'));
  assert.deepEqual(
    Object.keys(groundFloors).sort(),
    templates.map((name) => path.basename(name, '.json')).sort(),
  );

  for (const template of templates) {
    const id = path.basename(template, '.json');
    const desktop = JSON.parse(fs.readFileSync(path.join(source, 'data/floors', template), 'utf8'));
    assert.ok(
      Array.isArray(groundFloors[id]?.salas) && Array.isArray(groundFloors[id]?.objetos),
      `Invalid mobile ground floor: ${id}`,
    );
    for (let floor = 1; floor < desktop.pisos.length; floor++) {
      const relative = `data/mobile-floors/${id}-${floor}.json`;
      const layout = readJson(relative);
      assert.ok(
        Array.isArray(layout?.salas) && Array.isArray(layout?.objetos),
        `Invalid mobile floor: ${relative}`,
      );
    }
  }
}

test('the development site contains the mobile entry and all split floor data', () =>
  assertMobilePaths(source));
test(
  'dist publishes the mobile entry and all floor data at exact paths',
  { skip: !fs.existsSync(dist) && process.env.SITE_DIR !== 'dist' },
  () => assertMobilePaths(dist),
);
