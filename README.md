# Observatório Vulcão (Vulcan Observatory)

Plataforma aberta do Planalto Alcalino: Caldas, Poços de Caldas, Águas da Prata, Andradas, Santa Rita de Caldas, São João da Boa Vista, Ibitiúra de Minas, Bandeira do Sul, Divinolândia, Santo Antônio do Jardim, Botelhos, São Sebastião da Grama e Vargem Grande do Sul.

O [espelho GitHub Pages](https://vulcanobservatory.github.io/) publica a versão estática feita em Nuxt e Vue. O mapa usa MapLibre. As páginas, o Jornal e o Boletim distinguem referências fixas, fontes atualizadas periodicamente e dados não confirmados na última coleta. Os arquivos de dados ficam em `public/data/`; periodicidade e data da referência variam conforme a fonte.

## Regras de coleta

Só fontes públicas e permitidas. Para notícias, título e link, sem copiar o texto integral. Não publicar telefone ou e-mail pessoal. Se uma coleta falhar, manter a última cópia quando houver e indicar que não foi atualizada. A coleta ligada ao Instagram está desativada.

## Rede do Vulcão

Rede do Vulcão é o nome atual da rede social do Observatório. A experiência nova segue uma publicação separada e não faz parte deste build estático.

## Aplicativos (Android, iOS, macOS, Windows/Linux)

O site também instala como app. Cada plataforma tem seu próprio repositório e é
construída só no CI; os binários saem na release **apps** deste repositório, como
arquivos reais (sem zip).

| Plataforma | Repositório | Arquivos |
| --- | --- | --- |
| Android | [vulcan-android](https://github.com/VulcanObservatory/vulcan-android) | `.apk` (instala direto) e `.aab` |
| iOS | [vulcan-ios](https://github.com/VulcanObservatory/vulcan-ios) | `.ipa` sem assinatura (Xcode ou AltStore) |
| macOS | [vulcan-macos](https://github.com/VulcanObservatory/vulcan-macos) | `.dmg` e `.app.zip` |
| Windows / Linux | [vulcan-windows](https://github.com/VulcanObservatory/vulcan-windows) | instalador e portátil `.exe`, `.AppImage`, `.deb` |

Baixar: [release apps](https://github.com/VulcanObservatory/vulcanobservatory.github.io/releases/tag/apps)

Cada push na `main` dispara `.github/workflows/apps.yml`, que pede a reconstrução
dos quatro repositórios; cada um publica de volta nesta release.

## Desenvolvimento

```sh
pnpm install --frozen-lockfile
NUXT_APP_BASE_URL=/ pnpm dev
pnpm test
pnpm typecheck
```

`pnpm generate` cria o site estático em `.output/public/`. A presença de um workflow no repositório não habilita escrita de coletas, espelhamento R2 ou ingestão municipal. Essas integrações dependem da configuração do ambiente. O Pages não publica o Worker. Veja a [verificação local antes da troca de domínio](docs/pages-cutover.md).
