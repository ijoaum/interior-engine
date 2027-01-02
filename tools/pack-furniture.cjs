const roundCoordinate = (value) => +value.toFixed(1);

// Keep the generated template tuple format used by the editor.
function packFurniture(objects) {
  return objects
    .filter((object) => !object.sobre)
    .map((object) => {
      const stacked = objects
        .filter((item) => item.sobre === object.id)
        .map((item) => [
          item.modulo,
          roundCoordinate(item.x),
          roundCoordinate(item.y),
          item.giro,
          item.nivel,
        ]);
      const tuple = [
        object.modulo,
        object.sala,
        roundCoordinate(object.x),
        roundCoordinate(object.y),
        object.giro,
        object.medidas,
        object.materiais,
        object.elevacao ?? 0,
        stacked,
      ];
      while (tuple.length > 5) {
        const last = tuple.at(-1);
        if (last && (typeof last !== 'object' || Object.keys(last).length)) break;
        tuple.pop();
      }
      return JSON.stringify(tuple);
    })
    .join(',\n');
}

module.exports = { packFurniture };
