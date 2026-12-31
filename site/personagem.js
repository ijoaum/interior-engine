// Personagem do jogo: corpo articulado, desenhado por código. Medidas em metros, pés na origem, olhando para +z.
import * as T from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const QUADRIL = .86, PI = Math.PI, g = v => v * PI / 180;
export const ROUPAS = [
  { nome: 'camiseta amarela e jeans', camisa: '#e8b23c', calca: '#3f5f86', sapato: '#f3f1ec', manga: 0 },
  { nome: 'camisa verde e calça bege', camisa: '#4f8a6b', calca: '#c9b48f', sapato: '#6d4630', manga: 1 },
  { nome: 'moletom vermelho e calça preta', camisa: '#b9443d', calca: '#2c3036', sapato: '#e8e6e0', manga: 1 },
  { nome: 'roupa de treino', camisa: '#2f9fb0', calca: '#23272d', sapato: '#ff8a4c', manga: 0 },
  { nome: 'camisa social', camisa: '#f1eee6', calca: '#2f3b52', sapato: '#3a2a20', manga: 1 },
  { nome: 'pijama', camisa: '#9fb4dc', calca: '#9fb4dc', sapato: '#d98f8f', manga: 1 }
];
// Ângulos em graus: braço (b), cotovelo (c), abertura do braço (o), perna (p) e joelho (j), esquerda e direita. t: tronco; k: cabeça.
const P = (x = {}) => ({ bE: 0, bD: 0, cE: -8, cD: -8, oE: 7, oD: 7, pE: 0, pD: 0, jE: 0, jD: 0, t: 0, k: 0, y: 0, ...x });
export const POSES = {
  parado: P(), sentado: P({ pE: -88, pD: -88, jE: 86, jD: 86, bE: -28, bD: -28, cE: -42, cD: -42, t: -4 }), deitado: P({ bE: -4, bD: -4, oE: 14, oD: 14, cE: -4, cD: -4, k: 10 }),
  alcanca: P({ bE: -72, bD: -72, cE: -28, cD: -28, t: 6 }), digita: P({ bE: -44, bD: -44, cE: -62, cD: -62, t: 5, k: 8 }), digitaSentado: P({ pE: -88, pD: -88, jE: 86, jD: 86, bE: -50, bD: -50, cE: -48, cD: -48, k: 6 }),
  segura: P({ bD: -34, cD: -88 }), bebe: P({ bD: -66, cD: -118, k: -8 }), le: P({ bE: -38, bD: -38, cE: -84, cD: -84, oE: -4, oD: -4, k: 18 }), leSentado: P({ pE: -88, pD: -88, jE: 86, jD: 86, bE: -36, bD: -36, cE: -84, cD: -84, oE: -4, oD: -4, k: 18 }),
  lava: P({ bE: -52, bD: -52, cE: -36, cD: -36, oE: -6, oD: -6, t: 16, k: 10 }), banho: P({ bE: -150, bD: -150, cE: -70, cD: -70, oE: 16, oD: 16, k: -12 }), violao: P({ bE: -46, bD: -26, cE: -78, cD: -92, oE: 24, oD: -6, k: 12 }),
  taco: P({ t: 38, bE: -96, bD: -30, cE: -6, cD: -80, k: -26, pE: -14, jE: 10 }), peso: P({ bE: -14, bD: -14, cE: -20, cD: -20, oE: 12, oD: 12 }), abraca: P({ bE: -64, bD: -64, cE: -72, cD: -72, oE: -12, oD: -12, k: 12 }), aceno: P({ bD: -160, cD: -30, oD: 18 }),
  nada: P({ bE: -80, bD: -80, oE: 40, oD: 40, cE: -10, cD: -10 }), pedala: P({ t: 30, bE: -76, bD: -76, cE: -10, cD: -10, k: -22, pE: -70, pD: -70, jE: 70, jD: 70 }), monta: P({ pE: -62, pD: -62, jE: 66, jD: 66, bE: -56, bD: -56, cE: -30, cD: -30, t: 4 })
};

export class Personagem {
  constructor() {
    this.g = new T.Group(); this.corpo = new T.Group(); this.g.add(this.corpo); this.g.name = 'personagem'; this.mats = {}; this.fase = 0; this.t = 0; this.pose = 'parado'; this.vel = 0; this.a = P(); this.roupa = 0;
    const cor = (k, c) => this.mats[k] = new T.MeshLambertMaterial({ color: c }), R = ROUPAS[0]; cor('pele', '#c98e66'); cor('cabelo', '#33231b'); cor('camisa', R.camisa); cor('manga', '#c98e66'); cor('calca', R.calca); cor('sapato', R.sapato); cor('olho', '#231a16'); cor('branco', '#f7f4ee');
    const m = (pai, geo, mat, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, this.mats[mat]); o.position.set(x, y, z); o.renderOrder = 3; pai.add(o); return o; }, no = (pai, x, y, z) => { const o = new T.Group(); o.position.set(x, y, z); pai.add(o); return o; }, caps = (r, l) => new T.CapsuleGeometry(r, l, 5, 14), bx = (a, b, c, r) => new RoundedBoxGeometry(a, b, c, 4, r);
    const q = this.quadril = no(this.corpo, 0, QUADRIL, 0); m(q, bx(.33, .2, .22, .08), 'calca', 0, 0, 0);
    const t = this.tronco = no(q, 0, .06, 0); const perfil = [[.01, 0], [.142, 0], [.15, .06], [.155, .2], [.176, .34], [.168, .42], [.12, .475], [.06, .5], [.01, .5]].map(p => new T.Vector2(...p)); m(t, new T.LatheGeometry(perfil, 24), 'camisa').scale.z = .68;
    m(t, caps(.052, .05), 'pele', 0, .52, 0); const h = this.cabeca = no(t, 0, .57, 0);
    m(h, new T.SphereGeometry(.128, 28, 20), 'pele', 0, .115, .004).scale.set(.93, 1.1, .98); m(h, new T.SphereGeometry(.02, 10, 8), 'pele', 0, .1, .131); for (const s of [-1, 1]) { m(h, new T.SphereGeometry(.026, 10, 8), 'pele', s * .119, .108, 0).scale.x = .6; m(h, new T.SphereGeometry(.0165, 12, 10), 'olho', s * .046, .13, .115).scale.set(.85, 1.15, .5); m(h, bx(.042, .011, .012, .004), 'cabelo', s * .047, .168, .118).rotation.z = s * -.12; }
    m(h, bx(.046, .009, .01, .004), 'olho', 0, .058, .115);
    const cab = m(h, new T.SphereGeometry(.142, 28, 16, 0, PI * 2, 0, PI * .56), 'cabelo', 0, .138, -.012); cab.rotation.x = -.42; cab.scale.set(.98, 1.04, 1.02); for (const [x, y, z, r] of [[-.06, .245, .075, .05], [.015, .262, .08, .056], [.08, .238, .062, .046], [0, .15, -.105, .075]]) m(h, new T.SphereGeometry(r, 14, 10), 'cabelo', x, y, z).scale.set(1.15, .7, 1);
    this.br = [-1, 1].map(s => { const o = no(t, s * .205, .405, 0); m(o, new T.SphereGeometry(.066, 16, 12), 'camisa'); m(o, caps(.05, .15), 'camisa', 0, -.09, 0); const c = no(o, 0, -.235, 0); m(c, caps(.041, .17), 'manga', 0, -.1, 0); const mao = no(c, 0, -.235, 0); m(mao, new T.SphereGeometry(.05, 14, 10), 'pele', 0, 0, .004).scale.set(.8, 1.1, .95); return { o, c, mao, s }; });
    this.pe = [-1, 1].map(s => { const o = no(q, s * .083, -.04, 0); m(o, caps(.075, .24), 'calca', 0, -.18, 0); const j = no(o, 0, -.385, 0); m(j, caps(.058, .24), 'calca', 0, -.17, 0); m(j, bx(.1, .085, .235, .038), 'sapato', 0, -.392, .04); return { o, j, s }; });
    // contorno que aparece quando algo tapa o personagem
    this.fantasma = new T.MeshBasicMaterial({ color: '#58b9cf', depthFunc: T.GreaterDepth, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -15000 }); this.sombras = []; const l = []; this.corpo.traverse(o => { if (o.isMesh) l.push(o); }); for (const o of l) { const f = new T.Mesh(o.geometry, this.fantasma); f.renderOrder = 2; o.add(f); this.sombras.push(f); }
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createRadialGradient(32, 32, 4, 32, 32, 31); d.addColorStop(0, 'rgba(20,24,34,.55)'); d.addColorStop(1, 'rgba(20,24,34,0)'); x.fillStyle = d; x.fillRect(0, 0, 64, 64);
    this.chao = new T.Mesh(new T.PlaneGeometry(.95, .95), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -400 })); this.chao.rotation.x = -PI / 2; this.chao.position.y = .015; this.g.add(this.chao);
  }
  veste(i) { this.roupa = (i + ROUPAS.length) % ROUPAS.length; const r = ROUPAS[this.roupa]; for (const k of ['camisa', 'calca', 'sapato']) this.mats[k].color.set(r[k]); this.mats.manga.color.set(r.manga ? r.camisa : '#c98e66'); return r.nome; }
  segura(o) { if (this.item) { this.br[1].mao.remove(this.item); this.item.traverse(x => x.geometry?.dispose()); } this.item = o || null; if (o) this.br[1].mao.add(o); }
  deita(v) { this.deitado = v; this.corpo.rotation.x = v ? -PI / 2 : 0; this.chao.visible = !v; }
  // dt em segundos; vel em m/s
  passo(dt, vel) {
    this.t += dt; this.vel += (vel - this.vel) * Math.min(1, dt * 12); const v = this.vel, alvo = { ...(POSES[this.pose] || POSES.parado) }, t = this.t;
    if (v > .15 && this.pose !== 'nada') {
      const corre = Math.min(1, Math.max(0, (v - 2.6) / 2)), amp = 26 + corre * 20; this.fase += dt * (5 + v * 2.05); const s = Math.sin(this.fase), c = Math.cos(this.fase); Object.assign(alvo, P({ pE: -s * amp, pD: s * amp, jE: Math.max(0, c) * (34 + corre * 52) + corre * 10, jD: Math.max(0, -c) * (34 + corre * 52) + corre * 10, bE: s * amp * .85, bD: -s * amp * .85, cE: -14 - corre * 62, cD: -14 - corre * 62, t: 2 + corre * 10, y: Math.abs(c) * (.018 + corre * .035) - .015 }));
      if (this.item) { alvo.bD = -34; alvo.cD = -86; }
      const lado = Math.sign(c); if (lado !== this.lado) { this.lado = lado; this.pisou?.(corre); }
    } else {
      const r = Math.sin(t * 1.9); if (this.pose === 'parado') { alvo.t += r * .7; alvo.oE += r; alvo.oD += r; if (this.item) { alvo.bD = -34; alvo.cD = -88; } }
      const p = this.pose, o = (f, a, d = 0) => Math.sin(t * f + d) * a;
      if (/^digita/.test(p)) { alvo.cE += o(17, 5); alvo.cD += o(19, 5, 1); } else if (p === 'lava') { alvo.cE += o(9, 9); alvo.cD += o(9, 9, 2.6); } else if (p === 'banho') { alvo.bE += o(6, 9); alvo.bD += o(6, 9, 3); } else if (p === 'violao') { alvo.cD += o(11, 10); alvo.k += o(3, 5); } else if (p === 'aceno') alvo.cD += o(9, 24);
      else if (p === 'peso') { const u = (Math.sin(t * 2.6) + 1) / 2; alvo.cE = -18 - u * 112; alvo.cD = -18 - u * 112; } else if (p === 'taco') { alvo.bD += o(3, 10); } else if (p === 'nada') { alvo.bE += o(4, 26); alvo.bD += o(4, 26); alvo.oE += o(4, 20, 1.4); alvo.oD += o(4, 20, 1.4); } else if (p === 'pedala') { const f = t * 7; alvo.pE = -66 + Math.sin(f) * 24; alvo.pD = -66 - Math.sin(f) * 24; alvo.jE = 72 + Math.cos(f) * 24; alvo.jD = 72 - Math.cos(f) * 24; } else if (p === 'sentado' || p === 'deitado') alvo.t += r * .6; else if (p === 'alcanca') alvo.cD += o(3, 5);
    }
    const k = Math.min(1, dt * (v > .15 ? 18 : 10)), a = this.a; for (const i in alvo) a[i] += (alvo[i] - a[i]) * k;
    this.quadril.position.y = QUADRIL + a.y; this.tronco.rotation.x = g(a.t); this.cabeca.rotation.x = g(a.k); const [E, D] = this.br, [e, d] = this.pe; E.o.rotation.set(g(a.bE), 0, g(-a.oE)); D.o.rotation.set(g(a.bD), 0, g(a.oD)); E.c.rotation.x = g(a.cE); D.c.rotation.x = g(a.cD); e.o.rotation.x = g(a.pE); d.o.rotation.x = g(a.pD); e.j.rotation.x = g(a.jE); d.j.rotation.x = g(a.jD);
    const anda = ['parado', 'nada'].includes(this.pose); this.fantasma.polygonOffsetUnits = anda ? -15000 : -23000;      // sentado ou deitado, o próprio móvel não conta como coisa na frente
  }
}
export const ALTURA_QUADRIL = QUADRIL;
