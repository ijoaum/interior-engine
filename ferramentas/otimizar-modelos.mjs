// Cria em site/modelos-leves/ uma cópia compactada de cada .glb de site/modelos/. Os originais não mudam, e o site usa a cópia quando ela existe.
//   npm run modelos:leves          (refaz só o que mudou)
//   npm run modelos:leves -- --confere      (só compara as cópias com os originais)
// Compacta a geometria (posições em 14 bits, normais em 10, mais meshopt) e guarda cada textura uma vez só, sem perda, em modelos-leves/texturas/.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../site'), DE = path.join(SITE, 'modelos'), PARA = path.join(SITE, 'modelos-leves'), LISTA = path.join(PARA, 'lista.json'), digital = b => createHash('sha1').update(b).digest('hex').slice(0, 16);
await MeshoptDecoder.ready; await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const quieto = { debug() { }, info() { }, warn() { }, error: console.error };
let lista = {}; try { lista = JSON.parse(fs.readFileSync(LISTA, 'utf8')); } catch { }
const arqs = fs.readdirSync(DE, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => f.endsWith('.glb')).sort();

// Tamanho, triângulos e materiais da cena montada: têm de ser os mesmos na cópia
function mede(doc) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let tri = 0; for (const n of doc.getRoot().listNodes()) { const M = n.getWorldMatrix(); for (const p of n.getMesh()?.listPrimitives() || []) {
    const a = p.getAttribute('POSITION'), v = []; tri += (p.getIndices() || a).getCount() / 3; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let e = 0; e < 3; e++) { const q = M[e] * v[0] + M[4 + e] * v[1] + M[8 + e] * v[2] + M[12 + e]; if (q < lo[e]) lo[e] = q; if (q > hi[e]) hi[e] = q; } } } }
  return { lo, hi, tri, mat: [...new Set(doc.getRoot().listMaterials().map(m => [...[...m.getBaseColorFactor(), ...m.getEmissiveFactor(), m.getRoughnessFactor(), m.getMetallicFactor()].map(v => v.toFixed(4)), m.getAlphaMode(), m.getDoubleSided(), !!m.getBaseColorTexture()].join()))].sort().join(';') };
}
function difere(a, b) { const t = Math.max(...a.hi.map((v, i) => v - a.lo[i])), d = Math.max(...a.lo.map((v, i) => Math.abs(v - b.lo[i])), ...a.hi.map((v, i) => Math.abs(v - b.hi[i]))); return d > t * 5e-4 ? `tamanho mudou ${d}` : a.tri !== b.tri ? `triângulos: ${a.tri} e ${b.tri}` : a.mat !== b.mat ? 'acabamentos mudaram' : ''; }
const leLeve = f => io.read(path.join(PARA, f));

if (process.argv.includes('--confere')) {
  let ruins = 0, velhos = 0; for (const f of Object.keys(lista)) { const o = path.join(DE, f); if (!fs.existsSync(o) || digital(fs.readFileSync(o)) !== lista[f]) { velhos++; continue; } const r = difere(mede(await io.read(o)), mede(await leLeve(f))); if (r) { ruins++; console.log('DIFERE', f, r); } }
  console.log(`${Object.keys(lista).length} cópias, ${ruins} diferentes, ${velhos} desatualizadas, ${arqs.length - Object.keys(lista).length} originais sem cópia`); process.exit(ruins || velhos ? 1 : 0);
}
let feitos = 0, antes = 0, depois = 0; const nova = {}, pulou = []; fs.mkdirSync(path.join(PARA, 'texturas'), { recursive: true });
for (const f of arqs) {
  const bruto = fs.readFileSync(path.join(DE, f)), h = digital(bruto), alvo = path.join(PARA, f); antes += bruto.length; if (lista[f] === h && fs.existsSync(alvo)) { nova[f] = h; depois += fs.statSync(alvo).size; continue; }
  const doc = await io.readBinary(new Uint8Array(bruto)), era = mede(doc); doc.setLogger(quieto); await doc.transform(dedup(), weld(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
  // troca cada imagem embutida por um arquivo com o nome do conteúdo
  for (const t of doc.getRoot().listTextures()) { const b = t.getImage(), n = digital(b) + (t.getMimeType() === 'image/jpeg' ? '.jpg' : '.png'), q = path.join(PARA, 'texturas', n); if (!fs.existsSync(q)) fs.writeFileSync(q, b); t.setURI(n); }
  const { json, resources } = await io.writeJSON(doc), bins = json.buffers.filter(b => b.uri); if (bins.length !== 1) { pulou.push(f); continue; }
  for (const i of json.images || []) i.uri = '../texturas/' + path.basename(i.uri); const bin = Buffer.from(resources[bins[0].uri]); delete bins[0].uri; json.buffers.sort((a, b) => !!a.uri - !!b.uri);
  const enche = (b, c) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4, c)]), J = enche(Buffer.from(JSON.stringify(json)), 32), B = enche(bin, 0), cab = Buffer.alloc(20), cb = Buffer.alloc(8); cab.write('glTF', 0); cab.writeUInt32LE(2, 4); cab.writeUInt32LE(28 + J.length + B.length, 8); cab.writeUInt32LE(J.length, 12); cab.write('JSON', 16); cb.writeUInt32LE(B.length, 0); cb.write('BIN\0', 4);
  fs.mkdirSync(path.dirname(alvo), { recursive: true }); fs.writeFileSync(alvo, Buffer.concat([cab, J, cb, B])); const r = difere(era, mede(await leLeve(f))); if (r) { fs.rmSync(alvo); pulou.push(f + ': ' + r); continue; }      // na dúvida, fica o original
  nova[f] = h; depois += fs.statSync(alvo).size; if (++feitos % 200 === 0) console.log(feitos, 'feitos');
}
for (const f of Object.keys(lista)) if (!nova[f]) fs.rmSync(path.join(PARA, f), { force: true }); fs.writeFileSync(LISTA, JSON.stringify(nova)); const tex = fs.readdirSync(path.join(PARA, 'texturas')); for (const t of tex) depois += fs.statSync(path.join(PARA, 'texturas', t)).size;
pulou.forEach(f => console.log('fica o original de', f)); console.log(`${feitos} refeitos, ${Object.keys(nova).length} cópias, ${tex.length} texturas: ${(antes / 1e6).toFixed(1)} MB viram ${(depois / 1e6).toFixed(1)} MB`);
