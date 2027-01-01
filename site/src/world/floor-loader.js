import { completaIluminacao } from '../generation/index.js';
import { MODULOS } from '../assets/catalog.js';

const DEFAULT_ROOM = {
  largura: 1000,
  profundidade: 1000,
  altura: 270,
  piso: 'carvalho',
  parede: 'claro',
};
const catalogSize = () => Object.values(MODULOS).filter((module) => module.papel?.length).length;
const singleFloorBuilding = (building, floor) => ({
  tipos: [{ nome: building.nome, terreo: !floor }],
  pilha: [0],
  andar: 0,
});

export function createFloorLoader({
  state,
  getEditor,
  findBuilding,
  generateFloor,
  quarterTurn,
  dispose,
}) {
  const floorFiles = new Map();
  const preparedFloors = new Map();
  const prewarmedMeshes = new Map();
  const floorKey = (id, floor) => `${state.e.codigo}/${id}/${floor}`;

  async function loadFloor(id, floor) {
    const building = findBuilding(id);
    if (building.modelo) {
      const templateFloor = floor
        ? 1 + ((floor - 1 + building.salto) % (findBuilding(building.modelo).andares - 1))
        : 0;
      const layout = await loadFloor(building.modelo, templateFloor);
      return { ...layout, nome: building.nome, predio: singleFloorBuilding(building, floor) };
    }
    // Precomputed layouts are valid only for their original seed and catalog.
    if (!floorFiles.has(id)) {
      floorFiles.set(
        id,
        fetch(`./data/floors/${id}.json`)
          .then((response) => (response.ok ? response.json() : null))
          .catch(() => null),
      );
    }
    const file = await floorFiles.get(id);
    const layout =
      file &&
      file.codigo === state.e.codigo &&
      file.conjunto === catalogSize() &&
      file.pisos[floor];
    if (!layout) return generateFloor(id, floor, state.e.codigo).estado;
    const project = {
      versao: 3,
      estilo: 'atlas',
      nome: findBuilding(id).nome,
      comodo: { ...DEFAULT_ROOM },
      predio: singleFloorBuilding(findBuilding(id), floor),
      ...layout,
      objetos: layout.objetos.slice(),
    };
    completaIluminacao(project);
    return project;
  }

  function prepareFloor(id, floor) {
    const key = floorKey(id, floor);
    if (!preparedFloors.has(key)) {
      const pending = loadFloor(id, floor).then((project) => getEditor().preparaPiso(project));
      preparedFloors.set(key, pending);
      pending.catch(() => preparedFloors.delete(key));
      while (preparedFloors.size > 40) preparedFloors.delete(preparedFloors.keys().next().value);
    }
    return preparedFloors.get(key);
  }

  const isPreparing = (id, floor) => preparedFloors.has(floorKey(id, floor));
  const reservedMesh = (project, take = false) =>
    project && state.fx?.modulos.materiais?.reservado(project, !!state.jogo, take);

  // A prewarmed game mesh remains detached until the session takes ownership.
  function prewarmFloor(id, floor) {
    const key = floorKey(id, floor);
    if (!state.jogo || (state.dentro?.id === id && state.dentro.malhas.has(floor + '/jogo')))
      return Promise.resolve();
    if (prewarmedMeshes.has(key)) return prewarmedMeshes.get(key).ready;
    const entry = { mesh: null, project: null };
    prewarmedMeshes.set(key, entry);
    while (prewarmedMeshes.size > 4) {
      const [oldKey, oldEntry] = prewarmedMeshes.entries().next().value;
      if (oldEntry.mesh && !oldEntry.mesh.parent) dispose(oldEntry.mesh);
      prewarmedMeshes.delete(oldKey);
    }
    const isCurrent = () => state.jogo && prewarmedMeshes.get(key) === entry;
    entry.ready = (async () => {
      entry.project = await prepareFloor(id, floor);
      if (reservedMesh(entry.project)) return;
      await new Promise((resolve) => setTimeout(resolve));
      if (!isCurrent()) return;
      const mesh = await getEditor().adiantaPiso(entry.project, quarterTurn(), true);
      if (!isCurrent()) return dispose(mesh);
      entry.mesh = mesh;
      await state.fx?.aqueceFora?.(mesh);
    })()
      .catch((error) => console.error(error))
      .finally(() => {
        if (!entry.mesh && prewarmedMeshes.get(key) === entry) prewarmedMeshes.delete(key);
      });
    return entry.ready;
  }

  function takePrewarmedMesh(id, floor, project) {
    const key = floorKey(id, floor);
    const entry = state.jogo && prewarmedMeshes.get(key);
    if (!entry?.mesh || entry.project !== project) return;
    prewarmedMeshes.delete(key);
    return entry.mesh;
  }

  return { loadFloor, prepareFloor, isPreparing, reservedMesh, prewarmFloor, takePrewarmedMesh };
}
