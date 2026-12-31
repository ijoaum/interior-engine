// Plantas de apartamentos, térreos e andares. Tudo usa o mesmo núcleo: corredor em y 0..150, hall dos elevadores em x 0..370 e escada em x 380..620.
import { r, mar, ver, cin, qua } from './plantas.js';
const estudio = (t, p, q) => [r('main', 'Estúdio', 0, 0, 500, 490, 'estudio', p, q, ['n:' + (300) + ':j:140']), r('banho', 'Banheiro', 0, 500, 190, 260, 'banheiro', 'marmore', t, ['n:140:p:76']), r('coz', 'Copa', 200, 500, 300, 260, 'copa', 'cimento', 'claro', ['n:90:v:140', 's:55:p:90'])];
const um = (t, p, q) => [r('sala', 'Sala', 0, 0, 340, 760, 'sala', p, 'claro', ['n:170:j:180', 's:60:p:90'], { tv: 'o', sofa: 180, jantar: 4, jy: .72 }), r('q1', 'Quarto', 350, 0, 330, 340, 'casal', p, q, ['o:295', 'n:165:j:130'], { camaL: 150 }), r('banho', 'Banheiro', 350, 350, 330, 170, 'banheiro', 'marmore', t, ['o:55:p:76']), r('coz', 'Cozinha', 350, 530, 330, 230, 'cozinha', 'cimento', 'claro', ['o:80:v:130'], { coz: 's' })];
const dois = (t, p, q, tipo2 = 'solteiro', nome2 = 'Quarto') => [r('sala', 'Sala', 340, 0, 330, 760, 'sala', p, 'claro', ['n:165:c:180', 's:60:p:90'], { tv: 'o', sofa: 180, jantar: 4, jy: .7 }), r('q1', 'Quarto de casal', 0, 0, 330, 330, 'casal', p, q, ['l:285', 'n:165:j:130'], { camaL: 150 }), r('banho', 'Banheiro 1', 0, 340, 330, 170, 'banheiro', 'marmore', t, ['l:55:p:76']), r('coz', 'Cozinha', 0, 520, 330, 240, 'cozinha', 'cimento', 'claro', ['l:80:v:130'], { coz: 's' }), r('q2', nome2, 680, 0, 330, 330, tipo2, p, t, ['o:285', 'n:165:j:130']), r('banho2', 'Banheiro 2', 680, 340, 330, 170, 'banheiro', 'claro', q, ['o:55:p:76']), r('lav', 'Lavanderia', 680, 520, 330, 240, 'lavanderia', 'cimento', 'branco', ['o:80:p:76'])];
const tres = (t, p, q) => [r('sala', 'Sala', 680, 0, 360, 760, 'sala', p, 'claro', ['n:180:c:220', 'o:445:v:100', 's:300:p:90'], { tv: 'o', sofa: 210, jantar: 6, jy: .8 }), r('suite', 'Suíte', 0, 0, 350, 500, 'casal', p, q, ['l:445', 'n:175:j:150'], { cama: 'cama-estofada' }), r('bs', 'Banheiro da suíte', 0, 510, 350, 250, 'banheiro', 'marmore', t, ['n:60:p:76']), r('q2', 'Quarto', 360, 0, 310, 380, 'solteiro', p, t, ['s:250', 'n:150:j:130']), r('cor', 'Corredor', 360, 390, 310, 110, 'corredor', p, 'claro', []), r('banho', 'Banheiro', 360, 510, 310, 250, 'banheiro', 'claro', q, ['n:155:p:76']), r('q3', 'Quarto infantil', 1050, 0, 310, 360, 'infantil', p, 'rosa', ['o:310', 'n:155:j:130']), r('lav', 'Lavanderia', 1050, 370, 310, 150, 'lavanderia', 'cimento', 'branco', ['o:75:p:76']), r('coz', 'Cozinha', 1050, 530, 310, 230, 'cozinha', 'cimento', 'claro', ['o:80:v:130'], { coz: 's' })];
// Blocos de apartamento: porta de entrada na parede de baixo
export const BLOCOS = {
  'estudio-1': { nome: 'Estúdio', porta: 255, tema: mar, salas: estudio('petroleo', 'nogueira', 'claro') }, 'estudio-2': { nome: 'Estúdio', porta: 255, tema: qua, salas: estudio('marsala', 'mel', 'rosa') }, 'estudio-3': { nome: 'Estúdio', porta: 255, tema: ver, salas: estudio('terracota', 'carvalho', 'verde') },
  'um-1': { nome: '1 quarto', porta: 60, tema: ver, salas: um('verde', 'carvalho', 'areia') }, 'um-2': { nome: '1 quarto', porta: 60, tema: mar, salas: um('petroleo', 'nogueira', 'marsala') }, 'um-3': { nome: '1 quarto', porta: 60, tema: cin, salas: um('terracota', 'mel', 'verde') },
  'dois-1': { nome: '2 quartos', porta: 400, tema: qua, salas: dois('petroleo', 'mel', 'rosa') }, 'dois-2': { nome: '2 quartos', porta: 400, tema: ver, salas: dois('verde', 'carvalho', 'terracota', 'infantil', 'Quarto infantil') }, 'dois-3': { nome: '2 quartos', porta: 400, tema: cin, salas: dois('marsala', 'nogueira', 'areia', 'bebe', 'Quarto de bebê') },
  'tres-1': { nome: '3 quartos (1 suíte)', porta: 980, tema: mar, salas: tres('petroleo', 'nogueira', 'areia') }, 'tres-2': { nome: '3 quartos (1 suíte)', porta: 980, tema: cin, salas: tres('verde', 'mel', 'terracota') }
};
const LG = { 'estudio': 500, 'um': 680, 'dois': 1010, 'tres': 1360 }, lg = k => LG[k.split('-')[0]];
const nucleo = (xa, xb, conv, { terreo, pontas = true, abN = [] } = {}) => [
  r('corredor', terreo ? 'Corredor do térreo' : 'Corredor do andar', xa, 0, xb - xa, 150, 'circula', 'claro', 'areia', [...(pontas ? ['o:75:j:80', 'l:75:j:80'] : []), ...abN]),
  r('hall', 'Hall dos elevadores', 0, 160, 370, 362, 'hall', 'marmore', 'areia', ['n:264:v:190']), r('escada', 'Escada', 380, 160, 240, 480, 'escada', 'cimento', 'cimento', ['n:120:p:90']),
  r('conv', conv[0], 0, 532, 370, 388, conv[1], conv[2] || 'carvalho', conv[3] || 'verde', ['n:290:p:90', 's:185:j:200']), r('serv', 'Lavanderia coletiva', 380, 650, 240, 270, 'lavacol', 'cimento', 'branco', ['o:135:p:80', 's:120:a:80'])];
const CONV = [['Sala de convivência', 'convivio'], ['Brinquedoteca', 'brinca', 'mel', 'rosa'], ['Coworking', 'cowork', 'carvalho', 'petroleo'], ['Academia do andar', 'academia', 'cimento', 'marsala']];
// Lâminas: fileira de cima (portas para baixo) e fileira de baixo, dos dois lados do núcleo (viradas 180°)
function lamina(nome, N, S1, S2, conv, tema) {
  const tot = N.reduce((t, k) => t + lg(k) + 10, -10), l = [], portas = []; let x = Math.round((310 - tot / 2) / 10) * 10;
  for (const k of N) { l.push([k, x, -770, 0]); portas.push(['n', x + BLOCOS[k].porta]); x += lg(k) + 10; }
  x = -10; for (const k of [...S1].reverse()) { x -= lg(k); l.push([k, x, 160, 180]); portas.push(['s', x + lg(k) - BLOCOS[k].porta]); x -= 10; }
  x = 630; for (const k of S2) { l.push([k, x, 160, 180]); portas.push(['s', x + lg(k) - BLOCOS[k].porta]); x += lg(k) + 10; }
  const xa = Math.min(-60, ...portas.map(p => p[1] - 80)), xb = Math.max(680, ...portas.map(p => p[1] + 80));
  return { nome, aptos: l, tema, comuns: nucleo(xa, xb, CONV[conv]), externos: portas.map(([w, a]) => ['corredor', w === 'n' ? 0 : 180, a - xa, 90]) };
}
// Alas: casas inteiras em volta do núcleo. e = casa à esquerda, d = à direita, n = acima. Cada uma: [casa, x e y do canto, giro]
const alas = (nome, aptos, xa, xb, portas, conv, tema, pontas = []) => ({ nome, aptos, tema, comuns: nucleo(xa, xb, CONV[conv], { pontas: false, abN: pontas }), externos: portas.map(([g, a]) => ['corredor', g, g % 180 ? a : a - xa, 90]) });
const terreo = (nome, tema, extra) => ({ nome, terreo: true, aptos: [], tema, externos: [], comuns: [r('portaria', 'Portaria', -90, -510, 800, 500, 'portaria', 'marmore', 'claro', ['n:400:b:260', 's:400:v:260', 'n:140:j:160', 'n:660:j:160']), ...extra, ...nucleo(Math.min(-60, ...extra.map(q => q.id === 'festas' || q.id === 'cowork' ? q.x + q.w - 150 : 0)), Math.max(680, ...extra.map(q => q.id === 'jogos' || q.id === 'acad' ? q.x + 150 : 0)), ['Sala de convivência', 'convivio'], { terreo: true }).map(q => q)] });
const festas = r('festas', 'Salão de festas', -700, -510, 600, 500, 'festas', 'nogueira', 'terracota', ['s:530:p:100', 'n:180:c:200', 'n:440:c:200']), jogos = r('jogos', 'Salão de jogos', 720, -510, 520, 500, 'jogos', 'carvalho', 'petroleo', ['s:80:p:100', 'n:260:j:220']), acad = r('acad', 'Academia', 630, 160, 600, 460, 'academia', 'cimento', 'marsala', ['n:90:p:100', 's:180:j:200', 's:420:j:200']), cow = r('cowork', 'Coworking', -610, 160, 600, 460, 'cowork', 'carvalho', 'verde', ['n:530:p:100', 's:180:j:200', 's:420:j:200']);
export const ANDARES = {
  'terreo-p': terreo('Térreo com portaria', mar, []),
  'terreo-g': terreo('Térreo com área de lazer', mar, [festas, jogos, cow, acad]),
  'a1-casa': alas('1 apartamento: 3 quartos e escritório', [['Casa de 3 quartos (1 suíte) e escritório', -1560, -380, 0]], -200, 680, [[90, 75]], 0, mar, ['l:75:j:80']),
  'a1-cobertura': alas('1 apartamento: 4 suítes', [['Casa de 4 suítes', -1870, -500, 0]], -110, 680, [[0, 40]], 3, mar, ['l:75:j:80']),
  'a2-casas': alas('2 apartamentos: 2 quartos', [['Casa de 2 quartos', -1080, -215, 0], ['Casa de 2 quartos (1 suíte)', 830, -725, 0]], -200, 820, [[90, 75], [270, 75]], 1, qua),
  'a2-quatro': alas('2 apartamentos: 4 quartos', [['Casa de 4 quartos (2 suítes)', -1980, -365, 0], ['Casa de 4 quartos', 830, -375, 180]], -200, 820, [[90, 75], [270, 75]], 3, cin),
  'a3-casas': alas('3 apartamentos: 1 e 2 quartos', [['Casa de 2 quartos', -1080, -215, 0], ['Casa de 1 quarto', -50, -610, 0], ['Casa de 2 quartos (1 suíte)', 1100, -725, 0]], -200, 1090, [[90, 75], [0, 380], [270, 75]], 0, ver),
  'a3-tres': alas('3 apartamentos: 3 e 4 quartos', [['Casa de 3 quartos (1 suíte) e escritório', -1560, -380, 0], ['Casa de 3 quartos', -50, -970, 0], ['Casa de 4 quartos (2 suítes)', 1180, -655, 180]], -200, 1170, [[90, 75], [0, 310], [270, 75]], 2, mar),
  'a1': lamina('1 apartamento: 3 quartos', ['tres-1'], [], [], 1, mar),
  'a2': lamina('2 apartamentos: 2 quartos em linha', ['dois-3', 'dois-2'], [], [], 2, qua),
  'a4-tres': lamina('4 apartamentos: 2 e 3 quartos', ['tres-1', 'tres-2'], ['dois-1'], ['dois-2'], 0, mar),
  'a4': lamina('4 apartamentos: 1 e 2 quartos', ['dois-1', 'dois-3'], ['um-1'], ['um-2'], 1, qua),
  'a5': lamina('5 apartamentos: 1 e 2 quartos', ['dois-2', 'um-3', 'dois-1'], ['dois-3'], ['dois-2'], 2, ver),
  'a6': lamina('6 apartamentos: 1 e 2 quartos', ['um-1', 'um-2', 'um-3', 'um-1'], ['dois-1'], ['dois-2'], 0, cin),
  'a8': lamina('8 apartamentos: estúdios e 1 quarto', ['um-2', 'um-1', 'um-3', 'um-2'], ['estudio-1', 'estudio-2'], ['estudio-3', 'estudio-1'], 2, mar),
  'a9': lamina('9 estúdios', ['estudio-1', 'estudio-2', 'estudio-3', 'estudio-1', 'estudio-2'], ['estudio-3', 'estudio-1'], ['estudio-2', 'estudio-3'], 3, ver)
};
