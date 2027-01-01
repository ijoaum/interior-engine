# Editor de interiores

Editor isométrico no navegador, no estilo The Sims, para montar interiores com objetos modulares e exportar em GLB. Traz um gerador procedural que desenha a planta e mobilia cômodos, casas e prédios.

## Rodar

O editor é HTML e JavaScript puro, sem etapa de build. Ele precisa ser servido por HTTP, porque abrir o `index.html` direto do disco não funciona.

```sh
npm start        # ou: python3 -m http.server 8123 -d site
```

Depois, abra http://127.0.0.1:8123.

## Pastas

| Pasta | O que tem |
|---|---|
| `site/` | O editor completo, que pode ser hospedado em qualquer servidor estático |
| `site/modelos/` | Modelos 3D prontos que entram no catálogo do editor. Para acrescentar, siga o [ADICIONAR-ASSETS.md](ADICIONAR-ASSETS.md). O gerador sorteia entre os que têm `papel` |
| `assets/` | Os 218 móveis em `.glb`, separados por ambiente, com lista em `catalogo.json` |
| `ferramentas/` | Plantas das casas e dos prédios prontos, e os scripts que geram `casas.js`, `blocos.js` e as miniaturas |
| `testes/` | Testes automáticos no navegador, com Playwright |
| `atlas/original/` | Arquivos 3D da versão 86 do Atlas |
| `atlas/extracao/` | Scripts em Python que separam o Atlas em móveis |
| `saida/` | Fotos e arquivos GLB criados pelos testes (fora do Git) |

## Assets 3D

![Todos os móveis](assets/previa.png)

Cada móvel é um arquivo `.glb` com os acabamentos padrão e as texturas embutidas. A escala é em metros, a origem fica no centro da base (também nas peças de teto) e a frente aponta para +z. `assets/catalogo.json` traz nome, ambiente, onde a peça se apoia, medidas e número de triângulos.

Para acrescentar modelos seus ao editor, use `site/modelos/`, e não esta pasta. O editor não lê esta aqui: ele desenha os móveis por código. Depois de mudar um móvel em `site/moveis.js`, rode `npm run gerar:assets`, com o editor servido na porta 8123.

## Arquivos principais de `site/`

| Arquivo | Função |
|---|---|
| `editor.js` | Cena, câmera, arraste, colisão, histórico, painéis e exportação |
| `procedural.js` | Desenha as plantas a partir dos parâmetros e do código |
| `gerador.js` | Mobilia cada cômodo, sem bloquear portas nem caminhos |
| `moveis.js` | Os móveis, desenhados por código |
| `modulos.js` | Catálogo, paredes e pisos |
| `estilo.js` | Materiais e cores |
| `predios.js`, `blocos.js` | Prédios prontos, andares e apartamentos |
| `casas.js`, `comodos.js`, `prontos.js` | Casas e cômodos prontos |
| `modelos.js` | Carrega os `.glb` de `site/modelos/` |
| `quarteirao.js` | Quarteirão: ruas, torres com fachada, árvores e carros. Cada prédio abre por dentro, andar por andar |
| `jogo.js` | Modo de jogo do quarteirão: mapa do chão, câmera, portas, elevador, escada, teclado e mouse |
| `personagem.js` | O personagem: corpo, roupas e poses |
| `acoes.js` | O que cada móvel faz no clique, com os efeitos e os sons |
| `celular.html`, `celular.js` | Versão para celular, na vertical: abre direto no jogo do bairro, com tela própria e sem o editor |
| `toque.js` | Gestos: toque, segurar e arrastar, dois dedos |
| `piso.js` | Desenha um andar pronto sem o editor, com móveis mais leves. Precisa dar o mesmo resultado que `desenhaPiso` de `editor.js` |
| `andares-celular/` | Os andares da versão para celular, um arquivo por andar, só com móveis desenhados por código |
| `andares/` | Os 103 andares do quarteirão e os 48 dos modelos de torre do bairro, já mobiliados. Se o catálogo mudar e eles não forem refeitos, o editor volta a gerar cada andar na hora |
| `plantas-torre.js` | Plantas que seguem o contorno de cada torre do quarteirão, mobiliadas pelo gerador |
| `quarteirao-dados.js` | Contornos, alturas, cores e paisagismo do quarteirão. Para outro quarteirão, troque só este arquivo |
| `bairro.js` | O bairro em volta do quarteirão: ruas, 100 torres, 501 casas, muros e árvores. Tem versão simples de longe e detalhada de perto |
| `bairro.json` | Contornos, alturas e posições do bairro, em metros a partir do quarteirão |
| `bairro-modelos.js` | Os oito modelos de torre do bairro, cores e nomes inventados |
| `atlas.js`, `atlas.json`, `atlas-malhas.json` | Móveis do Atlas |

As medidas são em centímetros. O mesmo código, com os mesmos parâmetros, gera sempre o mesmo interior.

## Jogar

Abra **Quarteirão** ou **Bairro** e depois **Jogar**.

| Tecla | O que faz |
| --- | --- |
| W A S D ou setas | Anda (com Shift, corre) |
| Clique | Usa o móvel ou objeto, ou anda até o ponto |
| Espaço | Usa o que está mais perto, ou levanta |
| Q e E | Gira a câmera |
| Roda do mouse | Aproxima e afasta |
| N, L e M | Noite, luz do cômodo e som |
| B | No bairro, abre o mapa. Um clique leva direto ao lugar |
| Esc | Fecha o painel, para a ação ou sai do jogo |

### No celular

Abra `celular.html` (http://127.0.0.1:8123/celular.html). Ela vai direto para o jogo.

| Gesto | O que faz |
| --- | --- |
| Toque | Anda até o ponto, usa o móvel ou entra no prédio |
| Segurar e arrastar | O personagem segue o dedo |
| Dois dedos | Aproximam, afastam e giram a vista |
| Botão amarelo | Faz o que dá para fazer ali: entrar, sentar, levantar |
| Mapa redondo | Abre o mapa. Um toque leva direto ao lugar |

Para um móvel novo reagir ao clique, ele só precisa de um `papel` no catálogo. A lista de papéis e ações fica no começo de `site/acoes.js`.

## Testes

Rode a partir da raiz, com o editor servido na porta 8123 em outro terminal.

```sh
npm install
npx playwright install chromium
npm run teste:sorteios   # gera combinações aleatórias e procura defeitos
npm run teste:telas      # testa a interface e valida os GLB
```

## Refazer os dados

```sh
npm run gerar:casas      # reescreve site/casas.js
npm run gerar:predios    # reescreve site/blocos.js
npm run gerar:andares    # reescreve site/andares/, com o editor servido na porta 8123
npm run gerar:celular    # reescreve site/andares-celular/, também com o editor servido

# Atlas: reescreve site/atlas.json e site/atlas-malhas.json
pip install numpy scipy shapely pillow meshoptimizer
cd atlas/extracao && python3 comp.py && python3 empacotar.py
```

## Licenças de terceiros

Os contornos em `site/quarteirao-dados.js` vêm do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL). O crédito na tela do quarteirão precisa ficar.

Os contornos em `site/bairro.json` vêm do Overture Maps (OpenStreetMap, Google Open Buildings e Microsoft, licença ODbL) e as alturas do Google Open Buildings 2.5D Temporal (CC BY 4.0). As torres foram ajustadas ao modelo de tamanho mais próximo e a quantidade de andares é estimada. Cores, telhados, árvores, carros, muros, áreas de lazer, nomes e plantas são inventados, e o terreno é plano. As casas não abrem por dentro.

`site/vendor/` contém o three.js r170 e os leitores de GLB dele, sob licença MIT (veja `site/vendor/LICENSE`).
