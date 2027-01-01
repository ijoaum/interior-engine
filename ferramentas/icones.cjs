// Desenha os ícones do app em site/icones: node ferramentas/icones.cjs
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const P = (x, y, z) => [(x - y) * .866, (x + y) * .5 - z].map(v => +v.toFixed(2)).join(), face = (c, ...p) => `<polygon points="${p.map(q => P(...q)).join(' ')}" fill="${c}" stroke="${c}" stroke-width=".6" stroke-linejoin="round"/>`;
const caixa = (x, y, z, a, b, c, [topo, esq, dir]) => face(topo, [x, y, z + c], [x + a, y, z + c], [x + a, y + b, z + c], [x, y + b, z + c]) + face(esq, [x, y + b, z], [x + a, y + b, z], [x + a, y + b, z + c], [x, y + b, z + c]) + face(dir, [x + a, y, z], [x + a, y + b, z], [x + a, y + b, z + c], [x + a, y, z + c]);
// Uma sala em corte: chão, duas paredes, janela, sofá, mesa, planta e luminária
const sala = caixa(0, 0, -6, 100, 100, 6, ['#d79a5e', '#8c5a34', '#a86d40']) + face('#8deff0', [0, 0, 0], [0, 100, 0], [0, 100, 66], [0, 0, 66]) + face('#5fc9d1', [0, 0, 0], [100, 0, 0], [100, 0, 66], [0, 0, 66]) + face('#eefcfb', [0, 0, 66], [100, 0, 66], [100, -5, 66], [-5, -5, 66], [-5, 100, 66], [0, 100, 66])
  + face('#fff4d2', [34, 0, 24], [72, 0, 24], [72, 0, 54], [34, 0, 54]) + face('#ffd583', [37, 0, 27], [51.5, 0, 27], [51.5, 0, 51], [37, 0, 51]) + face('#ffd583', [54.5, 0, 27], [69, 0, 27], [69, 0, 51], [54.5, 0, 51])
  + face('#f3ead7', [34, 30, .2], [88, 30, .2], [88, 88, .2], [34, 88, .2]) + caixa(6, 22, 0, 12, 62, 30, ['#ffd46b', '#d99a1f', '#f0b12e']) + caixa(18, 22, 0, 20, 62, 14, ['#ffdb80', '#d99a1f', '#f0b12e']) + caixa(6, 76, 0, 32, 9, 21, ['#ffd46b', '#d99a1f', '#f0b12e'])
  + caixa(55, 42, 0, 24, 30, 11, ['#b9734a', '#7c4729', '#955835']) + caixa(80, 6, 0, 13, 13, 12, ['#e9694c', '#a83c26', '#c94c33']) + [[86, 12, 34, 15, '#2f8f5b'], [79, 15, 26, 10, '#3aa86c'], [93, 16, 27, 9, '#267a4c']].map(([x, y, z, r, c]) => { const [a, b] = P(x, y, z).split(','); return `<circle cx="${a}" cy="${b}" r="${r}" fill="${c}"/>`; }).join('');
const svg = (margem, raio) => { const w = 200 * margem; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f5a66"/><stop offset="1" stop-color="#0d2a32"/></linearGradient></defs><rect width="200" height="200" rx="${raio}" fill="url(#f)"/><g transform="translate(100 ${100 - 20 * w / 180}) scale(${w / 180})">${sala}</g></svg>`; };
(async () => {
  const b = await chromium.launch(), d = path.join(__dirname, '../site/icones'); fs.mkdirSync(d, { recursive: true });
  for (const [nome, t, m, r] of [['icone-192', 192, .86, 44], ['icone-512', 512, .86, 44], ['icone-mascara-512', 512, .66, 0], ['icone-apple-180', 180, .8, 0]]) { const p = await b.newPage({ viewport: { width: t, height: t } }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${t}px}</style>` + svg(m, r)); await p.screenshot({ path: path.join(d, nome + '.png'), omitBackground: true }); await p.close(); }
  await b.close();
})();
