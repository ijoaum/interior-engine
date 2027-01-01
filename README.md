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
| `site/modelos-leves/` | Cópias compactadas dos modelos, que o site usa no lugar dos originais: 39 MB em vez de 167 MB. Saem de `npm run modelos:leves`. Modelo sem cópia é lido do original, então quem acrescenta um não precisa fazer nada a mais |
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
| `efeitos/` | Efeitos visuais do quarteirão: `ceu`, `materiais`, `vegetacao`, `agua`, `cenario`, `particulas`, `vida` (animais e trânsito), `som` e `pos` (pós-processamento). O contrato entre eles está no começo de `efeitos/index.js` |
| `personagem.js` | O personagem no jogo: qual animação toca, roupas, olhar e pés no desnível |
| `personagem.glb` | Modelo low poly, esqueleto e as 26 animações. Sai do Blender: veja [Personagem](#personagem) |
| `acoes.js` | O que cada móvel faz no clique, com os efeitos e os sons |
| `andares/` | Os 103 andares do quarteirão e os 48 dos modelos de torre do bairro, já mobiliados. Se o catálogo mudar e eles não forem refeitos, o editor volta a gerar cada andar na hora |
| `plantas-torre.js` | Plantas que seguem o contorno de cada torre do quarteirão, mobiliadas pelo gerador |
| `quarteirao-dados.js` | Contornos, alturas, cores e paisagismo do quarteirão. Para outro quarteirão, troque só este arquivo |
| `bairro.js` | O bairro em volta do quarteirão: ruas, 100 torres, 501 casas, muros e árvores. Tem versão simples de longe e detalhada de perto |
| `bairro.json` | Contornos, alturas e posições do bairro, em metros a partir do quarteirão |
| `bairro-modelos.js` | Os oito modelos de torre do bairro, cores e nomes inventados |
| `atlas.js`, `atlas.json`, `atlas-malhas.json` | Móveis do Atlas |

As medidas são em centímetros. O mesmo código, com os mesmos parâmetros, gera sempre o mesmo interior.

## Paredes

O botão **Paredes**, na barra da câmera, escolhe a altura delas. A escolha vale para o editor, para o quarteirão e o bairro por dentro e para o jogo, e fica gravada no navegador. No jogo, a tecla P passa para o modo seguinte.

| Modo | Como fica |
| --- | --- |
| Inteiras | Todas até em cima, com janelas, portas, quadros e cortinas |
| Automático | O padrão. Ficam inteiras, e baixam até o rodapé só as que estão entre a câmera e o que você olha: o cômodo aberto, o do cursor ou o do móvel escolhido no editor, e o do personagem no jogo. Sem um cômodo em foco, baixam todas as que tapam algum cômodo |
| Cortadas | O corte antigo: as da frente ficam baixas ou pela metade, e no jogo somem |
| Baixas | Todas no rodapé, para ver a planta |

No jogo, só as paredes, fachadas e aberturas mudam de altura. Móveis de chão permanecem no lugar, mesmo que encubram o personagem. A decoração presa à parede some enquanto ela baixa e volta na altura original quando a parede termina de subir. Durante a transição, a base preenche apenas o espaço abaixo da parede. Em Cortadas, a mesma base fecha o vão no piso.

Uma parede em pé protege do clique o que está atrás dela. O modo não muda o GLB exportado. Pelo endereço, `?paredes=cortadas` fixa o modo sem gravar (`inteiras`, `automatico`, `cortadas` ou `baixas`). O teste é `node testes/paredes.cjs`.

## Jogar

Abra **Quarteirão** ou **Bairro** e depois **Jogar**.

| Tecla | O que faz |
| --- | --- |
| W A S D ou setas | Anda (com Shift, corre) |
| Clique | Usa o móvel ou objeto, ou anda até o ponto |
| Espaço | Usa o que está mais perto, ou levanta |
| Q e E | Gira a câmera |
| Roda do mouse | Aproxima e afasta |
| C | Troca entre a câmera isométrica e a de terceira pessoa |
| N, L e M | Noite, luz do cômodo e som |
| P | Muda o modo das paredes |
| B | No bairro, abre o mapa. Um clique leva direto ao lugar |
| Esc | Fecha o painel, para a ação ou sai do jogo |

Para um móvel novo reagir ao clique, ele só precisa de um `papel` no catálogo. A lista de papéis e ações fica no começo de `site/acoes.js`.

## Visual

No quarteirão e dentro do jogo, o botão **Visual** muda a hora do dia, a chuva e a qualidade gráfica. As predefinições são Desligada, Baixa, Média, Alta e Máxima. Também dá para mudar uma por uma a resolução, as sombras, a vegetação, o pós-processamento e as partículas e vida (carros, gatos, aves), e a predefinição vira Personalizada. Quem nunca escolheu começa na Máxima, inclusive no celular; só computadores sem placa de vídeo começam na Desligada. A escolha fica gravada no navegador.

Com **Resolução automática**, a resolução cai quando o desenho fica lento e volta aos poucos quando sobra tempo, sem passar da resolução escolhida. **Mostrar FPS** exibe os quadros por segundo, o intervalo médio entre eles e a escala atual. A segunda linha mostra o tempo de CPU do quadro (lógica e envio do desenho) e amostras assíncronas do tempo de GPU. Os dois podem se sobrepor. Se o navegador não expõe o temporizador WebGL, aparece **GPU indisponível**. O **1% low** converte em FPS a média dos 1% de intervalos mais lentos dos últimos cinco segundos. A leitura começa com 30 intervalos e recomeça ao trocar de aba.

**Otimizar para celular** vem ligado quando o navegador indica toque como entrada principal. Essa opção é independente da qualidade e da resolução automática. A câmera continua na escala escolhida. O pós-processamento usa FXAA sem a etapa extra de MSAA e calcula brilho e desfoque com um quarto da largura e da altura da cena. O reflexo do piso é atualizado com menos frequência quando o jogador está parado. A opção fica gravada e pode ser desativada no mesmo menu para comparar a nitidez das bordas, as sombras e os reflexos.

**Sombras** usa a sombra simples do Three.js em Baixa. Em Média e Alta o filtro PCF tem largura fixa no computador e no celular, com uma e quatro leituras interpoladas por mapa, respectivamente. A borda pode ficar mais definida. Em Média os mapas de sol têm 2048 e 1024 pixels de lado no computador, ou 1024 e 512 com **Otimizar para celular**. Em Alta as dimensões dobram, respeitando o limite da GPU. Na câmera isométrica, se o andar cabe no mapa principal, basta uma projeção. Só os trechos afetados por objetos móveis são restaurados do mapa estático. O personagem parado atualiza sua sombra de repouso em intervalos de 100 ms nesses interiores.

**Luz dos cômodos.** O gerador aproveita as luminárias da planta e procura espaço para plafons, abajures em mesas livres, interruptores perto das portas e um quadro por apartamento ou área comum. Os controles de parede só entram onde há espaço. Em **Jogar**, use o interruptor, a tecla **L** ou o botão **Luz** para acender ou apagar o teto. O botão **Quadro** e o quadro na parede permitem apagar ou selecionar 50% ou 100% por cômodo. O jogo lembra a escolha enquanto a sessão estiver aberta. As áreas comuns começam em 50%, os apartamentos com o teto apagado. Abajures e luminárias de piso têm comando próprio. As peças de teto ficam visíveis em terceira pessoa e no editor com o cômodo aberto. A vista isométrica do jogo preserva a iluminação sem cobrir os móveis.

Com os efeitos de céu ativos, um mapa pequeno por andar guarda o alcance da luz de teto e a luz difusa que entra pelas janelas. A luz externa acompanha o horário e a chuva. É uma aproximação. A cena reutiliza até seis luzes pontuais próximas e só a mais próxima pode projetar a sombra dos objetos em movimento. O mapa é descartado ao deixar o andar.

No jogo, escada e elevador preparam apenas o destino. A montagem divide os cômodos e móveis entre quadros, e o Worker monta os índices dos cinco níveis de detalhe. Na câmera isométrica, só se descarta um móvel por oclusão quando a projeção de toda a sua caixa cabe em uma parede em pé, sem cruzar uma abertura. O objeto continua projetando sombra.

Pelo endereço dá para fixar tudo isso, sem gravar: `?qualidade=alta&hora=17&chuva=1`. A qualidade aceita `desligada`, `baixa`, `media`, `alta` e `maxima`, e `?visual=0`, `1` ou `2` equivalem a Desligada, Baixa e Máxima. Com `so=ceu,pos`, só esses módulos são carregados, o que ajuda a achar um defeito.

Ao sair de um prédio, os andares recentes ficam fora da cena, sem recalcular suas matrizes. A reserva reutiliza os buffers de vértices e índices das malhas fundidas (até dois andares e 128 MiB; um andar e 64 MiB em telas de toque ou com até 4 GB de memória informada). Esse limite não inclui texturas nem o andar aberto. O jogo reaproveita também a grade de colisão. As versões leves dos móveis ficam no IndexedDB, dentro dos 96 MiB compartilhados com os outros efeitos; sem acesso ao banco, o Worker calcula normalmente.

As ferramentas usam o Chrome e a placa de vídeo. A variável `PORTA` troca a porta (padrão 8123).

```sh
node ferramentas/foto-efeitos.cjs saida/foto.png "hora=17" jogo   # tira uma foto
node ferramentas/medir.cjs maxima                                 # mede cinco cenas fixas em 1920x1080 e imprime uma tabela
```

## Personagem

O modelo e as animações são feitos no Blender 5.2 por `ferramentas/personagem.py`:

```sh
blender -b -P ferramentas/personagem.py
```

O script gera `site/personagem.glb`, que o jogo carrega, e `assets/personagem/personagem.blend`, para abrir e ajustar à mão. Rodar o script de novo substitui os dois. Quem editar só o `.blend` precisa exportar o GLB com os mesmos nomes de ossos, materiais e animações.

As roupas são cores e um corte de camisa (`camiseta`, `longa`, `moletom` ou `social`), na lista `ROUPAS` de `site/personagem.js`. Uma animação nova com o nome de uma pose passa a valer quando o jogo usa essa pose.

## App de telefone

O site pode ser instalado como app, com ícone e tela cheia, e abre sem internet com o que já foi usado antes. O navegador só permite isso em HTTPS ou em localhost. No Android e no computador aparece o botão **Instalar app**; no iPhone, a página explica o caminho pelo menu Compartilhar.

`site/sw.js` guarda os arquivos e `site/app.js` faz a oferta. Um módulo novo carregado só depois, com `import()`, precisa entrar na lista `DEPOIS` do `sw.js`. Em localhost isso tudo fica desligado, a não ser com `?app` no endereço. Os ícones saem de `ferramentas/icones.cjs`, e o teste é `node testes/app.cjs`, que não precisa do servidor.

## three.js

A versão é a r188, em `site/vendor/`. O pacote do npm não traz mais o arquivo minificado, então ele é gerado uma vez, dentro da pasta do pacote:

```sh
npx esbuild@0.25 build/three.module.js --bundle --format=esm --minify --legal-comments=inline --outfile=three.module.min.js
```

`GLTFLoader`, `GLTFExporter`, `BufferGeometryUtils`, `SkeletonUtils`, `RoundedBoxGeometry` e `meshopt_decoder` são cópias de `examples/jsm/`, com os caminhos dos `import` ajustados para a mesma pasta. Ao trocar de versão, confira os trechos de shader que `site/efeitos/` remenda: `?depura=1` no endereço mostra os erros de compilação.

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

# Atlas: reescreve site/atlas.json e site/atlas-malhas.json
pip install numpy scipy shapely pillow meshoptimizer
cd atlas/extracao && python3 comp.py && python3 empacotar.py
```

## Licenças de terceiros

Os contornos em `site/quarteirao-dados.js` vêm do OpenStreetMap (© colaboradores do OpenStreetMap, licença ODbL). O crédito na tela do quarteirão precisa ficar.

Os contornos em `site/bairro.json` vêm do Overture Maps (OpenStreetMap, Google Open Buildings e Microsoft, licença ODbL) e as alturas do Google Open Buildings 2.5D Temporal (CC BY 4.0). As torres foram ajustadas ao modelo de tamanho mais próximo e a quantidade de andares é estimada. Cores, telhados, árvores, carros, muros, áreas de lazer, nomes e plantas são inventados, e o terreno é plano. As casas não abrem por dentro.

`site/vendor/` contém o three.js r170 e os leitores de GLB dele, sob licença MIT (veja `site/vendor/LICENSE`).
