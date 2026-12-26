# Verificação local antes de transferir o domínio

Este teste não mexe em DNS nem em GitHub Pages e não consulta a rede. É para o pacote **candidato a servir o domínio oficial**, não para reprovar a publicação do espelho atual.

```sh
python3 scripts/check-pages-cutover.py .output/public
```

O espelho pode usar o site oficial como arquivo. A mesma estratégia deixa de funcionar se assumir esse próprio domínio sem hospedar os destinos: os HTMLs que apontam para o endereço original não substituem as páginas do DJ nem as edições do Jornal. O teste exige as três entradas do DJ e as três edições históricas de novembro com HTML de conteúdo, PDF e CSV. Confira o resultado antes de trocar o domínio e não use o espelho atual como único substituto dessas páginas/arquivos. Se a decisão for hospedá-los em outro domínio, valide separadamente a origem alternativa, redirecionamentos, disponibilidade e acesso ao PDF a partir do Boletim.

Um resultado verde só verifica presença, formato inicial e ausência de redirecionamento meta nas rotas conhecidas. Antes da troca, ainda é necessário ler o HTML, abrir as edições, testar os fluxos do DJ no artefato, checar o download/merge do Boletim na origem prevista e documentar a volta ao site anterior. Não habilite escrita de coletores, R2 ou ingest municipal como parte deste teste.
