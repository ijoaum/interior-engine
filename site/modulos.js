// Catálogo do kit. Medidas em centímetros. A origem de cada módulo é o centro da base e a frente aponta para +z.
// Para criar um módulo novo, acrescente uma entrada em MODULOS: ela aparece sozinha no catálogo.
import * as T from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { ESTILOS, ACABAMENTOS, LEDS } from './estilo.js';
import { moveis, AMBIENTES } from './moveis.js';
import { carregar, criarAtlas, acabamentos } from './atlas.js';

let estilo = ESTILOS.atlas, cache = {};
export const usarEstilo = id => { estilo = ESTILOS[id] || ESTILOS.atlas; cache = {}; };
export const estiloAtual = () => estilo;

function madeira(m) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = m.cor; g.fillRect(0, 0, 256, 256);
  g.fillStyle = m.veio; let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { g.globalAlpha = .08 + rnd() * .22; g.fillRect(rnd() * 256, 0, 1 + rnd() * 5, 256); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
function pedra(m) {                        // mármore com veios finos ou granito com grãos
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = m.cor; g.fillRect(0, 0, 256, 256);
  let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  if (m.grao) for (let i = 0; i < 900; i++) { g.globalAlpha = .15 + rnd() * .4; g.fillStyle = i % 3 ? m.grao : '#2e3134'; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
  else { g.strokeStyle = m.pedra; for (let i = 0; i < 9; i++) { g.globalAlpha = .18 + rnd() * .3; g.lineWidth = .6 + rnd() * 2; let x = rnd() * 256, y = -10; g.beginPath(); g.moveTo(x, y); while (y < 266) { x += (rnd() - .35) * 34; y += 12 + rnd() * 24; g.lineTo(x, y); } g.stroke(); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
// Coordenadas de textura em escala real, com o veio seguindo o lado mais comprido da peça
function veia(geo) {
  geo.computeBoundingBox(); const t = geo.boundingBox.getSize(new T.Vector3()).toArray(), eixo = t.indexOf(Math.max(...t)), p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv; if (!uv) return geo;
  const v = new T.Vector3(), w = new T.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); w.fromBufferAttribute(n, i); const a = w.toArray().map(Math.abs), f = a.indexOf(Math.max(...a)), l = f === eixo ? (eixo + 1) % 3 : eixo, o = 3 - f - l, q = v.toArray(); uv.setXY(i, q[o] / .6 + (f + 1) * .37, q[l] / .6); }
  return geo;
}
export function material(id) {
  if (cache[id]) return cache[id];
  const m = estilo.materiais[id] || estilo.materiais.grafite;
  const r = new T.MeshStandardMaterial({ color: m.veio || m.pedra || m.grao ? '#ffffff' : m.cor, roughness: m.r, metalness: m.m || 0 });
  if (m.veio) r.map = madeira(m); if (m.pedra || m.grao) r.map = pedra(m);
  if (m.op) { r.transparent = true; r.opacity = m.op; r.depthWrite = false; }
  if (m.luz) { r.emissive.set(m.luz); r.emissiveIntensity = .75; }
  if (id === 'folha') r.side = T.DoubleSide;
  r.name = m.nome; return cache[id] = r;
}
const cm = v => v / 100;
const malha = (g, geo, mat, x, y, z) => { const o = new T.Mesh(geo, material(mat)); o.position.set(cm(x), cm(y), cm(z)); o.castShadow = o.receiveShadow = !o.material.transparent; g.add(o); return o; };
// x e z no centro da peça, y na base dela
function caixa(g, w, h, d, x, y, z, mat, raio = estilo.raio) {
  const r = Math.min(raio, w / 2.1, h / 2.1, d / 2.1);
  const q = r < .25 ? new T.BoxGeometry(cm(w), cm(h), cm(d)) : new RoundedBoxGeometry(cm(w), cm(h), cm(d), 1, cm(r)), M = estilo.materiais[mat];
  return malha(g, M?.veio || M?.pedra || M?.grao ? veia(q) : q, mat, x, y + h / 2, z);
}
const cilindro = (g, r1, r2, h, x, y, z, mat, n = 16) => malha(g, new T.CylinderGeometry(cm(r1), cm(r2), cm(h), n), mat, x, y + h / 2, z);
function folha(g, comp, larg, dir, inclina) {
  const p = new T.PlaneGeometry(1, 1, 2, 5), a = p.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const t = a.getY(i) + .5, x = a.getX(i) * larg * Math.sin(Math.PI * Math.min(1, t * .92 + .08)), ang = inclina * t;
    a.setXYZ(i, cm(x), cm(comp * t * Math.cos(ang * .7)), cm(comp * t * Math.sin(ang) + Math.abs(x) * .25));
  }
  p.computeVertexNormals(); const o = malha(g, p, 'folha', 0, 0, 0); o.rotation.y = dir; return o;
}

// Módulos genéricos da primeira versão. Ficam fora do catálogo e servem para abrir cômodos salvos antes.
export const MODULOS = {
  bancada: {
    nome: 'Bancada', apoio: 'piso', superficie: true,
    medidas: { largura: 150, profundidade: 50, altura: 78 },
    limites: { largura: [50, 300], profundidade: [40, 80], altura: [60, 110] },
    materiais: { tampo: ['Tampo', 'grafite'], frente: ['Frentes', 'petroleo'] },
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L - 4, 8, P - 8, 0, 0, -2, 'grafite', 0);
      caixa(g, L, A - 12, P - 3, 0, 8, -1.5, m.frente, .4);
      caixa(g, L, 4, P, 0, A - 4, 0, m.tampo);
      const n = Math.max(1, Math.round(L / 50)), w = L / n, h = A - 14;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + .5), k = i % 2 ? 1 : 3;
        for (let j = 0; j < k; j++) {
          const y = 9 + h * j / k;
          caixa(g, w - 1.2, h / k - 1.2, 2, x, y, P / 2 - 2, m.frente, .7);
          caixa(g, Math.min(22, w * .5), 1.4, 1.6, x, y + h / k - 5.5, P / 2 - .8, 'bronze', 0);
        }
      }
    }
  },
  aereo: {
    nome: 'Aéreo', apoio: 'parede', elevacao: 150,
    medidas: { largura: 80, profundidade: 40, altura: 42 },
    limites: { largura: [40, 240], profundidade: [25, 50], altura: [25, 80] },
    materiais: { frente: ['Frentes', 'petroleo'], led: ['LED', 'ledAzul', LEDS] },
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L, A - 1, P - 2, 0, 1, -1, m.frente, .4);
      const n = Math.max(1, Math.round(L / 45)), w = L / n;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + .5);
        caixa(g, w - 1, A - 2, 2, x, 1.5, P / 2 - 1, m.frente, .7);
        caixa(g, Math.min(16, w * .4), 1.2, 1.2, x, 4, P / 2 + .1, 'bronze', 0);
      }
      caixa(g, L - 6, 1.2, 2.4, 0, 0, P / 2 - 6, m.led, 0);
      caixa(g, L - 6, 1.2, 2.4, 0, 0, -P / 2 + 4, m.led, 0);
    }
  },
  mesa: {
    nome: 'Mesa elétrica', apoio: 'piso', superficie: true,
    medidas: { largura: 140, profundidade: 70, altura: 74 },
    limites: { largura: [90, 200], profundidade: [55, 90], altura: [65, 96] },
    materiais: { tampo: ['Tampo', 'nogueira'], base: ['Estrutura', 'grafite'] },
    caixas: ({ largura: L, profundidade: P, altura: A }) => [[-L / 2, L / 2, A - 9, A, -P / 2, P / 2], [-L / 2 + 8, -L / 2 + 18, 0, A, -P / 2, P / 2], [L / 2 - 18, L / 2 - 8, 0, A, -P / 2, P / 2]],
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L, 3.5, P, 0, A - 3.5, 0, m.tampo);
      caixa(g, L - 30, 4, 6, 0, A - 7.5, -4, m.base, 0);
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 13);
        caixa(g, 8, 3, P - 6, x, 0, 0, m.base, .8);
        caixa(g, 7, 36, 9, x, 3, -4, m.base, .6);
        caixa(g, 5, A - 42, 6.5, x, 38, -4, 'bronze', .4);
        caixa(g, 6, 3, P - 14, x, A - 6.5, 0, m.base, 0);
      }
      caixa(g, 11, 2, 5, L / 2 - 28, A - 5.5, P / 2 - 3, 'fume', 0);
    }
  },
  cadeira: {
    nome: 'Cadeira', apoio: 'piso',
    medidas: { largura: 62, profundidade: 62, altura: 112 },
    materiais: { tecido: ['Tecido', 'marsala'] },
    caixas: () => [[-29, 29, 0, 54, -29, 30], [-25, 25, 48, 112, -31, -14]],
    criar(g, d, m) {
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * .4, o = caixa(g, 4.5, 3.5, 27, Math.sin(a) * 14, 6, Math.cos(a) * 14, 'grafite', .6); o.rotation.y = a;
        const r = cilindro(g, 3, 3, 4, Math.sin(a) * 26, 1, Math.cos(a) * 26, 'fume', 10); r.rotation.set(Math.PI / 2, 0, a);
      }
      cilindro(g, 2.6, 3.4, 33, 0, 9, 0, 'bronze', 12);
      caixa(g, 50, 9, 48, 0, 42, 2, m.tecido, 3.5);
      const e = caixa(g, 46, 54, 8, 0, 54, -24, m.tecido, 3.5); e.rotation.x = -.1;
      const t = caixa(g, 26, 11, 7, 0, 100, -27, m.tecido, 3); t.rotation.x = -.1;
      caixa(g, 8, 30, 4, 0, 40, -28, 'grafite', .6);
      for (const s of [-1, 1]) { caixa(g, 4, 17, 5, s * 27, 44, -2, 'grafite', .6); caixa(g, 7, 3, 27, s * 27, 60, 2, 'grafite', 1.2); }
    }
  },
  monitor: {
    nome: 'Monitor', apoio: 'superficie',
    medidas: { largura: 62, profundidade: 20, altura: 47 },
    materiais: { corpo: ['Corpo', 'grafite'] },
    criar(g, d, m) {
      caixa(g, 24, 1.5, 18, 0, 0, 0, m.corpo, .5);
      caixa(g, 5, 28, 3, 0, 1, -5, m.corpo, .5);
      caixa(g, 62, 36, 3.5, 0, 11, -1, m.corpo, 1);
      caixa(g, 59, 32.5, .5, 0, 12.8, .9, 'tela', 0);
      for (const [w, x, y] of [[24, -14, 38], [34, -9, 33], [18, -17, 28], [28, -12, 23]]) caixa(g, w, 1.6, .3, x, y, 1.2, 'telaClara', 0);
      caixa(g, 14, 18, .3, 18, 21, 1.2, 'telaClara', 0);
    }
  },
  planta: {
    nome: 'Planta', apoio: 'superficie',
    medidas: { largura: 26, profundidade: 26, altura: 42 },
    materiais: { vaso: ['Vaso', 'claro'] },
    criar(g, d, m) {
      cilindro(g, 8, 6, 13, 0, 0, 0, m.vaso, 20);
      cilindro(g, 7, 7, .6, 0, 12.6, 0, 'nogueira', 16);
      for (let i = 0; i < 15; i++) { const f = folha(g, 20 + (i * 7 % 9), 7, i * 2.4, .25 + (i % 5) * .17); f.position.y = cm(12.5); }
    }
  }
};
for (const m of Object.values(MODULOS)) for (const s of Object.values(m.materiais)) s[2] ||= ACABAMENTOS;

for (const x of Object.values(MODULOS)) x.oculto = true;
// Móveis dos vários ambientes, em moveis.js
Object.assign(MODULOS, moveis({ caixa, malha, folha, veia, RoundedBoxGeometry }));

// Móveis do Atlas: entram no catálogo a partir de atlas.json
export let CENA_ATLAS = null; export const GRUPOS = [...AMBIENTES, 'Atlas'], PARTES_ATLAS = ['Marcenaria', 'Escritório', 'Eletrônicos', 'Oficina', 'Decoração', 'Portas e janela'];
export async function carregarAtlas(aviso) {
  const d = await carregar(aviso), lista = Object.keys(d.acabamentos);
  for (const c of d.catalogo) {
    const mats = {}, nomes = {};
    for (const g of c.grupos) { const m = d.materiais[g.k]; if (m.alvo) { const n = nomes[m.alvo] = (nomes[m.alvo] || 0) + 1; mats['a' + g.k] = [n > 1 ? `${m.alvo} ${n}` : m.alvo, m.padrao, lista]; } }
    const [largura, profundidade, altura] = c.medidas;
    MODULOS['atlas-' + c.id] = { nome: c.nome, grupo: 'Atlas', parte: c.grupo, atlas: true, apoio: c.apoio, elevacao: c.apoio === 'teto' ? 0 : c.elevacao, medidas: { largura, profundidade, altura }, materiais: mats, superficies: c.superficies, superficie: c.superficies.length > 0, caixas: () => c.caixas, criar: (g, _, m) => g.add(...criarAtlas(c, m).children) };
  }
  CENA_ATLAS = d.cena.map(o => ({ ...o, modulo: 'atlas-' + o.modulo }));
}
export const corDe = (o, id) => MODULOS[o.modulo].atlas ? acabamentos()[id] : estilo.materiais[id];
// Áreas em que outros objetos podem ficar: [x0, x1, y0, y1, altura]
export const niveis = o => { const M = MODULOS[o.modulo], d = medidasDe(o); return (typeof M.superficies === 'function' ? M.superficies(d) : M.superficies) || (M.superficie ? [[-d.largura / 2, d.largura / 2, -d.profundidade / 2, d.profundidade / 2, d.altura]] : []); };

export const medidasDe = o => ({ ...MODULOS[o.modulo].medidas, ...o.medidas });
export function criarModulo(o) {
  const M = MODULOS[o.modulo], g = new T.Group(), mats = {};
  for (const [k, [, padrao]] of Object.entries(M.materiais)) mats[k] = o.materiais?.[k] || padrao;
  M.criar(g, medidasDe(o), mats); g.name = `${o.modulo}_${o.id}`; return g;
}
// Piso e quatro paredes. Cada parede guarda a direção para dentro do cômodo, usada para baixar as da frente.
export function criarComodo(c, vaos = [], e = 10) {
  const g = new T.Group(); g.name = 'comodo';
  const { largura: W, profundidade: D, altura: H } = c;
  const F = c.furo, partes = F ? [[0, W, 0, F[2]], [0, W, F[3], D], [0, F[0], F[2], F[3]], [F[1], W, F[2], F[3]]].filter(q => q[1] - q[0] > .5 && q[3] - q[2] > .5) : [[0, W, 0, D]];   // furo: vão da escada
  for (const [x0, x1, y0, y1] of partes) {
    const w = x1 - x0, d = y1 - y0, p = new T.BoxGeometry(cm(w), cm(8), cm(d)), uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 90, uv.getY(i) * d / 90);
    malha(g, p, c.piso, x0 + w / 2, -4, y0 + d / 2).name = 'piso'; if (c.laje) malha(g, new T.BoxGeometry(cm(w + (F ? 0 : 2 * e)), cm(12), cm(d + (F ? 0 : 2 * e))), 'claro', x0 + w / 2, -14, y0 + d / 2).name = 'laje';
  }
  const tabuas = Math.floor(W / 18);
  if (!F && estilo.materiais[c.piso]?.veio) for (let i = 1; i <= tabuas; i++) { const j = malha(g, new T.BoxGeometry(.004, .001, cm(D)), 'nogueira', i * 18, .03, D / 2); j.castShadow = false; j.name = 'junta'; }
  // vão: [parede, início, fim, base, topo], com início e fim medidos ao longo de x ou de y
  for (const [nome, giro, x, z, nx, nz] of [['fundo', 0, 0, -e, 0, 1], ['frente', 180, 0, D, 0, -1], ['esquerda', 90, -e, 0, 1, 0], ['direita', 270, W, 0, -1, 0]]) {
    const o = new T.Group(), comp = nx ? D : W, ini = nx && e > 5 ? 0 : -e, fim = nx ? (e > 5 ? D : D + e) : W + e, s = new T.Shape(); o.name = 'parede_' + nome;
    const ret = (p, a, b, c, d) => { p.moveTo(cm(a), cm(c)); p.lineTo(cm(b), cm(c)); p.lineTo(cm(b), cm(d)); p.lineTo(cm(a), cm(d)); p.closePath(); return p; };
    const m = new T.Shape(), MEIA = 70;
    ret(s, ini, fim, -8, H); for (const [g2, a, b, c0, c1] of vaos) if (g2 === giro) s.holes.push(ret(new T.Path(), Math.max(a, ini + 1), Math.min(b, fim - 1), Math.max(c0, 0), Math.min(c1, H - 1)));
    // parede cortada: um perfil com degraus nas portas
    const portas = vaos.filter(v => v[0] === giro && v[3] < MEIA).map(v => [Math.max(v[1], ini + 1), Math.min(v[2], fim - 1)]).sort((a, b) => a[0] - b[0]); m.moveTo(cm(ini), cm(-8)); m.lineTo(cm(fim), cm(-8)); m.lineTo(cm(fim), cm(MEIA));
    for (const [a, b] of [...portas].reverse()) { m.lineTo(cm(b), cm(MEIA)); m.lineTo(cm(b), 0); m.lineTo(cm(a), 0); m.lineTo(cm(a), cm(MEIA)); } m.lineTo(cm(ini), cm(MEIA)); m.closePath();
    const faz = (geo, n) => { const q = new T.Mesh(geo, material(c.parede)); q.name = n; q.receiveShadow = true; if (nx) { q.rotation.y = -Math.PI / 2; q.position.set(cm(x + e), 0, 0); } else q.position.set(0, 0, cm(z)); o.add(q); };
    const b0 = new T.Shape(); ret(b0, ini, fim, -8, 8);
    faz(new T.ExtrudeGeometry(s, { depth: cm(e), bevelEnabled: false }), 'cheia'); faz(new T.ExtrudeGeometry(b0, { depth: cm(e), bevelEnabled: false }), 'baixa'); faz(new T.ExtrudeGeometry(m, { depth: cm(e), bevelEnabled: false }), 'meia');
    o.userData = { nx, nz, giro, comp: fim - ini, pe: nx ? [cm(x + e / 2), -.035, cm((ini + fim) / 2)] : [cm((ini + fim) / 2), -.035, cm(z + e / 2)] }; g.add(o); alturaParede(o, 0);
  }
  return g;
}
// 0 cheia, 1 baixa, 2 cortada
export function alturaParede(o, qual) { o.children.forEach((q, i) => { q.visible = i === qual; }); }
// Junta as peças de mesmo material, para a casa inteira ser desenhada com poucas chamadas
export function compacta(g, fixa) { const p = compactaAos(g, fixa); for (;;) { const r = p.next(); if (r.done) return r.value; } }
// O mesmo, com pausas: quem chama pode continuar no quadro seguinte, sem parar a tela
export function* compactaAos(g, fixa) {
  g.updateMatrixWorld(true); const por = new Map(), inv = g.matrixWorld.clone().invert(); g.traverse(o => { if (o.isMesh) { const k = [o.material.uuid, o.castShadow, o.receiveShadow, Object.keys(o.geometry.attributes).includes('color')].join(); por.has(k) || por.set(k, []); por.get(k).push(o); } });
  const r = new T.Group(); r.name = g.name; Object.assign(r.userData, g.userData);
  for (const l of por.values()) {
    if (Array.isArray(l[0].material) || l.some(o => o.isInstancedMesh)) return g;
    let nv = 0, ni = 0; for (const o of l) { const a = o.geometry; nv += a.attributes.position.count; ni += a.index ? a.index.count : a.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), K = l[0].geometry.attributes.color ? new Float32Array(nv * 3) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0, solto = 0; const p = new T.Vector3(), nm = new T.Matrix3(), mt = new T.Matrix4();
    for (const o of l) {
      const a = o.geometry, A = a.attributes; mt.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(mt); const vira = mt.determinant() < 0; if (!A.normal) a.computeVertexNormals();
      for (let j = 0; j < A.position.count; j++) { p.fromBufferAttribute(A.position, j).applyMatrix4(mt).toArray(P, (v + j) * 3); p.fromBufferAttribute(a.attributes.normal, j).applyMatrix3(nm).normalize().toArray(N, (v + j) * 3); if (A.uv) { U[(v + j) * 2] = A.uv.getX(j); U[(v + j) * 2 + 1] = A.uv.getY(j); } if (K) { K[(v + j) * 3] = A.color.getX(j); K[(v + j) * 3 + 1] = A.color.getY(j); K[(v + j) * 3 + 2] = A.color.getZ(j); } }
      const n = a.index ? a.index.count : A.position.count; for (let j = 0; j < n; j++) { const q = vira ? j - j % 3 + 2 - j % 3 : j; I[i + j] = v + (a.index ? a.index.getX(q) : q); } i += n; if ((v += A.position.count) - solto > 1500) { solto = v; yield; }
    }
    const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(P, 3)); b.setAttribute('normal', new T.BufferAttribute(N, 3)); b.setAttribute('uv', new T.BufferAttribute(U, 2)); if (K) b.setAttribute('color', new T.BufferAttribute(K, 3)); b.setIndex(new T.BufferAttribute(I, 1));
    b.userData.fixa = !!fixa; const q = new T.Mesh(b, l[0].material); q.castShadow = l[0].castShadow; q.receiveShadow = l[0].receiveShadow; q.renderOrder = l[0].renderOrder; r.add(q);
  }
  g.traverse(o => { if (o.geometry && !o.geometry.userData.fixa) o.geometry.dispose(); }); return r;
}
