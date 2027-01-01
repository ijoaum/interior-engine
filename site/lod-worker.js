// Faz as versões leves dos móveis fora da página. Recebe malhas e devolve, para cada uma, listas de triângulos cada vez menores sobre os mesmos vértices.
// A simplificação é por erro quadrático: respeita bordas, silhueta, normais e costuras de textura, e diz o erro de cada versão em metros.
import { MeshoptSimplifier as M } from './vendor/meshopt_simplifier.js';
import { chaveDe, guardado } from './efeitos/cache.js';

// Erro máximo de cada nível, em metros. Um desvio de normal de 1/PESO_N, ou de textura de 1/PESO_UV, conta como o erro inteiro: a luz muda no móvel todo,
// de perto ou de longe, e por isso não pode crescer com o nível. Nada de podar peças soltas: as ripas de uma porta são peças soltas.
const NIVEIS = [.0025, .006, .014, .035], PESO_N = 5, PESO_UV = 3;

function niveis({ P, N, U, I }) {
  const n = P.length / 3, a = new Float32Array(n * 5), cheia = I instanceof Uint32Array ? I : new Uint32Array(I); for (let i = 0; i < n; i++) { a[i * 5] = N[i * 3]; a[i * 5 + 1] = N[i * 3 + 1]; a[i * 5 + 2] = N[i * 3 + 2]; a[i * 5 + 3] = U[i * 2]; a[i * 5 + 4] = U[i * 2 + 1]; }
  let antes = cheia.length, erro = 0; return NIVEIS.map(e => {
    const [r, x] = M.simplifyWithAttributes(cheia, P, 3, a, 5, [PESO_N * e, PESO_N * e, PESO_N * e, PESO_UV * e, PESO_UV * e], null, 0, e, e > .01 ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute']);
    if (r.length > antes * .92) return { I: null, e: erro };                // quase igual ao nível anterior: repete o anterior
    antes = r.length; erro = Math.max(erro, x); return { I: n > 65535 ? r : new Uint16Array(r), e: erro };
  });
}
onmessage = async ({ data: { vez, malhas } }) => {
  try {
    // Um registro por lote, incluindo os vértices na chave: trocar o modelo mantendo o id invalida o resultado.
    const chave = chaveDe('lod', ['meshoptimizer 1.3.0', niveis, NIVEIS, PESO_N, PESO_UV], malhas);
    const r = await guardado(chave, async () => { await M.ready; return malhas.map(m => ({ k: m.k, n: niveis(m) })); });
    postMessage({ vez, r }, r.flatMap(m => m.n.flatMap(x => x.I ? [x.I.buffer] : [])));
  } catch (x) { postMessage({ vez, r: [], erro: String(x) }); }
};
