// Efeitos visuais do quarteirão. Este arquivo só coordena; cada área fica em um módulo desta pasta.
//
// CONTRATO: cada módulo exporta `cria(F)`, que devolve um objeto com qualquer um destes métodos:
//   passo(dt, t)       a cada quadro, em segundos
//   refez()            os prédios ou materiais mudaram (sorteio, andares, cor, corte): reaplique o que depende deles
//   nivel(n)           qualidade: 0 desligado, 1 leve (celular), 2 alta
//   evento(nome, d)    recebe o que outros módulos avisam com F.emite(nome, d)
//   desenha()          só pos.js: desenha S.cena com S.cam na tela
// F.u são uniforms compartilhados POR REFERÊNCIA: todo material da página os recebe (basta declarar `uniform` no shader).
// Quem usa onBeforeCompile num material deve chamar F.injeta(shader) nele. Efeito em chunk global só vale com USE_FOG,
// porque o editor de interiores, que não tem névoa, usa o mesmo three.js.
// S.cam pode ser ortográfica ou de perspectiva, e pode trocar a qualquer momento. Um módulo que falha não derruba os outros.
import * as T from 'three';

const ORDEM = ['ceu', 'materiais', 'vegetacao', 'agua', 'cenario', 'particulas', 'vida', 'som', 'pos'];
const CHAVE = 'editor-visual-v1', $ = id => document.getElementById(id);
const el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
const v3 = (x, y, z) => ({ value: new T.Vector3(x, y, z) }), cor = c => ({ value: new T.Color(c) });

export async function inicia({ S, Q, materiais, anoitece, sombra, PISO }) {
  const url = new URLSearchParams(location.search), gl = S.render.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const lento = /swiftshader|llvmpipe|software|basic render/i.test(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ''), celular = matchMedia('(pointer: coarse)').matches;
  let lido = {}; try { lido = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { }
  const num = (v, a, b, p) => v !== null && v !== undefined && v !== '' && Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : p;
  const F = {
    T, S, Q, PISO, materiais, sombra, calmo: matchMedia('(prefers-reduced-motion: reduce)').matches, celular,
    nivel: num(url.get('visual'), 0, 2, num(lido.nivel, 0, 2, lento ? 0 : celular ? 1 : 2)) | 0,
    hora: num(url.get('hora'), 0, 24, 17), ciclo: !url.has('hora') && lido.ciclo !== false, chuva: num(url.get('chuva'), 0, 1, 0), escala: 1,
    grupo: new T.Group(), modulos: {}, jogo: () => S.jogo ? window.jogo : null,
    u: {
      uTempo: { value: 0 }, uNoite: { value: 0 }, uSol: v3(.5, .5, .5), uSolCor: cor('#ffd9a8'), uCeuCor: cor('#9ec4e6'), uNevoaCor: cor('#d8dfe6'),
      uVento: { value: new T.Vector2(.8, .35) }, uNuvem: { value: .45 }, uChuva: { value: 0 }, uMolhado: { value: 0 }, uEu: v3(0, -99, 0), uNivel: { value: 2 }
    },
    injeta(shader) { for (const k in F.u) shader.uniforms[k] = F.u[k]; },
    emite(nome, d = {}) { for (const [k, m] of Object.entries(F.modulos)) chama(k, m, 'evento', nome, d); }
  };
  const chama = (k, m, f, ...a) => { if (!m[f] || m.quebrou) return; try { return m[f](...a); } catch (x) { m.quebrou = true; console.error('efeito ' + k, x); } };
  const todos = (f, ...a) => { for (const k in F.modulos) chama(k, F.modulos[k], f, ...a); };
  T.Material.prototype.onBeforeCompile = function (s) { F.injeta(s); };
  F.grupo.name = 'efeitos'; S.cena.add(F.grupo); S.fx = F; window.fx = F;

  const so = url.get('so')?.split(',');      // ?so=ceu,pos liga só esses módulos, para testar
  const prontos = await Promise.allSettled(ORDEM.map(k => so && !so.includes(k) ? null : import(`./${k}.js`)));
  ORDEM.forEach((k, i) => { const r = prontos[i]; if (r.status === 'rejected') return console.error('efeito ' + k, r.reason); if (r.value) try { F.modulos[k] = r.value.cria(F) || {}; } catch (x) { console.error('efeito ' + k, x); } });

  const guarda = () => { try { localStorage.setItem(CHAVE, JSON.stringify({ nivel: F.nivel, ciclo: F.ciclo })); } catch { } };
  let noite = null, antes = 0, media = 16, contagem = 0;
  F.refez = () => { todos('refez'); S.sujo = true; };
  F.poeNivel = n => {
    F.nivel = n; F.escala = 1; F.u.uNivel.value = n; F.grupo.visible = n > 0; S.render.toneMapping = n === 1 ? T.NeutralToneMapping : T.NoToneMapping;
    todos('nivel', n); noite = null; if (!n) { F.u.uChuva.value = F.u.uMolhado.value = 0; anoitece(!!S.noite); S.luz?.(); } S.cena.traverse(o => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; }); sombra(); mostra();
  };
  // Botão Noite do jogo: pula para o anoitecer ou para o fim da tarde
  F.noite = v => { if (F.nivel) { F.hora = v ? 21 : 17; noite = v; mostra(); } };
  F.passo = agora => {
    const ms = agora - (antes || agora - 16); antes = agora; if (!F.nivel) return; const dt = Math.min(.05, Math.max(.001, ms / 1000)), u = F.u;
    if (!F.calmo) u.uTempo.value += dt; if (F.ciclo && !F.calmo) F.hora = (F.hora + dt / 60) % 24;      // um dia dura 24 minutos
    const k = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
    u.uNoite.value = 1 - k(5, 6.8, F.hora) + k(18, 19.6, F.hora); u.uChuva.value += (F.chuva - u.uChuva.value) * Math.min(1, dt * .8); u.uMolhado.value += (F.chuva - u.uMolhado.value) * Math.min(1, dt * (F.chuva ? .35 : .05));
    const J = F.jogo(); if (J) u.uEu.value.copy(J.pos); else u.uEu.value.y = -99;
    const n = u.uNoite.value > .5; if (n !== noite) { noite = n; anoitece(n, true); }
    todos('passo', dt, u.uTempo.value);
    // Resolução adaptativa: baixa quando o quadro passa de 1/45 s, sobe quando sobra tempo
    if (ms < 200) media += (ms - media) * .05; if (++contagem % 60 === 0) { if (media > 22 && F.escala > .55) F.escala = Math.max(.55, F.escala - .1); else if (media < 14 && F.escala < 1) F.escala = Math.min(1, F.escala + .05); F.fps = Math.round(1000 / media); }
    if (contagem % 30 === 0) mostra(); S.sujo = true;
  };
  F.desenha = () => { const p = F.modulos.pos; if (F.nivel === 2 && p?.desenha && !p.quebrou) { chama('pos', p, 'desenha'); if (!p.quebrou) return; S.render.setRenderTarget(null); S.render.toneMapping = T.NeutralToneMapping; } S.render.render(S.cena, S.cam); };

  // Painel "Visual"
  const relogio = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
  const hora = el('input', { type: 'range', id: 'fxhora', min: 0, max: 24, step: .1 }), sai = el('output', { id: 'fxrelogio' }), ciclo = el('button', { type: 'button', id: 'fxciclo', textContent: 'Tempo passa' }), chuva = el('button', { type: 'button', id: 'fxchuva', textContent: 'Chuva' }), sel = el('select', { id: 'fxnivel' }, ...['Desligado', 'Leve', 'Alta'].map((t, i) => el('option', { value: i, textContent: t })));
  const abre = el('button', { type: 'button', id: 'fxabre', textContent: 'Visual' }), caixa = el('div', { id: 'fxpainel', hidden: true }, el('label', {}, 'Hora ', sai), hora, el('div', { className: 'fxl' }, ciclo, chuva), el('label', {}, 'Qualidade ', sel)); hora.setAttribute('aria-label', 'Hora do dia'); abre.setAttribute('aria-controls', 'fxpainel'); abre.ariaExpanded = 'false';
  function mostra() { if (document.activeElement !== hora) hora.value = F.hora; sai.textContent = relogio(F.hora); ciclo.ariaPressed = String(F.ciclo); chuva.ariaPressed = String(F.chuva > 0); sel.value = F.nivel; const b = $('jnoite'); if (b) b.textContent = S.noite ? 'Dia' : 'Noite'; }
  abre.onclick = () => { caixa.hidden = !caixa.hidden; abre.ariaExpanded = String(!caixa.hidden); }; hora.oninput = () => { F.hora = +hora.value % 24; mostra(); }; hora.onchange = () => hora.blur();
  ciclo.onclick = () => { F.ciclo = !F.ciclo; guarda(); mostra(); ciclo.blur(); }; chuva.onclick = () => { F.chuva = F.chuva ? 0 : 1; mostra(); chuva.blur(); }; sel.onchange = () => { F.poeNivel(+sel.value); guarda(); sel.blur(); };
  document.querySelector('#quarteirao .qcam').append(abre); $('qarea').append(caixa);
  F.refez(); F.poeNivel(F.nivel); return F;
}
