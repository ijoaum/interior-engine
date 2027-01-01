const assert = require('node:assert/strict');
const test = require('node:test');
const { CELL_SIZE, NavigationGrid, findRoute } = require('../../site/src/game/navigation.js');

const center = (cell) => (cell + 0.5) * CELL_SIZE;

test('reachability keeps diagonal costs, respects blocked corners and stops at the target', () => {
  const map = new NavigationGrid(0, 0, 1, 1);
  const start = center(0);
  const step = center(1);
  map.pinta(CELL_SIZE, 0, 2 * CELL_SIZE, CELL_SIZE, 1);
  assert.equal(map.livre(step, start), false);

  const search = map.alcance(start, start, 1, 1, [step, step]);

  assert.equal(search.D[search.cel(step, step)], 20);
  assert.equal(search.D[search.cel(step, center(2))], 24);
  assert.equal(search.D[search.cel(center(19), center(19))], -1);
});

test('coarse reachability excludes partial edge cells whose sample lies outside the map', () => {
  const map = new NavigationGrid(0, 0, 0.45, 0.45);
  const start = center(2);
  const search = map.alcance(start, start, 4, 1);

  assert.deepEqual([...search.D], [0, 10, -1, 10, 14, -1, -1, -1, -1]);
});

test('nearest mode keeps exact routes and the existing local fallback', () => {
  const map = new NavigationGrid(0, 0, 2, 1);
  const position = { x: center(0), z: center(10) };
  const targetX = center(10);
  const exact = findRoute(map, map, position, targetX, position.z);

  assert.deepEqual(exact, [[targetX, position.z]]);
  assert.deepEqual(findRoute(map, map, position, targetX, position.z, true), exact);

  map.pinta(targetX, 0, targetX, 1, 1);
  const local = findRoute(map, map, position, targetX, position.z);
  assert.deepEqual(local, [[center(9), position.z]]);
  assert.deepEqual(findRoute(map, map, position, targetX, position.z, true), local);
});

test('nearest mode reaches the closest accessible point across a wall or beyond the grid', () => {
  const map = new NavigationGrid(0, 0, 3, 2);
  const position = { x: center(5), z: center(20) };
  const wall = center(30);
  map.pinta(wall, 0, wall, 2, 1);

  for (const targetX of [center(50), 4]) {
    assert.equal(findRoute(map, map, position, targetX, position.z), null);
    assert.deepEqual(findRoute(map, map, position, targetX, position.z, true), [
      [center(29), position.z],
    ]);
  }
});

test('nearest mode requires progress toward the target', () => {
  const map = new NavigationGrid(0, 0, 2, 1);
  const position = { x: center(4), z: center(10) };
  const wall = center(10);
  map.pinta(wall, 0, wall, 1, 1);

  assert.equal(findRoute(map, map, position, center(30), position.z, true), null);
});

test('nearest mode measures distance in coarse street cells for far destinations', () => {
  const street = new NavigationGrid(0, 0, 17, 1);
  const position = { x: center(2), z: center(10) };
  const wall = center(102);
  street.pinta(wall, 0, wall, 1, 1);

  assert.equal(findRoute(street, street, position, 16, position.z), null);
  assert.deepEqual(findRoute(street, street, position, 16, position.z, true), [
    [center(98), position.z],
  ]);
});
