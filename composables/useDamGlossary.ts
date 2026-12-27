// Glossário único da página /barragens: alimenta a seção 08 e as explicações
// que abrem ao toque em cada termo (DamTerm.vue). Uma fonte só, para o texto
// do glossário e o do popover nunca divergirem.
export type DamTerm = {
  id: string
  term: string
  term_en: string
  d: string
  d_en: string
  why?: string
  why_en?: string
  now?: string
  now_en?: string
  novo?: boolean
}

export const DAM_TERMS: DamTerm[] = [
  {
    id: 'cri',
    term: 'CRI · Categoria de Risco',
    d: 'Classificação da barragem em baixa, média ou alta, a partir das características da estrutura, do estado de conservação e do plano de segurança.',
    why: 'O CRI olha para a barragem por dentro: o quanto ela pode falhar. Não diz nada sobre o tamanho do estrago se falhar, isso é o DPA.',
    term_en: 'CRI · Risk Category',
    d_en: "The dam's classification as low, medium or high, from the structure's characteristics, its state of repair and its safety plan.",
    why_en: 'CRI looks at the dam from the inside: how likely it is to fail. It says nothing about how big the damage would be if it did; that is the DPA.',
  },
  {
    id: 'dpa',
    term: 'DPA · Dano Potencial Associado',
    d: 'O que aconteceria se a barragem rompesse: volume, população a jusante, impacto ambiental. É medido separado do risco.',
    why: 'Uma barragem pode ter CRI baixa e DPA alto: estrutura saudável, mas muita gente e muita água abaixo dela.',
    term_en: 'DPA · Associated Potential Damage',
    d_en: 'What would happen if the dam broke: volume, population downstream, environmental impact. It is measured separately from risk.',
    why_en: 'A dam can have low CRI and high DPA: a healthy structure with a lot of people and a lot of water below it.',
  },
  {
    id: 'dce',
    term: 'DCE · Documento de Conformidade e Enquadramento',
    d: 'Declara se a barragem se enquadra ou não na Política Nacional de Segurança de Barragens, e desde quando o empreendedor mantém esse documento em dia.',
    why: 'É o papel que diz se a estrutura está sob as regras federais de segurança ou fora delas.',
    term_en: 'DCE · Compliance and Classification Document',
    d_en: 'States whether the dam falls under the National Dam Safety Policy or not, and since when the operator has kept that document up to date.',
    why_en: 'It is the paper that says whether the structure is under the federal safety rules or outside them.',
  },
  {
    id: 'paebm',
    term: 'PAEBM · PAE',
    d: 'Plano de Ação de Emergência para Barragens de Mineração: cenários, rotas de fuga, sirenes e quem avisa quem.',
    why: 'Em Poços de Caldas, 12 barragens têm PAE: 9 da Alcoa e 3 do DME. Sem plano, a zona de autossalvamento não tem protocolo de aviso.',
    term_en: 'PAEBM · PAE',
    d_en: 'Emergency Action Plan for Mining Dams: scenarios, escape routes, sirens and who warns whom.',
    why_en: 'In Poços de Caldas, 12 dams have a PAE: 9 from Alcoa and 3 from DME. Without a plan, the self-rescue zone has no warning protocol.',
  },
  {
    id: 'ne',
    term: 'NE 1, 2, 3 · Nível de Emergência',
    d: 'O 1 é anomalia controlada, sem exigir evacuação. O 2 exige ação corretiva imediata. O 3 é ruptura iminente, com evacuação da zona de autossalvamento.',
    why: 'É o estado declarado pela ANM, não uma previsão. Muda quando a inspeção encontra uma condição nova, e sai do nível quando ela é resolvida.',
    term_en: 'NE 1, 2, 3 · Emergency Level',
    d_en: 'Level 1 is a controlled anomaly, with no evacuation required. Level 2 requires immediate corrective action. Level 3 is imminent failure, with evacuation of the self-rescue zone.',
    why_en: 'It is the state declared by ANM, not a forecast. It changes when an inspection finds a new condition, and leaves the level when that condition is resolved.',
  },
  {
    id: 'zas',
    term: 'ZAS · Zona de Autossalvamento',
    d: 'A faixa a jusante onde não dá tempo de a Defesa Civil avisar. Quem está ali depende do aviso da própria barragem.',
    why: 'É o trecho em que sirene e plano de fuga deixam de ser conforto e passam a ser a única defesa.',
    term_en: 'ZAS · Self-Rescue Zone',
    d_en: "The strip downstream where Civil Defence has no time to warn anyone. Whoever is there depends on the dam's own warning.",
    why_en: 'It is the stretch where a siren and an escape plan stop being a comfort and become the only defence.',
  },
  {
    id: 'pnsb',
    term: 'PNSB · Política Nacional de Segurança de Barragens',
    d: 'A lei que define quais barragens entram no regime de segurança, com plano, revisão periódica e inspeção.',
    why: 'Das 908 cadastradas no SIGBM, 461 estão enquadradas nela.',
    term_en: 'PNSB · National Dam Safety Policy',
    d_en: 'The law that defines which dams fall under the safety regime, with a plan, periodic review and inspection.',
    why_en: 'Of the 908 registered in SIGBM, 461 fall under it.',
  },
  {
    id: 'sigbm',
    term: 'SIGBM · Sistema Integrado de Gestão de Barragens de Mineração',
    d: 'O sistema da ANM que reúne o cadastro, o CRI, o DPA, o nível de emergência e a inspeção de cada barragem de mineração do país.',
    why: 'É a fonte dos números desta página, atualizada todos os dias.',
    term_en: 'SIGBM · Integrated Mining Dam Management System',
    d_en: "ANM's system holding the register, the CRI, the DPA, the emergency level and the inspection record of every mining dam in the country.",
    why_en: 'It is the source of the numbers on this page, updated every day.',
  },
  {
    id: 'feam',
    term: 'FEAM · SNISB',
    d: 'A FEAM fiscaliza as barragens de mineração em Minas Gerais; o SNISB é o sistema nacional de informação sobre segurança de barragens, da ANA.',
    why: 'São as duas fontes estaduais e federais que cruzam com o SIGBM nesta página.',
    term_en: 'FEAM · SNISB',
    d_en: 'FEAM inspects mining dams in Minas Gerais; SNISB is the national dam-safety information system, run by ANA.',
    why_en: 'They are the two state and federal sources cross-checked against SIGBM on this page.',
  },
  {
    id: 'volume-util',
    novo: true,
    term: 'Volume útil',
    d: 'É a água do reservatório que dá para usar: o volume entre o nível mínimo de operação e a soleira do vertedor, que é o nível máximo. O que fica abaixo do mínimo é o volume morto, que não sai por gravidade.',
    why: 'É a régua do abastecimento e da geração, não a régua da segurança. 100% quer dizer cheio até a soleira do vertedor, e não que a barragem está no limite: a crista, o ponto mais alto da estrutura, fica acima disso.',
    now: 'DME, 21/12/2026: Bortolan 94,7% e Cipó 103,86% do volume útil.',
    term_en: 'Usable volume',
    d_en: 'The water in the reservoir that can actually be used: the volume between the minimum operating level and the spillway sill, which is the maximum level. What sits below the minimum is dead volume, which does not flow out by gravity.',
    why_en: 'It is the ruler for supply and power generation, not the ruler for safety. 100% means full up to the spillway sill, not that the dam is at its limit: the crest, the highest point of the structure, sits above that.',
    now_en: 'DME, 21/12/2026: Bortolan 94.7% and Cipó 103.86% of usable volume.',
  },
  {
    id: 'acima-100',
    novo: true,
    term: 'Acima de 100% de volume útil',
    d: 'Passou da soleira do vertedor: a água começou a passar por cima dela, que é a comporta natural de alívio do reservatório. Não é transbordamento da barragem nem ruptura. Transbordar seria a água passar por cima da crista, que fica acima da soleira.',
    why: 'Em época de chuva, ficar acima de 100% por semanas é o funcionamento previsto do vertedor, não um alerta. O que muda o quadro é a vazão passar do que o vertedor foi dimensionado para escoar, ou a estrutura apresentar anomalia.',
    now: 'Cipó (DME) está acima de 100% desde 07/12/2026: 104,25% em 07/12, 105,43% em 14/12 e 103,86% em 21/12, com o nível 30 cm acima da soleira. Entre fevereiro e abril de 2026 ficou entre 103,6% e 105,8% por dois meses seguidos.',
    term_en: 'Above 100% of usable volume',
    d_en: "It has passed the spillway sill: water began flowing over it, which is the reservoir's natural relief gate. This is not the dam overflowing and not a failure. Overflowing would be water passing over the crest, which sits above the sill.",
    why_en: 'In the rainy season, staying above 100% for weeks is the spillway working as designed, not an alert. What changes the picture is the inflow exceeding what the spillway was sized to carry, or the structure showing an anomaly.',
    now_en: 'Cipó (DME) has been above 100% since 07/12/2026: 104.25% on 07/12, 105.43% on 14/12 and 103.86% on 21/12, with the level 30 cm above the sill. Between February and April 2026 it stayed between 103.6% and 105.8% for two straight months.',
  },
  {
    id: 'nivel-reservatorio',
    novo: true,
    term: 'Nível do reservatório',
    d: 'Quanto o espelho d’água está acima ou abaixo da soleira do vertedor, em centímetros. Negativo é abaixo dela. Positivo é acima, com água passando por cima da soleira.',
    why: 'Junto com o volume útil, mostra se o reservatório está enchendo ou se já está vertendo. Cipó, com 30 cm positivos em 21/12, está vertendo pela soleira.',
    now: 'DME, 21/12/2026: Bortolan 13 cm negativos, Cipó 30 cm positivos.',
    term_en: 'Reservoir level',
    d_en: 'How far the water surface sits above or below the spillway sill, in centimetres. Negative is below it; positive is above it, with water flowing over the sill.',
    why_en: 'Together with usable volume it shows whether the reservoir is filling or already spilling. Cipó, 30 cm positive on 21/12, is spilling over the sill.',
    now_en: 'DME, 21/12/2026: Bortolan 13 cm negative, Cipó 30 cm positive.',
  },
  {
    id: 'extravasor',
    novo: true,
    term: 'Extravasor · vertedouro',
    d: 'O caminho por onde a água sai quando o reservatório enche além do nível máximo operacional. Serve para aliviar a cheia sem forçar a estrutura.',
    why: 'Ver água passando no extravasor não é rompimento: é o projeto funcionando. O problema começa quando a vazão passa do que ele foi dimensionado para escoar.',
    term_en: 'Spillway',
    d_en: 'The path the water takes when the reservoir fills beyond the maximum operating level. It relieves the flood without forcing the structure.',
    why_en: 'Seeing water in the spillway is not a breach: it is the design working. The problem starts when the flow exceeds what it was sized to carry.',
  },
  {
    id: 'jusante',
    novo: true,
    term: 'Jusante e montante',
    d: 'Jusante é o lado para onde a água vai, rio abaixo. Montante é o lado de onde ela vem, rio acima.',
    why: 'Numa barragem, quem está a jusante é quem recebe a onda num rompimento, e é essa distância que define a zona de autossalvamento.',
    term_en: 'Downstream and upstream',
    d_en: 'Downstream is the side the water goes to, downriver. Upstream is the side it comes from, upriver.',
    why_en: 'At a dam, whoever is downstream is who receives the wave in a breach, and that distance is what defines the self-rescue zone.',
  },
  {
    id: 'rejeito',
    novo: true,
    term: 'Rejeito, sedimento e água',
    d: 'Rejeito é o que sobra do processo de mineração depois de extrair o minério, guardado em barragem com água. Sedimento é solo e areia que a água carrega. Água de abastecimento é a do reservatório do DME.',
    why: 'Mesma estrutura de concreto e terra, conteúdo diferente, risco diferente: por isso a barragem do DME não tem nível de emergência da ANM.',
    term_en: 'Tailings, sediment and water',
    d_en: 'Tailings are what is left of the mining process after the ore is extracted, stored in a dam with water. Sediment is soil and sand the water carries. Supply water is what sits in a DME reservoir.',
    why_en: 'Same concrete-and-earth structure, different contents, different risk: that is why a DME dam has no ANM emergency level.',
  },
  {
    id: 'descaracterizacao',
    novo: true,
    term: 'Descaracterização',
    d: 'É descaracterizar a barragem: tirar a água, consolidar o rejeito e devolver o terreno até a estrutura deixar de ser uma barragem e sair das regras de segurança.',
    why: 'É o que a INB faz nas estruturas de Caldas. Até concluir, elas continuam no cadastro e no mapa.',
    term_en: 'Decommissioning',
    d_en: 'To decommission a dam: drain the water, consolidate the tailings and restore the ground until the structure stops being a dam and leaves the safety rules.',
    why_en: 'That is what INB is doing at the Caldas structures. Until it is done, they stay in the register and on the map.',
  },
]

export const DAM_TERM_BY_ID: Record<string, DamTerm> = Object.fromEntries(DAM_TERMS.map((t) => [t.id, t]))

// Seção 08: as siglas na ordem em que aparecem na página, com as novas por último.
export const DAM_GLOSSARY = DAM_TERMS.map((t) => ({ k: t.term.split(' · ')[0], k_en: t.term_en.split(' · ')[0], d: t.d, d_en: t.d_en }))

// Vocabulário do cadastro (CRI, DPA, situação, tipo, estrutura, precisão) em inglês.
// Os dados chegam em português do SIGBM; a página em EN traduz só na exibição.
export const DAM_VALUES_EN: Record<string, string> = {
  Alta: 'High',
  Média: 'Medium',
  Baixa: 'Low',
  Ativa: 'Active',
  Operação: 'Operating',
  'Desativada, operação suspensa': 'Deactivated, operation suspended',
  'Em Descaracterização': 'Being decommissioned',
  Inativa: 'Inactive',
  Desativada: 'Deactivated',
  mineração: 'mining',
  'resíduo industrial': 'industrial waste',
  abastecimento: 'water supply',
  energia: 'power',
  Rejeitos: 'Tailings',
  'Resíduos de bauxita': 'Bauxite residue',
  Sedimentos: 'Sediments',
  'Regularização de vazão': 'Flow regulation',
  Hidrelétrica: 'Hydroelectric',
  'Resíduos industriais': 'Industrial waste',
  barragem: 'dam',
  planta: 'plant',
  reservatório: 'reservoir',
}

export function damValue(v: string | null | undefined, en: boolean) {
  if (!v) return v || ''
  return en ? DAM_VALUES_EN[v] || v : v
}
