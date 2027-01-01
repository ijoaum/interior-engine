// Write optimized furniture GLBs from assets/models/ to site/optimized-models/.
// The public index maps the original relative path to its source fingerprint.
import { GLB_BUFFER, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MODELS_DIR = path.join(ROOT, 'assets', 'models');
const OPTIMIZED_DIR = path.join(ROOT, 'site', 'optimized-models');
const TEXTURE_DIRECTORY = 'texturas';
const MODEL_PATH = /^(?:[\w-]+\/)*[\w-]+\.glb$(?!\s)/;
const FINGERPRINT = /^[a-f0-9]{16}$(?!\s)/;
const TEXTURE_NAME = /^[a-f0-9]{16}\.(?:jpg|png)$(?!\s)/;
const checking = process.argv.includes('--check') || process.argv.includes('--confere');
const fingerprint = (bytes) => createHash('sha1').update(bytes).digest('hex').slice(0, 16);
const stat = (file) => fs.lstatSync(file, { throwIfNoEntry: false });

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const quietLogger = { debug() {}, info() {}, warn() {}, error: console.error };
const assetFiles = fs
  .readdirSync(MODELS_DIR, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.glb'))
  .map((entry) =>
    path.relative(MODELS_DIR, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
  )
  .filter((file) => file !== 'character.glb')
  .sort();
const sourcePaths = new Set(assetFiles);
const validFingerprint = (hash) => typeof hash === 'string' && FINGERPRINT.test(hash);

// Reject symlinked output directories and files before reading, replacing or cleaning them.
function outputPath(file, createParents = false) {
  const parts = file.split('/');
  const name = parts.pop();
  let directory = path.join(OPTIMIZED_DIR, '..');
  for (const part of [path.basename(OPTIMIZED_DIR), ...parts]) {
    directory = path.join(directory, part);
    const entry = stat(directory);
    if (entry && !entry.isDirectory()) throw new Error('Unsafe output directory: ' + directory);
    if (!entry && createParents) fs.mkdirSync(directory);
  }
  const output = path.join(directory, name);
  const entry = stat(output);
  if (entry && !entry.isFile()) throw new Error('Unsafe output file: ' + output);
  return output;
}

function writeOutput(file, bytes) {
  const output = outputPath(file, true);
  const temporary = output + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, bytes, { flag: 'wx' });
    fs.renameSync(temporary, output);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function readIndex() {
  const file = outputPath('index.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('Expected a path-to-fingerprint map');
    return parsed;
  } catch (error) {
    if (checking || (error.code && error.code !== 'ENOENT')) throw error;
    if (error.code !== 'ENOENT') console.log('Ignoring invalid optimization index:', error.message);
    return {};
  }
}

// Parse the container before resolving resources, so manifest entries and glTF URIs cannot
// direct NodeIO to read arbitrary files. Generated GLBs have one JSON and one BIN chunk.
function unpackGlb(bytes) {
  if (
    bytes.length < 28 ||
    bytes.toString('ascii', 0, 4) !== 'glTF' ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length ||
    bytes.toString('ascii', 16, 20) !== 'JSON'
  )
    throw new Error('Invalid optimized GLB header');
  const binHeader = 20 + bytes.readUInt32LE(12);
  if (
    binHeader + 8 > bytes.length ||
    bytes.toString('ascii', binHeader + 4, binHeader + 8) !== 'BIN\0' ||
    binHeader + 8 + bytes.readUInt32LE(binHeader) !== bytes.length
  )
    throw new Error('Invalid optimized GLB chunks');
  return {
    json: JSON.parse(bytes.toString('utf8', 20, binHeader)),
    resources: { [GLB_BUFFER]: bytes.subarray(binHeader + 8) },
  };
}

async function inspectOptimized(file, bytes, pendingTextures) {
  const document = unpackGlb(bytes);
  for (const buffer of document.json.buffers ?? []) {
    if (buffer.uri !== undefined) throw new Error('Unexpected external buffer');
  }
  const textures = new Set();
  for (const image of document.json.images ?? []) {
    const prefix = '../' + TEXTURE_DIRECTORY + '/';
    const name = image.uri?.startsWith(prefix) ? image.uri.slice(prefix.length) : '';
    if (!TEXTURE_NAME.test(name) || file.split('/').length !== 2)
      throw new Error('Unsupported optimized texture URI: ' + image.uri);
    const texture = pendingTextures
      ? pendingTextures.get(name)
      : fs.readFileSync(outputPath(TEXTURE_DIRECTORY + '/' + name));
    if (!texture || fingerprint(texture) !== name.split('.')[0])
      throw new Error('Texture fingerprint differs: ' + name);
    textures.add(name);
    document.resources[image.uri] = texture;
  }
  return { metrics: measureScene(await io.readJSON(document)), textures };
}

function materialSignature(material) {
  if (!material) return 'default';
  const textures = [
    [material.getBaseColorTexture(), material.getBaseColorTextureInfo()],
    [material.getEmissiveTexture(), material.getEmissiveTextureInfo()],
    [material.getNormalTexture(), material.getNormalTextureInfo()],
    [material.getOcclusionTexture(), material.getOcclusionTextureInfo()],
    [material.getMetallicRoughnessTexture(), material.getMetallicRoughnessTextureInfo()],
  ];
  return JSON.stringify([
    ...material.getBaseColorFactor(),
    ...material.getEmissiveFactor(),
    material.getRoughnessFactor(),
    material.getMetallicFactor(),
    material.getAlphaMode(),
    material.getAlphaCutoff(),
    material.getDoubleSided(),
    material.getNormalScale(),
    material.getOcclusionStrength(),
    material
      .listExtensions()
      .map((extension) => extension.extensionName)
      .sort(),
    textures.map(
      ([texture, info]) =>
        texture && [
          fingerprint(texture.getImage()),
          info.getTexCoord(),
          info.getMagFilter(),
          info.getMinFilter(),
          info.getWrapS(),
          info.getWrapT(),
          info
            .listExtensions()
            .map((extension) => extension.extensionName)
            .sort(),
        ],
    ),
  ]);
}

// Quantization may move vertices slightly. Compare world-space bounds and the number
// of triangles rendered with each material and vertex attribute layout.
function measureScene(doc) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const triangles = new Map();
  const root = doc.getRoot();
  if (root.listAnimations().length || root.listSkins().length)
    throw new Error('Animated or skinned model');

  for (const node of root.listNodes()) {
    const matrix = node.getWorldMatrix();
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute('POSITION');
      const count = (primitive.getIndices() ?? position)?.getCount();
      if (
        primitive.getMode() !== 4 ||
        primitive.listTargets().length ||
        !position ||
        !count ||
        count % 3
      )
        throw new Error('Unsupported primitive geometry');

      const signature = JSON.stringify([
        primitive.listSemantics().sort(),
        materialSignature(primitive.getMaterial()),
      ]);
      triangles.set(signature, (triangles.get(signature) ?? 0) + count / 3);

      const vertex = [];
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, vertex);
        for (let axis = 0; axis < 3; axis++) {
          const value =
            matrix[axis] * vertex[0] +
            matrix[4 + axis] * vertex[1] +
            matrix[8 + axis] * vertex[2] +
            matrix[12 + axis];
          lo[axis] = Math.min(lo[axis], value);
          hi[axis] = Math.max(hi[axis], value);
        }
      }
    }
  }
  if (![...lo, ...hi].every(Number.isFinite)) throw new Error('Missing or invalid bounds');
  return { lo, hi, triangles };
}

function assertEquivalent(original, optimized) {
  const size = Math.max(...original.hi.map((value, axis) => value - original.lo[axis]));
  const difference = Math.max(
    ...original.lo.map((value, axis) => Math.abs(value - optimized.lo[axis])),
    ...original.hi.map((value, axis) => Math.abs(value - optimized.hi[axis])),
  );
  if (difference > size * 5e-4) throw new Error('Bounds changed by ' + difference);
  if (
    original.triangles.size !== optimized.triangles.size ||
    [...original.triangles].some(([key, count]) => optimized.triangles.get(key) !== count)
  )
    throw new Error('Triangle counts, vertex attributes or material assignments changed');
}

async function readOriginal(bytes) {
  const document = await io.binaryToJSON(bytes);
  for (const extension of [
    ...(document.json.extensionsUsed ?? []),
    ...(document.json.extensionsRequired ?? []),
  ]) {
    if (extension !== 'KHR_materials_unlit')
      throw new Error('Unsupported source extension: ' + extension);
  }
  return io.readJSON(document);
}

function packGlb(json, bin) {
  const pad = (bytes, value) =>
    Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, value)]);
  const jsonChunk = pad(Buffer.from(JSON.stringify(json)), 32);
  const binChunk = pad(bin, 0);
  const header = Buffer.alloc(20);
  const binHeader = Buffer.alloc(8);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + jsonChunk.length + binChunk.length, 8);
  header.writeUInt32LE(jsonChunk.length, 12);
  header.write('JSON', 16);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.write('BIN\0', 4);
  return Buffer.concat([header, jsonChunk, binHeader, binChunk]);
}

async function optimize(doc) {
  doc.setLogger(quietLogger);
  await doc.transform(
    dedup(),
    weld(),
    prune({ keepAttributes: true }),
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 14,
    }),
  );
  const textures = new Map();
  for (const texture of doc.getRoot().listTextures()) {
    const image = texture.getImage();
    const mimeType = texture.getMimeType();
    if (!image || !['image/jpeg', 'image/png'].includes(mimeType))
      throw new Error('Unsupported shared texture format: ' + mimeType);
    const name = fingerprint(image) + (mimeType === 'image/jpeg' ? '.jpg' : '.png');
    textures.set(name, image);
    texture.setURI(name);
  }
  const { json, resources } = await io.writeJSON(doc);
  // Keep buffer indices intact when converting the primary buffer to a GLB chunk.
  const primary = json.buffers?.[0];
  if (!primary?.uri || json.buffers.slice(1).some((buffer) => buffer.uri))
    throw new Error('Unsupported optimized buffer layout');
  const bin = resources[primary.uri];
  delete primary.uri;
  for (const image of json.images ?? []) image.uri = '../' + TEXTURE_DIRECTORY + '/' + image.uri;
  return { bytes: packGlb(json, Buffer.from(bin)), textures };
}

const index = readIndex();
if (checking) {
  let errors = 0;
  for (const [file, hash] of Object.entries(index)) {
    try {
      if (!MODEL_PATH.test(file) || !sourcePaths.has(file) || !validFingerprint(hash))
        throw new Error('Invalid manifest entry');
      const source = fs.readFileSync(path.join(MODELS_DIR, file));
      if (fingerprint(source) !== hash) throw new Error('Source fingerprint changed');
      const optimized = await inspectOptimized(file, fs.readFileSync(outputPath(file)));
      assertEquivalent(measureScene(await readOriginal(source)), optimized.metrics);
    } catch (error) {
      errors++;
      console.error('INVALID', file, error.message);
    }
  }
  console.log(`${Object.keys(index).length} optimized models, ${errors} invalid entries`);
  process.exit(errors ? 1 : 0);
}

const newIndex = Object.create(null);
const usedTextures = new Set();
let rebuilt = 0;
let originalBytes = 0;
let optimizedBytes = 0;
for (const file of assetFiles) {
  const source = fs.readFileSync(path.join(MODELS_DIR, file));
  const hash = fingerprint(source);
  originalBytes += source.length;
  let candidate;
  let bytes;
  let textures;
  try {
    if (!MODEL_PATH.test(file)) throw new Error('Unsupported relative model path');
    const doc = await readOriginal(source);
    const original = measureScene(doc);
    if (index[file] === hash) {
      try {
        bytes = fs.readFileSync(outputPath(file));
        const cached = await inspectOptimized(file, bytes);
        assertEquivalent(original, cached.metrics);
        textures = cached.textures;
      } catch {
        bytes = undefined;
      }
    }
    if (!bytes) {
      candidate = await optimize(doc);
      const generated = await inspectOptimized(file, candidate.bytes, candidate.textures);
      assertEquivalent(original, generated.metrics);
      bytes = candidate.bytes;
      textures = generated.textures;
    }
  } catch (error) {
    console.log('Keeping original:', file, error.message);
    continue;
  }

  if (candidate) {
    for (const texture of textures) {
      const relative = TEXTURE_DIRECTORY + '/' + texture;
      const existing = outputPath(relative);
      const image = candidate.textures.get(texture);
      if (!stat(existing) || !fs.readFileSync(existing).equals(Buffer.from(image)))
        writeOutput(relative, image);
    }
    writeOutput(file, bytes);
    rebuilt++;
  }
  newIndex[file] = hash;
  optimizedBytes += bytes.length;
  for (const texture of textures) usedTextures.add(texture);
}

// Publish the manifest before removing files that it no longer references.
writeOutput('index.json', JSON.stringify(newIndex));
const outputNames = new Set(Object.keys(newIndex).map((file) => file.toLowerCase()));
for (const [file, hash] of Object.entries(index)) {
  if (MODEL_PATH.test(file) && validFingerprint(hash) && !outputNames.has(file.toLowerCase()))
    fs.rmSync(outputPath(file), { force: true });
}
const textureDir = path.dirname(outputPath(TEXTURE_DIRECTORY + '/unused'));
if (stat(textureDir)) {
  for (const entry of fs.readdirSync(textureDir, { withFileTypes: true })) {
    if (entry.isFile() && TEXTURE_NAME.test(entry.name) && !usedTextures.has(entry.name))
      fs.rmSync(outputPath(TEXTURE_DIRECTORY + '/' + entry.name));
  }
}
for (const texture of usedTextures)
  optimizedBytes += fs.statSync(outputPath(TEXTURE_DIRECTORY + '/' + texture)).size;
console.log(
  `${rebuilt} rebuilt, ${Object.keys(newIndex).length} optimized models, ${usedTextures.size} textures: ${(originalBytes / 1e6).toFixed(1)} MB became ${(optimizedBytes / 1e6).toFixed(1)} MB`,
);
