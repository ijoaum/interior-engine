// Vegetação: folhas em cartões sobre as copas, folíolos nas palmeiras, grama e cobertura de chão, tudo com vento.
// Lê a cena pronta (S.fixos e S.solidos) e põe o que cria em F.grupo. O sorteio usa S.e.codigo: mesmo código, mesmo jardim.
const COPAS = ['#4f7f45', '#5f9150', '#40703c', '#5a8a4a', '#6d9c55', '#497a42', '#47764a', '#568758', '#3a6640', '#c9607a'], FRONDES = ['#5c9150/folha', '#4c8047/folha'], FLOR = '#c9607a';
const VERDE_CHAO = { '#86a76a': .25, '#88a36d': .19, '#86a06c': .2 };        // cor do terreno com grama → altura do chão
const BLOCO = 14, LADO = 36, PASSO = .125;       // blocos da grama e das folhas, malha do mapa de chão, em metros
const nomeDe = o => (o.userData.inteiro || o.material).name;
function sorteio(txt) {
  let h = 2166136261; for (const c of txt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const n = () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { n, de: (a, b) => a + n() * (b - a), um: l => l[Math.floor(n() * l.length)] };
}
function ruido(x, y, s = 0) {
  const g = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 144665) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
}
const suave = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

/* ---------- Shaders ---------- */
const VENTO = `
uniform float uTempo; uniform vec2 uVento; uniform float uNivel; uniform vec3 uEu;
vec3 ventoVeg(vec3 p) { float f = length(uVento) + .001; vec2 n = uVento / f; float a = dot(p.xz, n);
  float raj = .5 + .5 * sin(a * .13 - uTempo * .8 + sin(p.z * .07 + p.x * .03 + uTempo * .23) * 1.7);
  float k = f * (raj * .8 + (.25 + raj * .6) * (sin(a * .6 - uTempo * 1.9) * .5 + sin(p.x * .9 + p.z * 1.3 + uTempo * 2.7) * .25));
  return vec3(n.x * k, -abs(k) * .12, n.y * k); }
float pesoVeg(float y) { return .02 + .024 * clamp(y - .8, 0., 12.); }
`;
// Tamanho de um pixel em metros naquele ponto, para câmera ortográfica ou de perspectiva. K: quanto da grama aparece
const LOD = `
uniform float uAltura; uniform vec4 uVeg;      // uVeg: começo e fim da perda da grama, escala das folhas, começo da perda das folhas
float metroPixel(vec3 w) { vec4 c = projectionMatrix * viewMatrix * vec4(w, 1.); return 2. * c.w / (projectionMatrix[1][1] * uAltura); }
float fatorLod(float m) { return 1. - smoothstep(uVeg.x, uVeg.y, m); }
float folhasLod(float m) { return 1. - .5 * smoothstep(uVeg.w, uVeg.w * 3., m); }
`;
const SOL = `
#if NUM_DIR_LIGHTS > 0
  { vec3 luzV = directLight.direction; float contra = pow(max(dot(-geometryViewDir, luzV), 0.), 2.) * .9 + max(dot(-normal, luzV), 0.) * .32 + .1;
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.15, 1.2, .45) * contra * TRANS * RECIPROCAL_PI; }
#endif
`;
// Depois daqui o vértice já está no mundo: os trechos seguintes não devem aplicar a matriz da instância outra vez
const NO_MUNDO = (corpo) => `vec3 transformed; { vec3 w = (instanceMatrix * vec4(position, 1.)).xyz; ${corpo} transformed = w; }
#undef USE_INSTANCING
#undef USE_BATCHING`;
const FOLHA_V = `vec3 c = instanceMatrix[3].xyz; w = c + (w - c) * uVeg.z * ESCALA; vec3 v = ventoVeg(c); float fase = aNormal.w * 40. + c.x * 3.;
  w += v * pesoVeg(c.y); vec3 q = w - c; w += vec3(sin(uTempo * 4.1 + fase), sin(uTempo * 5.3 + fase * 1.7), cos(uTempo * 4.7 + fase)) * dot(q, q) * (.1 + .16 * length(v)); vUvF = vec2((uv.x + aLado) * .5, uv.y);`;
const FOLHA_F = `vec4 tx = texture2D(uFolhas, vUvF); float pxF = max(fwidth(vUvF.x) * 1024., fwidth(vUvF.y) * 512.); diffuseColor.a = clamp(tx.g * (1. + max(0., log2(pxF)) * .22), 0., 1.);`;

function texturaFolhas(T) {       // vermelho: tom; verde: recorte. Sem transparência no canvas, para o mipmap não clarear a borda
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), R = sorteio('folhas'); g.fillStyle = 'rgb(105,0,0)'; g.fillRect(0, 0, 1024, 512);
  const folha = (x, y, a, L, tom, larg) => { g.save(); g.translate(x, y); g.rotate(a); for (const [s, k] of [[1, 1], [-1, .8]]) { g.fillStyle = `rgb(${tom * k | 0},255,0)`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .25, s * L * larg, L * .7, s * L * larg * .85, L, 0); g.lineTo(0, 0); g.fill(); } g.strokeStyle = `rgb(${Math.min(255, tom * 1.18) | 0},255,0)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .92, 0); g.stroke(); g.restore(); };
  for (const v of [0, 1]) { const X = 256 + v * 512, n = v ? 120 : 96; for (let i = 0; i < n; i++) { const u = i / n, a = R.n() * 6.283, d = (1 - u) * 178 * Math.sqrt(R.de(.35, 1)), L = R.de(44, 66) * (v ? .9 : 1); folha(X + Math.cos(a) * d, 256 + Math.sin(a) * d, a + R.de(-.7, .7), L, 100 + u * 80 + R.de(-22, 40), v ? .27 : .36); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 4; return t;
}
function texturaChao(T) {      // quatro desenhos: margarida, flor de cinco pétalas, trevo, folha seca. Aqui a cor vale; a instância só tinge
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'), em = (i, f) => { g.save(); g.translate(64 + i * 128, 64); f(); g.restore(); }, petala = (n, d, a, b, cor) => { for (let i = 0; i < n; i++) { g.save(); g.rotate(i / n * 6.283); g.fillStyle = cor(i); g.beginPath(); g.ellipse(d, 0, a, b, 0, 0, 7); g.fill(); g.restore(); } }, miolo = (r, cor) => { g.fillStyle = cor; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  em(0, () => { petala(11, 34, 24, 8, i => i % 2 ? '#fff' : '#e6e6ea'); miolo(15, '#e8b32c'); }); em(1, () => { petala(5, 30, 27, 21, i => i % 2 ? '#fff' : '#e2e2e2'); miolo(11, '#f4d968'); });
  em(2, () => { petala(3, 28, 25, 23, () => '#fff'); petala(3, 24, 14, 5, () => '#d5e8c8'); }); em(3, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-54, 4); g.bezierCurveTo(-24, -40, 26, -34, 54, 0); g.bezierCurveTo(26, 30, -20, 34, -54, 4); g.fill(); g.strokeStyle = '#a9a196'; g.lineWidth = 4; g.beginPath(); g.moveTo(-52, 4); g.lineTo(48, 0); g.stroke(); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export function cria(F) {
  const { T, S, Q } = F, M = new T.Matrix4(), qt = new T.Quaternion(), qg = new T.Quaternion(), P = new T.Vector3(), E = new T.Vector3(), N = new T.Vector3(), Z = new T.Vector3(0, 0, 1), Y = new T.Vector3(0, 1, 0), cor = new T.Color();
  const uAltura = { value: 760 }, uFolhas = { value: texturaFolhas(T) }, uVeg = { value: new T.Vector4() }, grupo = new T.Group(); grupo.name = 'vegetacao'; F.grupo.add(grupo);
  let chave = null, nivelFeito = -1, feitas = [], grama = [], folhas = [], planos = null, plantas = null;

  /* ---------- Materiais ---------- */
  const faz = (m, id, mexe) => { m.name = 'fx-' + id; m.onBeforeCompile = s => { F.injeta(s); s.uniforms.uAltura = uAltura; s.uniforms.uFolhas = uFolhas; s.uniforms.uVeg = uVeg; mexe(s); }; m.customProgramCacheKey = () => 'veg-' + id; return m; };
  const troca = (s, onde, l) => { for (const [a, b] of l) s[onde] = s[onde].replace(`#include <${a}>`, b); };
  const normal = n => [['beginnormal_vertex', 'vec3 objectNormal = vec3(0., 1., 0.);'], ['defaultnormal_vertex', `vec3 transformedNormal = normalize((viewMatrix * vec4(${n}, 0.)).xyz);`]];
  const reta = ['normal_fragment_begin', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'];
  const mFolha = faz(new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: .5 }), 'folha', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute vec4 aNormal; attribute float aLado, aOrdem; varying vec2 vUvF; varying float vAo;' + VENTO + LOD], ...normal('aNormal.xyz'), ['begin_vertex', NO_MUNDO('float fl = folhasLod(metroPixel(instanceMatrix[3].xyz)); ' + FOLHA_V.replace('ESCALA', 'inversesqrt(fl) * (1. - smoothstep(fl - .06, fl, aOrdem * .94))') + ' vAo = aNormal.w;')]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nuniform sampler2D uFolhas; varying vec2 vUvF; varying float vAo;'], ['alphamap_fragment', FOLHA_F + ' diffuseColor.rgb *= mix(.5, 1.45, tx.r) * mix(.4, 1.1, vAo);'], reta, ['lights_fragment_end', '#include <lights_fragment_end>\n' + SOL.replace('TRANS', '(.35 + .65 * vAo)')]]);
  });
  const mSombra = faz(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide, alphaTest: .5 }), 'sombra', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute vec4 aNormal; attribute float aLado; varying vec2 vUvF;' + VENTO + LOD], ['begin_vertex', NO_MUNDO(FOLHA_V.replace('ESCALA', '1.32'))]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nuniform sampler2D uFolhas; varying vec2 vUvF;'], ['alphamap_fragment', FOLHA_F]]);
  });
  const mFronde = faz(new T.MeshLambertMaterial({ side: T.DoubleSide }), 'fronde', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute vec4 aNormal; varying float vAo;' + VENTO], ...normal('aNormal.xyz'), ['begin_vertex', NO_MUNDO('w += ventoVeg(w) * pesoVeg(w.y) * .8; w.y += sin(uTempo * 3.3 + aNormal.w * 30.) * .06 * position.y; vAo = .55 + position.y * .6;')]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nvarying float vAo;'], ['color_fragment', '#include <color_fragment>\n diffuseColor.rgb *= vAo;'], reta, ['lights_fragment_end', '#include <lights_fragment_end>\n' + SOL.replace('TRANS', '.8')]]);
  });
  const mGrama = faz(new T.MeshLambertMaterial({ side: T.DoubleSide }), 'grama', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute float aOrdem; attribute vec2 aFio; varying float vH;' + VENTO + LOD], ...normal('normalize(vec3(aFio.x * .5, 1.6, aFio.y * .5))'),
      ['begin_vertex', NO_MUNDO(`vec3 c = instanceMatrix[3].xyz; float mp = metroPixel(c), k = fatorLod(mp), some = smoothstep(aOrdem - .12, aOrdem + .02, k * 1.12 - .12), h = position.y; vH = h;
        float larg = max(1. + smoothstep(.03, .1, mp), inversesqrt(max(k, .35))); w = c + (w - c) * vec3(larg, some, larg); float alto = length(instanceMatrix[1].xyz) * some;
        w += ventoVeg(c) * h * h * alto * .75; vec2 q = w.xz - uEu.xz; float d = length(q), pisa = (1. - smoothstep(.15, .75, d)) * step(abs(uEu.y - c.y), 1.2); w.xz += q / max(d, .05) * pisa * h * .2; w.y -= pisa * h * alto * .72; if (some < .02) w = c - vec3(0., .5, 0.);`)]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nvarying float vH;'], ['color_fragment', '#include <color_fragment>\n diffuseColor.rgb *= mix(.52, 1.28, vH);'], reta, ['lights_fragment_end', '#include <lights_fragment_end>\n' + SOL.replace('TRANS', '(.6 * vH)')]]);
  });
  const chaoV = `vec3 c = instanceMatrix[3].xyz; float some = smoothstep(aOrdem - .15, aOrdem + .02, (1. - smoothstep(uVeg.x * 1.67, uVeg.y, metroPixel(c))) * 1.17 - .15); w = c + (w - c) * some;`;
  const mChao = faz(new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: .5, map: texturaChao(T) }), 'chao', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute float aOrdem; attribute float aLado;' + VENTO + LOD], ...normal('vec3(0., 1., 0.)'), ['uv_vertex', '#include <uv_vertex>\n vMapUv = vec2((uv.x + aLado) * .25, uv.y);'], ['begin_vertex', NO_MUNDO(chaoV + ' if (aLado < 1.5) { w += ventoVeg(c) * .1; vec2 q = w.xz - uEu.xz; w.y -= (1. - smoothstep(.15, .7, length(q))) * step(abs(uEu.y - c.y), 1.2) * .12; }')]]);
    troca(s, 'fragmentShader', [reta]);
  });
  const mPedra = faz(new T.MeshLambertMaterial({ flatShading: true }), 'pedra', s => { troca(s, 'vertexShader', [['common', '#include <common>\nattribute float aOrdem;' + VENTO + LOD], ['begin_vertex', NO_MUNDO(chaoV)]]); });
  const mMiolo = faz(new T.MeshLambertMaterial({ vertexColors: true }), 'miolo', s => { troca(s, 'vertexShader', [['common', '#include <common>\n' + VENTO], ['begin_vertex', '#include <begin_vertex>\n transformed += ventoVeg(transformed) * pesoVeg(transformed.y);']]); });
  // As folhas originais das palmeiras escurecem e balançam junto com os folíolos. Com a qualidade em 0 ficam como eram
  function miolos() {
    for (const c of FRONDES) {
      const m = F.materiais.get(c); if (!m || m.onBeforeCompile.veg) continue; const antes = m.onBeforeCompile, id = m.customProgramCacheKey();
      const f = function (s, r) {
        antes.call(this, s, r); F.injeta(s); if (s.vertexShader.includes('ventoVeg(')) return; const v = VENTO.replace(/uniform (\w+) (\w+);/g, (t, tipo, n) => new RegExp(`uniform\\s+\\w+\\s+${n}\\s*;`).test(s.vertexShader) ? '' : t);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + v).replace('#include <begin_vertex>', `#include <begin_vertex>\n if (uNivel > .5) transformed += ventoVeg(transformed) * pesoVeg(transformed.y) * .8;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (/uniform\s+float\s+uNivel\s*;/.test(s.fragmentShader) ? '' : 'uniform float uNivel;')).replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= uNivel > 1.5 ? .6 : uNivel > .5 ? .7 : 1.;`);
      };
      f.veg = true; m.onBeforeCompile = f; m.customProgramCacheKey = () => id + '|veg'; m.needsUpdate = true;
    }
  }

  /* ---------- Formas ---------- */
  const gFolha = new T.PlaneGeometry(1, 1, 2, 1), pf = gFolha.attributes.position; for (let i = 0; i < pf.count; i++) pf.setZ(i, pf.getX(i) ? -.16 : .06);
  // De longe e na sombra, o fim do índice desenha a mesma forma com menos triângulos: [começo, tamanho] em drawRange
  const grosso = (g, l) => { const n = g.index.count; g.setIndex([...g.index.array, ...l]); g.userData.faixas = [[0, n], [n, l.length]]; return g; }, faixa = (m, i) => { const f = m.geometry.userData.faixas[i]; m.geometry.setDrawRange(f[0], f[1]); }; grosso(gFolha, [0, 3, 2, 3, 5, 2]);
  const geo = (pos, ind, mais = {}) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(pos.length), 3)); /* sem normal, o three troca para faces planas e o vNormal some; a de verdade vem de aNormal */ for (const k in mais) g.setAttribute(k, new T.Float32BufferAttribute(...mais[k])); g.setIndex(ind); return g; };
  const gFronde = geo([-.5, 0, 0, .5, 0, 0, -.42, .55, -.05, .42, .55, -.05, 0, 1, -.3], [0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const gGrama = (() => { const R = sorteio('tufo'), p = [], ind = [], fio = [], n = 8; for (let i = 0; i < n; i++) { const g = R.n() * 6.283, d = Math.sqrt(R.n()) * .17, x = Math.cos(g) * d, z = Math.sin(g) * d, a = R.n() * 6.283, L = R.de(.6, 1), w = R.de(.011, .018), cai = R.de(.03, .14), vx = Math.cos(a), vz = Math.sin(a), b = i * 5; for (const [h, l, c] of [[0, w, 0], [0, -w, 0], [.55, w * .8, .3], [.55, -w * .8, .3], [1, 0, 1]]) { p.push(x - vz * l + vx * cai * c, h * L, z + vx * l + vz * cai * c); fio.push(vx, vz); } ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); } return grosso(geo(p, ind, { aFio: [fio, 2] }), Array.from({ length: n }, (_, i) => [i * 5, i * 5 + 1, i * 5 + 4]).flat()); })();
  const gChao = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), gPedra = new T.IcosahedronGeometry(1, 0);
  // Junta as instâncias por bloco. l: { m: matriz, c: cor, ...atributos }; os que têm ordem são embaralhados pela ordem
  function malhas(base, mat, blocos, atrs, ajeita) {
    const saida = []; for (const l of blocos.values()) {
      const n = l.length, g = new T.BufferGeometry(); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.setIndex(base.index); g.userData.faixas = base.userData.faixas; if (g.userData.faixas) g.setDrawRange(...g.userData.faixas[0]); const im = new T.InstancedMesh(g, mat, n); im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      l.forEach((a, i) => { im.instanceMatrix.array.set(a.m, i * 16); im.instanceColor.array.set(a.c, i * 3); });
      for (const [k, t] of Object.entries(atrs)) { const v = new Float32Array(n * t); l.forEach((a, i) => { if (t === 1) v[i] = a[k]; else v.set(a[k], i * t); }); g.setAttribute(k, new T.InstancedBufferAttribute(v, t)); }
      im.computeBoundingSphere(); im.boundingSphere.radius += .6; const caixa = im.userData.caixa = new T.Box3(); for (const a of l) caixa.expandByPoint(P.set(a.m[12], a.m[13], a.m[14])); caixa.expandByScalar(.4); im.receiveShadow = true; im.matrixAutoUpdate = false; im.raycast = () => { }; ajeita?.(im); grupo.add(im); feitas.push(im); saida.push(im);
    } return saida;
  }
  const poe = (mapa, lado, x, z, i) => { const k = Math.floor(x / lado) + ',' + Math.floor(z / lado); let l = mapa.get(k); if (!l) mapa.set(k, l = []); l.push(i); };
  const matriz = (x, y, z, q, a, b, c) => M.compose(P.set(x, y, z), q, E.set(a, b, c)).toArray();
  const pinta = (hex, dh, ds, dl) => { cor.set(hex).offsetHSL(dh, ds, dl); return [cor.r, cor.g, cor.b]; };

  // Embaralha com sorteio próprio, para o começo da lista ser uma amostra do bloco inteiro
  const ordena = (blocos, nome) => { const R = sorteio(S.e.codigo + nome + 'ordem'); for (const l of blocos.values()) { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(R.n() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } l.forEach((a, i) => { a.aOrdem = i / l.length; }); } };

  /* ---------- Copas, arbustos, sebes e palmeiras ---------- */
  function folhagem(R, v) {
    const leve = !v, dens = [.27, .55, 1][v];
    const blocos = new Map(), copas = [], mp = [], mn = [], mc = [], troncos = S.solidos.filter(s => s.que === 'arvore').slice(0, Q.arvores.length + Q.ruaArvores.length).map(s => s.d), arvores = new Map(), frondes = new Map();
    const cartao = (x, y, z, n, dir, ao, tam, c) => { qt.setFromUnitVectors(Z, dir).multiply(qg.setFromAxisAngle(Z, R.n() * 6.283)); poe(blocos, LADO, x, z, { m: matriz(x, y, z, qt, tam, tam, tam), c, aNormal: [n.x, n.y, n.z, ao], aLado: R.n() < .5 ? 0 : 1 }); };
    for (const o of plantas.children) {
      const nome = o.isMesh && nomeDe(o), p = o.geometry?.attributes.position; if (!p) continue;
      if (COPAS.includes(nome)) for (let i = 0; i + 240 <= p.count; i += 240) {
        let x = 0, y = 0, z = 0, r = 0; for (let j = i; j < i + 240; j++) { x += p.getX(j) / 240; y += p.getY(j) / 240; z += p.getZ(j) / 240; } for (let j = i; j < i + 240; j++) r += Math.hypot(p.getX(j) - x, p.getZ(j) - z) / 240;
        const c = { x, y, z, r: r * 1.24, nome, baixo: y < 1.3 }; copas.push(c); const k = pinta(nome === FLOR ? '#4f7f45' : nome, 0, .04, 0).map(v => v * .36); for (let j = i; j < i + 240; j++) { const a = p.getX(j) - x, b = p.getY(j) - y, d = p.getZ(j) - z, l = Math.hypot(a, b, d) || 1; mp.push(x + a * .84, y + b * .84, z + d * .84); mn.push(a / l, b / l, d / l); mc.push(...k); } if (c.baixo) continue; let t = 0, d = 1e9; troncos.forEach(([a, b], k) => { const e = Math.hypot(a - x, b + z); if (e < d) { d = e; t = k; } }); c.t = t; if (!arvores.has(t)) arvores.set(t, []); arvores.get(t).push(c);
      }
      if (FRONDES.includes(nome)) for (let i = 0; i + 48 <= p.count; i += 48) {      // cada folha: 4 trechos × 2 lados × 6 vértices; o eixo passa pelos dois primeiros de cada quadra
        const eixo = [0, 1, 2, 3].map(j => new T.Vector3().fromBufferAttribute(p, i + j * 12)); eixo.push(new T.Vector3().fromBufferAttribute(p, i + 37)); const n = [11, 17, 24][v], tom = R.de(-.02, .03);
        for (let j = 0; j < n; j++) for (const l of [1, -1]) {
          const u = (j + .6) / n * 3.98, k = Math.floor(u), a = eixo[k], b = eixo[k + 1], c = a.clone().lerp(b, u - k), tg = b.clone().sub(a).normalize(), lat = new T.Vector3().crossVectors(tg, Y).normalize().multiplyScalar(l), dir = lat.clone().multiplyScalar(.9).addScaledVector(tg, .55 + u * .12).addScaledVector(Y, -.42 - R.n() * .2).normalize(), L = (.35 + .75 * Math.sin(Math.min(1, u / 4 + .16) * 2.75)) * R.de(.85, 1.1), nz = new T.Vector3().crossVectors(dir, tg).normalize(); if (nz.y < 0) nz.negate();
          const lado = new T.Vector3().crossVectors(dir, nz); M.makeBasis(lado, dir, nz); const e = M.elements, w = [.2, .14, .1][v]; for (let q = 0; q < 3; q++) { e[q] *= w; e[4 + q] *= L; e[8 + q] *= L; } e[12] = c.x; e[13] = c.y; e[14] = c.z;
          poe(frondes, LADO, c.x, c.z, { m: M.toArray(), c: pinta(nome.split('/')[0], tom + R.de(-.012, .012), .06, R.de(-.03, .06)), aNormal: [nz.x * .6, nz.y * .6 + .4, nz.z * .6, R.n()] });
        }
      }
    }
    for (const c of copas) {
      const irmas = arvores.get(c.t) || [c], g = c.baixo ? [c] : irmas, cx = g.reduce((s, a) => s + a.x, 0) / g.length, cz = g.reduce((s, a) => s + a.z, 0) / g.length, y0 = Math.min(...g.map(a => a.y - a.r * .8)), y1 = Math.max(...g.map(a => a.y + a.r * .8)), cy = y0 + (y1 - y0) * .35, tam = (c.baixo ? .46 : .58 + c.r * .15), n = Math.round(4 * Math.PI * c.r * c.r * (c.baixo ? 17 : 14) * dens / (tam * tam * 2.2)) + 6, tom = R.de(-.015, .015);
      for (let i = 0; i < n; i++) {
        const v = R.de(c.baixo ? -.45 : -.82, 1), a = R.n() * 6.283, h = Math.sqrt(1 - v * v); N.set(Math.cos(a) * h, v, Math.sin(a) * h); const f = R.de(.82, 1.12), x = c.x + N.x * c.r * f, y = c.y + N.y * c.r * f * .82, z = c.z + N.z * c.r * f; if (y < .3) continue;
        if (g.some(b => b !== c && Math.hypot(x - b.x, (y - b.y) / .82, z - b.z) < b.r * .78)) continue;       // dentro de outra copa: ninguém vê
        const dir = N.clone().add(new T.Vector3(R.de(-1, 1), R.de(-.8, 1), R.de(-1, 1)).multiplyScalar(.75)).normalize(), n2 = new T.Vector3(x - cx, (y - cy) * 1.15, z - cz).normalize().multiplyScalar(.55).addScaledVector(N, .65).normalize();
        const alto = (y - y0) / (y1 - y0), ao = Math.min(1, Math.max(0, .12 + suave(-.05, .95, alto) * .55 + (N.y * .5 + .5) * .3 + (f - .95) * 1.1)), flor = c.nome === FLOR && R.n() < .62;
        cartao(x, y, z, n2, dir, ao, tam * R.de(.8, 1.25), flor ? pinta(R.um(['#d8597f', '#c9487a', '#e07a98']), R.de(-.02, .02), .05, R.de(-.03, .06)) : pinta(c.nome === FLOR ? '#4f7f45' : c.nome, tom + R.de(-.025, .012) - alto * .012, .07 + R.de(-.05, .06), R.de(-.045, .03) + alto * .035));
      }
    }
    for (const [a, b, tipo] of Q.cercas) if (tipo === 'sebe') {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; for (let i = 0, n = L * [20, 42, 75][v]; i < n; i++) { const u = R.n() * L, topo = R.n() < .3, l = R.n() < .5 ? 1 : -1, w = topo ? R.de(-.45, .45) : l * R.de(.42, .52), y = topo ? R.de(2.24, 2.36) : R.de(.35, 2.3), x = a[0] + ux * u - uy * w, z = -(a[1] + uy * u + ux * w); N.set(topo ? 0 : -uy * l, topo ? 1 : .25, topo ? 0 : -ux * l).normalize(); const dir = N.clone().add(new T.Vector3(R.de(-.6, .6), R.de(-.5, .6), R.de(-.6, .6))).normalize(); cartao(x, y, z, N, dir, .25 + y / 3.2, R.de(.36, .5), pinta('#4f7d47', R.de(-.02, .015), .06, R.de(-.03, .04))); }
    }
    // O miolo é a copa original, menor e escura. A original sai da vista por camada, e não por `visible`, para continuar no GLB
    const gm = new T.BufferGeometry(); gm.setAttribute('position', new T.Float32BufferAttribute(mp, 3)); gm.setAttribute('normal', new T.Float32BufferAttribute(mn, 3)); gm.setAttribute('color', new T.Float32BufferAttribute(mc, 3)); ordena(blocos, 'folhas'); const miolo = new T.Mesh(gm, mMiolo); miolo.castShadow = miolo.receiveShadow = true; miolo.raycast = () => { }; grupo.add(miolo); feitas.push(miolo);
    folhas = malhas(gFolha, mFolha, blocos, { aNormal: 4, aLado: 1, aOrdem: 1 }, m => {
      let n = 0, d = 0; m.castShadow = true; m.customDepthMaterial = mSombra; m.userData.total = m.count;
      m.onBeforeShadow = () => { n = m.count; d = m.geometry.drawRange.start; m.count = Math.ceil(m.userData.total * .55); faixa(m, 1); }; m.onAfterShadow = () => { m.count = n; faixa(m, d ? 1 : 0); };
    }); malhas(gFronde, mFronde, frondes, { aNormal: 4 });
    return copas;
  }

  /* ---------- Onde há grama ---------- */
  function mapaChao() {      // a peça mais alta do terreno em cada quadradinho diz se ali é grama; obstáculos e construções apagam
    const [x0, y0, x1, y1] = Q.base, W = Math.ceil((x1 - x0) / PASSO), H = Math.ceil((y1 - y0) / PASSO), alt = new Float32Array(W * H).fill(-9), tipo = new Uint8Array(W * H), nomes = Object.keys(VERDE_CHAO), ix = x => Math.floor((x - x0) / PASSO), iy = y => Math.floor((y - y0) / PASSO);
    const tri = (a, b, c, h, t) => { const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-6) return; const i1 = Math.min(W - 1, ix(Math.max(a[0], b[0], c[0]))), j1 = Math.min(H - 1, iy(Math.max(a[1], b[1], c[1]))), i0 = Math.max(0, ix(Math.min(a[0], b[0], c[0]))); for (let j = Math.max(0, iy(Math.min(a[1], b[1], c[1]))); j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + .5) * PASSO, y = y0 + (j + .5) * PASSO, u = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area, v = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const k = j * W + i; if (h >= alt[k]) { alt[k] = h; tipo[k] = t; } } };
    for (const [gi, g] of S.fixos.slice(0, 4).entries()) if (gi !== 2) g.traverse(o => {
      const p = o.isMesh && o.geometry.attributes.position; if (!p) return; const t = gi ? 0 : nomes.indexOf(nomeDe(o)) + 1, idx = o.geometry.index, n = idx ? idx.count : p.count, v = i => { i = idx ? idx.getX(i) : i; return [p.getX(i), -p.getZ(i), p.getY(i)]; };
      for (let i = 0; i < n; i += 3) { const a = v(i), b = v(i + 1), c = v(i + 2), h = Math.max(a[2], b[2], c[2]); if (h < .5 && h - Math.min(a[2], b[2], c[2]) < .02) tri(a, b, c, h, t); }
    });
    const apaga = (a, b, c, d, f) => { for (let j = Math.max(0, iy(b)); j <= Math.min(H - 1, iy(d)); j++) for (let i = Math.max(0, ix(a)); i <= Math.min(W - 1, ix(c)); i++) if (!f || f(x0 + (i + .5) * PASSO, y0 + (j + .5) * PASSO)) tipo[j * W + i] = 0; }, e = .12;
    for (const { t, d } of S.solidos) if (t === 'caixa') apaga(d[0] - e, d[1] - e, d[2] + e, d[3] + e); else if (t === 'circulo') apaga(d[0] - d[2], d[1] - d[2], d[0] + d[2], d[1] + d[2], (x, y) => Math.hypot(x - d[0], y - d[1]) < d[2]); else { const [a, b, c, f, w] = d, r = w / 2 + e, L = (c - a) ** 2 + (f - b) ** 2 || 1; apaga(Math.min(a, c) - r, Math.min(b, f) - r, Math.max(a, c) + r, Math.max(b, f) + r, (x, y) => { const u = Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (f - b)) / L)); return Math.hypot(x - a - u * (c - a), y - b - u * (f - b)) < r; }); }
    for (const B of [...Q.predios, ...Q.baixos]) { if (B.c) { apaga(B.c[0] - .25, B.c[1] - .25, B.c[2] + .25, B.c[3] + .25); continue; } const p = B.p, xs = p.map(q => q[0]), ys = p.map(q => q[1]); apaga(Math.min(...xs) - .3, Math.min(...ys) - .3, Math.max(...xs) + .3, Math.max(...ys) + .3, (x, y) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, f] = p[j]; if (b > y !== f > y && x < (c - a) * (y - b) / (f - b) + a) d = !d; } return d; }); }
    const em = (x, y) => { const i = ix(x), j = iy(y); return i < 0 || j < 0 || i >= W || j >= H ? 0 : tipo[j * W + i]; };
    return { x0, y0, x1, y1, nomes, altura: (x, y) => { const i = ix(x), j = iy(y); return i < 0 || j < 0 || i >= W || j >= H ? -9 : alt[j * W + i]; }, em, folga: (x, y, r) => em(x, y) && em(x - r, y) && em(x + r, y) && em(x, y - r) && em(x, y + r) };
  }
  function gramado(R, v, copas) {
    const leve = !v;
    const mapa = mapaChao(), blocos = new Map(), chao = new Map(), pedras = new Map(), d = [.4, .27, .2][v], tons = ['#7fa556', '#6f9a4c', '#8fae5f', '#a3b066'];
    const solta = (x, y, h, i, tam, c, incl = .5) => { N.set(R.de(-incl, incl), 1, R.de(-incl, incl)).normalize(); qt.setFromUnitVectors(Y, N).multiply(qg.setFromAxisAngle(Y, R.n() * 6.283)); poe(chao, LADO, x, -y, { m: matriz(x, h, -y, qt, tam, tam, tam), c, aLado: i, aOrdem: R.n() * .8 }); };
    const pedra = (x, y, h, s) => { qt.setFromAxisAngle(Y, R.n() * 6.283); poe(pedras, LADO, x, -y, { m: matriz(x, h + s * .2, -y, qt, s * R.de(.8, 1.4), s * .6, s), c: pinta(R.um(['#a29c90', '#8b8579', '#b9b2a4', '#7d776d']), 0, 0, R.de(-.05, .05)), aOrdem: R.n() * .8 }); };
    for (let y = mapa.y0; y < mapa.y1; y += d) for (let x = mapa.x0; x < mapa.x1; x += d) {
      if (!mapa.em(x, y)) continue; const X = x + R.n() * d, Yy = y + R.n() * d, sorte = R.n(); if (!mapa.folga(X, Yy, .13)) continue; const h = mapa.altura(X, Yy), m1 = ruido(X * .22, Yy * .22, 1), m2 = ruido(X * .9, Yy * .9, 2), m3 = ruido(X * .5, Yy * .5, 3), ralo = suave(.18, .42, m2 * .6 + m1 * .4);
      if (sorte < .35 + .65 * ralo) { qt.setFromAxisAngle(Y, R.n() * 6.283); const alto = (.13 + .13 * m1 + .1 * m2 * m2) * R.de(.75, 1.2), l = [1.7, 1.3, 1.05][v] * R.de(.85, 1.2), i = Math.min(2.999, Math.max(0, m1 * 2.4 + m3 * 1.2 - .3)), a = tons[Math.floor(i)], b = tons[Math.floor(i) + 1]; cor.set(a).lerp(new T.Color(b), i % 1).offsetHSL(R.de(-.012, .012), 0, R.de(-.035, .025)); poe(blocos, BLOCO, X, -Yy, { m: matriz(X, h - .01, -Yy, qt, l, alto, l), c: [cor.r, cor.g, cor.b], aOrdem: 0 }); }
      const k = [2, 1.4, 1][v], f = ruido(X * .35, Yy * .35, 7), g = ruido(X * .28, Yy * .28, 9), s = R.n();
      if (f > .66 && s < (f - .6) * .9 * k) { const t = Math.floor(ruido(X * .12, Yy * .12, 11) * 3.99); solta(X, Yy, h + R.de(.17, .3), t === 1 || t === 3 ? 1 : 0, R.de(.09, .15), pinta(['#ffffff', '#f2c43c', '#fff4d8', '#c98be0'][t], 0, 0, R.de(-.04, 0))); }
      else if (g > .62 && s < (g - .56) * 1.6 * k) solta(X, Yy, h + R.de(.08, .17), 2, R.de(.09, .15), pinta('#5f9a4a', R.de(-.02, .02), 0, R.de(-.03, .07)), .35);
      else if (s > 1 - .006 * k - (1 - ralo) * .03) pedra(X, Yy, h, R.de(.02, .06));
    }
    // Folhas secas caídas: mais perto do tronco, também na calçada
    for (const c of copas) if (!c.baixo) for (let i = 0, n = c.r * (leve ? 3 : 9); i < n; i++) { const a = R.n() * 6.283, r = c.r * 1.5 * Math.sqrt(R.n()), x = c.x + Math.cos(a) * r, y = -c.z + Math.sin(a) * r, h = mapa.altura(x, y); if (h < .14 || h > .3) continue; const v = mapa.em(x, y); solta(x, y, h + (v ? R.de(.05, .16) : .015), 3, R.de(.1, .19), pinta(R.um(['#b98544', '#a4692f', '#c9a14e', '#8c6a3c', '#93984c']), 0, 0, R.de(-.05, .05)), v ? .5 : .12); }
    for (const l of blocos.values()) { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(R.n() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } l.forEach((a, i) => { a.aOrdem = i / l.length; }); }
    for (const p of [chao, pedras]) for (const l of p.values()) l.sort((a, b) => a.aOrdem - b.aOrdem);
    grama = [...malhas(gGrama, mGrama, blocos, { aOrdem: 1 }), ...malhas(gChao, mChao, chao, { aOrdem: 1, aLado: 1 }), ...malhas(gPedra, mPedra, pedras, { aOrdem: 1 })]; for (const m of grama) m.userData.total = m.count;
  }

  function limpa() { for (const m of feitas) { grupo.remove(m); for (const k of ['position', 'normal', 'uv', 'aFio']) m.geometry.deleteAttribute(k); m.geometry.setIndex(null); m.geometry.dispose(); m.dispose?.(); } feitas = []; grama = []; folhas = []; }
  function monta() {
    miolos(); const n = F.nivel, v = n < 2 ? 0 : F.q?.vegetacao ?? 2; uVeg.value.set(...[[.012, .11, 1.55, .035], [.014, .12, 1.24, .03], [.018, .15, 1, .035]][v]); for (const o of S.fixos.find(g => g.name === 'plantas')?.children || []) if (o.isMesh && COPAS.includes(nomeDe(o))) o.layers.mask = n ? 0 : 1; if (!n || chave === S.fixos && nivelFeito === v) return; limpa(); chave = S.fixos; nivelFeito = v; plantas = S.fixos.find(g => g.name === 'plantas'); if (!plantas) return; planos = undefined;
    const copas = folhagem(sorteio(S.e.codigo + 'folhas'), v); gramado(sorteio(S.e.codigo + 'grama'), v, copas); F.sombra();
  }
  // As folhas são cortadas pelos mesmos planos que a cena usa nas árvores quando um prédio está aberto
  function cortes() {
    const o = plantas?.children.find(m => m.isMesh); if (!o) return; const p = o.material.clippingPlanes || null; if (p === planos) return; planos = p;
    for (const m of [mFolha, mSombra, mFronde, mMiolo]) { m.clippingPlanes = p; m.clipIntersection = o.material.clipIntersection; m.clipShadows = o.material.clipShadows; m.needsUpdate = true; }
  }
  return {
    refez: monta, nivel: monta,
    passo() {
      cortes(); const c = S.cam, H = S.canvas.clientHeight || 1; uAltura.value = H; const base = 2 / (c.projectionMatrix.elements[5] * H), campo = c.isPerspectiveCamera;
      const u = uVeg.value, perto = m => base * (campo ? Math.max(.1, m.userData.caixa.distanceToPoint(c.position)) : 1);
      for (const m of grama) { const mp = perto(m), f = m.geometry.userData.faixas, k = 1 - suave(f ? u.x : u.x * 1.67, u.y, mp); m.count = Math.min(m.userData.total, Math.ceil(m.userData.total * Math.max(0, k * 1.17 - .02))); m.visible = k > .01; if (f) faixa(m, mp > .007 || !nivelFeito ? 1 : 0); }
      for (const m of folhas) { const mp = perto(m); m.count = Math.min(m.userData.total, Math.ceil(m.userData.total * 1.07 * (1 - .5 * suave(u.w, u.w * 3, mp)))); faixa(m, mp > .02 || !nivelFeito ? 1 : 0); }
    }
  };
}
