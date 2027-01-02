// Register new furniture GLBs in assets/models/catalog.json and validate the catalog.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, path.basename(__dirname) === 'assets' ? '../..' : '..');
const SITE = path.join(ROOT, 'site');
const MODELS_DIR = path.join(ROOT, 'assets', 'models');
const CATALOG_PATH = path.join(MODELS_DIR, 'catalog.json');
const OPTIMIZED_INDEX = path.join(SITE, 'optimized-models', 'index.json');
const FURNITURE_MODULE = path.join(SITE, 'src/assets/furniture.js');
const FURNITURE_DIR = path.join(SITE, 'src/assets/furniture');
const FURNITURE_SOURCE = fs.readFileSync(FURNITURE_MODULE, 'utf8');
const ROOM_CATEGORIES = [
  ...FURNITURE_SOURCE.match(/AMBIENTES\s*=\s*\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g),
].map((match) => match[1]);
const SUPPORT_TYPES = ['piso', 'superficie', 'parede', 'teto'];
const CATEGORY_BY_DIRECTORY = new Map([
  ['living-room', 'Sala de estar'],
  ['dining-room', 'Sala de jantar'],
  ['kitchen', 'Cozinha'],
  ['bedroom', 'Quarto'],
  ['kids-room', 'Infantil'],
  ['bathroom', 'Banheiro'],
  ['laundry', 'Lavanderia'],
  ['office', 'Escritório'],
  ['balcony-and-garden', 'Varanda e jardim'],
  ['recreation', 'Lazer'],
  ['lighting', 'Iluminação'],
  ['decor', 'Decoração'],
  ['doors-and-windows', 'Portas e janelas'],
  ['building', 'Prédio'],
]);

const FURNITURE_DIMENSIONS = new Map();
for (const filename of fs
  .readdirSync(FURNITURE_DIR)
  .filter((file) => file.endsWith('.js'))
  .sort()) {
  const source = fs.readFileSync(path.join(FURNITURE_DIR, filename), 'utf8');
  const registrations = source.matchAll(
    /\bregister\(\s*'([\w-]+)'\s*,\s*'(?:[^'\\]|\\.)*'\s*,\s*'\w+'\s*,\s*\[([\d.,\s]+)\]/g,
  );
  for (const [, id, dimensions] of registrations)
    FURNITURE_DIMENSIONS.set(id, dimensions.split(',').map(Number));
}
const GENERATOR_ROLES = new Set(
  Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/roles.json'), 'utf8'))),
);
const slugify = (t) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const errors = [],
  warnings = [],
  reportError = (a, t) => errors.push(`${a}: ${t}`),
  reportWarning = (a, t) => warnings.push(`${a}: ${t}`);

const mul = (a, b) => {
  const r = Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let l = 0; l < 4; l++)
      for (let k = 0; k < 4; k++) r[c * 4 + l] += a[k * 4 + l] * b[c * 4 + k];
  return r;
};
const transformPoint = (m, [x, y, z]) =>
    [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]),
  ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function nodeMatrix(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1],
    [a, b, c] = n.scale || [1, 1, 1],
    [t, u, v] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * a,
    2 * (x * y + z * w) * a,
    2 * (x * z - y * w) * a,
    0,
    2 * (x * y - z * w) * b,
    (1 - 2 * (x * x + z * z)) * b,
    2 * (y * z + x * w) * b,
    0,
    2 * (x * z + y * w) * c,
    2 * (y * z - x * w) * c,
    (1 - 2 * (x * x + y * y)) * c,
    0,
    t,
    u,
    v,
    1,
  ];
}
// Measure the rotated mesh bounds as [width, depth, height] in model units and count its triangles.
function measureGlb(arq, giro = 0, tomba = 0, includeTriangles = false) {
  const b = fs.readFileSync(arq);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67)
    throw Error(
      b.toString('utf8', 0, 40).startsWith('version https://git-lfs')
        ? 'é um ponteiro do Git LFS, e não o modelo'
        : 'não é um arquivo GLB',
    );
  if (b.readUInt32LE(4) !== 2) throw Error('é glTF 1.0. Converta para glTF 2.0');
  const nj = b.readUInt32LE(12),
    j = JSON.parse(b.toString('utf8', 20, 20 + nj)),
    bin = b.subarray(28 + nj);
  const ext = JSON.stringify([j.extensionsUsed || [], j.extensionsRequired || []]);
  for (const [e, n] of [
    ['KHR_draco', 'Draco'],
    ['meshopt', 'Meshopt'],
    ['KHR_texture_basisu', 'KTX2'],
  ])
    if (ext.includes(e)) throw Error(`usa compressão ${n}. Exporte de novo sem compressão`);
  for (const x of [...(j.images || []), ...(j.buffers || [])])
    if (x.uri && !x.uri.startsWith('data:'))
      throw Error(`depends on external file "${x.uri}". Export everything inside the .glb`);
  const COMPONENT_TYPES = {
      5120: ['readInt8', 1, 127],
      5121: ['readUInt8', 1, 255],
      5122: ['readInt16LE', 2, 32767],
      5123: ['readUInt16LE', 2, 65535],
      5125: ['readUInt32LE', 4, 1],
      5126: ['readFloatLE', 4, 1],
    },
    N = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };
  const le = (i) => {
    const a = j.accessors[i],
      n = N[a.type],
      [f, t, d] = COMPONENT_TYPES[a.componentType],
      v = j.bufferViews[a.bufferView],
      r = [];
    if (!v || j.buffers[v.buffer].uri)
      throw Error('guarda a malha de um jeito que não sei medir. Exporte de novo como GLB');
    const s = v.byteStride || n * t,
      o = (v.byteOffset || 0) + (a.byteOffset || 0);
    for (let k = 0; k < a.count; k++) {
      const p = [];
      for (let c = 0; c < n; c++) {
        const q = bin[f](o + k * s + c * t);
        p.push(a.normalized ? q / d : q);
      }
      r.push(p);
    }
    return r;
  };
  const mundo = [],
    anda = (i, m) => {
      mundo[i] = mul(m, nodeMatrix(j.nodes[i]));
      (j.nodes[i].children || []).forEach((c) => anda(c, mundo[i]));
    };
  const cena = j.scenes?.[j.scene || 0];
  (cena?.nodes || []).forEach((i) => anda(i, ID));
  const rad = (v) => (v * Math.PI) / 180,
    cx = Math.cos(rad(-tomba)),
    sx = Math.sin(rad(-tomba)),
    cy = Math.cos(rad(giro)),
    sy = Math.sin(rad(giro)),
    R = mul(
      [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1],
      [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1],
    );
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    T3 = [];
  let tri = 0;
  mundo.forEach((M, i) => {
    const n = j.nodes[i];
    if (n.mesh === undefined) return;
    const sk = n.skin !== undefined && j.skins[n.skin],
      jm =
        sk &&
        ((ib) => sk.joints.map((k, q) => mul(mundo[k] || ID, ib ? ib[q] : ID)))(
          sk.inverseBindMatrices !== undefined && le(sk.inverseBindMatrices),
        );
    for (const p of j.meshes[n.mesh].primitives) {
      if ((p.mode ?? 4) < 4 || p.attributes.POSITION === undefined) continue;
      const P = le(p.attributes.POSITION),
        J = sk && p.attributes.JOINTS_0 !== undefined && le(p.attributes.JOINTS_0),
        W = J && le(p.attributes.WEIGHTS_0),
        c = p.indices !== undefined ? j.accessors[p.indices].count : P.length;
      tri += (p.mode ?? 4) === 4 ? c / 3 : c - 2;
      const Q = [];
      P.forEach((v, k) => {
        let q = J ? [0, 0, 0] : transformPoint(M, v);
        if (J)
          J[k].forEach((o, u) => {
            const w = W[k][u];
            if (w)
              transformPoint(jm[o], v).forEach((z, e) => {
                q[e] += z * w;
              });
          });
        q = transformPoint(R, q);
        for (let e = 0; e < 3; e++) {
          lo[e] = Math.min(lo[e], q[e]);
          hi[e] = Math.max(hi[e], q[e]);
        }
        if (includeTriangles) Q.push(q);
      });
      if (includeTriangles && (p.mode ?? 4) === 4) {
        const I = p.indices !== undefined ? le(p.indices).map((v) => v[0]) : Q.map((_, k) => k);
        for (let k = 0; k + 2 < I.length; k += 3) T3.push(Q[I[k]], Q[I[k + 1]], Q[I[k + 2]]);
      }
    }
  });
  if (!tri) throw Error('não tem nenhuma malha');
  return {
    tam: [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]].map((v) => Math.max(v, 1e-6)),
    tri: Math.round(tri),
    mb: b.length / 1048576,
    T3,
    lo,
    hi,
  };
}
// Find the largest flat support rectangle on a 2 cm grid. Coordinates are relative to the model center.
function measureSupportSurface({ T3, lo, tam }, [L, P, A]) {
  const nx = Math.max(1, Math.floor(L / 2)),
    ny = Math.max(1, Math.floor(P / 2)),
    H = new Float32Array(nx * ny).fill(-1),
    k = [L / tam[0], A / tam[2], P / tam[1]];
  for (let t = 0; t < T3.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((i) => {
        const v = T3[t + i];
        return [
          (((v[0] - lo[0]) * k[0]) / L) * nx,
          (((v[2] - lo[2]) * k[2]) / P) * ny,
          (v[1] - lo[1]) * k[1],
        ];
      }),
      d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-9) continue;
    for (
      let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - 0.5));
      x < Math.min(nx, Math.max(a[0], b[0], c[0]) + 0.5);
      x++
    )
      for (
        let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - 0.5));
        y < Math.min(ny, Math.max(a[1], b[1], c[1]) + 0.5);
        y++
      ) {
        const u = ((b[1] - c[1]) * (x + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / d,
          w = ((c[1] - a[1]) * (x + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / d;
        if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
        const z = u * a[2] + w * b[2] + (1 - u - w) * c[2];
        if (z > H[x + y * nx]) H[x + y * nx] = z;
      }
  }
  const conta = new Map();
  for (const z of H)
    if (z > 5) {
      const q = Math.round(z);
      conta.set(q, (conta.get(q) || 0) + 1);
    }
  let m = null;
  for (const [z] of [...conta].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
    const h = new Int32Array(nx);
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) h[x] = Math.abs(H[x + y * nx] - z) < 0.9 ? h[x] + 1 : 0;
      for (let x = 0; x < nx; x++) {
        let alt = 1e9;
        for (let j = x; j < nx && h[j]; j++) {
          alt = Math.min(alt, h[j]);
          const area = alt * (j - x + 1);
          if (!m || area > m[0]) m = [area, x, j + 1, y - alt + 1, y + 1, z];
        }
      }
    }
  }
  if (!m) return null;
  const [, x0, x1, y0, y1, z] = m,
    ar = H.reduce((s, v) => (v > z + 0.9 ? s : Math.abs(v - z) < 0.9 ? Math.max(s, v) : s), 0),
    q = (v, n, T) => Math.round((v / n) * T - T / 2);
  return [q(x0, nx, L), q(x1, nx, L), q(y0, ny, P), q(y1, ny, P), Math.round(ar * 10) / 10];
}
const arr = (v) => Math.max(1, Math.round(v * 10) / 10);
function completeDimensions(med, tam) {
  // Infer missing dimensions without changing proportions.
  const i = med.findIndex((v) => v > 0);
  if (i >= 0) return med.map((v, k) => (v > 0 ? v : arr((tam[k] * med[i]) / tam[i])));
  const M = Math.max(...tam),
    k = M > 1000 ? 0.1 : M > 8 ? 1 : M < 0.02 ? 1e4 : 100;
  return tam.map((v) => arr(v * k)); // Account for exports made at different scales.
}

let catalog;
try {
  catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  if (!Array.isArray(catalog)) throw Error('must be a list');
} catch (x) {
  console.error('catalog.json inválido:', x.message);
  process.exit(1);
}
const assetFiles = fs
  .readdirSync(MODELS_DIR, { recursive: true })
  .map((f) => f.split(path.sep).join('/'))
  .filter(
    (f) =>
      f !== 'character.glb' &&
      fs.statSync(path.join(MODELS_DIR, f)).isFile() &&
      !/(^|\/)(\.|catalog\.json$)/.test(f),
  )
  .sort();
for (const f of assetFiles)
  if (!/\.glb$/.test(f))
    reportError(f, 'só arquivos .glb (extensão em minúsculas) ficam nesta pasta');
const added = [];
for (const f of assetFiles.filter(
  (f) => /\.glb$/.test(f) && !catalog.some((e) => e.arquivo === f),
)) {
  const base = path.basename(f, '.glb'),
    pasta = f.includes('/') ? f.split('/')[0] : '',
    amb = CATEGORY_BY_DIRECTORY.get(pasta);
  let id = slugify(base);
  if (catalog.some((e) => e.id === id)) id = slugify(f.replace(/\.glb$/, ''));
  if (!amb) {
    reportError(
      f,
      `place in one of these directories: ${[...CATEGORY_BY_DIRECTORY.keys()].join(', ')}`,
    );
    continue;
  }
  const nome = base.replace(/[-_]+/g, ' ').trim();
  const e = {
    id,
    arquivo: f,
    nome: nome[0].toUpperCase() + nome.slice(1),
    ambiente: amb,
    apoio: 'piso',
    medidas_cm: null,
    giro: 0,
  };
  catalog.push(e);
  added.push(e);
}
const ids = new Set(),
  subs = new Set(),
  reportLines = [],
  CATALOG_FIELDS = [
    'id',
    'arquivo',
    'nome',
    'ambiente',
    'apoio',
    'medidas_cm',
    'giro',
    'tomba',
    'apoia_objetos',
    'altura_do_chao_cm',
    'substitui',
    'papel',
    'estilo',
    'topo_cm',
    'fonte',
    'licenca',
  ];
for (const e of catalog) {
  const q = e.arquivo || e.id || '(unnamed)';
  if (typeof e.arquivo !== 'string' || !assetFiles.includes(e.arquivo)) {
    reportError(q, 'está no catalogálogo, mas o arquivo não existe');
    continue;
  }
  for (const k of Object.keys(e))
    if (!CATALOG_FIELDS.includes(k)) reportError(q, `unknown field "${k}"`);
  if (!/^[a-z0-9-]{1,40}$/.test(e.id))
    reportError(q, 'id precisa ter até 40 letras minúsculas, números e hífens');
  if (ids.has(e.id)) reportError(q, `duplicate id "${e.id}"`);
  ids.add(e.id);
  if (!e.nome) reportError(q, 'missing name');
  if (!ROOM_CATEGORIES.includes(e.ambiente))
    reportError(q, `ambiente must be one of: ${ROOM_CATEGORIES.join(', ')}`);
  if (!SUPPORT_TYPES.includes(e.apoio))
    reportError(q, `apoio must be one of: ${SUPPORT_TYPES.join(', ')}`);
  for (const k of ['giro', 'tomba'])
    if (e[k] !== undefined && ![0, 90, 180, 270].includes(e[k]))
      reportError(q, `${k} must be 0, 90, 180 or 270`);
  if (e.substitui !== undefined) {
    if (!FURNITURE_DIMENSIONS.has(e.substitui))
      reportError(q, `substitui "${e.substitui}", que não existe no catalogálogo de móveis`);
    if (subs.has(e.substitui)) reportError(q, `outro modelo já substitui "${e.substitui}"`);
    subs.add(e.substitui);
  }
  let m;
  try {
    m = measureGlb(path.join(MODELS_DIR, e.arquivo), e.giro, e.tomba, !!e.apoia_objetos);
  } catch (x) {
    reportError(q, x.message);
    continue;
  }
  const alvo = FURNITURE_DIMENSIONS.get(e.substitui);
  if (alvo) {
    const k = alvo.map((v, i) => v / m.tam[i]);
    if (Math.max(...k) / Math.min(...k) > 1.3)
      reportWarning(
        q,
        `vai ser esticado para ocupar ${alvo.join(' x ')} cm, as medidas de "${e.substitui}", e a proporção é bem diferente`,
      );
  }
  const med =
    Array.isArray(e.medidas_cm) && e.medidas_cm.length === 3 ? e.medidas_cm : [null, null, null];
  e.medidas_cm = completeDimensions(med, m.tam);
  const [L, P, A] = e.medidas_cm;
  if (L > 1500 || P > 1500 || A > 600)
    reportError(q, `dimensions are too large: ${L} x ${P} x ${A} cm`);
  else if (A > 260) reportWarning(q, `tem ${A} cm de altura e não cabe na maioria dos cômodos`);
  if (Math.max(L, P, A) < 4) reportWarning(q, 'is smaller than 4 cm. Check the scale');
  delete e.topo_cm;
  if (e.apoia_objetos) {
    const t = measureSupportSurface(m, e.medidas_cm);
    if (t && t[1] - t[0] >= 8 && t[3] - t[2] >= 8) e.topo_cm = t;
    else reportWarning(q, 'não achei um topo plano para apoiar objetos. Tire o "apoia_objetos"');
  }
  if (
    e.papel !== undefined &&
    !(Array.isArray(e.papel) && e.papel.every((p) => GENERATOR_ROLES.has(p)))
  )
    reportError(
      q,
      `papel must be a list com nomes que o gerador usa: ${[...GENERATOR_ROLES].join(', ')}`,
    );
  const r = e.medidas_cm.map((v, i) => v / m.tam[i]).filter((_, i) => e.medidas_cm[i] > 3);
  if (r.length > 1 && Math.max(...r) / Math.min(...r) > 1.1)
    reportWarning(
      q,
      'as medidas deformam o modelo em mais de 10%. Deixe só uma preenchida e as outras null',
    );
  if (m.tri > 50000)
    reportWarning(q, `tem ${m.tri.toLocaleString('pt-BR')} triângulos. O ideal é até 20 mil`);
  if (m.mb > 25) reportError(q, `tem ${m.mb.toFixed(0)} MB. O máximo é 25 MB`);
  else if (m.mb > 5) reportWarning(q, `tem ${m.mb.toFixed(1)} MB. O ideal é até 5 MB`);
  reportLines.push(
    `${added.includes(e) ? 'NEW  ' : '     '}${e.id}  ${L} x ${P} x ${A} cm (width, depth, height)  ${m.tri} triângulos  ${e.ambiente}, ${e.apoio}${e.substitui ? ', replacing ' + e.substitui : ''}`,
  );
}
fs.writeFileSync(
  CATALOG_PATH,
  catalog.length
    ? '[\n' + catalog.map((e) => '  ' + JSON.stringify(e)).join(',\n') + '\n]\n'
    : '[]\n',
);
// Exclude optimized copies whose source has changed or been removed.
if (fs.existsSync(OPTIMIZED_INDEX)) {
  const index = JSON.parse(fs.readFileSync(OPTIMIZED_INDEX, 'utf8'));
  const stale = Object.keys(index).filter(
    (file) =>
      !assetFiles.includes(file) ||
      createHash('sha1')
        .update(fs.readFileSync(path.join(MODELS_DIR, file)))
        .digest('hex')
        .slice(0, 16) !== index[file],
  );
  if (stale.length) {
    for (const file of stale) delete index[file];
    fs.writeFileSync(OPTIMIZED_INDEX, JSON.stringify(index));
  }
}
reportLines.forEach((l) => console.log(l));
warnings.forEach((a) => console.log('WARNING', a));
errors.forEach((a) => console.log('ERROR', a));
console.log(
  `${catalog.length} models, ${added.length} new, ${warnings.length} warnings, ${errors.length} errors`,
);
if (added.length)
  console.log(
    'Check nome, apoio, medidas_cm and giro for new entries in assets/models/catalog.json and run again.',
  );
process.exitCode = errors.length ? 1 : 0;
