# Observatório Vulcão (Vulcan Observatory)

Plataforma aberta do Planalto Alcalino: Caldas, Poços de Caldas, Águas da Prata, Andradas, Santa Rita de Caldas, São João da Boa Vista, Ibitiúra de Minas, Bandeira do Sul, Divinolândia, Santo Antônio do Jardim, Botelhos, São Sebastião da Grama e Vargem Grande do Sul.

O [espelho GitHub Pages](https://vulcanobservatory.github.io/) publica a versão estática feita em Nuxt e Vue. O mapa usa MapLibre. As páginas, o Jornal e o Boletim distinguem referências fixas, fontes atualizadas periodicamente e dados não confirmados na última coleta. Os arquivos de dados ficam em `public/data/`; periodicidade e data da referência variam conforme a fonte.

## Regras de coleta

Só fontes públicas e permitidas. Para notícias, título e link, sem copiar o texto integral. Não publicar telefone ou e-mail pessoal. Se uma coleta falhar, manter a última cópia quando houver e indicar que não foi atualizada. A coleta ligada ao Instagram está desativada.

## Rede do Vulcão

Rede do Vulcão é o nome atual da rede social do Observatório. A experiência nova segue uma publicação separada e não faz parte deste build estático.

## Desenvolvimento

```sh
pnpm install --frozen-lockfile
NUXT_APP_BASE_URL=/ pnpm dev
pnpm test
pnpm typecheck
```

`pnpm generate` cria o site estático em `.output/public/`. A presença de um workflow no repositório não habilita escrita de coletas, espelhamento R2 ou ingestão municipal. Essas integrações dependem da configuração do ambiente. O Pages não publica o Worker. Veja a [verificação local antes da troca de domínio](docs/pages-cutover.md).
