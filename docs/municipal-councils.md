# Câmara e prefeitura: páginas específicas nas fichas

Os endereços autorizados para leitura ficam em `scripts/municipios-config.json`, na entrada de cada município. `site` é o endereço exibido; `page`, `feed` e `api` são entradas específicas para cada adaptador. `kind: link` não coleta dados.

| Adaptador | Fonte e recorte |
| --- | --- |
| `sapl` | APIs públicas das câmaras de Andradas, São João da Boa Vista e Bandeira do Sul: `/api/materia/materialegislativa/` e `/api/materia/tipomaterialegislativa/`. A data é a apresentação da matéria legislativa. |
| `rss` / `wp` | Feeds das câmaras de Poços de Caldas, Botelhos e Santa Rita de Caldas. RSS/Atom separa data de publicação de atualização; o dia informado pela fonte não é convertido em hora. |
| `ds` | Listagens das câmaras de Águas da Prata e Ibitiúra de Minas e da Prefeitura de Ibitiúra. Só entra o cartão com publicação confirmada, ou a página da própria matéria no mesmo site. |
| `list` | Listagens públicas de Caldas, Santo Antônio do Jardim e Vargem Grande do Sul, com seletores separados. Qualquer detalhe consultado fica no domínio do próprio portal e, quando configurado, na seção específica de notícias. |
| `link` | Divinolândia e São Sebastião da Grama: link de referência, sem leitura automática. |

Partes confirmadas podem avançar enquanto as anteriores ficam retidas quando o portal falha em parte. A confirmação de data de detalhe usa marcação de publicação ou data explicitamente rotulada, nunca a primeira data da página. Páginas de categoria e endereços em outro site não viram detalhes. Conteúdo é limitado a 3 MiB por tentativa; as novas tentativas são só para erros transitórios. Em negativa de acesso ou estrutura não confirmada, não há tentativa de contornar o site.
