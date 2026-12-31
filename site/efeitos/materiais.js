// Materiais do quarteirão: textura procedural, desgaste, interior das janelas, água da chuva e pele. Tudo em espaço de mundo,
// porque as malhas só têm posição e normal. Cada cor pertence a uma família, e cada família é um único programa de shader.
import * as T from 'three';

const VIDROS = ['#5f7785', '#6d8794', '#54697a', '#7c95a0', '#4b5f6e'];
const REBOCO = 0, CALCADA = 1, ASFALTO = 2, TELHA = 3, MADEIRA = 4, METAL = 5, JANELA = 6, GRAMA = 7, CARRO = 8, VIDRO = 9, PISO = 10, FAIXA = 11;
const GRUPOS = [
  [CALCADA, '#c6c1b5 #e9e2d3'], [ASFALTO, '#55595d #8f9191'], [TELHA, '#c0663f #a65332 #3f7fb3'], [MADEIRA, '#7b6a58'], [JANELA, VIDROS.join(' ')],
  [GRAMA, '#88a36d #86a76a #86a06c'], [CARRO, '#e9e9e6 #c4c8cb #9aa0a5 #3a3e43 #24272b #b23a35 #34537e #d8d3c4'], [VIDRO, '#2c363e #506674'], [FAIXA, '#e2b84a #eceae3 #ecebe6'],
  [METAL, '#f4f4f1 #d6d5ce #b7b6ae #6f7a80 #8c9195 #dfe1df #e4e6e4 #5560a0 #4f7fb0 #f3f2ee #5d6b62 #f4f2ec #d5574b #e9b441 #4aa3c4/folha #6b7b85 #8d9296 #d9dcdc #8fa39a #33373a #e8ecef #b9bdc0 #1d1f21 #f3efdc #a32b28 #fbfaf6'],
  [PISO, '#dedad0 #6f6357 #f3f1ea #dbb98a #b4b1a9 #c6c3ba #a89e8f #c4bbac #94897a #b8ae9f #9f9484 #877d70 #b5ad9c #cbc4b4 #a9a69d #c9bfae #f2efe8']];
const PULA = /^#(4db4cf|66c6dc|9db3a5|4f7d47|639256)|\/vidro/;      // piscina, telas e sebes são de outros módulos

// Ruído ladrilhável: R grão fino, G manchas, BA normal do grão. Os mipmaps levam tudo à média, e o detalhe some de longe.
function ruido(n = 256) {
  let s = 7; const sorte = () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6D2B79F5 | 0, (s >>> 8 & 65535) / 65535);
  const fbm = (p, oitavas) => { const r = new Float32Array(n * n); let peso = 1; for (let o = 0; o < oitavas; o++, p *= 2, peso *= .55) { const g = Float32Array.from({ length: p * p }, sorte), k = p / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x * k, Y = y * k, i = X | 0, j = Y | 0, a = X - i, b = Y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), i1 = (i + 1) % p, j1 = (j + 1) % p * p, j0 = j * p; r[y * n + x] += peso * ((g[j0 + i] * (1 - u) + g[j0 + i1] * u) * (1 - v) + (g[j1 + i] * (1 - u) + g[j1 + i1] * u) * v); } } let a = 1e9, b = -1e9; for (const v of r) { a = Math.min(a, v); b = Math.max(b, v); } return r.map(v => (v - a) / (b - a)); };
  const f = fbm(24, 4), g = fbm(4, 6), d = new Uint8Array(n * n * 4), em = (x, y) => f[(y + n) % n * n + (x + n) % n], c = v => Math.max(0, Math.min(255, 127.5 + v * 420));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; d.set([f[i] * 255, g[i] * 255, c(em(x - 1, y) - em(x + 1, y)), c(em(x, y - 1) - em(x, y + 1))], i * 4); }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Medidas de cada face: posição dentro dela e tamanho, em metros (altura negativa: triângulo). Dão a borda, o peitoril, a fiada de telhas e a célula da janela.
function mede(geo, janela) {
  if (geo.attributes.aQ || geo.index || !geo.attributes.normal) return;
  const p = geo.attributes.position.array, N = geo.attributes.normal.array, n = p.length / 3, q = new Float32Array(n * 4), igual = (a, b) => p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2];
  for (let i = 0; i + 2 < n;) {
    const quad = i + 5 < n && igual(i, i + 3) && igual(i + 2, i + 4), k = quad ? 6 : 3, a = i * 3; let ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2]; const w = Math.hypot(ux, uy, uz) || 1; ux /= w; uy /= w; uz /= w;
    const nx = N[a], ny = N[a + 1], nz = N[a + 2], vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; let h = 0;
    for (let j = i; j < i + k; j++) { const x = p[j * 3] - p[a], y = p[j * 3 + 1] - p[a + 1], z = p[j * 3 + 2] - p[a + 2]; q[j * 4] = x * ux + y * uy + z * uz; h = Math.max(h, q[j * 4 + 1] = x * vx + y * vy + z * vz); }
    let s = 0; if (janela) { s = Math.sin(p[a] * 12.9898 + p[a + 1] * 78.233 + p[a + 2] * 37.719) * 43758.5453; s = Math.floor((s - Math.floor(s)) * 1024) * 32; }
    for (let j = i; j < i + k; j++) { q[j * 4 + 2] = w + s; q[j * 4 + 3] = quad ? h : -h; } i += k;
  }
  geo.setAttribute('aQ', new T.BufferAttribute(q, 4));
}

const PARS = `
uniform sampler2D uRuido; uniform float uTempo, uNoite, uChuva, uMolhado; uniform vec3 uCeuCor, uNevoaCor;
varying vec4 vQ; varying vec3 vMp, vMn;
float mh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 mCeu(vec3 r){ vec3 c=mix(uNevoaCor,uCeuCor,smoothstep(0.,.7,r.y)); c=mix(uNevoaCor*vec3(.42,.43,.45),c,smoothstep(-.75,.15,r.y)); 
#ifdef USE_ENVMAP
  return c*.45;                         // o módulo de céu já reflete por mapa de ambiente e já escurece as cores à noite
#else
  return c*mix(1.,.3,uNoite);
#endif
}
vec2 mPingo(vec2 p){ vec2 s=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(i==0?2.3:3.7)+float(i)*7.3, c=floor(q); float a=mh(c), t=fract(uTempo*(.9+a*.5)+a*9.), l; vec2 d=fract(q)-.5-(vec2(a,mh(c+5.7))-.5)*.4; l=length(d); s+=d/max(l,.01)*sin((l-t*.45)*50.)*smoothstep(.09,0.,abs(l-t*.42))*(1.-t); } return s; }
`;
const CORPO = `
{
  vec3 N=normalize(vMn), V=isOrthographic?-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(vMp-cameraPosition);
  bool deitado=abs(N.y)>.7; vec3 eT=deitado&&FAM!=3?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),N)+vec3(1e-5,0.,0.)), eB=cross(N,eT);
  vec2 p=vec2(dot(vMp,eT),dot(vMp,eB)), nt=vec2(0.); float px=length(fwidth(vMp))*.7, perto=1.-smoothstep(.02,.1,px), nv=clamp(-dot(N,V),0.,1.);
  vec4 fino=texture2D(uRuido,p*.6), macro=texture2D(uRuido,p*.037+vec2(.31,.17)); vec3 c=diffuseColor.rgb; float rug=.88, met=0., poro=.34, m=macro.g-.5, g=fino.r-.5;
  bool quad=vQ.w>0.; float emPe=1.-abs(N.y), chao=vMp.y-.15;
#if FAM==6
  // Sala falsa: o raio de visão entra pelo vidro e acha parede, piso, teto, móvel ou cortina
  float w=mod(vQ.z,32.), id=floor(vQ.z/32.+.001), s1=fract(id*.61803), s2=fract(id*.7549), s3=fract(id*.5698), h=abs(vQ.w), peit=h>1.9?.1:1., prof=2.6+s2*1.4;
  vec3 o=vec3(vQ.xy,0.), d=vec3(dot(V,eT),V.y,max(.03,-dot(V,N))); d.xy+=(1.-step(vec2(1e-4),abs(d.xy)))*1e-4;
  vec3 lo=vec3(-.8,-peit,0.), hi=vec3(w+.8,h+.35,prof), k3=(mix(lo,hi,step(vec3(0.),d))-o)/d; float t=min(k3.x,min(k3.y,k3.z)); vec3 hit=o+d*t;
  vec3 tinta=mix(mix(vec3(.80,.72,.60),vec3(.62,.70,.72),step(.6,s2)),vec3(.78,.55,.44),step(.88,s3)), sala=tinta;
  if(t==k3.y) sala=d.y<0.?mix(vec3(.42,.27,.16),vec3(.55,.52,.47),step(.55,s3)):vec3(.88); else if(t==k3.x) sala*=.86;
#if NIV>1
  if(t==k3.y&&d.y<0.) sala*=.9+.2*step(.5,fract(hit.x*2.2))*perto;
  if(t==k3.z){ vec2 r=abs(hit.xy-vec2(w*(.3+.4*s1),h*.5)); if(r.x<.42&&r.y<.3) sala=r.x>.37||r.y>.25?vec3(.12):mix(vec3(.25,.4,.5),vec3(.75,.45,.25),s3); }
  { vec3 a=vec3(w*(.1+.5*s3)-.5,-peit,prof-.75), b=a+vec3(1.5,.55+.75*s1,.75), t0=(a-o)/d, t1=(b-o)/d, e=min(t0,t1), f=max(t0,t1); float te=max(e.x,max(e.y,e.z)); if(te<min(f.x,min(f.y,f.z))&&te>0.&&te<t){ t=te; hit=o+d*t; sala=mix(vec3(.30,.36,.42),vec3(.48,.30,.19),step(.5,s2))*(te==e.y?1.35:te==e.x?.75:1.); } }
#endif
  float cort=0.; { vec2 q=(o+d*(.14/d.z)).xy; float ab=s2<.3?0.:s3>.86?.52:.1+.26*s1, x=min(q.x,w-q.x)/w; cort=step(x,ab)*step(q.y,h+.1); if(cort>.5){ sala=mix(vec3(.86,.83,.77),mix(vec3(.62,.66,.62),vec3(.72,.52,.42),s1),step(.6,s2));
#if NIV>1
    sala*=.84+.16*mix(.5,.5+.5*sin(q.x*42.),perto);
#endif
    hit=vec3(q,.3); } }
  float luz=step(s1,.46)*smoothstep(.15+s2*.6,.35+s2*.6,uNoite); vec3 dl=hit-vec3(w*.5,h+.1,prof*.45), cl=mix(mix(vec3(1.,.60,.27),vec3(1.,.77,.48),s2),vec3(.45,.62,1.),step(.93,s3));
  float brilho=(.55+.6*s3)/(1.+dot(dl,dl)*.32); if(cort>.5) brilho=.34;
  float fr=.07+.8*pow(1.-nv,3.); vec3 r=reflect(V,N); float nuvem=texture2D(uRuido,r.xy*.23+r.zz*.11+vMp.xy*.004).g;
  totalEmissiveRadiance=(sala*brilho*2.1+.09)*cl*luz+mCeu(r+vec3(0.,(nuvem-.5)*.7,0.))*fr*(1.-.5*luz);
  c=mix(sala*.62*exp(-hit.z*.3),diffuseColor.rgb,.22)*(1.-fr); c*=.72+.28*smoothstep(0.,.22,min(h-vQ.y,min(vQ.x,w-vQ.x))); rug=.14; poro=0.;
#elif FAM==9
  float fr=.09+.8*pow(1.-nv,3.); totalEmissiveRadiance+=mCeu(reflect(V,N))*fr; c*=1.-fr*.5; rug=.12; poro=0.;
#elif FAM==8
  float fr=.045+.75*pow(1.-nv,4.); c*=1.+m*.06; c=mix(c,vec3(.23,.2,.17),smoothstep(.55,.0,vMp.y-.2+g*.3)*.3); totalEmissiveRadiance+=mCeu(reflect(V,N))*fr; rug=.3+g*.1; met=.12; poro=.08; nt=(fino.ba-.5)*.03;
#elif FAM==3
  // Telha capa e canal: ondas ao longo do beiral e fiadas subindo a água
  float longe=1.-smoothstep(.04,.16,px), x=vQ.x/.26, y=vQ.y/.42, fi=floor(y), fy=fract(y), ang=(x)*6.28318; vec2 cel=vec2(floor(x),fi);
  c*=1.+longe*(.17*sin(ang)-.05+(mh(cel)-.5)*.26-.3*smoothstep(.86,1.,fy)); c*=1.+m*.4+g*.2; c=mix(c,vec3(.12,.11,.08),smoothstep(.56,.8,macro.g+g*.25)*.32);
  nt=vec2(-cos(ang)*.5,(fy-.5)*-.22)*longe+(fino.ba-.5)*.3; rug=.8;
#elif FAM==2||FAM==11
  float grao=texture2D(uRuido,p*2.3).r-.5; c*=1.+m*.3+g*.16+grao*.34*perto; nt=(texture2D(uRuido,p*2.3).ba-.5)*.5+(fino.ba-.5)*.2; rug=.9;
#if FAM==2
  vec2 rc=p/vec2(9.,6.), ri=floor(rc), rf=(fract(rc)-.5)*vec2(9.,6.); float ra=mh(ri); vec2 tam=vec2(1.1+ra*8.,.8+mh(ri+3.)*1.3), rd=abs(rf-(vec2(mh(ri+1.),mh(ri+2.))-.5)*2.)-tam; float rm=max(rd.x,rd.y)+g*.12;
  if(ra<.2){ c*=1.-.2*smoothstep(px,-px,rm); c*=1.-.28*smoothstep(.05+px,.02,abs(rm))*(1.-smoothstep(.06,.2,px)); }
  float f=texture2D(uRuido,p*.075).g, linha=(1.-smoothstep(.0,.007+px*.06,abs(f-.5)))*smoothstep(.56,.7,texture2D(uRuido,p*.021+.4).g)*(1.-smoothstep(.03,.13,px)); c*=1.-.42*linha;
#else
  c=mix(c,vec3(.1,.105,.11),smoothstep(.5,.72,fino.r*.6+macro.r*.45)*.55); rug=.7;
#endif
#elif FAM==7
  c*=1.+m*.5+g*.45; c=mix(c,c*vec3(1.22,1.05,.62),smoothstep(.5,.75,texture2D(uRuido,p*.09).g)*.45); nt=(fino.ba-.5)*.9; rug=.95; poro=.2;
#elif FAM==4
  float veio=texture2D(uRuido,vec2(p.x*.25,p.y*3.)).r-.5; c*=1.+veio*.5+m*.2; nt=vec2(0.,veio*.4); rug=.75;
#elif FAM==5
  c*=1.+m*.08+g*.05; nt=(fino.ba-.5)*.05; rug=.46+g*.25+m*.2; met=.15; poro=.1;
#else
  // Reboco, calçada e piso
  c*=1.+m*(FAM==0?.13:.24)+g*(FAM==0?.09:.17); c*=mix(vec3(1.015,1.,.975),vec3(.98,1.,1.02),macro.r); nt=(fino.ba-.5)*(FAM==0?.34:.42); rug=FAM==0?.9:.82; rug+=g*.15;
#if FAM==1
  if(deitado){ vec2 l=p/1.2, i=floor(l), a=(.5-abs(fract(l)-.5))*1.2; float j=1.-smoothstep(.012,.022+px,min(a.x,a.y)), some=1.-smoothstep(.05,.2,px); c*=1.+(mh(i)-.5)*.15*(.35+.65*some); c*=1.-.36*j*some; nt*=1.-j; }
#endif
#if FAM==0
  c*=mix(.955,1.03,smoothstep(0.,45.,vMp.y));
  if(emPe>.7){
    float esc=texture2D(uRuido,vec2(p.x*.42,p.y*.03)).r, sobra=quad&&vQ.w<2.7&&vQ.z<2.8&&vQ.w>.9?1.-smoothstep(.0,1.5,vQ.w-vQ.y):0.;
    c*=1.-sobra*smoothstep(.42,.75,esc)*.24*(.45+.55*smoothstep(.42,.1,abs(abs(vQ.x-vQ.z*.5)-vQ.z*.5+.08)));       // escorrido sob o peitoril, mais forte nos cantos
    c*=1.-smoothstep(.55,.9,esc)*.055*(.5+macro.g);
    c=mix(c,vec3(.24,.20,.15),smoothstep(1.1,0.,chao+g*.9)*.2);
    if(quad&&min(vQ.z,vQ.w)<.24) c*=.84;                                // requadro do vão
    if(quad&&vQ.w<1.15&&vQ.w>.5) c=mix(c,vec3(.72,.70,.65),smoothstep(.07,.0,vQ.w-vQ.y+g*.12)*.16*perto);
  }
#endif
#endif
#if FAM==1||FAM==10||FAM==5||FAM==4
  if(quad){ vec2 a=min(vQ.xy,vQ.zw-vQ.xy); float b=smoothstep(.035,.0,min(a.x,a.y)+g*.07)*perto*step(.1,min(vQ.z,vQ.w)); c=mix(c,FAM==5?c*.72:c*1.22,b*.5); rug+=b*.15; }
#endif
#if FAM!=6
  c*=mix(1.,.66+.34*smoothstep(-.05,.5,chao),clamp(emPe*2.-1.,0.,1.)*step(-.2,chao)); if(N.y<-.5) c*=.8;       // contato com o chão e faces viradas para baixo
#endif
  // Chuva: escurece o que é poroso, deixa liso, e junta poça no que é plano
  if(uMolhado>.001){
    float mo=uMolhado*(deitado?1.:.7), poca=0.; vec3 Nn=N;
#if FAM==1||FAM==2||FAM==10||FAM==11
    if(N.y>.9){ float a=texture2D(uRuido,p*.055+.13).g*.8+macro.g*.2; poca=smoothstep(.6,.66,a+g*.05)*smoothstep(.2,.85,uMolhado); nt*=1.-poca; if(uChuva>.01&&px<.09) nt+=mPingo(p)*.16*uChuva*(.25+.75*poca)*(1.-smoothstep(.03,.09,px)); Nn=normalize(N+eT*nt.x+eB*nt.y); }
#endif
    c*=1.-mo*poro-poca*.22; rug=mix(rug,mix(rug*.5,.17,poca),mo);
    float f=(.03+.75*pow(1.-clamp(-dot(Nn,V),0.,1.),3.))*(poca*1.6+(poro>0.?.22:0.)*mo*(deitado?1.:.35)); vec3 r=reflect(V,Nn); totalEmissiveRadiance+=mCeu(r)*f*1.5;
  }
  diffuseColor.rgb=max(c,0.); roughnessFactor=clamp(rug,.05,1.); metalnessFactor=met;
#if NIV<2
  nt*=0.;
#endif
  normal=normalize((viewMatrix*vec4(N+eT*nt.x+eB*nt.y,0.)).xyz)*(dot(normal,(viewMatrix*vec4(N,0.)).xyz)<0.?-1.:1.);
}
`;

// Pele: a luz passa um pouco da linha da sombra, avermelhada, e o contorno pega a cor do céu
export function pele(F, m) {
  if (!m || m.userData.pele) return m; m.userData.pele = true;
  m.onBeforeCompile = s => {
    F.injeta(s); if (!F.nivel) return;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uCeuCor; uniform float uNoite;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS>0
  { float nl=dot(normal,directionalLights[0].direction), passa=smoothstep(-.55,.25,nl)*(1.-smoothstep(.05,.6,nl)); reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(1.,.34,.2)*passa*.11; }
#endif
  { float b=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); if(isOrthographic) b=pow(1.-clamp(normal.z,0.,1.),3.); reflectedLight.indirectDiffuse+=diffuseColor.rgb*(uCeuCor*.5+vec3(.4,.14,.09))*b*mix(.45,.12,uNoite); }`);
  };
  m.customProgramCacheKey = () => 'pele' + (F.nivel ? 1 : 0); m.needsUpdate = true; return m;
}

export function cria(F) {
  const { S, Q } = F, familia = new Map(), usados = new Set(), uRuido = { value: ruido() }, compila = [], chave = []; let espera = 0;
  for (const [f, l] of GRUPOS) for (const c of l.split(' ')) familia.set(c, f);
  for (const l of Q.lotes) if (!familia.has(l.cor)) familia.set(l.cor, CALCADA); for (const q of Q.quadras) { familia.set(q[4], PISO); familia.set(q[5], PISO); } for (const b of Q.baixos) if (b.laje) familia.set(b.laje, PISO);
  const remenda = (m, folhas) => {
    const c = m?.name; if (!c || usados.has(m) || folhas.has(c) || PULA.test(c) || !m.isMeshStandardMaterial || Object.hasOwn(m, 'onBeforeCompile')) return;
    const f = familia.get(c) ?? REBOCO;
    compila[f] ||= s => {
      F.injeta(s); if (!F.nivel) return; s.uniforms.uRuido = uRuido;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aQ; varying vec4 vQ; varying vec3 vMp, vMn;').replace('#include <project_vertex>', '#include <project_vertex>\nvQ=aQ; vMp=(modelMatrix*vec4(transformed,1.)).xyz; vMn=mat3(modelMatrix)*objectNormal;');
      s.fragmentShader = `#define FAM ${f}\n#define NIV ${F.nivel}\n` + s.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + CORPO);
    };
    // `this` pode ser um clone com corte: guardamos para recompilar quando a qualidade mudar
    chave[f] ||= function () { usados.add(this); return 'mat' + f + 'n' + F.nivel; };
    m.onBeforeCompile = compila[f]; m.customProgramCacheKey = chave[f]; m.needsUpdate = true; usados.add(m);
  };
  return {
    refez() {
      const folhas = new Set(); for (const g of S.fixos) if (g.name === 'plantas') g.traverse(o => o.isMesh && folhas.add((o.userData.inteiro || o.material).name));
      for (const m of F.materiais.values()) remenda(m, folhas);
      for (const g of [...S.fixos, ...S.predios.values()]) if (g.name !== 'plantas') g.traverse(o => { if (!o.isMesh || !o.material?.name) return; remenda(o.material, folhas); mede(o.geometry, VIDROS.includes(o.material.name)); });
    },
    nivel() { for (const m of usados) m.needsUpdate = true; },
    passo(dt) { if ((espera -= dt) > 0) return; espera = .5; const m = window.jogo?.p?.mats?.pele; if (m) pele(F, m); }
  };
}
