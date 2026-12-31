# Instruções para agentes

Editor isométrico de interiores em HTML e JavaScript puro, sem build. O `README.md` explica as pastas e os testes.

## Pediram para adicionar modelos ou assets 3D?

Siga o `ADICIONAR-ASSETS.md`. Altere **somente** `site/modelos/`. Não mexa na engine, isto é, em nenhum outro arquivo de `site/`.

## Pediram outra coisa?

- Rode os testes da área que você mudou (lista no `README.md`).
- Os ids de móveis e modelos não podem mudar, porque os projetos salvos usam esses nomes.
- O mesmo código do gerador, com os mesmos parâmetros, precisa dar o mesmo resultado.
- Textos da interface e da documentação em português.
