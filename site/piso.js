// Desenha e lê um andar já mobiliado para a versão de celular, sem carregar o editor inteiro.
// Faz o mesmo que desenhaPiso (no modo de jogo) e lePiso de editor.js. O teste testes/celular.cjs compara os dois: mudou lá, mude aqui.
// Os andares de andares-celular/ já vêm conferidos, então aqui não há limpeza nem teste de encaixe.
import * as T from 'three';
import { MODULOS, medidasDe, criarModulo, criarComodo, compacta, compactaAos, niveis } from './modulos.js';
import { comLeve } from './moveis.js';

const roda = (x, y, g) => { const c = Math.round(Math.cos(g * Math.PI / 180)), s = Math.round(Math.sin(g * Math.PI / 180)); return [x * c + y * s, -x * s + y * c]; };
const plano0 = (S, g) => g === 0 ? S.y : g === 90 ? S.x : g === 180 ? S.y + S.profundidade : S.x + S.largura;

// Medidas em cm, com as posições do prédio inteiro
function contas(e) {
  const por = new Map(e.objetos.map(o => [o.id, o])), sala = new Map(e.salas.map(s => [s.id, s])), feitos = new Map();
  const base = o => o.sobre ? base(por.get(o.sobre)) : o, salaDe = o => sala.get(base(o).sala);
  const mundo = o => { let m = feitos.get(o); if (!m) feitos.set(o, m = calcula(o)); return m; };
  function calcula(o) {
    if (o.sobre) { const p = por.get(o.sobre), m = mundo(p), [x, y] = roda(o.x, o.y, m.giro); return { x: m.x + x, y: m.y + y, z: m.z + niveis(p)[o.nivel || 0][4], giro: (m.giro + o.giro) % 360 }; }
    const S = salaDe(o); return { x: S.x + o.x, y: S.y + o.y, z: MODULOS[o.modulo].apoio === 'teto' ? e.comodo.altura - medidasDe(o).altura : o.elevacao || 0, giro: o.giro };
  }
  const caixas = o => {
    const m = mundo(o), d = medidasDe(o), M = MODULOS[o.modulo], l = M.caixas ? M.caixas(d) : [[-d.largura / 2, d.largura / 2, 0, d.altura, -d.profundidade / 2, d.profundidade / 2]];
    return l.map(([a, b, c, f, g, h]) => { const [x1, y1] = roda(a, g, m.giro), [x2, y2] = roda(b, h, m.giro); return [m.x + Math.min(x1, x2), m.x + Math.max(x1, x2), m.z + c, m.z + f, m.y + Math.min(y1, y2), m.y + Math.max(y1, y2)]; });
  };
  return { base, salaDe, mundo, caixas };
}
// Portas, passagens e janelas: [parede, plano, início, fim, base, topo, sala]
const aberturas = (e, k) => e.objetos.filter(o => MODULOS[o.modulo].apoio === 'abertura').map(o => { const m = k.mundo(o), d = medidasDe(o), h = d.largura / 2, c = m.giro % 180 ? m.y : m.x; return [m.giro, plano0(k.salaDe(o), m.giro), c - h, c + h, m.z, m.z + d.altura, o.sala]; });
function vaosDe(S, lista) {
  const r = []; for (const [g, p, a, b, c0, c1, id] of lista) {
    const gg = id === S.id ? g : (g + 180) % 360; if (id !== S.id && Math.abs(Math.abs(plano0(S, gg) - p) - 10) > 3) continue; if (id !== S.id && (gg === 0 || gg === 90 ? plano0(S, gg) < p : plano0(S, gg) > p)) continue;
    const o = gg % 180 ? S.y : S.x, max = gg % 180 ? S.profundidade : S.largura; if (b - o < 2 || a - o > max - 2) continue; r.push([gg, a - o, b - o, c0, c1]);
  } return r;
}

// As peças iguais saem da mesma malha. As últimas usadas ficam guardadas para o próximo andar.
const modelos = new Map(), GUARDA = 220;
function peca(o, leve) {
  const c = JSON.stringify([o.modulo, o.medidas || {}, o.materiais || {}, leve]); let g = modelos.get(c);
  if (g) modelos.delete(c); else { const faz = () => criarModulo({ ...o, id: 'x' }); g = compacta(leve ? comLeve(faz) : faz(), true); }
  modelos.set(c, g); return g.clone();
}
function esquece() { for (const [c, g] of modelos) { if (modelos.size <= GUARDA) break; modelos.delete(c); g.traverse(o => o.geometry?.dispose()); } }

// Todas as paredes até em cima, cada uma em um grupo com o que está preso nela, para o jogo sumir com a parede inteira
export function desenhaPiso(e, leve = true) { const p = montaPiso(e, leve); for (;;) { const r = p.next(); if (r.done) return r.value; } }
// O mesmo, com pausas, para montar o andar aos poucos enquanto o jogo segue
export function* montaPiso(e, leve = true) {
  const k = contas(e), g = new T.Group(), muros = new Map(), donos = new Map(), vistos = [], lista = aberturas(e, k), muro = n => { if (!muros.has(n)) muros.set(n, new T.Group()); return muros.get(n); };
  for (const S of e.salas) {
    const c = criarComodo({ ...S, altura: e.comodo.altura, laje: true }, vaosDe(S, lista), 5); c.position.set(S.x / 100, 0, S.y / 100); g.add(c);
    for (const x of [...c.children]) if (x.name.startsWith('parede_')) {
      for (const q of x.children.slice(1)) { x.remove(q); q.geometry.dispose(); } const u = x.userData, pe = x.clone(), q = pe.children[0]; x.children[0].visible = true;
      q.geometry = new T.BoxGeometry(...(u.nx ? [.1, .09, u.comp / 100] : [u.comp / 100, .09, .1])); q.rotation.set(0, 0, 0); q.position.set(...u.pe); c.add(pe); x.position.add(c.position); muro(`m:${S.id}:${u.giro}`).add(x);
    } yield;
  }
  for (const o of e.objetos) {
    const b = k.base(o), M = MODULOS[b.modulo]; if (M.apoio === 'teto') continue; vistos.push(o.id);
    const dono = ['parede', 'abertura', 'alto'].includes(M.apoio) ? `m:${b.sala}:${b.giro}` : !/^(escada|elevador)/.test(b.modulo) && medidasDe(b).altura > 150 ? 'a:' + b.id : null; if (dono) donos.set(o.id, dono);
    if (/^porta/.test(o.modulo)) continue; const x = peca(o, leve), m = k.mundo(o); x.position.set(m.x / 100, m.z / 100, m.y / 100); x.rotation.y = m.giro * Math.PI / 180; (dono ? muro(dono) : g).add(x); yield;
  }
  const r = yield* compactaAos(g, true); Object.assign(r.userData, { vistos, donos }); for (const [n, m] of muros) { const f = yield* compactaAos(m, true); f.name = f.userData.muro = n; r.add(f); yield; } esquece(); return r;
}
// Onde está cada objeto do andar e as caixas que ele ocupa
export function lePiso(e) { const k = contas(e); return e.objetos.map(o => ({ o, ...k.mundo(o), d: medidasDe(o), caixas: k.caixas(o) })); }
