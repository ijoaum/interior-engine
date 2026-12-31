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

const limita = (x, a, b) => Math.max(a, Math.min(b, x)), suave = x => T.MathUtils.smoothstep(x, 0, 1);
const eixo = new T.Vector3(0, 1, 0);
export class Personagem {
  constructor() {
    this.g = new T.Group(); this.corpo = new T.Group(); this.g.add(this.corpo); this.g.name = 'personagem'; this.mats = {}; this.fase = 0; this.t = 0; this.pose = 'parado'; this.vel = 0; this.a = P(); this.roupa = 0;
    const cor = (k, c) => this.mats[k] = new T.MeshStandardMaterial({ color: c, roughness: k === 'olho' ? .24 : k === 'cabelo' ? .55 : k === 'pele' ? .73 : .91 }), R = ROUPAS[0]; cor('pele', '#c98e66'); cor('cabelo', '#33231b'); cor('camisa', R.camisa); cor('manga', '#c98e66'); cor('calca', R.calca); cor('sapato', R.sapato); cor('olho', '#231a16'); cor('branco', '#f7f4ee');
    const m = (pai, geo, mat, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, this.mats[mat]); o.position.set(x, y, z); o.renderOrder = 3; pai.add(o); return o; }, no = (pai, x, y, z) => { const o = new T.Group(); o.position.set(x, y, z); pai.add(o); return o; }, caps = (r, l) => new T.CapsuleGeometry(r, l, 5, 14), bx = (a, b, c, r) => new RoundedBoxGeometry(a, b, c, 4, r);
    this.ultimo = new T.Vector3(); this.molas = {}; this.olhos = []; this.ocioso = 0; this.pisca = 2.8; this.anterior = this.pose; this.transicao = 1;
    const q = this.quadril = no(this.corpo, 0, QUADRIL, 0); m(q, bx(.33, .2, .22, .08), 'calca', 0, 0, 0);
    const t = this.tronco = no(q, 0, .06, 0); const perfil = [[.01, 0], [.142, 0], [.15, .06], [.155, .2], [.176, .34], [.168, .42], [.12, .475], [.06, .5], [.01, .5]].map(p => new T.Vector2(...p)); m(t, new T.LatheGeometry(perfil, 24), 'camisa').scale.z = .68;
    const faixa = (pai, r, alt, y, mat) => { const f = m(pai, new T.CylinderGeometry(r, r, alt, 24), mat, 0, y); f.scale.z = .71; return f; };
    faixa(q, .169, .034, .038, 'cabelo'); m(q, bx(.052, .032, .012, .005), 'branco', 0, .038, .12);
    for (const s of [-1, 1]) m(q, bx(.098, .079, .014, .006), 'calca', s * .071, -.021, -.108).rotation.z = s * .08;
    this.barra = faixa(t, .154, .033, .014, 'camisa'); faixa(t, .081, .024, .493, 'camisa');
    m(t, caps(.052, .05), 'pele', 0, .52, 0); const h = this.cabeca = no(t, 0, .57, 0);
    m(h, new T.SphereGeometry(.128, 28, 20), 'pele', 0, .115, .004).scale.set(.93, 1.1, .98); m(h, new T.SphereGeometry(.02, 10, 8), 'pele', 0, .1, .131); for (const s of [-1, 1]) { m(h, new T.SphereGeometry(.026, 10, 8), 'pele', s * .119, .108, 0).scale.x = .6; const olho = m(h, new T.SphereGeometry(.0165, 12, 10), 'olho', s * .046, .13, .115); olho.scale.set(.85, 1.15, .5); this.olhos.push(olho); m(h, bx(.042, .011, .012, .004), 'cabelo', s * .047, .168, .118).rotation.z = s * -.12; }
    m(h, bx(.046, .009, .01, .004), 'olho', 0, .058, .115);
    const cab = m(h, new T.SphereGeometry(.142, 28, 16, 0, PI * 2, 0, PI * .56), 'cabelo', 0, .138, -.012); cab.rotation.x = -.42; cab.scale.set(.98, 1.04, 1.02); for (const [x, y, z, r] of [[-.06, .245, .075, .05], [.015, .262, .08, .056], [.08, .238, .062, .046], [0, .15, -.105, .075]]) m(h, new T.SphereGeometry(r, 14, 10), 'cabelo', x, y, z).scale.set(1.15, .7, 1);
    this.frente = no(h, 0, .24, .085);
    for (let i = -2; i <= 2; i++) m(this.frente, caps(.021, .046), 'cabelo', i * .033, -.012 + i * .006, .034 - i * i * .006).rotation.z = -.89;
    this.br = [-1, 1].map(s => { const o = no(t, s * .205, .405, 0); m(o, new T.SphereGeometry(.066, 16, 12), 'camisa'); m(o, caps(.05, .15), 'camisa', 0, -.09, 0); const c = no(o, 0, -.235, 0); m(c, caps(.041, .17), 'manga', 0, -.1, 0); const mao = no(c, 0, -.235, 0); m(mao, new T.SphereGeometry(.05, 14, 10), 'pele', 0, 0, .004).scale.set(.8, 1.1, .95); m(mao, caps(.017, .023), 'pele', -s * .029, .005, .034).rotation.x = -.54; return { o, c, mao, s }; });
    this.pe = [-1, 1].map(s => { const o = no(q, s * .083, -.04, 0); m(o, caps(.075, .24), 'calca', 0, -.18, 0); const j = no(o, 0, -.385, 0); m(j, caps(.058, .24), 'calca', 0, -.17, 0);
      const a = no(j, 0, -.385, 0); m(a, bx(.1, .076, .235, .032), 'sapato', 0, -.003, .04);
      m(a, bx(.104, .019, .238, .009), 'branco', 0, -.0405, .04);
      for (const z of [.055, .079, .103]) m(a, bx(.059, .008, .009, .003), 'branco', 0, .035, z).rotation.y = .12;
      return { o, j, a, s, ponto: new T.Vector3(), apoio: new T.Vector3(), giro: new T.Quaternion() }; });
    // contorno que aparece quando algo tapa o personagem
    this.fantasma = new T.MeshBasicMaterial({ color: '#58b9cf', depthFunc: T.GreaterDepth, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -15000 }); this.sombras = []; const l = []; this.corpo.traverse(o => { if (o.isMesh) l.push(o); }); for (const o of l) { const f = new T.Mesh(o.geometry, this.fantasma); f.renderOrder = 2; o.add(f); this.sombras.push(f); }
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createRadialGradient(32, 32, 4, 32, 32, 31); d.addColorStop(0, 'rgba(20,24,34,.55)'); d.addColorStop(1, 'rgba(20,24,34,0)'); x.fillStyle = d; x.fillRect(0, 0, 64, 64);
    this.chao = new T.Mesh(new T.PlaneGeometry(.74, .91), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -400 })); this.chao.rotation.x = -PI / 2; this.chao.position.y = .015; this.g.add(this.chao);
  }
  veste(i) { this.roupa = (i + ROUPAS.length) % ROUPAS.length; const r = ROUPAS[this.roupa]; for (const k of ['camisa', 'calca', 'sapato']) this.mats[k].color.set(r[k]); this.mats.manga.color.set(r.manga ? r.camisa : '#c98e66'); return r.nome; }
  segura(o) { if (this.item) { this.br[1].mao.remove(this.item); this.item.traverse(x => x.geometry?.dispose()); } this.item = o || null; if (o) this.br[1].mao.add(o); }
  deita(v) { this.deitado = v; this.corpo.rotation.x = v ? -PI / 2 : 0; this.chao.visible = !v; }
  olhaPara(v) { this.alvo = v; }
  // Mola criticamente amortecida, solução exata mesmo em quadros longos.
  mola(nome, fim, w, dt) {
    const m = this.molas[nome] ||= { x: 0, v: 0 }, d = m.x - fim, b = m.v + w * d, e = Math.exp(-w * dt);
    m.v = (m.v - w * b * dt) * e; return m.x = fim + (d + b * dt) * e;
  }
  // dt em segundos; vel em m/s
  passo(dt, vel) {
    this.t += dt; const t = this.t, p = this.pose, alvo = { ...(POSES[p] || POSES.parado) }, a = this.a;
    if (p !== this.anterior) { this.de = { ...a }; this.anterior = p; this.transicao = 0; }
    this.transicao = Math.min(1, this.transicao + dt * 5);
    const az = this.g.rotation.y, delta = az - (this.az ?? az); this.az = az;
    const curva = this.mola('curva', limita(Math.atan2(Math.sin(delta), Math.cos(delta)) / Math.max(.001, dt), -5, 5), 13, dt);
    const antes = this.vel; this.vel += (vel - antes) * (1 - Math.exp(-14 * dt));
    const v = this.vel, livre = p === 'parado' || p === 'segura', peso = livre ? suave(v / 1.2) : 0, corre = suave((v - 2.6) / 2);
    const impulso = livre ? limita((vel - v) / 4, -1, 1) : 0, r = Math.sin(t * 1.9), o = (f, a, d = 0) => Math.sin(t * f + d) * a;
    let olhar = 0, vertical = 0, troca = 0;
    this.ocioso = p === 'parado' && !this.item && v < .08 ? this.ocioso + dt : 0;
    if (peso) {
      this.fase += dt * (5 + v * 2.05);
      const s = Math.cos(this.fase) * peso, amp = 23 + corre * 21;
      alvo.bE = s * amp; alvo.bD = -s * amp; alvo.cE = alvo.cD = -8 - peso * (10 + corre * 58);
      alvo.t = peso * (3 + corre * 10);
      const lado = Math.floor(this.fase / PI); if (lado !== this.lado && vel > .15) { this.lado = lado; this.pisou?.(corre); }
    } else {
      if (/^digita/.test(p)) { alvo.cE += o(17, 5); alvo.cD += o(19, 5, 1); } else if (p === 'lava') { alvo.cE += o(9, 9); alvo.cD += o(9, 9, 2.6); } else if (p === 'banho') { alvo.bE += o(6, 9); alvo.bD += o(6, 9, 3); } else if (p === 'violao') { alvo.cD += o(11, 10); alvo.k += o(3, 5); } else if (p === 'aceno') alvo.cD += o(9, 24);
      else if (p === 'peso') { const u = (Math.sin(t * 2.6) + 1) / 2; alvo.cE = -18 - u * 112; alvo.cD = -18 - u * 112; } else if (p === 'taco') { alvo.bD += o(3, 10); } else if (p === 'nada') { alvo.bE += o(4, 26); alvo.bD += o(4, 26); alvo.oE += o(4, 20, 1.4); alvo.oD += o(4, 20, 1.4); } else if (p === 'pedala') { const f = t * 7; alvo.pE = -66 + Math.sin(f) * 24; alvo.pD = -66 - Math.sin(f) * 24; alvo.jE = 72 + Math.cos(f) * 24; alvo.jD = 72 - Math.cos(f) * 24; } else if (p === 'sentado' || p === 'deitado') alvo.t += r * .6; else if (p === 'alcanca') alvo.cD += o(3, 5);
    }
    if (this.ocioso > 4) {
      const u = (this.ocioso - 4) % 6, f = Math.sin(PI * Math.min(1, u / 3)) ** 2;
      switch (Math.floor((this.ocioso - 4) / 6) % 4) {
        case 0: olhar = f * Math.cos(u * 2.8) * .79; break;
        case 1: alvo.bD = -128 * f; alvo.cD -= (101 + o(15, 7)) * f; alvo.oD -= 24 * f; alvo.k += 9 * f; break;
        case 2: troca = f; break;
        case 3: alvo.bE = alvo.bD = -165 * f; alvo.oE = alvo.oD = 7 + 22 * f; alvo.k -= 14 * f; break;
      }
    }
    if (livre) { alvo.t += r * .65 + impulso * 12; alvo.oE += r; alvo.oD += r; if (this.item) { alvo.bD = -34; alvo.cD = -88; } }
    if (this.alvo && !this.deitado) {
      const d = new T.Vector3().subVectors(this.alvo, this.g.position).applyAxisAngle(eixo, -az);
      olhar = limita(Math.atan2(d.x, d.z), -1.22, 1.22); vertical = limita(Math.atan2(1.61 - d.y, Math.hypot(d.x, d.z)), -.5, .55);
    }
    const mistura = suave(this.transicao);
    for (const i in alvo) a[i] = this.mola(i, mistura < 1 ? T.MathUtils.lerp(this.de[i], alvo[i], mistura) : alvo[i], peso ? 44 : 26, dt);
    const q = this.quadril, giro = this.mola('olhar', olhar, 12, dt), passo = Math.cos(this.fase) * peso;
    q.rotation.set(0, -.115 * passo, .047 * Math.sin(this.fase) * peso + .07 * troca);
    q.position.set(.04 * troca, QUADRIL + a.y, 0);
    this.tronco.rotation.set(g(a.t), .23 * giro - q.rotation.y * 1.85, -q.rotation.z * 1.45 - curva * peso * .041);
    this.cabeca.rotation.set(g(a.k) + this.mola('vertical', vertical, 14, dt), .77 * giro + q.rotation.y * .7, curva * peso * .015);
    const pulso = this.mola('pulso', -.04 * Math.abs(impulso) - .014 * peso * Math.cos(2 * this.fase), 21, dt);
    this.tronco.scale.set(1 - pulso * .5, 1 + pulso + r * .005, 1 - pulso * .5 + r * .012);
    this.frente.rotation.x = this.mola('cabelo', pulso * 8 - g(a.k) * .3, 14, dt);
    this.barra.rotation.set(pulso * 3, 0, this.mola('barra', -q.rotation.z * 1.4, 12, dt));
    if (t > this.pisca + .12) this.pisca = t + 3.4 + Math.sin(t * 2);
    for (const olho of this.olhos) olho.scale.y = 1.15 - 1.06 * suave(1 - Math.abs(t - this.pisca) / .1);
    for (const { o, c, s } of this.br) { const i = s < 0 ? 'E' : 'D'; o.rotation.set(g(a['b' + i]), 0, s * g(a['o' + i])); c.rotation.x = g(a['c' + i]); }
    this.pernas(livre ? mistura : 0, peso, corre, pulso, dt);
    const anda = ['parado', 'nada'].includes(this.pose); this.fantasma.polygonOffsetUnits = anda ? -15000 : -23000;      // sentado ou deitado, o próprio móvel não conta como coisa na frente
  }
  // O apoio fica no mundo. Na fase aérea o pé volta à frente por um arco.
  pernas(ik, peso, corre, pulso, dt) {
    const q = this.quadril, pos = this.g.position, az = this.g.rotation.y, apoio = .49 - corre * .17;
    const alcance = Math.min(.36, PI * this.vel * apoio / (5 + this.vel * 2.05)) * peso;
    const deslocou = this.ultimo.distanceToSquared(pos) > 1e-10; this.ultimo.copy(pos);
    let teto = 0, alto = 0, solo = Infinity;
    for (const e of this.pe) {
      const u = (this.fase / (2 * PI) + (e.s > 0 ? .5 : 0)) % 1, voo = Math.max(0, (u - apoio) / (1 - apoio));
      const arco = Math.sin(PI * voo), z = alcance * (voo ? 2 * suave(voo) - 1 : 1 - 2 * u / apoio);
      const v = e.ponto.set(e.s * .083, 0, z).applyAxisAngle(eixo, az).add(pos);
      if (ik && peso > .5 && !voo && deslocou) {
        if (!e.fixo || e.apoio.distanceTo(v) > .19) e.apoio.copy(v);
        e.fixo = true; v.copy(e.apoio);
      } else e.fixo = false;
      const h = ik && this.altura ? limita((this.altura(v.x, v.z) ?? pos.y) - pos.y, -.32, .32) : 0;
      v.sub(pos).applyAxisAngle(eixo, -az);
      e.rolo = arco * (.36 + corre * .65) * Math.cos(PI * voo) * peso;
      const sobe = arco * (.115 + corre * .19) * peso;
      v.y = h + .05 + sobe; alto = Math.max(alto, sobe); solo = Math.min(solo, h);
      v.sub(e.o.position.clone().applyQuaternion(q.quaternion)).x -= q.position.x;
      teto = Math.min(teto, v.y + Math.sqrt(Math.max(0, .77 ** 2 - v.x ** 2 - v.z ** 2)) - QUADRIL);
    }
    const y = this.mola('altura', teto + pulso, 38, dt);
    q.position.y += Math.min(y, teto) * ik;
    this.chao.position.y = .015 + solo * ik; this.chao.scale.setScalar(1 - alto * ik * .85);
    for (const e of this.pe) {
      const i = e.s < 0 ? 'E' : 'D', v = e.ponto; v.y -= q.position.y;
      // Duas partes de 38,5 cm. Compensa no tornozelo para manter o solado plano.
      const dobra = Math.acos(limita(v.length() / .77, 0, 1));
      e.giro.setFromEuler(new T.Euler(-Math.atan2(v.z, Math.hypot(v.x, v.y)) - dobra, 0, Math.atan2(v.x, -v.y), 'ZXY'));
      e.giro.premultiply(q.quaternion.clone().invert());
      e.o.rotation.set(g(this.a['p' + i]), 0, 0); e.o.quaternion.slerp(e.giro, ik);
      e.j.rotation.x = T.MathUtils.lerp(g(this.a['j' + i]), 2 * dobra, ik);
      e.giro.copy(q.quaternion).multiply(e.o.quaternion).multiply(e.j.quaternion).invert();
      e.a.rotation.set(e.rolo, 0, 0); e.giro.multiply(e.a.quaternion); e.a.quaternion.identity().slerp(e.giro, ik);
    }
  }
}
export const ALTURA_QUADRIL = QUADRIL;
