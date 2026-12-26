# Indicadores municipais: referências públicas do IBGE

O recorte usa somente as [tabelas SIDRA](https://apisidra.ibge.gov.br/home/ajuda) indicadas, sempre com o código IBGE do município na dimensão `n6`. Não percorre sites nem procura fontes alternativas por nome.

| Bloco | Página pública | Recorte |
| --- | --- | --- |
| Censo | [4714](https://sidra.ibge.gov.br/tabela/4714) | 2022, população residente (93), área (6318) e densidade (614) |
| Estimativa | [6579](https://sidra.ibge.gov.br/tabela/6579) | 9324, último ano informado, sem regredir um valor já confirmado |
| MUNIC: plano de cultura | [9703](https://sidra.ibge.gov.br/tabela/9703) | 2021, variável 603, classificação 1529 |
| MUNIC: fundos municipais | [9706](https://sidra.ibge.gov.br/tabela/9706) | 2021, variável 603, classificação 1536 |
| MUNIC: conferências | [9702](https://sidra.ibge.gov.br/tabela/9702) | 2021, variável 603, classificação 1528 |
| MUNIC: legislação de patrimônio | [9705](https://sidra.ibge.gov.br/tabela/9705) | 2021, variável 603, classificação 1535 |

Os códigos estão nos endpoints oficiais `https://servicodados.ibge.gov.br/api/v3/agregados/<tabela>/metadados`. Foram conferidos no catálogo; o coletor não pede novamente o mesmo catálogo para cada cidade. Os dados vêm da API SIDRA, cuja posição das dimensões pode mudar de acordo com a consulta. As colunas são identificadas pelo cabeçalho, e os registros precisam confirmar o código territorial e o período. Um total ou sinal de indisponibilidade não substitui uma resposta classificada da MUNIC.

Censo e estimativa são independentes. Se um indicador desaparecer, a ficha mantém sua última cópia e a data de origem, com estado parcial. Cada subtabela MUNIC valida separadamente e só substitui a anterior ao confirmar a resposta. A escrita atômica da ficha evita que um arquivo incompleto substitua o anterior. Em uma execução explícita apenas de IBGE/MUNIC, não há necessidade de consultar o Worker de lugares. As agendas e os dados já versionados permanecem iguais.
