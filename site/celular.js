// Versão para celular: abre direto no jogo do bairro, na vertical, sem o editor. A tela é desta página; o jogo em si é o mesmo de jogo.js.
import { MODULOS } from './modulos.js';
import * as QUADRA from './quarteirao.js';
import { desenhaPiso, montaPiso, lePiso } from './piso.js';

const $ = id => document.getElementById(id), el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
const botao = (id, rotulo, icone, f) => { const b = el('button', { type: 'button', id, ariaLabel: rotulo }); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icone}</svg>`; b.onclick = () => { b.blur(); f(); }; return b; };
const le = async arq => { for (let n = 0; ; n++) try { const r = await fetch(`./andares-celular/${arq}.json`); if (!r.ok) throw Error(`${arq}: ${r.status}`); return await r.json(); } catch (x) { if (n > 1) throw x; await new Promise(f => setTimeout(f, 500 * (n + 1))); } };

/* ---------- Tela do jogo ---------- */
let jogo = null, chaveAcao = '', chaveLugar = '';
const celular = {
  resolucao: 2,
  monta(controles) {
    jogo = controles; const menu = el('div', { id: 'jmenu', hidden: true }), opcao = (id, nome) => { const b = el('button', { type: 'button', role: 'switch' }, el('span', { textContent: nome }), el('i')); b.id = id; return b; };
    const noite = opcao('mnoite', 'Noite'), som = opcao('msom', 'Som'), luz = opcao('mluz', 'Luz do cômodo'); noite.onclick = () => { jogo.noite(); estado(); }; som.onclick = () => { jogo.som(); estado(); }; luz.onclick = () => { jogo.luz(); estado(); };
    const estado = () => { const e = jogo.estado(); noite.ariaChecked = String(e.noite); som.ariaChecked = String(e.som); luz.ariaChecked = String(e.luz); luz.hidden = !e.sala; }; celular.estado = estado;
    const ajuda = el('ul', {}, ...[['Toque', 'anda até o lugar, usa o móvel ou entra no prédio'], ['Segure e arraste', 'o personagem segue o dedo'], ['Dois dedos', 'aproximam e giram a vista']].map(([a, b]) => el('li', {}, el('b', { textContent: a }), ' ' + b)));
    const fonte = el('p', { id: 'mfonte' }); fonte.innerHTML = $('fonte').innerHTML; menu.append(noite, som, luz, ajuda, fonte);
    $('qarea').append(el('div', { id: 'jtela' }, el('div', { id: 'jnomes' }), el('div', { id: 'jlugar' }),
      botao('babre', 'Opções', '<path d="M5 8h14M5 16h14"/>', () => { const v = menu.hidden; celular.fecha(); menu.hidden = !v; $('babre').ariaExpanded = String(v); estado(); }),
      botao('bgira', 'Girar a vista', '<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7"/><path d="M19.8 3.2v4.2h-4.2"/>', () => jogo.gira()),
      el('button', { type: 'button', id: 'jacao', hidden: true }), menu, el('div', { id: 'jajuda', hidden: true }), el('div', { id: 'jdica', hidden: true }), el('div', { id: 'jfala', hidden: true, role: 'status' }), el('div', { id: 'jpainel', hidden: true })));
  },
  // Nome do prédio em cima, andar e cômodo embaixo
  lugar(nome, ...resto) { const r = resto.filter(Boolean).join(' · '), k = nome + '|' + r; if (k === chaveLugar) return; chaveLugar = k; $('jlugar').replaceChildren(el('b', { textContent: nome }), ...(r ? [' ', el('small', { textContent: r })] : [])); },
  acao(a) { const b = $('jacao'), k = a ? a.texto + '|' + (a.nome || '') : ''; b.onclick = a && (() => { b.blur(); b.hidden = true; chaveAcao = ''; celular.fecha(); a.faz(); }); if (k === chaveAcao) return; chaveAcao = k; b.hidden = !a; if (a) b.replaceChildren(el('b', { textContent: a.texto }), ...(a.nome ? [' ', el('span', { textContent: a.nome })] : [])); },
  // Fecha o que estiver aberto por cima do jogo e diz se havia algo
  fecha() { const m = $('jmenu'), v = !m.hidden; m.hidden = true; $('babre').ariaExpanded = 'false'; return jogo.fechaPainel() || v; },
  // Toque ou dedo segurado no chão, para o tutorial avançar
  tocou(jeito) { tutorial.fez(jeito); }
};

/* ---------- Mini tutorial: os dois jeitos de andar ---------- */
// Cada passo sai quando a pessoa faz o gesto. Quem não experimentar o segundo também fica livre dele depois de alguns toques.
const tutorial = {
  CHAVE: 'bairro-celular-tutorial', PASSOS: { toque: ['Toque', 'num lugar e o personagem vai até lá'], segura: ['Ou segure', 'e ele segue o seu dedo'] }, falta: [], toques: 0, troca: false,
  comeca() { try { if (localStorage.getItem(this.CHAVE)) return; } catch { } this.falta = ['toque', 'segura']; this.mostra(); },
  mostra() { const d = $('dica'), p = this.falta[0]; d.hidden = !p; this.toques = 0; this.troca = false; if (!p) { try { localStorage.setItem(this.CHAVE, '1'); } catch { } return; } d.className = p; $('dtexto').replaceChildren(el('b', { textContent: this.PASSOS[p][0] }), ' ' + this.PASSOS[p][1]); },
  fez(jeito) {
    if (!this.falta.length || this.troca) return; const atual = this.falta[0], feito = this.falta.includes(jeito); if (jeito === 'toque' && atual === 'segura' && ++this.toques >= 4) { this.falta = []; return this.mostra(); } if (!feito) return;
    this.falta = this.falta.filter(p => p !== jeito); if (jeito !== atual) return; this.troca = true; $('dica').classList.add('feito'); setTimeout(() => this.mostra(), 900);
  }
};

/* ---------- Resolução: baixa se o aparelho não acompanhar ---------- */
function ajustaResolucao() {
  let antes = 0, soma = 0, n = 0, ultimo = 0, base = 0, preso = false; celular.resolucao = Math.min(2, devicePixelRatio || 1);
  const mede = t => {
    const d = t - antes; antes = t; if (d > 0 && d < 200) { soma += d; n++; }
    if (n >= 90) {      // com a bateria no modo de economia o aparelho trava em 30 quadros, e baixar a resolução não adianta: aí volta ao que era
      const m = soma / n; soma = n = 0; if (ultimo && m > ultimo * .9) { celular.resolucao = base; preso = true; } else if (m > 24 && celular.resolucao > 1) { base ||= celular.resolucao; ultimo = m; celular.resolucao = Math.max(1, celular.resolucao - .5); } else ultimo = 0;
    } if (!preso) requestAnimationFrame(mede);
  }; requestAnimationFrame(mede);
}

/* ---------- Abertura ---------- */
const passo = (v, t) => { $('barra').style.width = v * 100 + '%'; if (t) $('etapa').textContent = t; return new Promise(f => setTimeout(f, 30)); };
function falhou(x) { console.error(x); $('abre').hidden = false; $('abre').classList.add('erro'); $('etapa').textContent = 'O jogo não abriu. Confira a internet e tente de novo.'; }
(async () => {
  const terreos = le('terreos'); terreos.catch(() => { }); await passo(.25, 'Montando as ruas…');
  // Os arquivos de cada prédio trazem só os andares de cima; os térreos vêm juntos, porque o jogo precisa de todos ao abrir
  const api = { celular, andar: async (id, k) => k ? le(`${id}-${k}`) : (await terreos)[id], preparaPiso: e => e, desenhaPiso: e => desenhaPiso(e), montaPiso: e => montaPiso(e), lePiso };
  await QUADRA.mostra(true, api, true); await passo(.75, 'Preparando o personagem…'); await QUADRA.joga(); if (!window.jogo) throw Error('o jogo não começou'); await passo(.9); await window.jogo.aquece(); await passo(1);
  $('qcena').addEventListener('webglcontextlost', e => { e.preventDefault(); $('abre').hidden = false; $('abre').classList.add('erro'); $('etapa').textContent = 'O celular fechou o jogo para liberar memória.'; });
  $('abre').hidden = true; tutorial.comeca(); ajustaResolucao();
})().catch(falhou);
$('denovo').onclick = () => location.reload();
window.celular = { ...celular, MODULOS };
