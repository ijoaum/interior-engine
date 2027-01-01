// Write optimized furniture GLBs from site/models/ to site/optimized-models/.
// Use --check to compare optimized copies with their originals.
// Keep textures in texturas/ to match the relative URIs in existing optimized GLBs.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOL_DIR, path.basename(TOOL_DIR) === 'assets' ? '../..' : '..');
const SITE = path.join(ROOT, 'site');
const MODELS_DIR = path.join(SITE, 'models');
const OPTIMIZED_DIR = path.join(SITE, 'optimized-models');
const INDEX_PATH = path.join(OPTIMIZED_DIR, 'index.json');
const TEXTURE_DIRECTORY = 'texturas';
const fingerprint = (b) => createHash('sha1').update(b).digest('hex').slice(0, 16);
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const quietLogger = { debug() {}, info() {}, warn() {}, error: console.error };
let index = {};
try {
  index = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
} catch {}
const assetFiles = fs
  .readdirSync(MODELS_DIR, { recursive: true })
  .map((f) => f.split(path.sep).join('/'))
  .filter((f) => f.endsWith('.glb') && f !== 'character.glb')
  .sort();

// Compare bounds, triangle counts and materials after optimization.
function measureScene(doc) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let tri = 0;
  for (const n of doc.getRoot().listNodes()) {
    const M = n.getWorldMatrix();
    for (const p of n.getMesh()?.listPrimitives() || []) {
      const a = p.getAttribute('POSITION'),
        v = [];
      tri += (p.getIndices() || a).getCount() / 3;
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, v);
        for (let e = 0; e < 3; e++) {
          const q = M[e] * v[0] + M[4 + e] * v[1] + M[8 + e] * v[2] + M[12 + e];
          if (q < lo[e]) lo[e] = q;
          if (q > hi[e]) hi[e] = q;
        }
      }
    }
  }
  return {
    lo,
    hi,
    tri,
    mat: [
      ...new Set(
        doc
          .getRoot()
          .listMaterials()
          .map((m) =>
            [
              ...[
                ...m.getBaseColorFactor(),
                ...m.getEmissiveFactor(),
                m.getRoughnessFactor(),
                m.getMetallicFactor(),
              ].map((v) => v.toFixed(4)),
              m.getAlphaMode(),
              m.getDoubleSided(),
              !!m.getBaseColorTexture(),
            ].join(),
          ),
      ),
    ]
      .sort()
      .join(';'),
  };
}
function describeDifference(a, b) {
  const t = Math.max(...a.hi.map((v, i) => v - a.lo[i])),
    d = Math.max(
      ...a.lo.map((v, i) => Math.abs(v - b.lo[i])),
      ...a.hi.map((v, i) => Math.abs(v - b.hi[i])),
    );
  return d > t * 5e-4
    ? `size changed ${d}`
    : a.tri !== b.tri
      ? `triângulos: ${a.tri} e ${b.tri}`
      : a.mat !== b.mat
        ? 'materials changed'
        : '';
}
const readOptimized = (f) => io.read(path.join(OPTIMIZED_DIR, f));

if (process.argv.includes('--check') || process.argv.includes('--confere')) {
  let mismatches = 0,
    stale = 0;
  for (const f of Object.keys(index)) {
    const o = path.join(MODELS_DIR, f);
    if (!fs.existsSync(o) || fingerprint(fs.readFileSync(o)) !== index[f]) {
      stale++;
      continue;
    }
    const r = describeDifference(
      measureScene(await io.read(o)),
      measureScene(await readOptimized(f)),
    );
    if (r) {
      mismatches++;
      console.log('DIFFERS', f, r);
    }
  }
  console.log(
    `${Object.keys(index).length} cópias, ${mismatches} diferentes, ${stale} desatualizadas, ${assetFiles.length - Object.keys(index).length} originais sem cópia`,
  );
  process.exit(mismatches || stale ? 1 : 0);
}
let rebuilt = 0,
  originalBytes = 0,
  optimizedBytes = 0;
const newIndex = {},
  skipped = [];
fs.mkdirSync(path.join(OPTIMIZED_DIR, TEXTURE_DIRECTORY), { recursive: true });
for (const f of assetFiles) {
  const sourceBytes = fs.readFileSync(path.join(MODELS_DIR, f)),
    h = fingerprint(sourceBytes),
    destination = path.join(OPTIMIZED_DIR, f);
  originalBytes += sourceBytes.length;
  if (index[f] === h && fs.existsSync(destination)) {
    newIndex[f] = h;
    optimizedBytes += fs.statSync(destination).size;
    continue;
  }
  const doc = await io.readBinary(new Uint8Array(sourceBytes)),
    originalMetrics = measureScene(doc);
  doc.setLogger(quietLogger);
  await doc.transform(
    dedup(),
    weld(),
    prune(),
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
    }),
  );
  // Store each texture once using its content fingerprint as the filename.
  for (const t of doc.getRoot().listTextures()) {
    const b = t.getImage(),
      n = fingerprint(b) + (t.getMimeType() === 'image/jpeg' ? '.jpg' : '.png'),
      q = path.join(OPTIMIZED_DIR, TEXTURE_DIRECTORY, n);
    if (!fs.existsSync(q)) fs.writeFileSync(q, b);
    t.setURI(n);
  }
  const { json, resources } = await io.writeJSON(doc),
    bins = json.buffers.filter((b) => b.uri);
  if (bins.length !== 1) {
    skipped.push(f);
    continue;
  }
  for (const i of json.images || []) i.uri = '../' + TEXTURE_DIRECTORY + '/' + path.basename(i.uri);
  const bin = Buffer.from(resources[bins[0].uri]);
  delete bins[0].uri;
  json.buffers.sort((a, b) => !!a.uri - !!b.uri);
  const padChunk = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]),
    J = padChunk(Buffer.from(JSON.stringify(json)), 32),
    B = padChunk(bin, 0),
    header = Buffer.alloc(20),
    cb = Buffer.alloc(8);
  header.write('glTF', 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + J.length + B.length, 8);
  header.writeUInt32LE(J.length, 12);
  header.write('JSON', 16);
  cb.writeUInt32LE(B.length, 0);
  cb.write('BIN\0', 4);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, Buffer.concat([header, J, cb, B]));
  const r = describeDifference(originalMetrics, measureScene(await readOptimized(f)));
  if (r) {
    fs.rmSync(destination);
    skipped.push(f + ': ' + r);
    continue;
  } // Keep the original if the optimized copy differs.
  newIndex[f] = h;
  optimizedBytes += fs.statSync(destination).size;
  if (++rebuilt % 200 === 0) console.log(rebuilt, 'feitos');
}
for (const f of Object.keys(index))
  if (!newIndex[f]) fs.rmSync(path.join(OPTIMIZED_DIR, f), { force: true });
fs.writeFileSync(INDEX_PATH, JSON.stringify(newIndex));
const textureFiles = fs.readdirSync(path.join(OPTIMIZED_DIR, TEXTURE_DIRECTORY));
for (const t of textureFiles)
  optimizedBytes += fs.statSync(path.join(OPTIMIZED_DIR, TEXTURE_DIRECTORY, t)).size;
skipped.forEach((f) => console.log('fica o original de', f));
console.log(
  `${rebuilt} refeitos, ${Object.keys(newIndex).length} cópias, ${textureFiles.length} texturas: ${(originalBytes / 1e6).toFixed(1)} MB became ${(optimizedBytes / 1e6).toFixed(1)} MB`,
);
