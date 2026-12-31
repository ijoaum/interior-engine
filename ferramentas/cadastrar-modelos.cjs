// Cadastra em site/modelos/catalogo.json os .glb novos de site/modelos/ e confere todos.
// Uso: npm run assets   (instruções em ADICIONAR-ASSETS.md). Não precisa de internet nem de dependências.
const fs = require('fs'), path = require('path'), RAIZ = path.join(__dirname, '../site'), DIR = path.join(RAIZ, 'modelos'), CAT = path.join(DIR, 'catalogo.json');
const AMBIENTES = [...fs.readFileSync(RAIZ + '/moveis.js', 'utf8').match(/AMBIENTES = \[(.*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]), APOIOS = ['piso', 'superficie', 'parede', 'teto'];
const MOVEIS = new Map([...fs.readFileSync(RAIZ + '/moveis.js', 'utf8').matchAll(/novo\('([\w-]+)', '[^']*', \w+, '\w+', \[([\d., ]+)\]/g)].map(m => [m[1], m[2].split(',').map(Number)]));
const simples = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const erros = [], avisos = [], erro = (a, t) => erros.push(`${a}: ${t}`), aviso = (a, t) => avisos.push(`${a}: ${t}`);

const mul = (a, b) => { const r = Array(16).fill(0); for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) r[c * 4 + l] += a[k * 4 + l] * b[c * 4 + k]; return r; };
const ponto = (m, [x, y, z]) => [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]), ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function matriz(n) {
  if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], [t, u, v] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t, u, v, 1];
}
// Lê o arquivo e devolve o tamanho [largura, profundidade, altura] na unidade dele, já virado, e o total de triângulos
function mede(arq, giro = 0, tomba = 0) {
  const b = fs.readFileSync(arq); if (b.length < 20 || b.readUInt32LE(0) !== 0x46546C67) throw Error(b.toString('utf8', 0, 40).startsWith('version https://git-lfs') ? 'é um ponteiro do Git LFS, e não o modelo' : 'não é um arquivo GLB');
  if (b.readUInt32LE(4) !== 2) throw Error('é glTF 1.0. Converta para glTF 2.0'); const nj = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + nj)), bin = b.subarray(28 + nj);
  const ext = JSON.stringify([j.extensionsUsed || [], j.extensionsRequired || []]); for (const [e, n] of [['KHR_draco', 'Draco'], ['meshopt', 'Meshopt'], ['KHR_texture_basisu', 'KTX2']]) if (ext.includes(e)) throw Error(`usa compressão ${n}. Exporte de novo sem compressão`);
  for (const x of [...j.images || [], ...(j.buffers || [])]) if (x.uri && !x.uri.startsWith('data:')) throw Error(`depende do arquivo externo "${x.uri}". Exporte com tudo dentro do .glb`);
  const TIPOS = { 5120: ['readInt8', 1, 127], 5121: ['readUInt8', 1, 255], 5122: ['readInt16LE', 2, 32767], 5123: ['readUInt16LE', 2, 65535], 5125: ['readUInt32LE', 4, 1], 5126: ['readFloatLE', 4, 1] }, N = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };
  const le = i => { const a = j.accessors[i], n = N[a.type], [f, t, d] = TIPOS[a.componentType], v = j.bufferViews[a.bufferView], r = []; if (!v || j.buffers[v.buffer].uri) throw Error('guarda a malha de um jeito que não sei medir. Exporte de novo como GLB'); const s = v.byteStride || n * t, o = (v.byteOffset || 0) + (a.byteOffset || 0); for (let k = 0; k < a.count; k++) { const p = []; for (let c = 0; c < n; c++) { const q = bin[f](o + k * s + c * t); p.push(a.normalized ? q / d : q); } r.push(p); } return r; };
  const mundo = [], anda = (i, m) => { mundo[i] = mul(m, matriz(j.nodes[i])); (j.nodes[i].children || []).forEach(c => anda(c, mundo[i])); }; const cena = j.scenes?.[j.scene || 0]; (cena?.nodes || []).forEach(i => anda(i, ID));
  const rad = v => v * Math.PI / 180, cx = Math.cos(rad(-tomba)), sx = Math.sin(rad(-tomba)), cy = Math.cos(rad(giro)), sy = Math.sin(rad(giro)), R = mul([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1]);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let tri = 0;
  mundo.forEach((M, i) => {
    const n = j.nodes[i]; if (n.mesh === undefined) return; const sk = n.skin !== undefined && j.skins[n.skin], jm = sk && (ib => sk.joints.map((k, q) => mul(mundo[k] || ID, ib ? ib[q] : ID)))(sk.inverseBindMatrices !== undefined && le(sk.inverseBindMatrices));
    for (const p of j.meshes[n.mesh].primitives) {
      if ((p.mode ?? 4) < 4 || p.attributes.POSITION === undefined) continue; const P = le(p.attributes.POSITION), J = sk && p.attributes.JOINTS_0 !== undefined && le(p.attributes.JOINTS_0), W = J && le(p.attributes.WEIGHTS_0), c = p.indices !== undefined ? j.accessors[p.indices].count : P.length; tri += (p.mode ?? 4) === 4 ? c / 3 : c - 2;
      P.forEach((v, k) => { let q = J ? [0, 0, 0] : ponto(M, v); if (J) J[k].forEach((o, u) => { const w = W[k][u]; if (w) ponto(jm[o], v).forEach((z, e) => { q[e] += z * w; }); }); q = ponto(R, q); for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], q[e]); hi[e] = Math.max(hi[e], q[e]); } });
    }
  });
  if (!tri) throw Error('não tem nenhuma malha'); return { tam: [hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]].map(v => Math.max(v, 1e-6)), tri: Math.round(tri), mb: b.length / 1048576 };
}
const arr = v => Math.max(1, Math.round(v * 10) / 10);
function completa(med, tam) {                 // preenche as medidas que faltam sem deformar
  const i = med.findIndex(v => v > 0); if (i >= 0) return med.map((v, k) => v > 0 ? v : arr(tam[k] * med[i] / tam[i]));
  const M = Math.max(...tam), k = M > 1000 ? .1 : M > 8 ? 1 : M < .02 ? 1e4 : 100; return tam.map(v => arr(v * k));   // metros; ou mm, cm e escala quebrada
}

let cat; try { cat = JSON.parse(fs.readFileSync(CAT, 'utf8')); if (!Array.isArray(cat)) throw Error('precisa ser uma lista'); } catch (x) { console.error('catalogo.json inválido:', x.message); process.exit(1); }
const arqs = fs.readdirSync(DIR, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => fs.statSync(path.join(DIR, f)).isFile() && !/(^|\/)(\.|catalogo\.json$)/.test(f)).sort();
for (const f of arqs) if (!/\.glb$/.test(f)) erro(f, 'só arquivos .glb (extensão em minúsculas) ficam nesta pasta');
const novos = []; for (const f of arqs.filter(f => /\.glb$/.test(f) && !cat.some(e => e.arquivo === f))) {
  const base = path.basename(f, '.glb'), pasta = f.includes('/') ? f.split('/')[0] : '', amb = AMBIENTES.find(a => simples(a) === simples(pasta)); let id = simples(base); if (cat.some(e => e.id === id)) id = simples(f.replace(/\.glb$/, ''));
  if (!amb) { erro(f, `coloque numa pasta com o nome do ambiente: ${AMBIENTES.map(simples).join(', ')}`); continue; }
  const nome = base.replace(/[-_]+/g, ' ').trim(); const e = { id, arquivo: f, nome: nome[0].toUpperCase() + nome.slice(1), ambiente: amb, apoio: 'piso', medidas_cm: null, giro: 0 }; cat.push(e); novos.push(e);
}
const ids = new Set(), subs = new Set(), linhas = [], CAMPOS = ['id', 'arquivo', 'nome', 'ambiente', 'apoio', 'medidas_cm', 'giro', 'tomba', 'apoia_objetos', 'altura_do_chao_cm', 'substitui', 'fonte', 'licenca'];
for (const e of cat) {
  const q = e.arquivo || e.id || '(sem nome)'; if (typeof e.arquivo !== 'string' || !arqs.includes(e.arquivo)) { erro(q, 'está no catálogo, mas o arquivo não existe'); continue; }
  for (const k of Object.keys(e)) if (!CAMPOS.includes(k)) erro(q, `campo desconhecido "${k}"`);
  if (!/^[a-z0-9-]{1,40}$/.test(e.id)) erro(q, 'id precisa ter até 40 letras minúsculas, números e hífens'); if (ids.has(e.id)) erro(q, `id repetido "${e.id}"`); ids.add(e.id);
  if (!e.nome) erro(q, 'falta o nome'); if (!AMBIENTES.includes(e.ambiente)) erro(q, `ambiente precisa ser um destes: ${AMBIENTES.join(', ')}`); if (!APOIOS.includes(e.apoio)) erro(q, `apoio precisa ser um destes: ${APOIOS.join(', ')}`);
  for (const k of ['giro', 'tomba']) if (e[k] !== undefined && ![0, 90, 180, 270].includes(e[k])) erro(q, `${k} precisa ser 0, 90, 180 ou 270`);
  if (e.substitui !== undefined) { if (!MOVEIS.has(e.substitui)) erro(q, `substitui "${e.substitui}", que não existe em site/moveis.js`); if (subs.has(e.substitui)) erro(q, `outro modelo já substitui "${e.substitui}"`); subs.add(e.substitui); }
  let m; try { m = mede(path.join(DIR, e.arquivo), e.giro, e.tomba); } catch (x) { erro(q, x.message); continue; }
  const alvo = MOVEIS.get(e.substitui); if (alvo) { const k = alvo.map((v, i) => v / m.tam[i]); if (Math.max(...k) / Math.min(...k) > 1.3) aviso(q, `vai ser esticado para ocupar ${alvo.join(' x ')} cm, as medidas de "${e.substitui}", e a proporção é bem diferente`); }
  const med = Array.isArray(e.medidas_cm) && e.medidas_cm.length === 3 ? e.medidas_cm : [null, null, null]; e.medidas_cm = completa(med, m.tam); const [L, P, A] = e.medidas_cm;
  if (L > 1500 || P > 1500 || A > 600) erro(q, `medidas grandes demais: ${L} x ${P} x ${A} cm`); else if (A > 260) aviso(q, `tem ${A} cm de altura e não cabe na maioria dos cômodos`);
  if (Math.max(L, P, A) < 4) aviso(q, 'tem menos de 4 cm. Confira a escala');
  const r = e.medidas_cm.map((v, i) => v / m.tam[i]).filter((_, i) => e.medidas_cm[i] > 3); if (r.length > 1 && Math.max(...r) / Math.min(...r) > 1.1) aviso(q, 'as medidas deformam o modelo em mais de 10%. Deixe só uma preenchida e as outras null');
  if (m.tri > 50000) aviso(q, `tem ${m.tri.toLocaleString('pt-BR')} triângulos. O ideal é até 20 mil`); if (m.mb > 25) erro(q, `tem ${m.mb.toFixed(0)} MB. O máximo é 25 MB`); else if (m.mb > 5) aviso(q, `tem ${m.mb.toFixed(1)} MB. O ideal é até 5 MB`);
  linhas.push(`${novos.includes(e) ? 'NOVO ' : '     '}${e.id}  ${L} x ${P} x ${A} cm (largura, profundidade, altura)  ${m.tri} triângulos  ${e.ambiente}, ${e.apoio}${e.substitui ? ', no lugar de ' + e.substitui : ''}`);
}
fs.writeFileSync(CAT, cat.length ? '[\n' + cat.map(e => '  ' + JSON.stringify(e)).join(',\n') + '\n]\n' : '[]\n');
linhas.forEach(l => console.log(l)); avisos.forEach(a => console.log('AVISO', a)); erros.forEach(a => console.log('ERRO ', a));
console.log(`${cat.length} modelos, ${novos.length} novos, ${avisos.length} avisos, ${erros.length} erros`); if (novos.length) console.log('Confira nome, apoio, medidas_cm e giro dos novos em site/modelos/catalogo.json e rode de novo.'); process.exitCode = erros.length ? 1 : 0;
