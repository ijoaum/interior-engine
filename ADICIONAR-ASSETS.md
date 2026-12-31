# Como adicionar assets 3D

Guia para pessoas e agentes que vão acrescentar modelos 3D ao projeto. **Não é preciso mexer na engine.** Um asset novo é um arquivo `.glb` numa pasta mais uma linha num catálogo.

## O que você pode alterar

- `site/modelos/<ambiente>/*.glb`: os modelos.
- `site/modelos/catalogo.json`: os dados de cada modelo.

Não altere mais nada em `site/`, nem `ferramentas/`, `testes/` ou `atlas/`. A pasta `assets/` também não: ela é uma exportação dos móveis que já existem, e o editor não a lê. Se um asset só funcionar mudando a engine, pare e explique o motivo a quem pediu.

## Passo a passo

1. Copie o arquivo para a pasta do ambiente: `site/modelos/sala-de-estar/sofa-italiano.glb`.
   Pastas aceitas: `sala-de-estar`, `sala-de-jantar`, `cozinha`, `quarto`, `infantil`, `banheiro`, `lavanderia`, `escritorio`, `varanda-e-jardim`, `lazer`, `iluminacao`, `decoracao`, `portas-e-janelas`, `predio`.
   Use nomes em minúsculas, com hífens e sem acentos.
2. Rode `npm run assets`. O comando cria a linha do modelo no catálogo, mede o arquivo e aponta problemas. Só precisa do Node 20 ou mais novo, sem `npm install`.
3. Abra `site/modelos/catalogo.json` e ajuste a linha nova (veja os campos abaixo).
4. Rode `npm run assets` de novo, até aparecer `0 erros`. Leia também os avisos.
5. Confira o resultado com os olhos (veja "Conferir as fotos").
6. Faça o commit do `.glb` junto com o `catalogo.json`.

## Campos do catálogo

```json
{"id":"sofa-italiano","arquivo":"sala-de-estar/sofa-italiano.glb","nome":"Sofá italiano","ambiente":"Sala de estar","apoio":"piso","medidas_cm":[220,95,82],"giro":0}
```

| Campo | O que é |
|---|---|
| `id` | Identificador único. **Nunca mude depois de criado**: os projetos salvos usam esse nome |
| `arquivo` | Caminho dentro de `site/modelos/` |
| `nome` | Nome que aparece no catálogo, em português e com acentos |
| `ambiente` | Aba do catálogo, escrita como na interface: `Sala de estar`, `Escritório`, `Iluminação` |
| `apoio` | Onde a peça fica: `piso`, `superficie` (em cima de outro móvel), `parede` ou `teto` |
| `medidas_cm` | `[largura, profundidade, altura]` reais, em centímetros |
| `giro` | `0`, `90`, `180` ou `270`: gira a peça até a frente dela olhar para a frente |
| `tomba` | Opcional. `90` ou `270` levanta um modelo que veio deitado |
| `apoia_objetos` | Opcional. `true` se dá para pôr objetos em cima (mesas, aparadores). O apoio é o topo da peça |
| `altura_do_chao_cm` | Opcional, só para `parede`: altura inicial da base da peça |
| `papel` | Opcional. Lista com o papel do modelo nas casas geradas, como `["sofa"]` (veja abaixo) |
| `estilo` | Opcional. Ajuda o gerador a combinar os móveis: `Contemporâneo`, `Moderno`, `Moderno brasileiro`, `Urbano compacto`, `Industrial`, `Retrô`, `Art déco`, `Clássico`, `Provençal`, `Escandinavo`, `Japandi`, `Minimalista`, `Orgânico`, `Boho`, `Rústico` ou `Praiano` |
| `topo_cm` | Calculado pelo comando: a área plana onde cabem objetos. Não preencha |
| `substitui` | Opcional. Usa o modelo no lugar de um móvel que já existe (veja abaixo) |
| `fonte`, `licenca` | Opcionais, mas preencha quando o modelo vier da internet |

Portas e janelas abrem vãos nas paredes, e isso não existe para modelos novos. Para trocar o visual de uma porta ou janela, use `substitui` com o id dela.

### Tamanho

O comando supõe que o arquivo está em metros e tenta corrigir os que vêm em centímetros ou milímetros. Confira sempre se o tamanho faz sentido para o objeto.

Para corrigir sem deformar, preencha **uma** medida e deixe as outras como `null`, por exemplo `[220, null, null]`. O próximo `npm run assets` calcula o resto. Faça isso também sempre que mudar `giro` ou `tomba`, porque largura e profundidade trocam de lugar.

### Usar o modelo nas casas geradas

Preencha `papel`. O gerador sorteia entre todos os modelos com o mesmo papel e dá preferência aos do estilo da casa:

```json
"papel": ["sofa"], "estilo": "Escandinavo"
```

- O modelo entra sempre no tamanho original. Se não couber no cômodo, o gerador tenta outro.
- A lista de papéis, cada um com um exemplo, está em `ferramentas/papeis.json`. Um modelo pode ter mais de um papel. Um papel que não está na lista não existe no gerador, e o comando recusa.
- Deixe sem `papel` as peças que não funcionam sozinhas encostadas numa parede reta, como sofás e mesas de canto. Elas continuam no catálogo, para a pessoa arrastar.
- Um modelo novo muda o sorteio: o mesmo código do gerador pode passar a dar outra casa. Projetos salvos não mudam.
- Para ver o resultado: `node ferramentas/fotos-gerador.cjs casa teste1,teste2` salva fotos de casas geradas em `saida/`. Troque `casa` por `comodo` ou `predio`.

### Trocar um móvel antigo em todo o projeto

`substitui` é outra coisa: troca um móvel desenhado por código em todo lugar, inclusive nas casas e nos cômodos prontos da galeria. Só use quando pedirem.

```json
"substitui": "cadeira-jantar"
```

- O modelo é **esticado** para as medidas do móvel antigo. Escolha um de proporção parecida. O comando avisa quando deformar demais.
- O móvel antigo some do catálogo, e a peça deixa de ter opções de cor. Para desfazer, apague o campo.
- Para ver os ids e as medidas: `grep -o "novo('[^]]*\]" site/moveis.js`.

## Requisitos do arquivo

- glTF 2.0 binário (`.glb`), com as texturas dentro, em PNG ou JPEG.
- Sem compressão Draco, Meshopt ou KTX2.
- De preferência até 20 mil triângulos, 5 MB e texturas de 1024 px. O limite é 25 MB.
- Um objeto por arquivo, sem chão, parede, câmera ou luz junto.
- `.fbx`, `.obj` e `.blend` precisam ser convertidos antes. No Blender: File > Export > glTF 2.0, formato "glTF Binary".
- Animações são ignoradas: a peça aparece parada.
- Use só modelos que o projeto pode distribuir, e anote `fonte` e `licenca`.

A origem e a posição do modelo dentro do arquivo não importam, porque a engine centraliza a peça e a encosta no chão.

## Conferir as fotos

```sh
npm install && npx playwright install chromium   # só na primeira vez
npm start                                        # deixe rodando em outro terminal
npm run teste:modelos                            # ou: npm run teste:modelos -- sofa-italiano,outro-id
```

O teste abre o editor, coloca cada modelo num cômodo, exporta e salva fotos em `saida/modelos-1.png`, `saida/modelos-2.png` e assim por diante. Abra as fotos e confira:

- A peça está em pé e inteira, com cores e texturas.
- Na fileira de baixo, que é a vista de frente, aparece a **frente** do móvel. Se aparecer o lado ou as costas, mude o `giro`.
- As proporções parecem naturais.

Sem o Playwright, abra http://127.0.0.1:8123, busque o modelo pelo nome no catálogo e arraste para o cômodo.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| `usa compressão Draco` | Exporte de novo sem compressão |
| `depende do arquivo externo` | Exporte como `.glb` único, com as texturas dentro |
| `é um ponteiro do Git LFS` | Baixe o arquivo de verdade antes de copiar |
| Peça gigante ou minúscula | Corrija uma medida e deixe as outras `null` |
| Peça deitada | `"tomba": 90` ou `270`, com as medidas em `null` |
| Peça de costas | `"giro": 180` |
| Caixa azul transparente no lugar da peça | O arquivo não carregou. O console do navegador mostra o motivo |

## Pronto quando

- `npm run assets` termina com `0 erros`.
- Se algum modelo ganhou ou perdeu `papel`, avise que falta rodar `npm run gerar:andares`, que refaz os andares prontos do quarteirão. Sem isso, tudo funciona, mas cada andar é gerado na hora.
- As fotos foram conferidas.
- `git status` mostra mudanças só em `site/modelos/`.
