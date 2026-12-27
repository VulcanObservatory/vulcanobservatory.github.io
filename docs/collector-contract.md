# Contrato de datas e estados de coleta

Os arquivos existentes continuam legíveis sem migração. Tipos de domínio não viram um formato único: uma geometria continua GeoJSON, um manifesto continua índice, uma ficha continua entidade com blocos. O que é comum é a proveniência.

| Campo | Significado |
|---|---|
| `published_at` | Data indicada pelo veículo, órgão ou documento. Se há somente dia, mantenha o dia. Se não há data de publicação, deixe vazio; não copie `lastmod` ou a data da coleta. |
| `source.collected_at` | Quando o registro foi lido/validado na origem. Uma cópia mantida conserva a data anterior. |
| `generated_at` | Quando este arquivo, agregação ou bloco foi montado. Não comprova renovação das fontes. |
| `attempted_at` | Quando a tentativa começou. `null` quando não foi consultado. |
| `collection.collected_at` | Última leitura confirmada no conjunto, quando há evidência. Pode ser anterior a `generated_at`. Não substitui as datas por item. |
| `data_until`, `period`, `fetched_at` | Janela de cobertura ou campos históricos do arquivo. Não confundir uma referência fixa com uma fonte vencida. Campos existentes não são removidos por esta migração. |

Metadado comum (`schema_version: 1`): `attempted_at`, `collected_at`, `status`, `retained_count`. Manchetes usam `news_collection` no arquivo compartilhado com outras entidades. Fichas também guardam `mode`: `remote`, `composite` ou `reference`. Nas fichas, `retained_count` no status de um bloco vale 0/1 para a cópia daquele bloco; em conjuntos de itens é o número de registros. Uma referência ou um bloco composto pode ter data de montagem sem data única de coleta na origem.

Estados: `ok`, `empty` (resposta válida sem itens), `partial` (alguma entrada falhou), `failed`, `not_checked`, `not_applicable`, `reference`. Não use a ausência de itens como prova de falha sem considerar a validade da resposta e a política de retenção. Se o parser não puder validar a fonte, a última cópia continua com suas datas, sinalizada onde o formato permite. Priorize IDs da fonte e URL; deduplicação por título similar é uma regra de manchetes, não uma chave universal.

## Publicação e testes

Guarde separadamente três evidências: execução no runner, atualização no Git, deploy que serve o mesmo SHA. Não confunda Actions verde com saída publicada. Teste retenção e parsing com entradas sintéticas e sem acesso ao produtor. Gatilhos, gates e destinos existentes não são habilitados por estas regras. O primeiro resultado em ambiente real deve vir da próxima coleta já autorizada, não de um disparo criado para teste.

### Manchetes: um contrato de escrita

A coleta diária e a de manchetes usam `scripts/headline-publication.mjs` para montar em conjunto `entities.json`, `health.json` e `news-audit.json`. A diária também atualiza OSM e as linhas de saúde das suas outras fontes; a de manchetes não altera as demais entidades nem avança a data geral de coleta. As três saídas carregam o mesmo metadado de tentativa. Uma falha não avança a data das manchetes preservadas.

Os dois workflows conservam seus horários e o acionamento manual. Eles dividem a trava de concorrência por ref (um em execução; o GitHub Actions pode substituir uma execução pendente por outra). Com a escrita habilitada, a coleta começa no `main` atual e não reaplica um snapshot se algum dos seus arquivos declarados mudou na origem depois do checkout. Mudanças em outros arquivos não bloqueiam a publicação. Nenhum gate de escrita é ativado por essa lógica.
