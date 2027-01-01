// O bairro em volta do quarteirão: quadras, ruas, torres, casas, muros e árvores, em duas versões, simples (de longe) e detalhada (de perto).
// O desenho vem de bairro.json: medidas em metros nos mesmos eixos do quarteirão, sem endereço, coordenadas nem nomes reais.
import * as T from 'three';
import { Peca, parede, torre, telhado, desloca, recorta, vaosDoLado, vaosPara, janela, ehRecuada, carro, arvore, palmeira, copa, sorteio, semSolidos, piscina, quadra, parquinho, VIDROS, VERDES, PISO, TERREO, ANDAR } from './quarteirao.js';
import { MODELOS, PALETAS, NOMES } from './bairro-modelos.js';

const RAD = Math.PI / 180, ASF = '#55595d', CAL = '#c6c1b5', GUIA = '#dedad0', GRAMA = '#86a76a';
const ccw = p => T.ShapeUtils.area(p.map(a => new T.Vector2(...a))) > 0 ? p : p.slice().reverse();
export const naForma = (x, y, p) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, e] = p[j]; if ((b > y) !== (e > y) && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; };
const gira = (x, y, a, p) => { const c = Math.cos(a), s = Math.sin(a); return p.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); };
const ret = (w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
const caixaDe = p => [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))];
const longeDe = (x, y, [a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d));

/* ---------- Leitura do mapa ---------- */
let D = null, TORRES = [];
export async function carrega() {
  if (D) return D; const r = await fetch('./bairro.json'); if (!r.ok) throw Error('bairro.json não abriu'); D = await r.json(); let n = 0;
  for (const q of D.quadras) {
    q.caixa = caixaDe(q.p); q.torres = q.torres.map(t => {
      const m = MODELOS[t.m], i = n++, R = sorteio('torre' + i), B = { id: 't' + i, nome: 'Edifício ' + NOMES[i % NOMES.length], modelo: m.id, p: m.p, planta: m.planta, varandas: m.varandas, entrada: m.entrada, andares: t.n, salto: Math.floor(R.n() * 5), cores: R.um(PALETAS), bordas: R.chance(.35), faixas: R.chance(.4), mundo: { x: t.x, y: t.y, a: t.a * RAD }, am: t.am, cam: t.cam };
      B.pm = gira(t.x, t.y, B.mundo.a, m.p); B.caixa = caixaDe(B.pm); return B;
    });
    q.casas.forEach((c, i) => { c.pm = c.r ? gira(c.r[0], c.r[1], c.r[4] * RAD, ret(c.r[2], c.r[3])) : ccw(c.p); c.caixa = caixaDe(c.pm); c.h = [3.3, 6.2, 9, 11.8][c.n - 1]; c.k = i; });
  }
  TORRES = D.quadras.flatMap(q => q.torres); return D;
}
export const torres = () => TORRES, dados = () => D;

/* ---------- Casas e comércio ---------- */
const MUROS = ['#e6e1d6', '#efe6d3', '#e5d9c2', '#dcd5c8', '#e9e1d2', '#d8c7a4', '#cfcac0', '#e8cfb4', '#d7dcd6', '#c9d4d8', '#e4c9b8', '#f0ece2'], TELHAS = ['#c0663f', '#b85c3a', '#c97a50', '#a9583b', '#8f6a57'], LAJES = ['#b3b1ab', '#a9aeb0', '#c2beb4', '#9ea3a3'], TOLDOS = ['#b5483f', '#3f6fa3', '#4c8a5f', '#d39a3a', '#7079b4', '#5b6f84'], PORTAS = ['#6d4b35', '#4d5a60', '#8a5a3a', '#e9e6de', '#3f5148'];
function vidroPlano(P, p, q, L, u, w, s, k, cor) { const t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [t[1] * .04, -t[0] * .04], e = (x, h) => [p[0] + t[0] * x + n[0], p[1] + t[1] * x + n[1], h]; P.quad(cor, e(u - w / 2, s), e(u + w / 2, s), e(u + w / 2, k), e(u - w / 2, k)); }
function casa(P, c, det, semente) {
  const R = sorteio(`${semente}/${c.k}`), alto = c.h / c.n, cor = R.um(MUROS), comum = c.r && !c.c && c.r[2] < 24 && c.r[3] < 24, tipo = !c.r ? 'reto' : comum ? R.um(['quatro', 'quatro', 'duasX', 'duasY', 'reto', 'reto']) : c.r[2] * c.r[3] > 500 ? R.um(['reto', 'duasX', 'duasY']) : R.um(['reto', 'reto', 'duasY']), laje = R.um(LAJES), telha = R.um(TELHAS), toldo = R.um(TOLDOS), folha = R.um(PORTAS), grande = c.r && c.r[2] * c.r[3] > 450;
  const p = c.r ? ret(c.r[2], c.r[3]) : c.pm, faz = () => {
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .3) return; const loja = c.c && c.r && k === 0 && L > 4, frente = c.r && k === 0 && L > 3.4 && !loja, q = L < 2.6 ? 0 : Math.max(1, Math.floor(L / (grande ? 5 : 3.5))), fila = (de = 0) => Array.from({ length: q }, (_, j) => janela(L * (j + .5) / q, Math.min(1.5, L / q - .8), 1.1, 1.05)).filter((_, j) => j >= de);
      const baixo = loja ? Array.from({ length: Math.max(1, Math.floor(L / 4.4)) }, (_, j, l) => ({ u: L * (j + .5) / Math.max(1, Math.floor(L / 4.4)), w: Math.min(3.6, L / Math.max(1, Math.floor(L / 4.4)) - .8), h: 2.2, peitoril: .2, persiana: false })) : frente ? fila(Math.ceil(q / 2)) : fila();
      if (det) { parede(P, R, a, b, PISO, 1, loja ? '#eceae4' : cor, baixo, { alto }); if (c.n > 1) parede(P, R, a, b, PISO + alto, c.n - 1, cor, fila(), { alto }); }
      else { P.quad(loja && c.n < 2 ? '#eceae4' : cor, [...a, PISO], [...b, PISO], [...b, PISO + c.h], [...a, PISO + c.h]); for (const v of baixo) vidroPlano(P, a, b, L, v.u, v.w, PISO + v.peitoril, PISO + v.peitoril + v.h, VIDROS[0]); for (let f = 1; f < c.n; f++) for (const v of fila()) vidroPlano(P, a, b, L, v.u, v.w, PISO + f * alto + 1.05, PISO + f * alto + 2.15, VIDROS[f % 2 ? 3 : 1]); }
      if (frente) { const m = L / 4, g = L > 6.5; vidroPlano(P, a, b, L, g ? L * .16 + .5 : m, .95, PISO + .02, PISO + 2.15, folha); if (g) { vidroPlano(P, a, b, L, L * .33 + .6, Math.min(2.7, L * .28), PISO + .02, PISO + 2.25, '#c9c8c2'); if (det) for (let i = 1; i < 5; i++) vidroPlano(P, a, b, L, L * .33 + .6, Math.min(2.7, L * .28), PISO + .45 * i, PISO + .45 * i + .04, '#9c9b95'); } }
      if (loja) { P.caixa(toldo, a[0] + .3, a[1] - 1.05, b[0] - .3, a[1], PISO + alto - .55, PISO + alto - .42, toldo); P.caixa(toldo, a[0] + .5, a[1] - .12, b[0] - .5, a[1], PISO + alto - .3, PISO + alto + .45, toldo); }
    });
    const k = PISO + c.h; if (tipo !== 'reto') { const [x0, y0, x1, y1] = caixaDe(p); return telhado(P, tipo, x0, y0, x1, y1, k, telha, !det); }
    P.prisma(cor, p, k, k + .02, laje); if (!det) return p.forEach((a, j) => { const b = p[(j + 1) % p.length]; P.quad(cor, [...a, k], [...b, k], [...b, k + .6], [...a, k + .6]); P.quad(cor, [...b, k], [...a, k], [...a, k + .6], [...b, k + .6]); });
    const d = desloca(p, -.2); p.forEach((a, j) => { const m = (j + 1) % p.length; P.quad(cor, [...a, k], [...p[m], k], [...p[m], k + .6], [...a, k + .6]); P.quad(cor, [...d[m], k], [...d[j], k], [...d[j], k + .6], [...d[m], k + .6]); P.quad('#f0ede5', [...a, k + .6], [...p[m], k + .6], [...d[m], k + .6], [...d[j], k + .6]); });
    if (c.r && c.r[2] > 5 && c.r[3] > 5) { const [w, e] = [c.r[2] / 2, c.r[3] / 2]; if (R.chance(.6)) P.cilindro('#4f7fb0', -w + 1.6, e - 1.6, .8, .7, k, k + 1.3, 12); if (R.chance(.5)) P.caixa('#e4e6e4', w - 2.2, e - 2, w - 1.1, e - 1.2, k, k + .8); if (R.chance(.25) && c.r[2] > 8) { P.caixa(cor, -1.6, e - 4.2, 1.6, e - 1, k, k + 2.5, laje); } }
  }; if (c.r) P.em(c.r[0], c.r[1], c.r[4] * RAD, faz); else faz();
}

/* ---------- Torre vista de longe ---------- */
function torreSimples(B, andares, cores) {
  const P = new Peca(), p = B.p, n = andares - 1, h0 = PISO + TERREO, topo = h0 + n * ANDAR, nucleo = recorta(p, .74); P.prisma('#b9b2a4', nucleo, PISO, h0 - .4, null); P.prisma(cores.parede, p, h0 - .45, topo + 1.05, null, true); P.prisma('#b4b1a9', p, topo + .3, topo + .32);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), rec = ehRecuada(p, i); if (L < .3) return; if (rec) vidroPlano(P, a, b, L, L / 2, L, h0, topo + 1.05, cores.fundo); P.quad(cores.detalhe, [...b, topo + .3], [...a, topo + .3], [...a, topo + 1.05], [...b, topo + 1.05]);
    const n1 = [(b[1] - a[1]) / L * .03, -(b[0] - a[0]) / L * .03], a1 = [a[0] + n1[0], a[1] + n1[1]], b1 = [b[0] + n1[0], b[1] + n1[1]]; for (const v of vaosDoLado(B, i)) for (let f = 0; f < n; f++) vidroPlano(P, a1, b1, L, v.u, v.w, h0 + f * ANDAR + v.peitoril, h0 + f * ANDAR + v.peitoril + v.h, VIDROS[(f * 7 + i * 3 + Math.round(v.u)) % 4 ? 1 : 3]);
  });
  for (const [i, centro, larg, prof] of B.varandas || []) { const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], u = L * centro, e = (x, d) => [a[0] + t[0] * x + t[1] * d, a[1] + t[1] * x - t[0] * d], q = [e(u - larg / 2, prof * .8), e(u + larg / 2, prof * .8), e(u + larg / 2, 0), e(u - larg / 2, 0)]; for (let f = 0; f < n; f++) P.prisma(cores.detalhe, q, h0 + f * ANDAR - .1, h0 + f * ANDAR + .8, '#d9d3c6', false); }
  P.caixa(cores.parede, -4.2, -3.6, 4.2, 3.6, topo, topo + 3.1, '#c6c3ba'); P.caixa(cores.fundo, -2.6, -2.2, 2.6, 2.2, topo + 3.1, topo + 5.4, '#c6c3ba'); return P.grupo('predio_' + B.id);
}

/* ---------- Chão, muros, plantas e carros de cada quadra ---------- */
function chaoGeral() {
  const P = new Peca(); P.prisma('#6f6357', ccw(D.base), -2.2, -.02, ASF); for (const q of D.fora) { const c = ccw(q); P.prisma(GUIA, c, -.02, PISO, CAL); const d = desloca(c, -1.7); if (T.ShapeUtils.area(d.map(a => new T.Vector2(...a))) > 6) P.prisma('#88a36d', d, PISO, PISO + .04); }
  for (const l of D.linhas) for (let i = 0, resto = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = u => [a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L]; let u = resto; for (; u + 1 < L; u += 4.4) P.barra('#e2b84a', k(u), k(Math.min(L, u + 2)), .16, -.01, .015); resto = Math.max(0, u - L); }
  for (const [x, y, a, m] of D.faixas) P.em(x, y, a * RAD, () => { for (let v = -m + .45; v < m - .6; v += 1.05) P.caixa('#eceae3', -1.6, v, 1.6, v + .55, -.01, .03); });
  return P.grupo('bairro_chao');
}
function quadraFixa(q, i) {
  const P = new Peca(), g = ccw(q.p); P.prisma(GUIA, g, 0, PISO, GUIA); P.prisma(CAL, desloca(g, -.3), PISO, PISO + .01); for (const l of q.i) P.prisma(['#cfc8ba', '#d3cdc0', '#c9c3b6'][i % 3], ccw(l), PISO, PISO + .05);
  for (const l of q.lotes) P.prisma('#ddd6ca', ccw(l), PISO, PISO + .07); q.gramados.forEach((l, j) => P.prisma(j % 3 ? GRAMA : '#7f9f64', ccw(l), PISO, PISO + .1));
  semSolidos(() => {
    for (const B of q.torres) { const { x, y, a } = B.mundo; for (let j = 0; j + 1 < B.cam.length; j++) P.barra('#efe8da', B.cam[j], B.cam[j + 1], 2.6, PISO, PISO + .115); P.em(x, y, a, () => { for (const [nome, ...c] of B.am) ({ piscina, quadra, parquinho })[nome](P, nome === 'quadra' ? [...c, ...sorteio(B.id).um([['#a8434a', '#7d8a55'], ['#3f8a63', '#a8434a'], ['#3f6fa3', '#7d8a55']])] : c); }); }
    q.carros.forEach(([x, y, a], j) => carro(P, sorteio(`carro${i}/${j}`), x, y, a * RAD));
  });
  for (const [x, y, r] of D.tanques) if (naForma(x, y, q.p)) { P.cilindro('#b7c4ca', x, y, r, r, PISO, 9, 40); P.cilindro('#8fa1aa', x, y, r + .25, r + .25, 8.4, 8.8, 40); P.cilindro('#aebcc3', x, y, r - .4, 1.2, 9, 10.6, 40); }
  for (const [x, y, a] of q.postes) { const n = [Math.cos(a * RAD), Math.sin(a * RAD)], t = [-n[1], n[0]], f = [x - n[0] * 2.4, y - n[1] * 2.4]; P.cilindro('#a9a69d', x, y, .19, .12, PISO, 9.4, 6); P.barra('#7b6a58', [x - n[0] * 1.1, y - n[1] * 1.1], [x + n[0] * 1.1, y + n[1] * 1.1], .13, 8.7, 8.85); P.fio('#8d9296', [x, y, 7.4], [...f, 8.1], .09); P.barra('#d9dcdc', f, [f[0] - n[0] * .7, f[1] - n[1] * .7], .26, 8.05, 8.2); }
  return P.grupo('bairro_quadra' + i);
}
function muros(q, det) {
  const P = new Peca(); for (const [a, b, c, d, tipo] of q.muros) {
    const s = [a, b], e = [c, d]; if (tipo === 'muro') { P.barra('#cdc5b4', s, e, .22, PISO, 2.3, '#b5ad9c'); continue; } if (tipo === 'divisa') { P.barra('#e3dccd', s, e, .18, PISO, 2.1, '#cbc4b4'); continue; }
    P.barra('#e8e1d1', s, e, .24, PISO, .75); P.barra('#f3f2ee', s, e, .06, 2.1, 2.18); if (!det) { P.barra('#e9ece8/vidro', s, e, .04, .75, 2.1); continue; } const L = Math.hypot(c - a, d - b); for (let i = .1; i < L; i += .3) { const x = a + (c - a) * i / L, y = b + (d - b) * i / L; P.caixa('#f3f2ee', x - .025, y - .025, x + .025, y + .025, .75, 2.12); }
  } return P.grupo('muros');
}
const ico0 = new T.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position;
function plantas(q, i, det) {
  const P = new Peca(); semSolidos(() => [...q.arvores, ...q.rua].forEach(([x, y, t], j) => {
    const R = sorteio(`arvore${i}/${j}`); if (det) { t < 0 ? palmeira(P, R, x, y, -t) : arvore(P, R, x, y, t); if (j >= q.arvores.length) P.caixa('#7d6a55', x - .5, y - .5, x + .5, y + .5, PISO, PISO + .05); return; }
    t = Math.abs(t) * R.de(.88, 1.12); const c = R.um(VERDES), h = t * .42, r = t * .3, bola = (cor, a, b, z, e) => { for (let k = 0; k < ico0.count; k += 3) P.tri(cor, ...[0, 1, 2].map(o => [a + ico0.getX(k + o) * e, b - ico0.getZ(k + o) * e, z + ico0.getY(k + o) * e * .85])); }; P.cilindro('#7a614c', x, y, t * .035 + .05, .06, PISO, h, 4); bola(c[0], x, y, h + r * .7, r * 1.25); bola(c[1], x + r * R.de(-.5, .5), y + r * R.de(-.5, .5), h + r * 1.3, r * .95);
  }));
  // fios entre os postes vizinhos
  if (det) for (let k = 0; k + 1 < q.postes.length; k++) { const [a, b, g] = q.postes[k], [c, d] = q.postes[k + 1], L = Math.hypot(c - a, d - b); if (L > 42) continue; const n = [Math.cos(g * RAD), Math.sin(g * RAD)]; for (const [o, z, s] of [[-.9, 8.9, .5], [0, 8.9, .5], [.9, 8.9, .5], [.15, 6.4, .8]]) { const p = t => [a + (c - a) * t + n[0] * o, b + (d - b) * t + n[1] * o, z - 4 * s * t * (1 - t)]; for (let m = 0; m < 5; m++) P.fio('#33373a', p(m / 5), p((m + 1) / 5), .045); } }
  return P.grupo('plantas');
}

// Casas de uma quadra em poucas malhas. faixas diz onde está cada casa dentro delas, para poder sumir com uma só.
function juntaCasas(q, i, det) {
  const P = new Peca(), faixas = q.casas.map(c => { const antes = new Map([...P.v].map(([k, l]) => [k, l.length])); casa(P, c, det, i); return [...P.v].map(([k, l], n) => [n, antes.get(k) || 0, l.length]).filter(f => f[2] > f[1]); }), g = P.grupo('casas'); Object.assign(g.userData, { faixas, sumidas: new Set() }); return g;
}

/* ---------- O bairro na cena ---------- */
export class Bairro {
  constructor(ctx) { this.c = ctx; this.quadras = []; this.fixos = []; this.g = new T.Group(); this.g.name = 'bairro'; this.fila = []; this.base = D.base; this.caixa = caixaDe(D.base); this.centro = [(this.caixa[0] + this.caixa[2]) / 2, (this.caixa[1] + this.caixa[3]) / 2]; }
  monta() {
    const chao = chaoGeral(); this.fixos = [chao]; D.quadras.forEach((q, i) => { const f = quadraFixa(q, i), casas = juntaCasas(q, i, false); const s = { q, i, fixa: f, partes: { casas: [casas, null], muros: [muros(q, false), null], plantas: [plantas(q, i, false), null] }, perto: false }; this.quadras.push(s); this.g.add(f, ...Object.values(s.partes).map(p => p[0])); }); this.g.add(chao);
  }
  grupos() { return [...this.fixos, ...this.quadras.flatMap(s => [s.fixa, ...Object.values(s.partes).flat().filter(Boolean)])]; }
  // Deixa sumidas só estas casas, de { quadra: [números] }. Devolve se algo mudou.
  someCasas(quais) {
    let mudou = false; for (const s of this.quadras) for (const g of s.partes.casas) {
      if (!g) continue; const quer = quais.get(s.i) || [], tem = g.userData.sumidas; if (quer.length === tem.size && quer.every(k => tem.has(k))) continue; mudou = true; const tocadas = new Set();
      for (const k of new Set([...quer, ...tem])) { const some = quer.includes(k); if (some === tem.has(k)) continue; some ? tem.add(k) : tem.delete(k); for (const [n, de, ate] of g.userData.faixas[k]) { const a = g.children[n].geometry.attributes.position; g.children[n].userData.pos ||= a.array.slice(); if (some) a.array.fill(0, de, ate); else a.array.set(g.children[n].userData.pos.subarray(de, ate), de); tocadas.add(a); } } for (const a of tocadas) a.needsUpdate = true;
    } return mudou;
  }
  // Mostra só a versão certa de cada parte, a simples ou a detalhada
  acerta() { for (const s of this.quadras) for (const p of Object.values(s.partes)) { p[0].visible = !p[1]; if (p[1]) p[1].visible = true; } }
  // Grupo da torre, no lugar dela. Começa simples e ganha detalhe quando se chega perto.
  torre(B, v) {
    const g = new T.Group(), n = v.andares || B.andares; g.name = 'predio_' + B.id; this.c.poe(g, B.mundo); g.userData = { id: B.id, topo: PISO + TERREO + (n - 1) * ANDAR + 6, centro: [B.mundo.x, B.mundo.y], andares: n, cores: { ...B.cores, ...(v.cor && { parede: v.cor }) } };
    for (const m of [...torreSimples(B, n, g.userData.cores).children]) { m.userData.simples = true; g.add(m); } return g;
  }
  detalha(B, g) { const n = g.userData; for (const m of g.children) m.visible = !m.userData.simples; for (const m of [...torre(B, this.c.codigo(), n.andares, n.cores).children]) g.add(m); n.det = true; }
  simplifica(g) { for (const m of [...g.children]) if (m.userData.simples) m.visible = true; else { g.remove(m); m.geometry.dispose(); } g.userData.det = false; }
  // Decide o que fica detalhado em volta de x, y (raio em metros) e faz no máximo uma parte por quadro
  foco(x, y, raio, predios, pressa) {
    let mudou = false; const quer = []; for (const s of this.quadras) { const d = longeDe(x, y, s.q.caixa), perto = d < raio; for (const [k, p] of Object.entries(s.partes)) { if (perto && !p[1]) quer.push([d, () => { p[1] = k === 'muros' ? muros(s.q, true) : k === 'plantas' ? plantas(s.q, s.i, true) : juntaCasas(s.q, s.i, true); p[0].visible = false; this.g.add(p[1]); }]); else if (!perto && p[1] && d > raio + 45) { this.g.remove(p[1]); p[1].traverse(o => o.geometry?.dispose()); p[1] = null; p[0].visible = true; mudou = true; } } }
    for (const B of TORRES) { const g = predios.get(B.id), d = longeDe(x, y, B.caixa); if (!g) continue; if (d < raio && !g.userData.det) quer.push([d, () => this.detalha(B, g)]); else if (d > raio + 45 && g.userData.det) { this.simplifica(g); mudou = true; } }
    quer.sort((a, b) => a[0] - b[0]); const t = performance.now(); for (const [, f] of quer) { f(); mudou = true; if (!pressa && performance.now() - t > 6) break; } return mudou;
  }
  limpa() { this.g.removeFromParent(); this.g.traverse(o => o.geometry?.dispose()); }

  /* ---------- Para o jogo ---------- */
  // Obstáculos perto de x, y, nas medidas do bairro. Os das áreas comuns de cada torre vêm com o quadro dela.
  *solidos(x, y, raio) {
    const perto = (a, b, f = 0) => Math.abs(a - x) < raio + f && Math.abs(b - y) < raio + f;
    for (const [i, { q }] of this.quadras.entries()) {
      if (longeDe(x, y, q.caixa) > raio + 12) continue; for (const c of q.casas) if (longeDe(x, y, c.caixa) < raio) yield { t: 'forma', p: c.pm }; for (const B of q.torres) if (longeDe(x, y, B.caixa) < raio) yield { t: 'forma', p: B.pm, torre: B.id };
      for (const m of q.muros) if (perto(m[0], m[1], 40)) yield { t: 'barra', d: [m[0], m[1], m[2], m[3], .24], que: 'cerca' }; for (const l of [q.arvores, q.rua]) for (const a of l) if (perto(a[0], a[1])) yield { t: 'circulo', d: [a[0], a[1], .28], que: 'arvore' }; for (const a of q.postes) if (perto(a[0], a[1])) yield { t: 'circulo', d: [a[0], a[1], .2], que: 'poste' };
      for (const [j, [a, b, g]] of q.carros.entries()) if (perto(a, b)) { const s = semSolidos(() => carro(new Peca(), sorteio(`carro${i}/${j}`), a, b, g * RAD)); yield* s; }
      for (const B of q.torres) if (B.am.length && perto(B.mundo.x, B.mundo.y, 50)) { B.solidos ||= semSolidos(() => { const P = new Peca(); for (const [nome, ...c] of B.am) ({ piscina, quadra, parquinho })[nome](P, nome === 'quadra' ? [...c, '#fff', '#fff'] : c); }); for (const s of B.solidos) yield { ...s, B }; }
    }
    for (const [a, b, r] of D.tanques) if (perto(a, b, r)) yield { t: 'circulo', d: [a, b, r + .2] }; for (let i = 0; i < D.base.length; i++) { const a = D.base[i], b = D.base[(i + 1) % D.base.length]; yield { t: 'barra', d: [...a, ...b, .9], que: 'fim' }; }
  }
  // Altura do chão, sem contar o que é do quarteirão
  altura(x, y) { for (const { q } of this.quadras) if (longeDe(x, y, q.caixa) === 0 && naForma(x, y, q.p)) return q.i.some(l => naForma(x, y, l)) ? .21 : .16; return D.fora.some(q => naForma(x, y, q)) ? .16 : .02; }
  // Desenha o mapa visto de cima num canvas: k pontos por metro
  mapa(k, casaDe) {
    const [x0, y0, x1, y1] = this.caixa, c = document.createElement('canvas'); c.width = (x1 - x0) * k; c.height = (y1 - y0) * k; const g = c.getContext('2d'), f = (p, cor) => { g.fillStyle = cor; g.beginPath(); for (const [x, y] of p) g.lineTo((x - x0) * k, (y1 - y) * k); g.fill(); };
    f(D.base, '#6c7377'); for (const q of D.fora) f(q, '#9fb58c'); f(casaDe.guia, '#d9d2c4'); for (const l of casaDe.lotes) f(l, '#d9d2c4'); for (const l of casaDe.gramados) f(l, '#9cbb82'); for (const { q } of this.quadras) { f(q.p, '#d9d2c4'); for (const l of q.gramados) f(l, '#9cbb82'); for (const h of q.casas) f(h.pm, h.c ? '#b98fc0' : '#c98a63'); for (const B of q.torres) f(B.pm, '#3f6b8f'); } for (const l of casaDe.predios) f(l, '#e0a52c'); for (const [x, y, r] of D.tanques) { g.fillStyle = '#b9c5ca'; g.beginPath(); g.arc((x - x0) * k, (y1 - y) * k, r * k, 0, 7); g.fill(); } return c;
  }
}
