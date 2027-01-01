// Modo de jogo do quarteirão: o personagem anda com WASD na rua e dentro dos prédios, e o clique usa os objetos.
// Medidas em metros, nos eixos do three.js: x para a direita, z para a frente (o y do quarteirão, com sinal trocado) e y para cima.
import * as T from 'three';
import { MODULOS, criarModulo, material } from './modulos.js';
import { Personagem } from './personagem.js';
import { gestos } from './toque.js';
import { ACOES, EFEITOS, ITENS, acaoDe, som, mudo, nota, chiado } from './acoes.js';

const RAIO = .18, CEL = .05, ANDA = 2.3, CORRE = 4.8, PI = Math.PI, $ = id => document.getElementById(id), el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
const dentro = (x, y, p) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, e] = p[j]; if ((b > y) !== (e > y) && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; }, naCaixa = (x, y, [a, b, c, d], m = 0) => x > a - m && x < c + m && y > b - m && y < d + m;
class Parou extends Error { }

/* ---------- Mapa do chão: células de 5 cm, livres ou ocupadas, já com a folga do corpo ---------- */
class Mapa {
  constructor(x0, z0, x1, z1, v) { this.x0 = x0; this.z0 = z0; this.nx = Math.ceil((x1 - x0) / CEL); this.nz = Math.ceil((z1 - z0) / CEL); this.t = new Uint8Array(this.nx * this.nz); if (v) this.t.fill(1); }
  livre(x, z) { const i = Math.floor((x - this.x0) / CEL), j = Math.floor((z - this.z0) / CEL); return i >= 0 && j >= 0 && i < this.nx && j < this.nz && !this.t[i + j * this.nx]; }
  pinta(x0, z0, x1, z1, v, teste) { const a = Math.max(0, Math.ceil((x0 - this.x0) / CEL - .5)), b = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / CEL - .5)), c = Math.max(0, Math.ceil((z0 - this.z0) / CEL - .5)), d = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / CEL - .5)); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) if (!teste || teste(this.x0 + (i + .5) * CEL, this.z0 + (j + .5) * CEL)) this.t[i + j * this.nx] = v; }
  circulo(x, z, r, v = 1) { this.pinta(x - r, z - r, x + r, z + r, v, (a, b) => (a - x) ** 2 + (b - z) ** 2 < r * r); }
  barra(a, b, c, d, r, v = 1) { const l = (c - a) ** 2 + (d - b) ** 2 || 1e-9; this.pinta(Math.min(a, c) - r, Math.min(b, d) - r, Math.max(a, c) + r, Math.max(b, d) + r, v, (x, z) => { const u = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (d - b)) / l)); return (x - a - (c - a) * u) ** 2 + (z - b - (d - b) * u) ** 2 < r * r; }); }
  poligono(p, v = 1) {      // linha por linha, só entre os cruzamentos com o contorno
    const Z = p.map(q => q[1]), c = Math.max(0, Math.ceil((Math.min(...Z) - this.z0) / CEL - .5)), d = Math.min(this.nz - 1, Math.floor((Math.max(...Z) - this.z0) / CEL - .5));
    for (let j = c; j <= d; j++) { const z = this.z0 + (j + .5) * CEL, xs = []; for (let i = 0, k = p.length - 1; i < p.length; k = i++) { const [a, b] = p[i], [e, f] = p[k]; if ((b > z) !== (f > z)) xs.push((e - a) * (z - b) / (f - b) + a); } xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.max(0, Math.ceil((xs[i] - this.x0) / CEL - .5)), b = Math.min(this.nx - 1, Math.floor((xs[i + 1] - this.x0) / CEL - .5)); if (b >= a) this.t.fill(v, a + j * this.nx, b + j * this.nx + 1); } }
  }
  // Distâncias a partir de um ponto, em passos de s células, numa janela de w metros. Com destino, para assim que chega nele.
  alcance(x, z, s, w, destino) {
    const { nx, nz, t } = this, ci = Math.floor((x - this.x0) / CEL / s), cj = Math.floor((z - this.z0) / CEL / s), R = Math.ceil(w / CEL / s), i0 = Math.max(0, ci - R), j0 = Math.max(0, cj - R), W = Math.min(Math.floor((nx - 1) / s), ci + R) - i0 + 1, H = Math.min(Math.floor((nz - 1) / s), cj + R) - j0 + 1, D = new Int32Array(W * H).fill(-1), meio = s >> 1;
    const ok = (i, j) => { const a = (i + i0) * s + meio, b = (j + j0) * s + meio; return a < nx && b < nz && !t[a + b * nx]; }, r = { D, W, H, cel: (x, z) => { const i = Math.floor((x - this.x0) / CEL / s) - i0, j = Math.floor((z - this.z0) / CEL / s) - j0; return i < 0 || j < 0 || i >= W || j >= H ? -1 : i + j * W; }, ponto: k => [this.x0 + ((k % W + i0) * s + meio + .5) * CEL, this.z0 + ((Math.floor(k / W) + j0) * s + meio + .5) * CEL], passo: s };
    let ini = r.cel(x, z); if (ini < 0) return r; if (!ok(ini % W, Math.floor(ini / W))) { let m = 1e9, q = -1; for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) { const i = ini % W + a, j = Math.floor(ini / W) + b; if (i >= 0 && j >= 0 && i < W && j < H && a * a + b * b < m && ok(i, j)) { m = a * a + b * b; q = i + j * W; } } if (q < 0) return r; ini = q; }
    // livre: as células da janela com uma borda fechada em volta, para não testar os limites a cada vizinha
    const L = W + 2, livre = new Uint8Array(L * (H + 2)); for (let j = 0; j < H; j++) for (let i = 0, n = (j + j0) * s * nx + meio * nx + i0 * s + meio, q = (j + 1) * L + 1; i < W; i++, n += s, q++) livre[q] = (i + i0) * s + meio < nx && (j + j0) * s + meio < nz && !t[n] ? 1 : 0;
    const F = Array.from({ length: 16 }, () => []), fim = destino ? r.cel(...destino) : -1; F[0].push(ini); D[ini] = 0; let resta = 1;
    for (let d = 0; resta > 0; d++) {
      const f = F[d & 15], lado = F[d + 10 & 15], quina = F[d + 14 & 15], e = d + 10, v = d + 14; for (let n = 0; n < f.length; n++) {
        const k = f[n]; resta--; if (D[k] !== d) continue; if (k === fim) return r; const g = k + 2 * (k / W | 0) + L + 1, a = livre[g - 1], b = livre[g + 1], c = livre[g - L], h = livre[g + L]; let m;
        if (a && (D[m = k - 1] < 0 || D[m] > e)) { D[m] = e; lado.push(m); resta++; } if (b && (D[m = k + 1] < 0 || D[m] > e)) { D[m] = e; lado.push(m); resta++; }
        if (c && (D[m = k - W] < 0 || D[m] > e)) { D[m] = e; lado.push(m); resta++; } if (h && (D[m = k + W] < 0 || D[m] > e)) { D[m] = e; lado.push(m); resta++; }
        if (a && c && livre[g - L - 1] && (D[m = k - W - 1] < 0 || D[m] > v)) { D[m] = v; quina.push(m); resta++; } if (b && c && livre[g - L + 1] && (D[m = k - W + 1] < 0 || D[m] > v)) { D[m] = v; quina.push(m); resta++; }
        if (a && h && livre[g + L - 1] && (D[m = k + W - 1] < 0 || D[m] > v)) { D[m] = v; quina.push(m); resta++; } if (b && h && livre[g + L + 1] && (D[m = k + W + 1] < 0 || D[m] > v)) { D[m] = v; quina.push(m); resta++; }
      } f.length = 0;
    }
    return r;
  }
  reta(a, b) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / .04); for (let i = 0; i <= n; i++) if (!this.livre(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) return false; return true; }
  // Caminho do ponto de partida do alcance até a célula k
  volta(r, k, ini) { const p = [r.ponto(k)]; let d = r.D[k]; while (d > 0) { const i = k % r.W, j = (k - i) / r.W; let m = d, q = -1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= r.W || y >= r.H) continue; const e = r.D[x + y * r.W]; if (e >= 0 && e < m && d - e === (a && b ? 14 : 10)) { m = e; q = x + y * r.W; } } if (q < 0) break; k = q; d = m; p.push(r.ponto(k)); } p.push(ini); p.reverse(); const s = [p[0]]; let i = 0; while (i < p.length - 1) { let j = Math.min(p.length - 1, i + 60); while (j > i + 1 && !this.reta(p[i], p[j])) j--; s.push(p[j]); i = j; } return s.slice(1); }
}

/* ---------- Início e fim ---------- */
let c, S, J, TELA = null;        // c: funções do quarteirão; S: cena; J: a partida; TELA: a tela da versão para celular (celular.js), quando é ela que está aberta
export async function inicia(ctx) {
  c = ctx; S = c.S; TELA = c.api.celular || null; const base = c.Q.base || CASA; J = { t: 0, teclas: new Set(), rua: new Mapa(base[0], -base[3], base[2], -base[1]), entradasV: 0, casa: { terreos: new Map(), entradas: new Map() }, ru: [], memoria: new Map(), portas: [], camada: new T.Group(), efeitos: new Map(), infos: [], esperas: [], entradas: new Map(), terreos: new Map(), pos: new T.Vector3(3.4, .16, 50.4), rumo: PI, alvoCam: new T.Vector3(3.4, .9, 50.4), cortados: new Set(), zoomFora: 1, zoomDentro: 1, mapa: null, vivo: true, luzesTeto: new Set() };
  J.mapa = J.rua; J.p = new Personagem(); J.p.pisou = f => { const casa = S.dentro?.aberto && J.sala; chiado(casa ? .045 : .06, casa ? 520 : 1100, f ? .075 : .045); }; S.cena.add(J.p.g, J.camada); J.luzes = Array.from({ length: TELA ? 3 : 6 }, () => { const l = new T.PointLight('#ffd9a0', 0, 7, 1.6); S.cena.add(l); return l; });
  J.terreos = J.casa.terreos; for (const _ of pintaRua(J.rua, null, base)); J.ru = usaveis(null); bolas(null); perto(); await terreo('azul'); if (!J.mapa.livre(J.pos.x, J.pos.z)) solta();
  J.guarda = { quarto: S.quarto, zoom: S.zoom, pan: S.pan.clone(), nomes: $('qrotulos').ariaPressed }; S.zoom = 1; S.render.localClippingEnabled = true; S.jogo = { camera, quadro, fim }; tela(true); eventos(true); c.nomes(); c.luz();
  (async () => { for (const B of c.Q.predios) if (B.id !== 'azul' && J.vivo) try { await terreo(B.id); } catch (x) { console.error(x); } })();
  if (S.bairro) { mapinha(); detalha(true); } Object.assign(J, { aquece, viaja, quadroAtual: () => S.quadro, sob, usa, usaRua, pelaEscada, peloElevador, rotaAte, torreEm: (x, y) => sob(x, y) ? null : torreSob(x, y, chao(x, y)) }); window.jogo = J;      // para os testes
}
// Abre e fecha um térreo por trás da tela de abertura: a placa de vídeo prepara ali o que a primeira entrada num prédio usa
async function aquece() {
  const quadros = async n => { while (n--) { S.sujo = true; await new Promise(f => requestAnimationFrame(f)); } }; J.preso = true;
  try { if (await c.entraPredio('azul', 0)) { montaAndar(); await quadros(3); } } catch (x) { console.error(x); }
  limpaCamada(); J.andar = null; J.infos = []; c.sai(false); S.render.localClippingEnabled = true; J.luzEm = null; cortaPredios(); await quadros(2); J.preso = false;
}
function fim() {
  if (!J?.vivo || TELA) return; J.vivo = false; interrompe(); if (S.dentro) c.sai(false); S.bairro?.someCasas(new Map()); for (const id of [...J.cortados]) descorta(id); limpaCamada(); for (const g of portoes()) g.position.set(0, 0, 0); S.cena.remove(J.p.g, J.camada, ...J.luzes, ...J.bolas.map(b => b.g)); som.laco.forEach(f => f()); som.laco.clear();
  eventos(false); tela(false); if (S.noite) c.anoitece(false); S.jogo = null; S.render.localClippingEnabled = false; S.zoom = J.guarda.zoom; S.pan.copy(J.guarda.pan); if (S.quadro) { c.poeQuadro(null); S.quarto = J.guarda.quarto; } S.luzEm = null; c.luz(); c.nomes(); delete window.jogo;
}

/* ---------- Mapa da rua e dos térreos ---------- */
// O mapa cobre o quarteirão inteiro ou, no bairro, uma janela em volta do personagem. q é a torre que dá os eixos (null: eixos do quarteirão).
const CASA = [-84, -70, 86, 80], JANELA = 75, quadroDe1 = q => q?.mundo || { x: 0, y: 0, a: 0 };
// Obstáculo com os eixos do quadro q. Caixas que ficam inclinadas viram contornos.
function noEixo(s, q, dono) {
  if (dono === q) return s; const de = quadroDe1(dono), para = quadroDe1(q), f = p => c.noQuadro(c.doQuadro(p, de), para), g = de.a - para.a, d = s.d;
  if (s.t === 'forma') return { ...s, p: s.p.map(f) }; if (s.t === 'circulo') return { ...s, d: [...f(d), d[2]] }; if (s.t === 'barra') { const [x, y] = s.x === undefined ? [] : f([s.x, s.y]); return { ...s, d: [...f([d[0], d[1]]), ...f([d[2], d[3]]), d[4]], ...(x !== undefined && { x, y, ang: (s.ang || 0) + g }) }; }
  return { t: 'forma', p: [[d[0], d[1]], [d[2], d[1]], [d[2], d[3]], [d[0], d[3]]].map(f) };
}
function* pintaRua(M, q, base) {
  const r = RAIO, b = base; M.t.fill(0); if (!S.bairro) M.pinta(b[0], -b[3], b[2], -b[1], 1, (x, z) => x < b[0] + .4 || x > b[2] - .4 || -z < b[1] + .4 || -z > b[3] - .4); const X0 = M.x0 - 1, X1 = M.x0 + M.nx * CEL + 1, Z0 = M.z0 - 1, Z1 = M.z0 + M.nz * CEL + 1;
  const poe = s => { const d = s.d; if (s.t === 'forma') { const p = s.p; if (p.every(a => a[0] < X0) || p.every(a => a[0] > X1) || p.every(a => -a[1] < Z0) || p.every(a => -a[1] > Z1)) return; M.poligono(vira(c.desloca(T.ShapeUtils.area(p.map(a => new T.Vector2(...a))) > 0 ? p : p.slice().reverse(), r))); } else if (s.t === 'caixa') M.pinta(d[0] - r, -d[3] - r, d[2] + r, -d[1] + r, 1); else if (s.t === 'circulo') M.circulo(d[0], -d[1], d[2] + r); else M.barra(d[0], -d[1], d[2], -d[3], d[4] / 2 + r); }; M.lista = []; let n = 0;
  for (const s of S.solidos) { poe(noEixo(s, q, null)); if (++n % 8 === 0) yield; } for (const x of c.Q.baixos) { const [a, e, f, g] = x.c; poe(noEixo({ t: 'caixa', d: [a, e, f, g] }, q, null)); } for (const B of c.Q.predios) { poe(noEixo({ t: 'forma', p: B.p }, q, null)); yield; }
  if (S.bairro) { const [x, y] = c.doQuadro([M.x0 + M.nx * CEL / 2, -(M.z0 + M.nz * CEL / 2)], quadroDe1(q)); for (const s of S.bairro.solidos(x, y, JANELA * 1.42)) { const e = noEixo(s, q, s.B || null); poe(e); if (s.que === 'carro' || (s.que && s.B === q && q)) M.lista.push(e); if (++n % 8 === 0) yield; } }
  if (q) { const e = yield* espera1(c.prepara(q.id, 0)); if (!e) return; const A = leAndar(e, q, .28); pintaAndar(M, A, q, 0); M.terreos = new Map([[q.id, A]]); } else if (J.casa.pronta) { for (const [id, A] of J.casa.terreos) { pintaAndar(M, A, c.achaB(id), 0); yield; } }
}
function* espera1(p) { let v, foi = false; p.then(x => { v = x; foi = true; }, () => { foi = true; }); while (!foi) yield 'espera'; return v; }
// O que dá para usar na rua: carros, brinquedos e espreguiçadeiras
function usaveis(q) {
  return [...(S.solidos.map(s => noEixo(s, q, null))), ...(J.rua.lista || [])].filter(s => ['carro', 'espreguicadeira', 'escorregador', 'balanco'].includes(s.que) && s.d).map((s, i) => { const [a, b2, e, f] = s.d, v = Math.abs(a - e) < Math.abs(b2 - f), q = s.t === 'caixa' ? [a, b2, e, f] : [Math.min(a, e) - (v ? .86 : 0), Math.min(b2, f) - (v ? 0 : .86), Math.max(a, e) + (v ? .86 : 0), Math.max(b2, f) + (v ? 0 : .86)], h = { carro: s.h > .1 ? 1.65 : 1.5, espreguicadeira: .6, escorregador: s.d[0] > s.x ? 1.3 : 2.9, balanco: .9 }[s.que]; return { rua: s.que, s, id: 'rua' + i, caixas: [new T.Box3(new T.Vector3(q[0], .1, -q[3]), new T.Vector3(q[2], h, -q[1]))] }; });
}
const vira = p => p.map(([x, y]) => [x, -y]).reverse(), CENTRO = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };
// Lê o andar e acrescenta a posição na cena
function leAndar(e, B, y) { const ox = Math.min(...B.p.map(q => q[0])), oz = -Math.max(...B.p.map(q => q[1])); return { ox, oz, y, salas: e.salas.map(s => ({ ...s, r: [ox + s.x / 100, oz + s.y / 100, ox + (s.x + s.largura) / 100, oz + (s.y + s.profundidade) / 100] })), infos: c.api.lePiso(e).map(i => ({ ...i, X: ox + i.x / 100, Y: y + i.z / 100, Z: oz + i.y / 100, t: i.giro * PI / 180, L: i.d.largura / 100, P: i.d.profundidade / 100, H: i.d.altura / 100, caixas: i.caixas.map(q => new T.Box3(new T.Vector3(ox + q[0] / 100, y + q[2] / 100, oz + q[4] / 100), new T.Vector3(ox + q[1] / 100, y + q[3] / 100, oz + q[5] / 100))) })) }; }
function pintaAndar(M, A, B, k) {
  const r = RAIO, sai = [], nucleo = vira(B.baixo ? B.p : c.recorta(B.p, .74)); if (!k) { M.poligono(vira(c.desloca(B.p, r)), 0); if (!B.baixo) for (const [x, y] of c.desloca(B.p, -.45)) M.pinta(x - .28 - r, -y - .28 - r, x + .28 + r, -y + .28 + r, 1); M.poligono(vira(c.desloca(vira(nucleo), r)), 1); for (const s of A.salas) M.pinta(s.r[0] - .1 - r, s.r[1] - .1 - r, s.r[2] + .1 + r, s.r[3] + .1 + r, 1); }
  for (const s of A.salas) M.pinta(s.r[0] + r, s.r[1] + r, s.r[2] - r, s.r[3] - r, 0);
  const sacadas = k ? (B.varandas || []).map(([i, ...v]) => vira(c.arcoVaranda(B.p[i], B.p[(i + 1) % B.p.length], ...v, .9))) : []; for (const p of sacadas) M.poligono(p, 0);
  for (const i of A.infos) {
    if (!/^(porta|passagem)/.test(i.o.modulo)) continue; const [nx, nz] = CENTRO[i.giro], f = i.L / 2 - .05 - r, em = d => [i.X - nx * d, i.Z - nz * d]; let ate = .5; const [px, pz] = em(.36), sala = A.salas.some(s => px > s.r[0] && px < s.r[2] && pz > s.r[1] && pz < s.r[3]);
    if (!sala) { if (k) { const v = [.9, 1.2].some(d => sacadas.some(p => dentro(...em(d), p))); if (!v) continue; ate = .75; } else { for (ate = .3; ate < 7; ate += .1) if (!dentro(...em(ate), nucleo) && !A.salas.some(s => { const [x, z] = em(ate); return x > s.r[0] - .3 && x < s.r[2] + .3 && z > s.r[1] - .3 && z < s.r[3] + .3; })) break; ate += .3; sai.push({ p: em(ate + .4), i }); } }
    i.passa = true; const [a, b] = em(-.35), [d, e] = em(ate), lx = nz ? f : 0, lz = nx ? f : 0; M.pinta(Math.min(a, d) - lx, Math.min(b, e) - lz, Math.max(a, d) + lx, Math.max(b, e) + lz, 0);
  }
  for (const i of A.infos) if (MODULOS[i.o.modulo].apoio === 'piso' && !MODULOS[i.o.modulo].livre) if (/^(monstera|palmeira|cacto|planta)/.test(i.o.modulo)) M.pinta(i.X - .2 - r, i.Z - .2 - r, i.X + .2 + r, i.Z + .2 + r, 1); else for (const q of i.caixas) if (q.min.y < A.y + 1.5 && q.max.y > A.y + .12) { const f = /^(cadeira|banqueta|puff)/.test(MODULOS[i.o.modulo].papel?.[0] || i.o.modulo) ? .03 : r; M.pinta(q.min.x - f, q.min.z - f, q.max.x + f, q.max.z + f, 1); }      // dá para passar encostando nas cadeiras
  return sai;
}
async function terreo(id) {
  if (J.casa.terreos.has(id)) return; const B = c.achaB(id), e = await c.prepara(id, 0); if (!J.vivo || J.casa.terreos.has(id)) return; const A = leAndar(e, B, .28), sai = pintaAndar(S.quadro ? new Mapa(-999, -999, -998, -998) : J.rua, A, B, 0); J.casa.terreos.set(id, A);
  // a entrada principal é a saída mais perto da rua ou da entrada desenhada na fachada
  const [ex, ey] = B.entrada || [(B.p[0][0] + B.p[1][0]) / 2, B.p[0][1]]; const m = sai.map(s => [Math.hypot(s.p[0] - ex, s.p[1] + ey), s]).sort((a, b) => a[0] - b[0])[0]; if (m) { J.casa.entradas.set(id, { id, nome: B.nome, x: m[1].p[0], z: m[1].p[1] }); perto(); }
}
// Entradas que ganham placa: as do quarteirão e, no bairro, as das torres próximas
function perto() {
  J.entradas = new Map(); const [x, y] = c.doQuadro([J.pos.x, -J.pos.z]); for (const [id, e] of J.casa.entradas) { const [a, b] = c.noQuadro([e.x, -e.z]); if (!S.bairro || Math.hypot(a - J.pos.x, b + J.pos.z) < 130) J.entradas.set(id, { ...e, x: a, z: -b }); }
  if (S.bairro) for (const B of bairroTorres()) { const p = c.doQuadro([B.entrada[0], B.entrada[1] - 1.2], B.mundo); if (Math.hypot(p[0] - x, p[1] - y) > 85) continue; const [a, b] = c.noQuadro(p); J.entradas.set(B.id, { id: B.id, nome: B.nome, x: a, z: -b }); } J.entradasV++;
}
const bairroTorres = () => S.bairro.quadras.flatMap(s => s.q.torres);
/* ---------- Bairro: a janela do mapa e os eixos acompanham o personagem ---------- */
const noMundo = () => c.doQuadro([J.pos.x, -J.pos.z]), distF = (x, y, p) => { if (dentro(x, y, p)) return 0; let m = 1e9; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, u = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l)); m = Math.min(m, Math.hypot(x - a[0] - (b[0] - a[0]) * u, y - a[1] - (b[1] - a[1]) * u)); }); return m; };
const solto = () => !J.preso && !J.tarefa?.ocupa && !J.desliza && !S.dentro;
// Refaz o mapa com os eixos de q, aos poucos, e troca quando o personagem está solto. onde: ponto do bairro para onde ele vai.
async function zona(q, onde, pressa) {
  if (J.fazendo) return false; J.fazendo = true; try {
    let p = onde || noMundo(); const [x, y] = c.noQuadro(p, quadroDe1(q)), M = new Mapa(x - JANELA, -y - JANELA, x + JANELA, -y + JANELA); let t = performance.now(); if (!q && !J.casa.pronta) for (const B of c.Q.predios) if (Math.hypot(...p) < 260) await terreo(B.id); J.casa.pronta ||= J.casa.terreos.size === c.Q.predios.length;
    for (const v of pintaRua(M, q)) if (v === 'espera' || performance.now() - t > (pressa ? 40 : 5)) { await new Promise(f => setTimeout(f, 0)); if (!pressa) await new Promise(requestAnimationFrame); if (!J.vivo) return false; t = performance.now(); }
    if (q && !M.terreos) return false; while (J.vivo && !onde && !solto()) { if (S.dentro) return false; await new Promise(requestAnimationFrame); } if (!J.vivo) return false;
    const muda = (S.quadro?.B || null) !== (q || null); if (onde) { J.pos.x = x; J.pos.z = -y; J.pos.y = .2; } troca(q, M, !!onde); if (muda) bolas(q); return true;
  } finally { J.fazendo = false; }
}
function troca(q, M, salto) {
  const antes = quadroDe1(S.quadro?.B), depois = quadroDe1(q), g = depois.a - antes.a, f = (x, z) => { const [a, b] = c.noQuadro(c.doQuadro([x, -z], antes), depois); return [a, -b]; }; realce(null);
  if ((S.quadro?.B || null) !== (q || null)) { for (const x of J.terreos.values()) for (const i of x.infos) i.passa = undefined; if (!salto) { [J.pos.x, J.pos.z] = f(J.pos.x, J.pos.z); if (J.rota) J.rota = J.rota.map(p => f(...p)); } [J.alvoCam.x, J.alvoCam.z] = f(J.alvoCam.x, J.alvoCam.z); J.rumo -= g; J.p.g.rotation.y -= g; if (q) q.mundo.B = q; c.poeQuadro(q ? q.mundo : null); }
  J.rua = J.mapa = M; J.zonaEm = [M.x0 + JANELA, M.z0 + JANELA]; J.terreos = q ? M.terreos : J.casa.terreos; if (!q) for (const [id, A] of J.terreos) for (const i of A.infos) i.passa ??= false; J.ru = usaveis(q); J.postes = [...S.solidos.filter(s => s.que === 'poste').map(s => noEixo(s, q, null)), ...S.bairro.quadras.flatMap(({ q: k }) => k.postes.map(a => noEixo({ t: 'circulo', que: 'poste', d: [a[0], a[1], .2] }, q, null)))]; perto(); if (!J.mapa.livre(J.pos.x, J.pos.z)) solta(salto ? 14 : 4); if (salto) J.alvoCam.set(J.pos.x, .9, J.pos.z); J.luzEm = null;
}
// Escolhe os eixos: os da torre mais perto, com folga para não ficar trocando
function vigia() {
  if (J.fazendo || J.n % 10 !== 5 || S.dentro || !solto()) return; const [x, y] = noMundo(), agora = S.quadro?.B || null, noQ = distF(x, y, c.Q.guia) < 5; let m = 1e9, q = null; for (const { q: k } of S.bairro.quadras) if (naCaixa(x, y, k.caixa, 20)) for (const B of k.torres) if (naCaixa(x, y, B.caixa, 20)) { const d = distF(x, y, B.pm) - (B === agora ? 3 : 0); if (d < m) { m = d; q = B; } }
  const quer = noQ ? null : m < 16 ? q : agora, longe = !J.zonaEm ? Math.min(J.pos.x + 84, 86 - J.pos.x, J.pos.z + 80, 70 - J.pos.z) < 20 : Math.hypot(J.pos.x - J.zonaEm[0], J.pos.z - J.zonaEm[1]) > 32; if (quer !== agora || longe) zona(quer).catch(e => console.error(e)); if (J.n % 60 === 5) perto();
}
function detalha(pressa) {
  if (S.dentro) return; const [x, y] = noMundo(); if (S.bairro.foco(x, y, (TELA ? 46 : 60) / Math.min(1, J.zoomFora), S.predios, pressa)) { cortaPredios(); c.sombra(); }
  const l = J.luzEm, R = (TELA ? 60 : 78) / Math.min(1, J.zoomFora); if (!l || Math.hypot(l[0] - x, l[1] - y) > 22 || l[2] !== R) { J.luzEm = S.luzEm = [x, y, R]; c.luz(); }
}
// Vai direto para um ponto do bairro
async function viaja(x, y) {
  if (J.preso || J.viajando) return; J.viajando = true; interrompe(); $('jtela').classList.add('viaja'); try {
    while (J.fazendo) await new Promise(f => setTimeout(f, 20)); if (S.dentro) { limpaCamada(); J.andar = null; J.infos = []; c.sai(false); S.render.localClippingEnabled = true; } for (const id of [...J.cortados]) descorta(id); J.preso = true;
    const casa = dentro(x, y, c.Q.guia); let q = null, m = 25; if (!casa) for (const B of bairroTorres()) { const d = distF(x, y, B.pm); if (d < m) { m = d; q = B; } } if (q && dentro(x, y, q.pm)) [x, y] = c.doQuadro([q.entrada[0], q.entrada[1] - 2.6], q.mundo);
    J.preso = false; if (!await zona(q, [x, y], true)) diz('Não consegui ir até lá.'); cortaPredios(); detalha(true);
  } catch (e) { console.error(e); diz('Não consegui ir até lá.'); } J.viajando = false; $('jtela')?.classList.remove('viaja');
}
const K = 1.5; let planta1 = null, setaDe = null;
function mapinha() {
  const Q = c.Q; planta1 = S.bairro.mapa(K, { guia: Q.guia, lotes: Q.lotes.map(l => l.p), gramados: Q.gramados.map(([a, b, d, e]) => [[a, b], [d, b], [d, e], [a, e]]), predios: Q.predios.map(B => B.p) }); const lado = Math.round(176 * Math.min(2, devicePixelRatio)), m = el('canvas', { width: lado, height: lado }), b = el('button', { type: 'button', id: 'jmapa', title: 'Abrir o mapa do bairro', ariaLabel: 'Abrir o mapa do bairro' }, m); b.onclick = () => { b.blur(); abreMapa(); }; J.mini = m;
  const g = el('canvas'), cx = el('div', { id: 'jmapao', hidden: true }, el('div', {}, el('h2', { textContent: 'Mapa do bairro' }), el('p', { textContent: `${TELA ? 'Toque' : 'Clique'} num lugar para ir direto até lá. Azul e amarelo: prédios em que dá para entrar.` })), g, el('button', { type: 'button', textContent: 'Fechar', onclick: () => abreMapa(false) })); $('jtela').append(b, cx); J.mapao = g;
  g.onclick = e => { const r = g.getBoundingClientRect(), t = J.mapaT, u = (e.clientX - r.left) / r.width * g.width - g.width / 2, v = (e.clientY - r.top) / r.height * g.height - g.height / 2, a = -t.a, X = (u * Math.cos(a) - v * Math.sin(a)) / t.k, Y = (u * Math.sin(a) + v * Math.cos(a)) / t.k; abreMapa(false); viaja(t.cx + X, t.cy - Y); };
}
function abreMapa(v = $('jmapao').hidden) { $('jmapao').hidden = !v; if (!v) return S.canvas.focus({ preventScroll: true }); fechaPainel(); $('jajuda').hidden = true; const g = J.mapao, r = Math.min(2, devicePixelRatio), w = Math.min(820, $('qarea').clientWidth - (TELA ? 24 : 60)), h = Math.min(700, $('qarea').clientHeight - (TELA ? 260 : 170)); g.style.width = w + 'px'; g.style.height = h + 'px'; g.width = w * r; g.height = h * r; const [x0, y0, x1, y1] = S.bairro.caixa, a = giroMapa(), C = Math.abs(Math.cos(a)), N = Math.abs(Math.sin(a)), W = x1 - x0, H = y1 - y0; J.mapaT = { a, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: Math.min(g.width / (W * C + H * N), g.height / (W * N + H * C)) * 1.04 }; if (TELA) encheMapa(g, w * r, h * r, a); pintaMapa(g, J.mapaT, 8 * r); }
// No celular o mapa ocupa a largura toda, medindo o contorno de verdade em vez da caixa em volta dele
function encheMapa(g, w, h, a) { const C = Math.cos(a), N = Math.sin(a), p = S.bairro.base.map(([x, y]) => [x * C + y * N, x * N - y * C]), X = p.map(q => q[0]), Y = p.map(q => q[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), m = 14, k = Math.min((w - m) / (x1 - x0), (h - m) / (y1 - y0)), u = (x0 + x1) / 2, v = (y0 + y1) / 2; g.height = (y1 - y0) * k + m; g.style.height = g.height * parseFloat(g.style.width) / g.width + 'px'; J.mapaT = { a, k, cx: u * C + v * N, cy: u * N - v * C }; }
// O mapa gira junto com a câmera: para cima na tela é para cima no mapa
const giroMapa = () => S.az - (S.quadro?.a || 0) * -1;
function pintaMapa(m, t, s) {
  const g = m.getContext('2d'), [x0, , , y1] = S.bairro.caixa, [x, y] = noMundo(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#17363f'; g.fillRect(0, 0, m.width, m.height); g.translate(m.width / 2, m.height / 2); g.rotate(t.a); g.scale(t.k, t.k); g.drawImage(planta1, x0 - t.cx, t.cy - y1, planta1.width / K, planta1.height / K);
  g.translate(x - t.cx, t.cy - y); g.rotate(-(J.rumo + (S.quadro?.a || 0)) + PI); g.scale(1 / t.k, 1 / t.k); g.beginPath(); g.moveTo(0, -s); g.lineTo(s * .75, s * .8); g.lineTo(0, s * .4); g.lineTo(-s * .75, s * .8); g.closePath(); g.fillStyle = '#ffc94d'; g.strokeStyle = '#2b1d00'; g.lineWidth = s * .22; g.fill(); g.stroke();
}
function desenhaMapinha() { const [x, y] = noMundo(), r = J.mini.width / 176; pintaMapa(J.mini, { a: giroMapa(), cx: x, cy: y, k: .72 * r }, 8 * r); if (!$('jmapao').hidden) pintaMapa(J.mapao, J.mapaT, 8 * Math.min(2, devicePixelRatio)); }

// Para os testes e para gerar os andares: aonde se chega a pé, a partir da escada
export async function mapaDe(id, k, e) {
  const B = c.achaB(id), A = leAndar(e || await c.dadosPiso(id, k), B, 0), X = B.p.map(q => q[0]), Z = B.p.map(q => -q[1]), M = new Mapa(Math.min(...X) - 3, Math.min(...Z) - 3, Math.max(...X) + 3, Math.max(...Z) + 3, k ? 1 : 0); pintaAndar(M, A, B, k); const i = A.infos.find(i => i.o.modulo === 'escada-predio'), r = M.alcance(...local(i, 0, 2.05), 1, 60); return { M, A, r };
}
export async function confere(id, k, e) {
  const { M, A, r } = await mapaDe(id, k, e); return A.salas.map(s => { let n = 0, m = 0; for (let x = s.r[0] + .1; x < s.r[2]; x += .1) for (let z = s.r[1] + .1; z < s.r[3]; z += .1) if (M.livre(x, z)) { m++; if (r.D[r.cel(x, z)] >= 0) n++; } return { sala: s.id, nome: s.nome, parte: m ? n / m : 0 }; }).filter(s => s.parte < .6);
}
// Tira do andar os móveis soltos que fecham a passagem dentro de um cômodo
export async function desobstrui(id, k, e) {
  const fixo = /^(balcao|geladeira|fogao|cooktop|gabinete|pia|vaso|box|coluna-banho|banheira|cama|beliche|berco|escada|elevador|lava|tanque|sofa)/; let tirados = [];
  for (let n = 0; n < 12; n++) {
    const ruins = await confere(id, k, e); if (!ruins.length) break; const soma = l => l.reduce((a, s) => a + s.parte - 1, 0), agora = soma(ruins); let m = [agora + .05, null];
    for (const o of e.objetos) { const M = MODULOS[o.modulo]; if (!ruins.some(s => s.sala === o.sala) || M.apoio !== 'piso' || M.livre || fixo.test(M.papel?.[0] || o.modulo)) continue; const v = soma(await confere(id, k, { ...e, objetos: e.objetos.filter(q => q !== o && q.sobre !== o.id) })); if (v > m[0]) m = [v, o]; }
    if (!m[1]) break; tirados.push(m[1].modulo); e = { ...e, objetos: e.objetos.filter(q => q !== m[1] && q.sobre !== m[1].id) };
  } return { e, tirados, ruins: await confere(id, k, e) };
}
function solta(ate = 4) { const r = J.mapa, { x, z } = J.pos; for (let d = .05; d < ate; d += .05) for (let a = 0; a < 24; a++) { const p = [x + Math.cos(a * PI / 12) * d, z + Math.sin(a * PI / 12) * d]; if (r.livre(...p)) { J.pos.x = p[0]; J.pos.z = p[1]; return; } } }
// Altura do chão na rua
function alturaRua(x, z) {
  let y = -z; const Q = c.Q, D = S.dentro; if (S.quadro) for (const [n, ...b] of S.quadro.B?.am || []) { if (naCaixa(x, y, b)) return n === 'piscina' ? -.72 : .25; if (n === 'piscina' && naCaixa(x, y, b, 1.3)) return .27; } else for (const b of Q.piscinas) if (naCaixa(x, y, b)) return -.72; for (const [id, A] of J.terreos) if (naCaixa(x, z, [A.salas[0].r[0] - 30, A.salas[0].r[1] - 30, A.salas[0].r[2] + 30, A.salas[0].r[3] + 30]) && A.salas.some(s => naCaixa(x, z, s.r, .1))) return A.y; if (D && dentro(x, y, D.B.p)) return .26; if (S.bairro) { [x, y] = c.doQuadro([x, y]); if (!dentro(x, y, Q.guia)) return S.bairro.altura(x, y); if (S.quadro) for (const b of Q.piscinas) if (naCaixa(x, y, b)) return -.72; }
  for (const l of [Q.quadras, Q.parquinhos, Q.gramados]) for (const b of l) if (naCaixa(x, y, b)) return .25; for (const b of Q.piscinas) if (naCaixa(x, y, b, 1.3)) return .27; for (const l of Q.lotes) if (dentro(x, y, l.p)) return .2; if (dentro(x, y, Q.guia)) return .16; for (const b of Q.calcadas) if (naCaixa(x, y, b)) return .17; return .02;
}

/* ---------- Andar aberto: objetos, portas e efeitos ---------- */
function limpaCamada() { for (const f of J.efeitos.values()) f.fim(); J.efeitos.clear(); J.portas = []; for (const g of [...J.camada.children]) { J.camada.remove(g); g.traverse(o => { if (o.isMesh && !o.userData.fixa) o.geometry.dispose(); }); } realce(null); }
const chaveAndar = () => `${S.dentro.id}/${S.dentro.k}`, lembra = () => { const k = chaveAndar(); if (!J.memoria.has(k)) J.memoria.set(k, new Set()); return J.memoria.get(k); };
function montaAndar() {
  const D = S.dentro; limpaCamada(); J.sala = null; const B = D.B, y = D.k ? D.h + .02 : .28, A = D.k ? leAndar(D.aberto, B, y) : J.terreos.get(D.id) || leAndar(D.aberto, B, y); J.andar = A; J.infos = A.infos; J.y = y; for (const i of A.infos) i.acao = acaoDe(i.o);
  if (D.k) { const [a, b, e, f] = [A.ox, A.oz, Math.max(...B.p.map(q => q[0])), -Math.min(...B.p.map(q => q[1]))]; J.mapa = new Mapa(a - 2.5, b - 2.5, e + 2.5, f + 2.5, 1); pintaAndar(J.mapa, A, B, D.k); } else J.mapa = J.rua;
  poePortas(); cortaPredios(); for (const id of lembra()) { const i = J.infos.find(i => i.o.id === id); if (i) poeEfeito(i, ACOES[i.acao].liga).ligado = true; } escreveLugar();
  const id = D.id, k = D.k, n = D.n; clearTimeout(J.adianta); J.adianta = setTimeout(async () => { for (const q of [k + 1, k - 1]) if (J.vivo && q >= 0 && q < n) await c.prepara(id, q).catch(() => { }); }, 700);
}
const malhaAndar = () => S.dentro?.malhas.get(`${S.dentro.k}/jogo`), quadroDe = i => { const g = new T.Group(); g.position.set(i.X, i.Y, i.Z); g.rotation.y = i.t; J.camada.add(g); return g; };
function poePortas() {
  for (const p of J.portas) { J.camada.remove(p.g); p.g.traverse(o => { if (o.isMesh && !o.userData.fixa) o.geometry.dispose(); }); } J.portas = []; J.vistos = new Set(malhaAndar()?.userData.vistos || []); J.volta = c.volta4();
  for (const i of J.infos) {
    const m = i.o.modulo; if (!/^porta/.test(m)) continue; const alta = J.vistos.has(i.o.id), g = quadroDe(i), H = alta ? m === 'porta-vidro' ? 2.12 : 2.08 : .68, vidro = m === 'porta-vidro', w = i.L - .1, bx = (pai, a, b, d, x, y, z, mt) => { const o = new T.Mesh(new T.BoxGeometry(a, b, d), material(mt)); o.position.set(x, y, z); o.castShadow = false; o.receiveShadow = true; pai.add(o); return o; };
    if (alta) { const b = vidro ? i.o.materiais?.perfil || 'preto' : i.o.materiais?.batente || 'branco'; for (const s of [-1, 1]) bx(g, .05, i.H, .12, s * (i.L / 2 - .025), i.H / 2, -.06, b); bx(g, i.L, .05, .12, 0, i.H - .025, -.06, b); } const folhas = [];
    if (vidro) for (const s of [-1, 1]) { const f = new T.Group(), p = i.o.materiais?.perfil || 'preto'; f.position.set(s * w / 4, 0, s > 0 ? -.045 : -.085); for (const e of [-1, 1]) bx(f, .035, H, .03, e * (w / 4 - .018), H / 2, 0, p); for (const y of [.02, H - .02]) bx(f, w / 2, .04, .03, 0, y, 0, p); bx(f, w / 2 - .06, H - .08, .008, 0, H / 2, 0, 'vidro'); g.add(f); folhas.push([f, s]); }
    else { const f = new T.Group(), cor = i.o.materiais?.folha || 'nogueira'; f.position.set(-w / 2, 0, -.08); bx(f, w, H, .04, w / 2, H / 2, 0, cor); if (alta) for (const s of [-1, 1]) { bx(f, .11, .02, .03, w - .11, 1.02, s * .04, 'latao'); for (const y of [.55, 1.5]) bx(f, w - .24, .74, .01, w / 2, y, s * .022, cor); } g.add(f); folhas.push([f, 0]); }
    J.portas.push({ g, i, folhas, vidro, u: 0, w });
  }
}
function passaPortas(dt) { for (const p of J.portas) { if (!p.i.passa) continue; const dx = J.pos.x - p.i.X, dz = J.pos.z - p.i.Z, [nx, nz] = CENTRO[p.i.giro], perto = !J.sumido && Math.hypot(dx, dz) < p.w / 2 + .75; if (perto && !p.abre) { p.lado = dx * nx + dz * nz > 0 ? 1 : -1; chiado(.12, 420, .07); } p.abre = perto; const a = Math.min(1, dt * 7); p.u += ((perto ? 1 : 0) - p.u) * a; for (const [f, s] of p.folhas) if (p.vidro) f.position.x = s > 0 ? p.w / 4 : -p.w / 4 + p.u * p.w * .46; else f.rotation.y = p.u * 1.65 * p.lado; } }
function poeEfeito(i, nome) {
  const g = quadroDe(i), e = EFEITOS[nome]({ g, L: i.L, P: i.P, H: i.H, o: i.o }) || {}, som0 = ACOES[i.acao]?.liga === nome ? ACOES[i.acao].som?.() : null, x = { ...e, i, g, t: 0, fim() { J.camada.remove(g); g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); if (!o.userData.fixa) o.material.dispose(); } }); som0?.(); J.efeitos.delete(x.k); } }; x.k = Symbol(nome); J.efeitos.set(x.k, x); e.passo?.(.01, .01); return x;
}
const efeitoLigado = i => [...J.efeitos.values()].find(e => e.i === i && e.ligado);

/* ---------- Tarefas do personagem ---------- */
function interrompe() { const t = J.tarefa; if (!t) return; t.morta = true; J.tarefa = null; J.rota = null; for (const e of J.esperas.filter(e => e.t === t)) e.nao(new Parou()); J.esperas = J.esperas.filter(e => e.t !== t); t.chegou?.nao(new Parou()); limpaTarefa(t); }
function limpaTarefa(t) { for (const f of t.sai.splice(0)) f(); J.p.segura(null); J.corre = 0; J.balanco = 0; J.p.corpo.rotation.z = 0; if (t.ocupa) levanta(t); else J.p.pose = 'parado'; }
function levanta(t) { const o = t.ocupa; t.ocupa = null; J.p.deita(false); J.p.pose = 'parado'; J.p.corpo.position.set(0, 0, 0); if (o.x !== undefined) J.desliza = { de: J.pos.clone(), x: o.x, z: o.z, u: 0 }; }
const espera = (t, seg) => new Promise((ok, nao) => t.morta ? nao(new Parou()) : J.esperas.push({ t, ate: J.t + seg, ok, nao }));
function anda(t, rota) { if (!rota.length) return Promise.resolve(); return new Promise((ok, nao) => { if (t.morta) return nao(new Parou()); J.rota = rota; t.chegou = { ok, nao }; }); }
async function tarefa(fn) { interrompe(); const t = J.tarefa = { sai: [], morta: false }; try { await fn(t); if (J.tarefa === t) { J.tarefa = null; limpaTarefa(t); } } catch (x) { if (!(x instanceof Parou)) { console.error(x); if (J.tarefa === t) { J.tarefa = null; limpaTarefa(t); } } } }
// Leva o personagem até um ponto do chão
function rotaAte(x, z) { const M = J.mapa, d = Math.hypot(x - J.pos.x, z - J.pos.z), s = M === J.rua && d > 14 ? 4 : 1, r = M.alcance(J.pos.x, J.pos.z, s, s > 1 ? 400 : 17, [x, z]); let k = r.cel(x, z), m = 1e9; if (k < 0 || r.D[k] < 0) { const q = k; k = -1; if (q >= 0) for (let a = -14; a <= 14; a++) for (let b = -14; b <= 14; b++) { const i = q % r.W + a, j = Math.floor(q / r.W) + b, e = i + j * r.W; if (i >= 0 && j >= 0 && i < r.W && j < r.H && r.D[e] >= 0 && a * a + b * b < m) { m = a * a + b * b; k = e; } } } if (k < 0 && TELA) k = maisPertoDe(M, r, x, z, s); return k < 0 ? null : M.volta(r, k, [J.pos.x, J.pos.z]); }
// No celular, um toque num lugar fechado leva até onde der para chegar mais perto dele
function maisPertoDe(M, r, x, z, s) { const p = r.ponto(0), i0 = (x - p[0]) / CEL / s, j0 = (z - p[1]) / CEL / s; let m = (Math.hypot(x - J.pos.x, z - J.pos.z) - .6) / CEL / s, k = -1; if (m <= 0) return -1; m *= m; for (let j = 0, n = 0; j < r.H; j++) for (let i = 0; i < r.W; i++, n++) if (r.D[n] >= 0) { const d = (i - i0) ** 2 + (j - j0) ** 2; if (d < m) { m = d; k = n; } } return k; }
// Melhor lugar em pé ao lado de um objeto: perto, alcançável e, se der, na frente dele
function chegada(i, ate = .8) {
  const b = new T.Box3(); (i.caixas).forEach(q => b.union(q)); const M = J.mapa, r = M.alcance(J.pos.x, J.pos.z, 1, 17), fx = Math.sin(i.t ?? 0), fz = Math.cos(i.t ?? 0); let m = 1e9, k = -1;
  for (let x = b.min.x - ate; x <= b.max.x + ate; x += CEL) for (let z = b.min.z - ate; z <= b.max.z + ate; z += CEL) { const q = r.cel(x, z); if (q < 0 || r.D[q] < 0) continue; const dx = Math.max(b.min.x - x, 0, x - b.max.x), dz = Math.max(b.min.z - z, 0, z - b.max.z), d = Math.hypot(dx, dz); if (d > ate) continue; const cx = x - (b.min.x + b.max.x) / 2, cz = z - (b.min.z + b.max.z) / 2, l = Math.hypot(cx, cz) || 1, frente = i.t === undefined ? 1 : (cx * fx + cz * fz) / l, v = r.D[q] * CEL / 10 * .5 + d * 3 + (1 - frente) * 1.5 + (parede(x, z, b) ? 6 : 0); if (v < m) { m = v; k = q; } }
  return k < 0 ? null : M.volta(r, k, [J.pos.x, J.pos.z]);
}
const parede = (x, z, b) => { if (!J.andar || !S.dentro) return false; const X = Math.min(b.max.x - .02, Math.max(b.min.x + .02, x)), Z = Math.min(b.max.z - .02, Math.max(b.min.z + .02, z)), s = (x, z) => J.andar.salas.find(s => naCaixa(x, z, s.r, .02)); return s(x, z) !== s(X, Z); };
// Superfície para sentar ou deitar: a mais alta entre a e b com espaço livre em cima, no ponto local x, z
const copias = new Map(), raio = new T.Raycaster();
function assento(i, x, zs, a, b) { const g = copia(i); for (const z of zs) { raio.set(new T.Vector3(x, 4, z), new T.Vector3(0, -1, 0)); const h = raio.intersectObject(g, true).filter(q => q.face && q.face.normal.clone().transformDirection(q.object.matrixWorld).y > .35).map(q => q.point.y); for (let n = 0; n < h.length; n++) if (h[n] >= a && h[n] <= b && (n === 0 || h[n - 1] - h[n] > .55 || h[n - 1] < h[n] + .04)) return [h[n], z]; } return null; }
// Peça parada na origem, só para medir
function copia(i) { const k = JSON.stringify([i.o.modulo, i.o.medidas]); let g = copias.get(k); if (!g) { g = criarModulo({ ...i.o, id: 'x' }); g.updateMatrixWorld(true); copias.set(k, g); } return g; }
const reto = new T.Raycaster(), eixoY = new T.Vector3(0, 1, 0);
function naForma(i) { reto.ray.copy(mira.ray); reto.ray.origin.sub(new T.Vector3(i.X, i.Y, i.Z)).applyAxisAngle(eixoY, -i.t); reto.ray.direction.applyAxisAngle(eixoY, -i.t); return reto.intersectObject(copia(i), true)[0]?.distance ?? 1e9; }
const local = (i, x, z) => [i.X + x * Math.cos(i.t) + z * Math.sin(i.t), i.Z - x * Math.sin(i.t) + z * Math.cos(i.t)], paraLocal = (i, X, Z) => { const dx = X - i.X, dz = Z - i.Z; return [dx * Math.cos(i.t) - dz * Math.sin(i.t), dx * Math.sin(i.t) + dz * Math.cos(i.t)]; };
function ocupa(t, X, Z, y, rumo) { t.ocupa = { x: J.pos.x, z: J.pos.z }; J.desliza = null; J.pos.x = X; J.pos.z = Z; J.yFixo = y; J.pos.y = y; J.rumo = rumo; }
function senta(t, i, px, pz) {
  const canto = /sofa-canto/.test(i.o.modulo), m = i.L / 2 - Math.min(.3, i.L * .3), lx = px === undefined || i.L < .75 ? 0 : Math.max(-m, Math.min(m, paraLocal(i, px, pz)[0])), z0 = Math.max(i.P / 2 - .38, -i.P / 2 + .24), zs = []; for (let z = z0; z > -i.P / 2 + .1; z -= .06) zs.push(z); const q = assento(i, lx, zs, .2, i.H > 1.1 && i.L < .6 ? .95 : .85); if (!q) return false;
  const [X, Z] = local(i, lx, canto ? Math.min(q[1], -i.P / 2 + .55) : q[1]); ocupa(t, X, Z, i.Y + q[0] - .79, i.t); J.p.pose = 'sentado'; J.p.vel = 0; chiado(.12, 260, .1); return true;
}
function deita(t, i, afunda, px, pz) {
  const lado = i.L > i.P * 1.35, C = lado ? i.L : i.P, W = lado ? i.P : i.L, d = W > 1.3 ? (px === undefined ? -1 : Math.sign(paraLocal(i, px, pz)[lado ? 1 : 0]) || 1) * W / 4 : 0, [lx, lz] = lado ? [0, d] : [d, .1], q = assento(i, lx, [lz, lz + .2, lz - .2], .12, 2.1); if (!q) return false;
  const pes = Math.min(C / 2 - .05, -C / 2 + .24 + 1.68), [X, Z] = lado ? local(i, pes, d) : local(i, d, pes); ocupa(t, X, Z, i.Y + q[0] + .12 - (afunda > .1 ? afunda : 0), i.t + (lado ? PI / 2 : 0)); J.p.deita(true); J.p.pose = 'deitado'; J.p.vel = 0; chiado(.2, 240, .1); return true;
}
// O que as ações de acoes.js podem usar
function maos(t) {
  return {
    pose: p => { if (!(t.ocupa && ['parado', 'alcanca', 'digita'].includes(p) && J.p.pose.startsWith('sentado'))) J.p.pose = p; }, segura: n => J.p.segura(n && ITENS[n]()), diz, espera: s => espera(t, s), fica: () => espera(t, 1e9), aoSair: f => t.sai.push(f), get sentado() { return !!t.ocupa; }, troca: () => J.p.veste(J.p.roupa + 1), corre: v => { J.corre = v; }, balanca: v => { J.balanco = v; },
    efeito: (a, n) => { const i = a.eu ? { ...a.i, X: J.pos.x, Y: J.pos.y, Z: J.pos.z } : a.i, e = poeEfeito(i, n); return () => J.efeitos.has(e.k) && e.fim(); }, alterna: a => alterna(a.i), perto: (a, re) => { const l = J.infos.filter(i => re.test(i.o.modulo)).map(i => [Math.hypot(i.X - a.i.X, i.Z - a.i.Z), i]).filter(x => x[0] < 1.4).sort((p, q) => p[0] - q[0])[0]; return l && alvo(l[1]); }
  };
}
const alvo = i => ({ i, o: i.o, get ligado() { return !!efeitoLigado(i); } });
function alterna(i) { const e = efeitoLigado(i), m = lembra(); if (e) { e.fim(); m.delete(i.o.id); return false; } poeEfeito(i, ACOES[i.acao].liga).ligado = true; m.add(i.o.id); return true; }
function usa(i, px, pz) {
  if (i.acao === 'elevador') return painelElevador(i); if (i.acao === 'escada') return painelEscada(i);
  return tarefa(async t => {
    const A = ACOES[i.acao]; let onde = i, cadeira = null; if (A.senta && A.cadeira) { const b = new T.Box3(); i.caixas.forEach(q => b.union(q)); const re = A.cadeira === true ? /^(cadeira|banqueta|banco|poltrona|puff)/ : A.cadeira, l = J.infos.filter(q => q.acao === 'senta' && re.test(MODULOS[q.o.modulo].papel?.[0] || q.o.modulo)).map(q => [Math.hypot(Math.max(b.min.x - q.X, 0, q.X - b.max.x), Math.max(b.min.z - q.Z, 0, q.Z - b.max.z)), q]).filter(x => x[0] < .75).sort((p, q) => p[0] + Math.hypot(p[1].X - J.pos.x, p[1].Z - J.pos.z) * .2 - q[0] - Math.hypot(q[1].X - J.pos.x, q[1].Z - J.pos.z) * .2); cadeira = l[0]?.[1]; if (cadeira) onde = cadeira; else if (i.acao === 'mesa') return diz('Não tem cadeira por perto.'); }
    const base = i.o.sobre && onde === i ? paiDe(i) : onde, r = chegada({ ...base, t: i.o.sobre && onde === i ? undefined : base.t }) || chegada(base, 1.5); if (!r) return diz('Não dá para chegar aí.'); await anda(t, r); const [cx, cz] = px !== undefined && onde === i ? [px, pz] : [i.X, i.Z]; J.rumo = Math.atan2(cx - J.pos.x, cz - J.pos.z); await espera(t, .12);
    const a = alvo(i), j = maos(t); if (A.senta && (onde !== i || !A.cadeira)) { if (!senta(t, onde, px, pz) && i.acao === 'senta') { diz('Não dá para sentar aqui.'); return; } } else if (A.deita) { if (!deita(t, i, A.deita, px, pz)) return diz('Não dá para deitar aqui.'); } else if (A.dentro) ocupa(t, i.X, i.Z, i.Y + .05, i.t); else if (A.sobe) ocupa(t, ...(i.acao === 'bicicleta' ? local(i, 0, -.24) : [i.X, i.Z]), i.Y + A.sobe, i.t + (A.costas ? PI : 0));
    if (cadeira && i !== cadeira && t.ocupa) J.rumo = cadeira.t; await A.faz(j, a);
  });
}
const paiDe = i => { let p = i; while (p.o.sobre) { const q = J.infos.find(x => x.o.id === p.o.sobre); if (!q) break; p = q; } return p; };

/* ---------- Na rua: carros, parquinho, bola ---------- */
const NOMES_RUA = { carro: ['Carro', 'Buzinar'], espreguicadeira: ['Espreguiçadeira', 'Deitar'], escorregador: ['Escorregador', 'Escorregar'], balanco: ['Balanço', 'Balançar'], bola: ['Bola', 'Chutar'] };
const move = async (t, pts, vel, pose) => { for (const [x, y, z] of pts) { const a = J.pos.clone(), d = Math.hypot(x - a.x, y - a.y, z - a.z), n = d / vel; if (Math.hypot(x - a.x, z - a.z) > .05) J.rumo = Math.atan2(x - a.x, z - a.z); const t0 = J.t; if (pose) J.p.pose = pose; else J.corre = vel; while (J.t - t0 < n) { const u = (J.t - t0) / n; J.pos.set(a.x + (x - a.x) * u, a.y + (y - a.y) * u, a.z + (z - a.z) * u); await espera(t, 0); } J.pos.set(x, y, z); } J.corre = 0; };
function usaRua(i) {
  return tarefa(async t => {
    if (i.rua === 'bola') { const r = rotaAte(i.b.x, i.b.z); if (!r) return diz('Não dá para chegar aí.'); return anda(t, r); }
    const r = chegada(i, 1); if (!r) return diz('Não dá para chegar aí.'); await anda(t, r); const s = i.s, b = i.caixas[0], cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2; J.rumo = Math.atan2(cx - J.pos.x, cz - J.pos.z);
    if (i.rua === 'carro') { J.p.pose = 'alcanca'; await espera(t, .3); const g = new T.Group(); S.cena.add(g); const m = new T.MeshBasicMaterial({ color: '#ffb52e' }), C = Math.cos(s.ang), N = Math.sin(s.ang); for (const u of [-1, 1]) for (const w of [-1, 1]) { const o = new T.Mesh(new T.BoxGeometry(.16, .14, .2), m); o.position.set(s.x + C * u * (s.L + .03) - N * w * .6, s.h + .69, -(s.y + N * u * (s.L + .03) + C * w * .6)); o.rotation.y = s.ang; g.add(o); } t.sai.push(() => { S.cena.remove(g); g.traverse(o => o.geometry?.dispose()); }); for (let k = 0; k < 5; k++) { g.visible = true; for (const f of [392, 494]) nota(f, 0, .22, .1, 'sawtooth'); await espera(t, .28); g.visible = false; await espera(t, .22); } }
    else if (i.rua === 'espreguicadeira') { const v = s.v; ocupa(t, v ? b.max.x + .55 : cx, v ? cz : b.max.z + .55, .52, v ? PI / 2 : 0); J.p.deita(true); J.p.pose = 'deitado'; diz('Sol gostoso.'); await espera(t, 1e9); }
    else if (i.rua === 'balanco') { ocupa(t, s.x, -s.y, .66 - .79 + .02, 0); J.p.pose = 'sentado'; J.balanco = .4; await espera(t, 1e9); }
    else { J.preso = true; t.sai.push(() => { J.preso = false; }); const { x, y } = s; t.ocupa = {}; J.pos.set(x + .7, J.pos.y, -(y + .7)); await move(t, [[x + .7, 1.34, -(y + .7)]], 1.8, 'alcanca'); await move(t, [[x + 1.45, 1.34, -(y + .7)]], 1.4); J.p.pose = 'sentado'; for (let k = 0; k < 12; k++) nota(500 + k * 55, k * .05, .07, .05, 'sine'); J.pos.y -= .7; await move(t, [[x + 3.65, -.4, -(y + .7)]], 3.6, 'sentado'); J.p.pose = 'parado'; J.pos.y = .25; await move(t, [[x + 4.1, .25, -(y + .7)]], 2); }
  });
}
function bolas(q1) { for (const b of J.bolas || []) c.limpa(b.g); J.bolas = (q1 ? q1.am.filter(a => a[0] === 'quadra').map(a => a.slice(1)) : c.Q.quadras).map((q, n) => { const [a, b, d, e] = q, g = new T.Group(), m = new T.Mesh(new T.IcosahedronGeometry(.14, 2), new T.MeshLambertMaterial({ color: '#f6f4ec' })), p = new T.Mesh(new T.IcosahedronGeometry(.142, 0), new T.MeshBasicMaterial({ color: '#2a2d33', wireframe: true })); g.add(m, p); S.cena.add(g); return { rua: 'bola', id: 'bola' + n, g, q, x: (a + d) / 2 + .6, z: -(b + e) / 2 - .4, x0: (a + d) / 2, z0: -(b + e) / 2, vx: 0, vz: 0, h: 0, vh: 0, caixas: [new T.Box3()] }; }); for (const b of J.bolas) b.b = b; }
function rolaBolas(dt) {
  for (const b of J.bolas) {
    const dx = b.x - J.pos.x, dz = b.z - J.pos.z, d = Math.hypot(dx, dz); if (d < .42 && !J.sumido && b.h < .8 && J.t - (b.chute || -9) > .25) { const v = 4.5 + J.p.vel * 1.5, l = d || 1, fx = Math.sin(J.rumo), fz = Math.cos(J.rumo); b.vx = (dx / l * .4 + fx * .8) * v; b.vz = (dz / l * .4 + fz * .8) * v; b.vh = 1.8 + J.p.vel * .5; b.chute = J.t; chiado(.09, 190, .5); }
    const px = b.x, pz = b.z; for (const [k, v] of [['x', 'vx'], ['z', 'vz']]) { const a = b[k]; b[k] += b[v] * dt; if (!J.rua.livre(b.x, b.z)) { b[k] = a; b[v] *= -.6; } } const f = Math.exp(-dt * (b.h > .01 ? .25 : 1.1)); b.vx *= f; b.vz *= f; b.vh -= 9.8 * dt; b.h += b.vh * dt; if (b.h < 0) { b.h = 0; b.vh = b.vh < -1 ? -b.vh * .55 : 0; }
    const [q0, q1, q2, q3] = b.q, v = q3 - q1 > q2 - q0, ao = v ? b.x - b.x0 : b.z - b.z0, vai = v ? -b.z : b.x, foi = v ? -pz : px, gols = v ? [q1 + 1.4, q3 - 1.4] : [q0 + 1.4, q2 - 1.4]; for (const [n, l] of gols.entries()) if (Math.abs(ao) < 1.4 && b.h < 2 && (n ? foi < l && vai >= l : foi > l && vai <= l)) { J.gols = (J.gols || 0) + 1; diz(`Goool! ${J.gols} até agora.`); [523, 659, 784, 1047].forEach((f, i) => nota(f, i * .11, .3, .14)); setTimeout(() => { b.x = b.x0; b.z = b.z0; b.vx = b.vz = b.h = 0; }, 1500); }
    b.g.position.set(b.x, .4 + b.h, b.z); b.g.rotation.x += b.vz * dt / .14; b.g.rotation.z -= b.vx * dt / .14; b.caixas[0].min.set(b.x - .25, .2, b.z - .25); b.caixas[0].max.set(b.x + .25, .8 + b.h, b.z + .25);
  }
}
const portoes = () => S.fixos.flatMap(g => g.children.filter(x => x.userData.portao));
function passaPortoes(dt) { const [ax, ay] = c.doQuadro([J.pos.x, -J.pos.z]); if (S.quadro && Math.hypot(ax, ay) > 200) return; for (const g of portoes()) { const p = g.userData.portao, x = (p.a[0] + p.b[0]) / 2, z = -(p.a[1] + p.b[1]) / 2, perto = Math.hypot(ax - x, -ay - z) < p.w / 2 + 2.6; if (perto && !p.abre) chiado(.9, 260, .07); p.abre = perto; p.u = (p.u || 0) + ((perto ? .93 : 0) - (p.u || 0)) * Math.min(1, dt * 4); g.position.set(p.t[0] * p.w * p.u, 0, -p.t[1] * p.w * p.u); } }

/* ---------- Escada e elevador ---------- */
async function trocaAndar(k) { const D = S.dentro; aviso(''); for (let n = 0; n < 2; n++) if (await c.vaiPiso(k)) { if (S.dentro !== D || !J.vivo) throw new Parou(); montaAndar(); return true; } diz('Este andar não abriu. Tente de novo.'); return false; }
const RAMPA = [[.575, 1.95, 0], [.575, -.65, 1.45], [.575, -1.2, 1.45], [-.575, -1.2, 1.45], [-.575, -.65, 1.45], [-.575, 1.7, 2.9]];
function pelaEscada(i, sobe) {
  const D = S.dentro, k = D.k + (sobe ? 1 : -1); if (k < 0 || k >= D.n) { diz(k < 0 ? 'Este já é o térreo.' : 'A cobertura está trancada.'); J.escadaEm = J.t + 1.2; return; } fechaPainel();
  return tarefa(async t => {
    const lx = sobe ? .575 : -.575, [px, pz] = local(i, lx, 2.02); if (Math.hypot(px - J.pos.x, pz - J.pos.z) > .5) { const r = rotaAte(px, pz); if (!r) return diz('Não dá para chegar na escada.'); await anda(t, r); } J.preso = true; t.sai.push(() => { J.preso = false; J.yFixo = null; J.escadaEm = J.t + .5; }); t.ocupa = {}; TELA ? c.adianta(D.id, k, true) : c.prepara(D.id, k).catch(() => { });
    const w = (i, [x, z, y]) => { const [X, Z] = local(i, x, z); return [X, J.y + y, Z]; }, acha = () => J.infos.filter(q => q.acao === 'escada').sort((a, b) => Math.hypot(a.X - i.X, a.Z - i.Z) - Math.hypot(b.X - i.X, b.Z - i.Z))[0];
    if (sobe) { await move(t, RAMPA.map(p => w(i, p)), 2.5); if (!await trocaAndar(k)) { J.pos.y = J.y; [J.pos.x, J.pos.z] = local(i, .575, 2.1); return; } const e = acha(); [J.pos.x, J.pos.z] = local(e, -.575, 1.8); J.pos.y = J.y; await move(t, [w(e, [-.575, 2.12, 0])], 1.8); }
    else { await move(t, [w(i, [-.575, 1.85, 0])], 1.8); if (!await trocaAndar(k)) return; const e = acha(); const v = [...RAMPA].reverse(); J.pos.set(...w(e, v[0])); await move(t, v.slice(1).map(p => w(e, p)), 2.7); await move(t, [w(e, [.575, 2.12, 0])], 2); }
    if (!J.mapa.livre(J.pos.x, J.pos.z)) solta();
  });
}
function portaElevador(i) { const g = quadroDe(i), f = [-1, 1].map(s => { const o = new T.Mesh(new T.BoxGeometry(.49, 2.06, .02), material(i.o.materiais?.porta || 'aco')); o.position.set(s * .248, 1.04, i.P / 2 + .012); g.add(o); return [o, s]; }), v = new T.Mesh(new T.PlaneGeometry(1, 2.08), new T.MeshBasicMaterial({ color: '#f3dfb4' })); v.position.set(0, 1.05, i.P / 2 + .002); g.add(v); const e = { g, i, u: 0, alvo: 0, t: 0, k: Symbol('elevador'), passo(t, dt) { e.u += Math.sign(e.alvo - e.u) * Math.min(Math.abs(e.alvo - e.u), dt * 1.9); for (const [o, s] of f) { o.scale.x = 1 - e.u * .86; o.position.x = s * (.248 + e.u * .21); } }, fim() { J.camada.remove(g); g.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); J.efeitos.delete(e.k); } }; J.efeitos.set(e.k, e); return e; }
function peloElevador(i, k) {
  const D = S.dentro; fechaPainel(); if (k === D.k) return;
  c.adianta(D.id, k); return tarefa(async t => {
    const [px, pz] = local(i, 0, 1.3), r = rotaAte(px, pz); if (!r) return diz('Não dá para chegar no elevador.'); await anda(t, r); J.preso = true; t.sai.push(() => { J.preso = false; J.sumido = false; J.p.g.visible = true; J.yFixo = null; }); t.ocupa = {}; const pronto = c.prepara(D.id, k).catch(() => { }); J.rumo = i.t + PI;
    let e = portaElevador(i); nota(1047, 0, .5, .14, 'sine'); nota(784, .18, .6, .14, 'sine'); e.alvo = 1; await espera(t, .55); const [ax, az] = local(i, 0, .35); await move(t, [[ax, J.y, az]], 1.9); J.sumido = true; J.p.g.visible = false; e.alvo = 0; await espera(t, .55);
    const n = Math.abs(k - D.k), tempo = Math.min(2.6, .7 + n * .12), t0 = J.t, de = D.k; while (J.t - t0 < tempo) { const u = (J.t - t0) / tempo; aviso(`${k > de ? '▲' : '▼'} ${c.nomeAndar(Math.round(de + (k - de) * u))}`); chiado(.1, 130, .06); await espera(t, .08); } await pronto; aviso(''); if (!await trocaAndar(k)) { [J.pos.x, J.pos.z] = local(i, 0, 1.3); return; }
    const q = J.infos.filter(x => x.acao === 'elevador').sort((a, b) => Math.hypot(a.X - i.X, a.Z - i.Z) - Math.hypot(b.X - i.X, b.Z - i.Z))[0]; [J.pos.x, J.pos.z] = local(q, 0, .35); J.pos.y = J.y; e = portaElevador(q); e.alvo = 1; nota(1319, 0, .6, .14, 'sine'); await espera(t, .5); J.sumido = false; J.p.g.visible = true; const [bx, bz] = local(q, 0, 1.35); await move(t, [[bx, J.y, bz]], 1.9); e.alvo = 0; setTimeout(() => J.vivo && J.efeitos.has(e.k) && e.fim(), 1200); if (!J.mapa.livre(J.pos.x, J.pos.z)) solta();
  });
}
function painelElevador(i) { const D = S.dentro; J.elevador = i; const l = Array.from({ length: D.n }, (_, k) => { const b = el('button', { type: 'button', textContent: k ? k : 'T', title: c.nomeAndar(k), ariaPressed: String(k === D.k) }); b.onclick = () => peloElevador(i, k); return b; }).reverse(); $('jpainel').replaceChildren(el('h2', { textContent: 'Elevador' }), el('div', { className: 'jandares' }, ...l), el('button', { type: 'button', textContent: 'Cancelar', className: 'jcancela', onclick: fechaPainel })); $('jpainel').hidden = false; }
function painelEscada(i) { const D = S.dentro, b = (t, v, ok) => el('button', { type: 'button', textContent: t, disabled: !ok, onclick: () => pelaEscada(i, v) }); $('jpainel').replaceChildren(el('h2', { textContent: 'Escada' }), el('div', { className: 'jescada' }, b('▲ Subir', true, D.k < D.n - 1), b('▼ Descer', false, D.k > 0)), el('button', { type: 'button', textContent: 'Cancelar', className: 'jcancela', onclick: fechaPainel })); $('jpainel').hidden = false; }
const fechaPainel = () => { $('jpainel').hidden = true; };

/* ---------- Mouse e teclado ---------- */
const ponteiro = new T.Vector2(), mira = new T.Raycaster(), hit = new T.Vector3();
function sob(x, y) {
  const r = S.canvas.getBoundingClientRect(); ponteiro.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); mira.setFromCamera(ponteiro, S.cam); const o = mira.ray.origin; const l = [];
  const testa = (i, folga) => { let m = 1e9, p; for (const b of i.caixas) { const q = folga ? b.clone().expandByScalar(folga) : b; if (mira.ray.intersectBox(q, hit)) { const d = hit.distanceTo(o); if (d < m) { m = d; p = hit.clone(); } } } if (p) l.push({ i, m, p }); };
  if (S.dentro?.aberto && J.infos.length && J.andar) { for (const i of J.infos) if (J.vistos?.has(i.o.id) && !J.some?.has(malhaAndar()?.userData.donos.get(i.o.id)) && !/^(porta|passagem|janela)/.test(i.o.modulo) && !(MODULOS[i.o.modulo].livre && MODULOS[i.o.modulo].apoio === 'piso')) testa(i, i.o.sobre || i.H < .3 ? .03 : 0); } if (!S.dentro?.k) { for (const i of J.ru) testa(i); for (const b of J.bolas) testa(b); }
  // primeiro as caixas, depois a forma de verdade: dá para clicar no sofá pelo vão da escada
  l.sort((a, b) => a.m - b.m); let a = null, m = 1e9; for (const q of l) { if (q.m > m) break; const d = q.i.o ? naForma(q.i) : q.m; if (d < m) { m = d; a = q; } } a ||= l.find(q => q.i.acao !== 'escada');
  return a && a.i.acao !== 'nada' ? { i: a.i, x: a.p.x, z: a.p.z } : null;
}
function chao(x, y) { const r = S.canvas.getBoundingClientRect(); ponteiro.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); mira.setFromCamera(ponteiro, S.cam); const p = new T.Vector3(); return mira.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -J.pos.y), p); }
const legenda = i => i.rua ? NOMES_RUA[i.rua] : [MODULOS[i.o.modulo].nome, i.acao === 'elevador' ? 'Escolher o andar' : i.acao === 'escada' ? 'Subir ou descer' : ACOES[i.acao].rot(!!efeitoLigado(i))];
let brilho; function realce(i) {
  if (J.real?.i === i) return; if (J.real) { S.cena.remove(J.real.g); J.real.g.traverse(o => o.isLineSegments && o.geometry.dispose()); } J.real = null; if (!i) return; brilho ||= new T.MeshBasicMaterial({ color: '#8deff0', transparent: true, opacity: .34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -200 }); const g = new T.Group();
  if (i.o) { const n = copia(i).clone(); n.traverse(o => { if (o.isMesh) { o.material = brilho; o.castShadow = false; o.renderOrder = 5; } }); g.add(n); g.position.set(i.X, i.Y, i.Z); g.rotation.y = i.t; } else { const b = i.caixas[0], s = b.getSize(new T.Vector3()), n = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(s.x + .1, s.y + .05, s.z + .1)), new T.LineBasicMaterial({ color: '#8deff0' })); b.getCenter(n.position); g.add(n); } S.cena.add(g); J.real = { i, g };
}
function aponta() { if (!J.mouse || J.preso) { realce(null); $('jdica').hidden = true; S.canvas.style.cursor = ''; return; } const a = sob(...J.mouse), i = a?.i || null; realce(i); S.canvas.style.cursor = i ? 'pointer' : ''; const d = $('jdica'); d.hidden = !i; if (i) { const [n, v] = legenda(i), r = S.canvas.getBoundingClientRect(); d.replaceChildren(el('b', { textContent: v }), ' ' + n); d.style.left = Math.min(r.width - 90, Math.max(90, J.mouse[0] - r.left)) + 'px'; d.style.top = Math.max(30, J.mouse[1] - r.top - 26) + 'px'; } }
const aciona = (i, x, z) => i.rua ? usaRua(i) : usa(i, x, z);
// Objeto mais perto, para usar com a barra de espaço
function maisPerto() { const l = [...(S.dentro?.aberto ? J.infos.filter(i => J.vistos.has(i.o.id) && !['nada', 'olha'].includes(i.acao)) : []), ...(S.dentro?.k ? [] : [...J.ru, ...J.bolas])]; let m = 1.3, a = null; for (const i of l) { const b = i.caixas[0], dx = Math.max(b.min.x - J.pos.x, 0, J.pos.x - b.max.x), dz = Math.max(b.min.z - J.pos.z, 0, J.pos.z - b.max.z), cx = (b.min.x + b.max.x) / 2 - J.pos.x, cz = (b.min.z + b.max.z) / 2 - J.pos.z, d = Math.hypot(dx, dz) + .35 * (1 - (cx * Math.sin(J.rumo) + cz * Math.cos(J.rumo)) / (Math.hypot(cx, cz) || 1)); if (d < m && !(i.o && parede(J.pos.x, J.pos.z, b))) { m = d; a = i; } } return a; }
const TECLA = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd', ShiftLeft: 'shift', ShiftRight: 'shift' };
const ouve = {
  keydown: e => { if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input,select')) return; const t = TECLA[e.code]; if (t) { J.teclas.add(t); if (t !== 'shift') { e.preventDefault(); fechaPainel(); $('jajuda').hidden = true; } return; } if (e.repeat) return; if (e.code === 'KeyQ') gira(-1); else if (e.code === 'KeyE') gira(1); else if (e.code === 'KeyN') noite(); else if (e.code === 'KeyL') luzTeto(); else if (e.code === 'KeyM') calar(); else if (e.code === 'KeyB' && S.bairro) abreMapa(); else if (e.code === 'Space' && !e.target.closest?.('#jpainel')) { e.preventDefault(); if (J.preso) return; if (J.tarefa?.ocupa) return interrompe(); const i = maisPerto(); if (i) aciona(i); else diz('Nada para usar aqui perto.'); } else if (e.code === 'Escape') { if (!$('jpainel').hidden) fechaPainel(); else if (S.bairro && !$('jmapao').hidden) abreMapa(false); else if (!$('jajuda').hidden) $('jajuda').hidden = true; else if (J.tarefa && !J.preso) interrompe(); else fim(); } },
  keyup: e => { const t = TECLA[e.code]; if (t) J.teclas.delete(t); }, blur: () => J.teclas.clear(), resize: () => { S.sujo = true; }
};
const noCanvas = {
  pointermove: e => { if (e.pointerType !== 'touch') J.mouse = [e.clientX, e.clientY]; }, pointerleave: () => { J.mouse = null; },
  pointerdown: e => { if (TELA || e.button) return; S.canvas.focus({ preventScroll: true }); fechaPainel(); $('jajuda').hidden = true; if (J.preso) return; const a = sob(e.clientX, e.clientY); if (a) return aciona(a.i, a.x, a.z); const p = chao(e.clientX, e.clientY), r = p && rotaAte(p.x, p.z); if (r) { marcaChao(...r.at(-1)); tarefa(t => anda(t, r)); } else if (p) diz('Não dá para chegar aí.'); },
  wheel: e => { if (TELA) return; e.preventDefault(); const k = S.dentro?.k ? 'zoomDentro' : 'zoomFora'; J[k] = Math.min(3, Math.max(.35, J[k] * Math.exp(-e.deltaY * .0012))); }
};
// Celular: toque anda ou usa, segurar e arrastar faz o personagem seguir o dedo, dois dedos aproximam e giram
const dedo = {
  toca: (x, y) => {
    chiado(.03, 1500, .05); if (TELA.fecha()) return; if (J.preso || J.viajando) return; TELA.tocou('toque'); const a = sob(x, y), p = chao(x, y); if (a) return aciona(a.i, a.x, a.z); const id = torreSob(x, y, p); if (id) return entraNa(id);
    const r = p && rotaAte(p.x, p.z); if (r?.length) { marcaChao(...r.at(-1)); tarefa(t => anda(t, r)); } else if (p) diz('Não dá para chegar aí.');
  },
  segue: (x, y) => { if (J.viajando || TELA.fecha()) return; if (!J.preso) TELA.tocou('segura'); J.guia = [x, y]; }, solta: () => { J.guia = null; },
  zoom: f => { const k = S.dentro?.k || J.sala ? 'zoomDentro' : 'zoomFora'; J[k] = Math.min(2.2, Math.max(.55, J[k] * f)); }, gira: k => gira(k)
};
// Torre tocada, se ela estiver na frente do chão
function torreSob(x, y, p) {
  if (S.dentro) return null; const q = p ? p.distanceTo(mira.ray.origin) : 1e9, l = [...J.entradas.keys()].map(id => S.predios.get(id)).filter(g => g?.visible).flatMap(g => g.children.filter(m => m.visible)), h = mira.intersectObjects(l, false)[0]; if (!h || h.distance > q - .5) return null;
  let g = h.object; while (g && !g.userData.id) g = g.parent; return g?.userData.id || null;
}
// Vai até a porta e entra. O térreo das torres do bairro só fica pronto quando o personagem chega perto.
// O térreo do prédio mais próximo vai sendo montado enquanto o personagem ainda está na rua
function adiantaTerreo() { if (S.dentro) return; let m = 20, id = null; for (const e of J.entradas.values()) { const d = Math.hypot(e.x - J.pos.x, e.z - J.pos.z); if (d < m) { m = d; id = e.id; } } if (id) c.adianta(id, 0); }
function entraNa(id) {
  return tarefa(async t => {
    const porta = () => J.entradas.get(id); if (!porta()) return; c.adianta(id, 0); const e = porta(), r = rotaAte(e.x, e.z); if (!r) return diz('Não achei caminho até lá.'); marcaChao(e.x, e.z); await anda(t, r); for (let n = 0; n < 40 && !J.terreos.has(id); n++) await espera(t, .1); const A = J.terreos.get(id), q = porta(); if (!A || !q || Math.hypot(q.x - J.pos.x, q.z - J.pos.z) > 6) return;
    const s = A.salas.map(s => [(s.r[0] + s.r[2]) / 2, (s.r[1] + s.r[3]) / 2]).sort((a, b) => Math.hypot(a[0] - q.x, a[1] - q.z) - Math.hypot(b[0] - q.x, b[1] - q.z))[0], d = rotaAte(...s); if (d) await anda(t, d);
  });
}
// Botão do que dá para fazer agora: levantar, entrar no prédio ou usar o que está mais perto
function acaoAgora() {
  if (J.preso || J.viajando || J.guia) return null; if (J.tarefa) return J.tarefa.ocupa ? { texto: 'Levantar', faz: interrompe } : null;
  if (!S.dentro) for (const e of J.entradas.values()) if (Math.hypot(e.x - J.pos.x, e.z - J.pos.z) < 4) return { texto: 'Entrar', nome: e.nome, faz: () => entraNa(e.id) };
  const i = maisPerto(); if (!i) return null; const [nome, texto] = legenda(i); return { texto, nome, faz: () => aciona(i) };
}
const controles = { noite: () => c.anoitece(!S.noite), som: () => mudo(som.ligado), luz: luzTeto, gira: () => gira(1), mapa: () => abreMapa(), estado: () => ({ noite: !!S.noite, som: som.ligado, sala: !!J.sala && !!S.dentro, luz: !!J.sala && !!S.dentro && J.luzesTeto.has(chaveAndar() + J.sala.id) }), fechaPainel: () => { const v = !$('jpainel').hidden || !!$('jmapao') && !$('jmapao').hidden; fechaPainel(); if (!$('jmapao').hidden) abreMapa(false); return v; } };
function eventos(v) { const f = v ? 'addEventListener' : 'removeEventListener'; for (const [k, h] of Object.entries(ouve)) window[f](k, h); if (TELA) J.semGestos = gestos(S.canvas, dedo); for (const [k, h] of Object.entries(noCanvas)) S.canvas[f](k, h, k === 'wheel' ? { passive: false } : undefined); if (v) S.canvas.focus({ preventScroll: true }); else S.canvas.style.cursor = ''; }
function gira(k) { c.giraVista(k); if (S.dentro?.aberto) poePortas(); }
const noite = () => { c.anoitece(!S.noite); $('jnoite').textContent = S.noite ? 'Dia' : 'Noite'; }, calar = () => { mudo(som.ligado); $('jsom').textContent = som.ligado ? 'Som ligado' : 'Som desligado'; };
function luzTeto() { if (!J.sala) return; const k = chaveAndar() + J.sala.id; J.luzesTeto.has(k) ? J.luzesTeto.delete(k) : J.luzesTeto.add(k); nota(1400, 0, .04, .08, 'square'); }
function marcaChao(x, z) { const m = new T.Mesh(new T.RingGeometry(.12, .17, 28), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false })); m.rotation.x = -PI / 2; m.position.set(x, J.pos.y + .03, z); m.renderOrder = 4; S.cena.add(m); const t0 = J.t; (J.marcas ||= []).push(() => { const u = (J.t - t0) / .6; if (u >= 1) { S.cena.remove(m); m.geometry.dispose(); return true; } m.scale.setScalar(1 + u * .8); m.material.opacity = 1 - u; }); }

/* ---------- Tela ---------- */
let some = 0; function diz(t) { const f = $('jfala'); f.textContent = t; f.hidden = false; clearTimeout(some); some = setTimeout(() => { f.hidden = true; }, 2600); } const aviso = t => { $('qaviso').textContent = t; };
function escreveLugar() { const D = S.dentro, l = $('jlugar'), s = J.sala; if (TELA) return TELA.lugar(...!D || !J.andar ? ['Na rua'] : [D.B.nome, c.nomeAndar(D.k), s && (s.ap ? `Apto ${D.k}${String(s.ap).padStart(2, '0')}, ` : '') + s.nome]); const t = !D || !J.andar ? 'Rua' : [D.B.nome, c.nomeAndar(D.k), s ? (s.ap ? `Apto ${D.k}${String(s.ap).padStart(2, '0')}, ` : '') + s.nome : 0].filter(Boolean).join(' · '); if (l.textContent !== t) l.textContent = t; }
function tela(v) {
  if (TELA) return TELA.monta(controles); document.body.classList.toggle('jogando', v); $('qjoga').textContent = v ? 'Sair do jogo' : 'Jogar'; $('qrotulos').ariaPressed = J.guarda.nomes; if (!v) { $('jtela').remove(); return; }
  const b = (id, t, f) => el('button', { type: 'button', id, textContent: t, onclick: e => { f(); e.currentTarget.blur(); } }), ajuda = el('div', { id: 'jajuda' }, el('h2', { textContent: 'Como jogar' }), el('dl', {}, ...[['W A S D', 'andar (Shift corre)'], ['Clique', 'usar um móvel ou objeto, ou andar até o ponto'], ['Espaço', 'usar o que está mais perto, ou levantar'], ['Q e E', 'girar a câmera'], ['Roda do mouse', 'aproximar e afastar'], ['N, L e M', 'noite, luz do cômodo e som'], ...(S.bairro ? [['B', 'mapa do bairro, para ir direto a um lugar']] : [])].flatMap(([a, x]) => [el('dt', { textContent: a }), el('dd', { textContent: x })])), el('p', { textContent: 'As placas mostram a entrada de cada prédio. Dentro, use o elevador ou a escada para mudar de andar.' }));
  $('qarea').append(el('div', { id: 'jtela' }, el('div', { id: 'jnomes' }), el('div', { id: 'jtopo' }, el('span', { id: 'jlugar', textContent: 'Rua' }), b('jnoite', 'Noite', noite), b('jsom', som.ligado ? 'Som ligado' : 'Som desligado', calar), b('jcomo', 'Ajuda', () => { ajuda.hidden = !ajuda.hidden; })), ajuda, el('div', { id: 'jdica', hidden: true }), el('div', { id: 'jfala', hidden: true, role: 'status' }), el('div', { id: 'jpainel', hidden: true })));
}
function placas() { const fora = !S.dentro, w = S.canvas.clientWidth, h = S.canvas.clientHeight, cx = $('jnomes'); if (cx.v !== J.entradasV) { cx.v = J.entradasV; cx.replaceChildren(...[...J.entradas.values()].map(e => { const b = el('button', { type: 'button', textContent: e.nome }); b.e = e; b.onclick = () => { b.blur(); if (TELA) { return J.preso || entraNa(e.id); } const r = rotaAte(e.x, e.z); if (r) tarefa(t => anda(t, r)); else diz('Não achei caminho até lá.'); }; return b; })); } const ja = []; for (const b of [...cx.children].sort((a, b) => Math.hypot(a.e.x - J.pos.x, a.e.z - J.pos.z) - Math.hypot(b.e.x - J.pos.x, b.e.z - J.pos.z))) {      // fora da tela, a placa fica na borda, apontando o lado
    const v = new T.Vector3(b.e.x, 2.5, b.e.z).project(S.cam), X = (v.x + 1) / 2 * w, Y = (1 - v.y) / 2 * h, l = 74, k = Math.min(1, (w / 2 - l) / Math.abs(X - w / 2 || 1), Y > h / 2 ? (h / 2 - 78) / (Y - h / 2 || 1) : (h / 2 - 96) / (h / 2 - Y || 1)), x = w / 2 + (X - w / 2) * k, y = h / 2 + (Y - h / 2) * k, borda = k < 1; b.hidden = !fora || borda && S.bairro && (TELA ? ja.length > 0 : ja.filter(q => q[2]).length > 4) || TELA && ja.length > 2 || !$('jajuda').hidden && x < 340 || ja.some(([p, q]) => Math.abs(p - x) < 150 && Math.abs(q - y) < 34); b.classList.toggle('longe', borda); if (!b.hidden) ja.push([x, y, borda]); b.style.left = x + 'px'; b.style.top = y + 'px'; b.title = Math.round(Math.hypot(b.e.x - J.pos.x, b.e.z - J.pos.z)) + ' m'; } }

/* ---------- Câmera e cortes ---------- */
function camera() {
  const { cam, canvas, az } = S, w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, casa = J.sala || S.dentro?.k, e = Math.atan(1 / Math.SQRT2), alt = (casa ? 8.5 / J.zoomDentro : 16 / J.zoomFora) * Math.max(1, .62 * h / w * 1.6) * (TELA ? .92 : 1); J.alt = J.alt ? J.alt + (alt - J.alt) * .09 : alt; const u = J.alt / h; cam.left = -w * u / 2; cam.right = w * u / 2; cam.top = J.alt / 2; cam.bottom = -J.alt / 2;
  cam.position.set(J.alvoCam.x + Math.sin(az) * Math.cos(e) * 260, J.alvoCam.y + Math.sin(e) * 260, J.alvoCam.z + Math.cos(az) * Math.cos(e) * 260); cam.lookAt(J.alvoCam); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
function descorta(id) { J.cortados.delete(id); const g = S.predios.get(id); if (g && S.dentro?.id !== id) g.visible = true; }
// Na rua, todo prédio ou casa entre a câmera e o personagem some inteiro. Dentro de um andar, somem as casas na frente do prédio e as paredes na frente do personagem.
function cortaPredios() {
  const az = PI / 4 + S.quarto * PI / 2, f = [Math.sin(az), Math.cos(az)], tapa = new Set(), casas = new Map(), D = S.dentro, [mx, my] = c.doQuadro(D ? D.centro : [J.pos.x, -J.pos.z]), [fx, fy] = c.doQuadro(D ? [D.centro[0] + f[0], D.centro[1] - f[1]] : [J.pos.x + f[0], -(J.pos.z + f[1])]), dx = fx - mx, dy = fy - my, na = (p, alto) => { for (const l of [-5, -2.5, 0, 2.5, 5]) for (let d = 0; d < alto * 1.42; d += .8) if (dentro(mx + dx * d + dy * l, my + dy * d - dx * l, p)) return true; return false; };
  if (!D) for (const [id, g] of S.predios) { const [x, y] = g.userData.centro, u = (x - mx) * dx + (y - my) * dy, v = Math.abs((x - mx) * dy - (y - my) * dx); if (v > 40 || u < -30 || u > g.userData.topo * 1.42 + 30) continue; if (na(c.formaDe(c.achaB(id)), g.userData.topo)) tapa.add(id); }
  let mudou = false; if (S.bairro) {
    for (const { q, i } of S.bairro.quadras) { if (!naCaixa(mx, my, q.caixa, 60)) continue; const l = q.casas.filter(h => { const [x, y] = h.pm[0], u = (x - mx) * dx + (y - my) * dy, v = Math.abs((x - mx) * dy - (y - my) * dx); return D ? u > 0 && v < D.raio + 12 && h.h + 2 - (u - D.raio - 8) * .7 > D.h - 2 : u > -30 && u < 60 && v < 45 && na(h.pm, h.h + 2.5); }).map(h => h.k); if (l.length) casas.set(i, l); }
    mudou = S.bairro.someCasas(casas);
  }
  for (const id of [...J.cortados]) if (!tapa.has(id)) { descorta(id); mudou = true; } for (const id of tapa) if (!J.cortados.has(id)) { J.cortados.add(id); S.predios.get(id).visible = false; mudou = true; } if (mudou) c.sombra(); if (D) someParedes(f);
}
// Tamanho do trecho de a até b que fica dentro do contorno convexo p
function trecho(a, b, p) { let u = 0, v = 1; const dx = b[0] - a[0], dz = b[1] - a[1], s = Math.sign(p.reduce((m, q, i) => { const e = p[(i + 1) % p.length]; return m + q[0] * e[1] - e[0] * q[1]; }, 0)); for (let i = 0; i < p.length; i++) { const q = p[i], e = p[(i + 1) % p.length], nx = -(e[1] - q[1]) * s, nz = (e[0] - q[0]) * s, k = (a[0] - q[0]) * nx + (a[1] - q[1]) * nz, m = dx * nx + dz * nz; if (Math.abs(m) < 1e-9) { if (k < 0) return 0; } else if (m > 0) u = Math.max(u, -k / m); else v = Math.min(v, -k / m); if (u >= v) return 0; } return (v - u) * Math.hypot(dx, dz); }
// Área do chão tapada por algo de altura até d / 1,42: o retângulo r esticado d metros na direção da câmera
function sombraDe([x0, z0, x1, z1], f, d) { const X = f[0] * d, Z = f[1] * d, sx = X > 0, sz = Z > 0, a = sx ? x0 : x1, b = sx ? x1 : x0, e = sz ? z0 : z1, g = sz ? z1 : z0; return [[a, e], [b, e], [b + X, e + Z], [b + X, g + Z], [a + X, g + Z], [a, g]]; }
const LADOS = { 0: ([a, b, e]) => [[a, b], [e, b]], 180: ([a, , e, g]) => [[a, g], [e, g]], 90: ([a, b, , g]) => [[a, b], [a, g]], 270: ([, b, e, g]) => [[e, b], [e, g]] };
// Some inteira cada parede que fica entre a câmera e o cômodo do personagem, com tudo o que está preso nela
function someParedes(f) {
  const D = S.dentro, g = malhaAndar(), A = J.andar; if (!D?.aberto || !g || !A) return; const { x, z } = J.pos; if (J.sala) J.ultima = J.sala; const sala = J.sala || (A.salas.includes(J.ultima) ? J.ultima : null);
  const areas = [sombraDe([x - .4, z - .4, x + .4, z + .4], f, 3.5)]; if (sala) { const [a, b, e, h] = sala.r; areas.push(sombraDe([a + .2, b + .2, e - .2, h - .2], f, 3.4)); }
  const some = new Set(), linhas = []; for (const s of A.salas) for (const k of [0, 90, 180, 270]) { const l = LADOS[k](s.r); if (areas.some((p, i) => trecho(...l, p) > (i ? .3 : .1))) { some.add(`m:${s.id}:${k}`); linhas.push(l); } }
  for (const i of J.infos) { if (g.userData.donos.get(i.o.id) !== 'a:' + i.o.id) continue; const p = sombraDe([x - .3, z - .3, x + .3, z + .3], f, i.H * 1.3); if (i.caixas.some(({ min: a, max: b }) => !naCaixa(x, z, [a.x, a.z, b.x, b.z], .05) && (trecho([a.x, a.z], [b.x, b.z], p) > .05 || trecho([a.x, b.z], [b.x, a.z], p) > .05))) some.add('a:' + i.o.id); }
  for (const m of g.children) if (m.userData.muro) m.visible = !some.has(m.userData.muro); for (const p of J.portas) p.g.visible = !some.has(g.userData.donos.get(p.i.o.id)); J.some = some;
  // a fachada some onde a parede de dentro sumiu
  for (const m of D.tampa?.children || []) { const s = m.userData.fachada; if (!s) continue; const a = [s[0][0], -s[0][1]], b = [s[1][0], -s[1][1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; m.visible = !linhas.some(l => { const [u, v] = l.map(q => (q[0] - a[0]) * t[0] + (q[1] - a[1]) * t[1]), [d, e] = l.map(q => Math.abs((q[0] - a[0]) * t[1] - (q[1] - a[1]) * t[0])); return d < .4 && e < .4 && Math.min(L, Math.max(u, v)) - Math.max(0, Math.min(u, v)) > Math.min(.3, L * .4); }) && !areas.some(p => trecho(a, b, p) > Math.min(.3, L * .4)); }
}

/* ---------- Quadro ---------- */
function acendeLuzes() {
  const l = [], n = S.noite ? 1 : .28; for (const e of J.efeitos.values()) if (e.luz) { const [x, y, z, cor, f] = e.luz, [X, Z] = local(e.i, x, z); l.push([Math.hypot(X - J.pos.x, Z - J.pos.z), X, e.i.Y + y, Z, cor, f * 9 * n]); } if (J.andar && S.dentro) for (const s of J.andar.salas) if (J.luzesTeto.has(chaveAndar() + s.id)) { const X = (s.r[0] + s.r[2]) / 2, Z = (s.r[1] + s.r[3]) / 2; l.push([Math.hypot(X - J.pos.x, Z - J.pos.z) - 1, X, J.y + 2.3, Z, '#ffe2b8', 17 * n]); }
  if (S.noite && !S.dentro?.k) for (const s of J.postes || S.solidos) if (s.que === 'poste') l.push([Math.hypot(s.d[0] - J.pos.x, -s.d[1] - J.pos.z), s.d[0], 6.5, -s.d[1], '#ffe3b0', 70]); l.sort((a, b) => a[0] - b[0]); J.luzes.forEach((p, i) => { const q = l[i]; p.intensity = q ? q[5] : 0; if (q) { p.position.set(q[1], q[2], q[3]); p.color.set(q[4]); p.distance = q[5] > 50 ? 22 : 8; } });
}
function quadro(agora = performance.now()) {
  const dt = Math.min(.05, Math.max(.001, (agora - (J.antes || agora - 16)) / 1000)); J.antes = agora; for (let i = 0; i < (J.rapido || 1); i++) passo(dt); if (S.dentro?.aberto && J.volta !== c.volta4() && J.andar) poePortas(); J.n = (J.n || 0) + 1; if (J.n % 6 === 1) cortaPredios(); if (S.bairro) { detalha(); vigia(); if (J.n % (TELA ? 6 : 3) === 1) desenhaMapinha(); } if (J.n % 3 === 0) { aponta(); acendeLuzes(); escreveLugar(); } placas();
  // parado, o celular desenha metade dos quadros, para gastar menos bateria
  if (TELA) { if (J.n % 12 === 0) TELA.acao(acaoAgora()); if (J.n % 30 === 0) adiantaTerreo(); return !!(J.guia || J.rota || J.preso || J.desliza || J.marcas?.length || J.n % 2); }
}
function passo(dt) {
  J.t += dt; const P = J.pos, az = PI / 4 + S.quarto * PI / 2; let vel = 0;
  const q = J.esperas; J.esperas = q.filter(e => e.ate > J.t); for (const e of q) if (e.ate <= J.t) e.ok();
  const t = J.teclas, h = (t.has('d') ? 1 : 0) - (t.has('a') ? 1 : 0), v = (t.has('w') ? 1 : 0) - (t.has('s') ? 1 : 0);
  if ((h || v) && !J.preso) { if (J.tarefa) interrompe(); if (!J.desliza) { let dx = h * Math.cos(az) - v * Math.sin(az), dz = -h * Math.sin(az) - v * Math.cos(az); const l = Math.hypot(dx, dz); dx /= l; dz /= l; vel = t.has('shift') ? CORRE : ANDA; if (P.y < -.3) vel *= .55; const n = Math.ceil(vel * dt / .04), s = vel * dt / n; let foi = 0, mx = 0, mz = 0; for (let k = 0; k < n; k++) { const M = J.mapa; if (M.livre(P.x + dx * s, P.z + dz * s)) { P.x += dx * s; P.z += dz * s; mx += dx; mz += dz; foi += 1; } else if (Math.abs(dx) > .1 && M.livre(P.x + dx * s, P.z)) { P.x += dx * s; mx += dx; foi += Math.abs(dx); } else if (Math.abs(dz) > .1 && M.livre(P.x, P.z + dz * s)) { P.z += dz * s; mz += dz; foi += Math.abs(dz); } } vel *= foi / n; vira1(foi ? Math.atan2(mx, mz) : Math.atan2(dx, dz), dt); pisaEscada(dx, dz); } }
  else if (J.guia && !J.preso) vel = segueDedo(P, dt);
  else if (J.rota) { let resta = (J.longe = J.rota.length > 6 ? CORRE : ANDA + .3) * dt; vel = J.longe; while (J.rota && resta > 0) { const [x, z] = J.rota[0], d = Math.hypot(x - P.x, z - P.z); if (d > .02) vira1(Math.atan2(x - P.x, z - P.z), dt); if (d <= resta) { P.x = x; P.z = z; resta -= d; J.rota.shift(); if (!J.rota.length) { J.rota = null; J.tarefa?.chegou?.ok(); } } else { P.x += (x - P.x) / d * resta; P.z += (z - P.z) / d * resta; resta = 0; } } }
  if (J.desliza) { const d = J.desliza; d.u = Math.min(1, d.u + dt * 5); P.x = d.de.x + (d.x - d.de.x) * d.u; P.z = d.de.z + (d.z - d.de.z) * d.u; if (d.u >= 1) J.desliza = null; }
  if (J.corre) vel = J.corre; J.balancoT = (J.balancoT || 0) + dt; const ocupado = J.tarefa?.ocupa; if (!ocupado) { const y = J.mapa === J.rua ? alturaRua(P.x, P.z) : J.y; P.y += (y - P.y) * Math.min(1, dt * 14); if (y < -.3) { J.p.pose = 'nada'; if (!J.agua) { J.agua = true; chiado(.6, 900, .2); } } else if (J.agua) { J.agua = false; J.p.pose = 'parado'; } }
  if (J.balanco) { const b = Math.sin(J.balancoT * 2.4) * J.balanco; J.p.corpo.position.set(0, J.balanco * .5 * (1 - Math.cos(b * 2)), b * 1.5); J.p.corpo.rotation.x = -b; } else if (!J.p.deitado) { J.p.corpo.rotation.x = 0; J.p.corpo.position.set(0, 0, 0); }
  lugar(); J.p.g.position.copy(P); let g = J.rumo - J.p.g.rotation.y; g = Math.atan2(Math.sin(g), Math.cos(g)); J.p.g.rotation.y += g * Math.min(1, dt * 16); J.p.passo(dt, vel);
  passaPortas(dt); passaPortoes(dt); rolaBolas(dt); for (const e of [...J.efeitos.values()]) { e.t += dt; e.passo?.(e.t, dt); } if (J.marcas) J.marcas = J.marcas.filter(f => !f());
  J.alvoCam.lerp(new T.Vector3(P.x, (ocupado && !J.preso ? J.yChao ?? P.y : P.y) + .85, P.z), 1 - Math.exp(-dt * (J.alvoCam.distanceTo(P) > 12 ? 30 : 7))); if (!ocupado) J.yChao = P.y;
}
// O personagem vai na direção do dedo, desliza nas paredes e corre quando o dedo está longe
function segueDedo(P, dt) {
  if (J.tarefa) interrompe(); if (J.desliza) return 0; const p = chao(...J.guia); if (!p) return 0; let dx = p.x - P.x, dz = p.z - P.z; const l = Math.hypot(dx, dz); if (l < .2) return 0; dx /= l; dz /= l; const vel = l > (S.dentro ? 3.5 : 5) ? CORRE : ANDA + .3, n = Math.ceil(vel * dt / .04), s = Math.min(vel * dt, l) / n, M = J.mapa; let foi = 0, mx = 0, mz = 0;
  for (let k = 0; k < n; k++) { if (M.livre(P.x + dx * s, P.z + dz * s)) { P.x += dx * s; P.z += dz * s; mx += dx; mz += dz; foi++; } else if (Math.abs(dx) > .1 && M.livre(P.x + dx * s, P.z)) { P.x += dx * s; mx += dx; foi += Math.abs(dx); } else if (Math.abs(dz) > .1 && M.livre(P.x, P.z + dz * s)) { P.z += dz * s; mz += dz; foi += Math.abs(dz); } }
  vira1(foi ? Math.atan2(mx, mz) : Math.atan2(dx, dz)); pisaEscada(dx, dz); return vel * foi / n;
}
const vira1 = a => { J.rumo = a; };
function pisaEscada(dx, dz) { if (!S.dentro?.aberto || J.t < (J.escadaEm || 0)) return; for (const i of J.infos) if (i.acao === 'escada') { const [x, z] = paraLocal(i, J.pos.x, J.pos.z), [, vz] = paraLocal(i, i.X + dx, i.Z + dz); if (z > 1.7 && z < 2.02 && Math.abs(x) < 1.05 && Math.abs(x) > .1 && vz < -.45) return pelaEscada(i, x > 0); } }
// Em que cômodo está; abre o térreo ao entrar e fecha ao sair
function lugar() {
  const D = S.dentro, P = J.pos; J.sala = D?.aberto && J.andar ? J.andar.salas.find(s => naCaixa(P.x, P.z, s.r, .06)) || null : null; if (J.mapa !== J.rua || J.preso) return;
  if (!D) { for (const id of J.terreos.keys()) { const B = c.achaB(id); if (dentro(P.x, -P.z, c.desloca(B.p, .5))) { if (!c.adianta(id, 0, true)) return; J.andar = null; for (const x of [...J.cortados]) descorta(x); c.entraPredio(id, 0).then(ok => { if (ok && S.dentro?.id === id && J.vivo) montaAndar(); }); return; } } }
  else if (!D.k && !dentro(P.x, -P.z, c.desloca(D.B.p, 1.5))) { limpaCamada(); J.andar = null; J.infos = []; c.sai(false); S.render.localClippingEnabled = true; J.luzEm = null; cortaPredios(); }
}
