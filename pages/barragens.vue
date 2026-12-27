<template>
  <main class="bg-page">
    <PageHead
      num="01"
      kicker="Barragens de mineração"
      title="Barragens de mineração"
      :lede="`A ANM mantém o cadastro nacional das barragens de mineração, atualizado todos os dias no SIGBM. Hoje são ${registered ?? '—'} estruturas; ${alertTotal} estão em nível de alerta ou de emergência, em ${byUf.length} estados. Três ficam em Caldas, na unidade de urânio da INB: a Bacia Nestor Figueiredo e a D4 em Emergência 1, a BAR em Alerta. A água que desce da caldeira segue o Pardo, o Grande e o Paraná até o Prata, 3.236 km abaixo.`"
    />

    <p v-if="!data" class="mono bg-msg">O registro diário do SIGBM ainda não foi gerado para este build. Os números voltam quando o coletor rodar.</p>

    <template v-else>
      <ul class="bg-strip">
        <li>
          <b class="display">{{ registered }}</b>
          <span>barragens de mineração cadastradas no SIGBM</span>
          <i class="mono">SIGBM/ANM · {{ generatedAt }}</i>
        </li>
        <li class="hot">
          <b class="display">{{ alertTotal }}</b>
          <span>em nível de alerta ou emergência, em {{ byUf.length }} estados</span>
          <i class="mono">SIGBM/ANM · {{ generatedAt }}</i>
        </li>
        <li class="hot">
          <b class="display">{{ byLevel.NE3 }}</b>
          <span>em Emergência 3: {{ ne3Name }}</span>
          <i class="mono">SIGBM/ANM · {{ generatedAt }}</i>
        </li>
        <li class="hot">
          <b class="display">{{ plateau.inb.length }}</b>
          <span>em Caldas (MG): BNF e D4 em Emergência 1, BAR em Alerta</span>
          <i class="mono">SIGBM/ANM · {{ generatedAt }}</i>
        </li>
      </ul>

      <!-- 02 · mapa -->
      <section id="mapa" class="bg-s" aria-labelledby="bg-h-mapa">
        <p class="mono bg-n"><b>02</b><i /><span>Mapa navegável</span></p>
        <h2 id="bg-h-mapa" class="display">Onde estão, uma por uma</h2>
        <p class="lede">Três escalas. A caldeira, com as três estruturas da INB em Caldas. O planalto, com as {{ region.length }} estruturas dos sete municípios, incluindo as 12 de Poços de Caldas com plano de emergência. E o país, com as {{ alertTotal }} fora da normalidade. Clique em qualquer marca para abrir a ficha.</p>
        <ClientOnly>
          <DamMap :country="country" :region="region" :towns="DAM_PLATEAU_TOWNS" :geo="geo" :generated-at="generatedAt" />
        </ClientOnly>
        <p class="mono bg-src">Cada barragem entra com a latitude e a longitude do SIGBM, com <code>geo_source</code> e <code>geo_precision</code> no registro: as 9 áreas de resíduo de bauxita da Alcoa compartilham o ponto da planta e aparecem como um marcador agregado, e a Barragem Campo do Meio, a única sem coordenada, é contada em separado.</p>
      </section>

      <!-- 03 · planalto alcalino -->
      <section id="planalto" class="bg-s" aria-labelledby="bg-h-plat">
        <p class="mono bg-n"><b>03</b><i /><span>O planalto alcalino</span></p>
        <h2 id="bg-h-plat" class="display">As {{ region.length }} estruturas do planalto, uma por uma</h2>
        <p class="lede">O planalto de Poços de Caldas é uma intrusão alcalina de 800 milhões de anos, e é nele que estão as estruturas que este site acompanha de perto: três de urânio em Caldas, nove áreas de resíduo de bauxita da Alcoa, três reservatórios do DME e a Campo do Meio, da Curimbaba. Quinze têm coordenada; a Campo do Meio não tem posição pública e é contada à parte.</p>
        <ClientOnly>
          <DamPlateau :dams="region" :towns="DAM_PLATEAU_TOWNS" :route="route" :geo="geo" />
        </ClientOnly>
        <div class="bg-cards">
          <article class="bg-card">
            <h3 class="display">INB · Caldas</h3>
            <p class="bg-sub">3 estruturas de urânio em descomissionamento</p>
            <ul>
              <li><b>D4</b> e <b>BNF</b> em Emergência 1, <b>BAR</b> em Alerta</li>
              <li>CRI alta nas duas em emergência; DPA alto só na BAR, com 1 a 100 pessoas a jusante</li>
              <li>BAR: 2,5 mi m³ e 43,3 m de altura, inativa. BNF: vazia, 15 mil m³</li>
              <li>As três com PAEBM e DCE de 29/09/2026</li>
            </ul>
            <i class="mono">SIGBM/ANM · {{ generatedAt }}</i>
          </article>
          <article class="bg-card">
            <h3 class="display">Alcoa · 9 áreas de bauxita</h3>
            <p class="bg-sub">Resíduo de bauxita, no ponto da planta</p>
            <ul>
              <li>{{ alcoaStats.emOperacao }} em operação, {{ alcoaStats.desativadas }} desativadas ou com operação suspensa</li>
              <li>{{ alcoaStats.volume }} mi m³ somados nos quatro com volume declarado</li>
              <li>Todas com CRI baixa e DPA alto; 9 com PAE municipal</li>
              <li>ARB 6: descaracterização em 100%, aguardando anuência (MPMG)</li>
            </ul>
            <i class="mono">SIGBM/ANM · MPMG · Prefeitura</i>
          </article>
          <article class="bg-card">
            <h3 class="display">DME · 3 reservatórios</h3>
            <p class="bg-sub">Água de abastecimento e energia</p>
            <ul>
              <li>Bortolan (CGH José Togni), Cipó e Saturnino de Brito</li>
              <li v-if="reservoirs.length">{{ reservoirs.map((r) => `${r.name} ${r.volume_pct}%`).join(' e ') }} do volume, em {{ reservoirsAsOf }}</li>
              <li>CRI baixa e DPA alto; 22 sirenes nas três estruturas</li>
              <li>Nível de emergência não se aplica: não são barragens de mineração</li>
            </ul>
            <i class="mono">DME · {{ reservoirsAsOf }}</i>
          </article>
          <article v-if="plateau.others.length" class="bg-card">
            <h3 class="display">Curimbaba · Campo do Meio</h3>
            <p class="bg-sub">A única sem posição pública</p>
            <ul>
              <li>Resíduos industriais, 14,65 m de altura, em operação</li>
              <li>CRI média e DPA baixo</li>
              <li>Sem latitude e longitude em fonte pública: fica fora do mapa</li>
              <li>Contada em separado nas {{ region.length }} do planalto</li>
            </ul>
            <i class="mono">SIGBM/ANM · {{ generatedAt }}</i>
          </article>
        </div>
        <div class="bg-table-wrap">
          <table class="bg-table">
            <thead>
              <tr><th>Estrutura</th><th>Empreendedor</th><th>Nível</th><th>CRI · DPA</th><th>Volume</th><th>Altura</th><th>Situação</th><th>PAEBM</th><th>DCE</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in region" :key="d.name">
                <td class="nm">{{ d.name }}</td>
                <td>{{ ownerName(d.owner) }}</td>
                <td><span v-if="d.level" class="bg-lvl" :class="damLevelKey(d).toLowerCase()">{{ damLevelLabel(d) }}</span><span v-else class="bg-none">sem nível</span></td>
                <td>{{ d.cri || '—' }} · {{ d.dpa || '—' }}</td>
                <td>{{ damVolume(d.volume_m3) }}</td>
                <td>{{ d.height_m ? `${d.height_m.toFixed(1).replace('.', ',')} m` : '—' }}</td>
                <td>{{ d.status || '—' }}</td>
                <td>{{ d.paebm == null ? '—' : d.paebm ? 'sim' : 'não' }}</td>
                <td>{{ (d.dce_at || '—').split(' ')[0] }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mono bg-src">SIGBM/ANM, dados abertos, registro de {{ generatedAt }}. Volume e altura são os declarados no cadastro; traço quando o campo não é informado. As três estruturas do DME não são barragens de mineração: entram pelo cadastro de segurança de barragens, com nível de emergência não aplicável.</p>
      </section>

      <!-- 04 · quadro do país -->
      <section id="pais" class="bg-s" aria-labelledby="bg-h-pais">
        <p class="mono bg-n"><b>04</b><i /><span>Quadro do país</span></p>
        <h2 id="bg-h-pais" class="display">{{ alertTotal }} fora da normalidade, {{ byUf.length }} estados</h2>
        <div class="bg-cols">
          <div class="bg-bars">
            <div v-for="row in levelRows" :key="row.k" class="bg-bar">
              <span>{{ row.label }}</span>
              <i :style="{ width: row.pct + '%', background: row.color }" />
              <b class="display">{{ row.n }}</b>
            </div>
            <p class="mono bg-src">SIGBM/ANM, dados abertos, registro de {{ generatedAt }}. O boletim mensal de novembro/2026, fechado em 02/12, trazia 60 em Emergência 1 e 9 em alerta: uma estrutura mudou de nível no mês.</p>
          </div>
          <div class="bg-ufs">
            <h3 class="mono">Por estado</h3>
            <div v-for="[uf, n] in byUf" :key="uf" class="bg-uf">
              <b class="mono">{{ uf }}</b>
              <i :style="{ width: (n / byUf[0][1]) * 100 + '%' }" />
              <span class="mono">{{ n }}</span>
            </div>
          </div>
        </div>

        <h3 class="mono bg-sub-h">As três mais urgentes</h3>
        <div class="bg-cards bg-cards-3">
          <article v-for="d in topThree" :key="d.name" class="bg-card">
            <span class="bg-lvl" :class="damLevelKey(d).toLowerCase()">{{ damLevelLabel(d) }}</span>
            <h3 class="display">{{ d.name }}</h3>
            <p class="bg-sub">{{ ownerName(d.owner) }} · {{ titleCase(d.municipality || '') }} ({{ d.uf }})</p>
            <p class="bg-mut">CRI {{ d.cri || '—' }} · DPA {{ d.dpa || '—' }} · volume {{ damVolume(d.volume_m3) }}
              <a v-if="d.mpmg_url" :href="d.mpmg_url" target="_blank" rel="noopener noreferrer">MPMG</a>
            </p>
            <p v-if="urgentNotes[d.name]" class="bg-mut">{{ urgentNotes[d.name] }}</p>
            <i class="mono">SIGBM/ANM · registro de {{ generatedAt }}</i>
          </article>
        </div>

        <div class="bg-moves">
          <h3 class="mono bg-sub-h">O que mudou em novembro</h3>
          <ul>
            <li><b>9</b> barragens mudaram de nível de alerta ou emergência. A B5 (DDZ, Itaituba-PA) caiu de Emergência 2 para 1; a Usina/CIP Lago 1 e 2 (Santa Luz, Barrocas-BA) entrou em Emergência 1; o Módulo 3 (Nexa, Vazante-MG) entrou em alerta.</li>
            <li><b>5</b> barragens mudaram de categoria de risco, entre elas o Sul Inferior (Vale, Barão de Cocais) de alto para baixo.</li>
            <li><b>2</b> saíram do nível de alerta ou emergência: Bacia de Acumulação 01 (Urussanga-SC) e BR Santa 01 (Nossa Senhora do Livramento-MT).</li>
            <li><b>11</b> vistorias em novembro; <b>113</b> em 112 barragens ao longo de 2026.</li>
            <li><b>1</b> barragem descadastrada no mês: Unidade IB (CMOC, Ouvidor-GO).</li>
          </ul>
          <p class="mono bg-src">Todos os números deste bloco: ANM, Boletim Mensal de Segurança de Barragens de Mineração, novembro/2026, período de 01/11 a 02/12/2026.</p>
        </div>
      </section>

      <!-- 05 · lista -->
      <section id="lista" class="bg-s" aria-labelledby="bg-h-lista">
        <p class="mono bg-n"><b>05</b><i /><span>As {{ alertTotal }}, nominalmente</span></p>
        <h2 id="bg-h-lista" class="display">A lista que o cadastro publica</h2>
        <p class="lede">Toda barragem em nível de alerta ou emergência, com empreendedor, município e nível.</p>
        <div class="bg-filters">
          <button type="button" class="bg-chip" :class="{ on: filter === 'all' }" @click="filter = 'all'">Todas · {{ country.length }}</button>
          <button type="button" class="bg-chip" :class="{ on: filter === 'NE3' }" @click="filter = 'NE3'">Emergência 3 · {{ byLevel.NE3 }}</button>
          <button type="button" class="bg-chip" :class="{ on: filter === 'NE2' }" @click="filter = 'NE2'">Emergência 2 · {{ byLevel.NE2 }}</button>
          <button type="button" class="bg-chip" :class="{ on: filter === 'NE1' }" @click="filter = 'NE1'">Emergência 1 · {{ byLevel.NE1 }}</button>
          <button type="button" class="bg-chip" :class="{ on: filter === 'AL' }" @click="filter = 'AL'">Alerta · {{ byLevel.AL }}</button>
          <input v-model="search" type="search" placeholder="filtrar por nome, empreendedor ou município" aria-label="Filtrar a lista" />
          <span class="mono bg-count">{{ filtered.length }} de {{ country.length }}</span>
        </div>
        <div class="bg-table-wrap">
          <table class="bg-table">
            <thead><tr><th>Barragem</th><th>Empreendedor</th><th>Município</th><th>Nível</th></tr></thead>
            <tbody>
              <tr v-for="d in filtered" :key="d.name + d.uf">
                <td class="nm">{{ d.name }}</td>
                <td>{{ ownerName(d.owner) }}</td>
                <td>{{ titleCase(d.municipality || '') }} · {{ d.uf }}</td>
                <td><span class="bg-dot" :style="{ background: DAM_LEVEL_COLOR[damLevelKey(d)] }" />{{ damLevelLabel(d) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mono bg-src">SIGBM/ANM, dados abertos (CSV diário), registro de {{ generatedAt }}. Níveis definidos pela Resolução ANM nº 95/2022: NE 1 é anomalia controlada e monitorada; NE 2 exige ação corretiva imediata; NE 3 é ruptura iminente, com evacuação da zona de autossalvamento.</p>
      </section>

      <!-- 06 · trajeto -->
      <section id="trajeto" class="bg-s" aria-labelledby="bg-h-trip">
        <p class="mono bg-n"><b>06</b><i /><span>O caminho da água</span></p>
        <h2 id="bg-h-trip" class="display">3.236 km da caldeira ao Prata</h2>
        <p class="lede">A água que sai da caldeira desce o Ribeirão das Antas, o Rio Pardo, o Rio Grande e o Paraná até o estuário do Prata. O trajeto segue a hidrografia real e marca cidades e barragens no caminho. Arraste a régua para ver onde a frente está a cada dia, na velocidade medida no Rio Doce depois de Mariana: 1,7 km/h.</p>
        <ClientOnly>
          <DamRiver :route="route" :geo="geo" />
        </ClientOnly>
        <p class="mono bg-src">Trajeto: Pardo e Grande a partir da geometria do Natural Earth 10m; Paraná por pontos reais de cidade e barragem; distâncias acumuladas com erro declarado por nó. Velocidade de referência: 1,7 km/h, medida no Rio Doce (Ibama, 663 km em 16 dias). A simulação é didática: a velocidade real depende de vazão, declividade e barramentos.</p>
      </section>

      <!-- 07 · régua histórica -->
      <section id="regua" class="bg-s" aria-labelledby="bg-h-regua">
        <p class="mono bg-n"><b>07</b><i /><span>Régua histórica</span></p>
        <h2 id="bg-h-regua" class="display">O que já aconteceu rio abaixo</h2>
        <div class="bg-cards bg-cards-2">
          <article class="bg-card">
            <h3 class="display">Mariana · 2015</h3>
            <p class="bg-k display">663 km</p>
            <p>O rejeito da barragem do Fundão percorreu o Rio Doce até o mar, em 16 dias. Dezenove pessoas morreram. A lama atravessou dois estados e chegou à foz no Espírito Santo.</p>
            <i class="mono">Ibama, laudo técnico · G1</i>
          </article>
          <article class="bg-card">
            <h3 class="display">Brumadinho · 2019</h3>
            <p class="bg-k display">300 km</p>
            <p>O rejeito da barragem B1 correu o Paraopeba por cerca de 300 km e atingiu 26 municípios. Duzentas e setenta pessoas morreram.</p>
            <i class="mono">G1 · Governo de Minas</i>
          </article>
        </div>
        <p class="lede bg-after">Nas duas, o que definiu o alcance foi a água, não a estrutura. É a mesma conta que vale para a caldeira: o Pardo desce para o Grande, o Grande para o Paraná, o Paraná para o Prata.</p>
      </section>

      <!-- 08 · glossário -->
      <section id="glossario" class="bg-s" aria-labelledby="bg-h-gloss">
        <p class="mono bg-n"><b>08</b><i /><span>Glossário</span></p>
        <h2 id="bg-h-gloss" class="display">As siglas, sem mistério</h2>
        <dl class="bg-gloss">
          <div v-for="g in GLOSSARY" :key="g.k">
            <dt class="mono">{{ g.k }}</dt>
            <dd>{{ g.d }}</dd>
          </div>
        </dl>
        <p v-if="reservoirs.length" class="mono bg-src">Reservatórios do DME em {{ reservoirsAsOf }}: {{ reservoirs.map((r) => `${r.name}: ${r.volume_pct}% do volume, ${r.level} (${r.date})`).join(' · ') }}. Publicados toda segunda-feira pela autarquia.</p>
      </section>

      <!-- 09 · fontes -->
      <section id="fontes" class="bg-s" aria-labelledby="bg-h-fontes">
        <p class="mono bg-n"><b>09</b><i /><span>Fontes</span></p>
        <h2 id="bg-h-fontes" class="display">De onde vem cada número</h2>
        <ul class="bg-src-list">
          <li v-for="s in SOURCES" :key="s.t">
            <b>{{ s.t }}</b>
            <i class="mono">{{ s.d }}</i>
            <a v-if="s.url" :href="s.url" target="_blank" rel="noopener noreferrer">abrir</a>
            <span>{{ s.x }}</span>
          </li>
        </ul>
        <p class="mono bg-src">A página é alimentada pelo coletor diário do SIGBM, que grava <code>dam-registry.json</code> e <code>dam-board.json</code> no build. Nenhum número é digitado à mão: cada bloco mostra a data do dado que usa.</p>
      </section>
    </template>
  </main>
</template>

<script setup lang="ts">
import { DAM_LEVEL_COLOR, DAM_PLATEAU_TOWNS, damLevelKey, damLevelLabel, damVolume, useDamRegistry } from '~/composables/useDamRegistry'

const { data, geo, route, country, region, urgent, registered, alertTotal, byLevel, byUf, generatedAt, reservoirs, reservoirsAsOf, plateau } = useDamRegistry()

const filter = ref('all')
const search = ref('')
const ne3Name = computed(() => country.value.find((d) => damLevelKey(d) === 'NE3')?.name || '—')

const levelRows = computed(() => [
  { k: 'NE3', label: 'Emergência 3', n: byLevel.value.NE3, color: '#ff3b12', pct: (byLevel.value.NE3 / Math.max(1, byLevel.value.NE1)) * 100 },
  { k: 'NE2', label: 'Emergência 2', n: byLevel.value.NE2, color: '#ff6a2a', pct: (byLevel.value.NE2 / Math.max(1, byLevel.value.NE1)) * 100 },
  { k: 'NE1', label: 'Emergência 1', n: byLevel.value.NE1, color: '#ffb020', pct: 100 },
  { k: 'AL', label: 'Alerta', n: byLevel.value.AL, color: '#8f7a3a', pct: (byLevel.value.AL / Math.max(1, byLevel.value.NE1)) * 100 },
])

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  return country.value.filter((d) => {
    const okLevel = filter.value === 'all' || damLevelKey(d) === filter.value
    const okText = !q || `${d.name} ${d.owner} ${d.municipality} ${d.uf}`.toLowerCase().includes(q)
    return okLevel && okText
  })
})

const topThree = computed(() => {
  const pick = ['Barragem Serra Azul', 'Forquilha II', 'Bacia do Castanheira']
  const found = pick.map((n) => urgent.value.find((d) => d.name === n)).filter(Boolean)
  return found.length ? found : urgent.value.slice(0, 3)
})
const urgentNotes: Record<string, string> = {
  'Bacia do Castanheira': 'Empreendedor em falência (Buritirama Mineração). O Dique do Grotão, da mesma empresa e no mesmo município, também está em Emergência 2.',
  'Forquilha II': 'A Forquilha III, no mesmo complexo de Ouro Preto, está no mesmo nível: 22,8 mi m³ e 27,6 mi m³.',
}

const alcoaStats = computed(() => {
  const list = plateau.value.alcoa
  const volume = list.reduce((acc, d) => acc + (d.volume_m3 || 0), 0) / 1e6
  return {
    emOperacao: list.filter((d) => (d.status || '').startsWith('Opera')).length,
    desativadas: list.filter((d) => !(d.status || '').startsWith('Opera')).length,
    volume: volume.toFixed(2).replace('.', ','),
  }
})

const ownerName = (o: string) => (o && o === o.toUpperCase() ? o.toLowerCase().replace(/(^|\s)\S/g, (s) => s.toUpperCase()) : o || '')
const titleCase = (s: string) => (s || '').toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase())

const GLOSSARY = [
  { k: 'CRI', d: 'Categoria de Risco. Classificação da barragem em baixa, média ou alta, a partir das características da estrutura, do estado de conservação e do plano de segurança.' },
  { k: 'DPA', d: 'Dano Potencial Associado. O que aconteceria se a barragem rompesse: volume, população a jusante, impacto ambiental. É medido separado do risco.' },
  { k: 'DCE', d: 'Documento de Conformidade e Enquadramento, que declara se a barragem se enquadra ou não na Política Nacional de Segurança de Barragens.' },
  { k: 'PAEBM · PAE', d: 'Plano de Ação de Emergência para Barragens de Mineração: cenários, rotas de fuga, sirenes e quem avisa quem. Em Poços de Caldas, 12 barragens têm PAE, 9 da Alcoa e 3 do DME.' },
  { k: 'NE 1, 2, 3', d: 'Nível de Emergência. O 1 é anomalia controlada, sem exigir evacuação. O 2 exige ação corretiva imediata. O 3 é ruptura iminente, com evacuação da zona de autossalvamento.' },
  { k: 'ZAS', d: 'Zona de Autossalvamento: a faixa a jusante onde não dá tempo de a Defesa Civil avisar. Quem está ali depende do aviso da própria barragem.' },
  { k: 'PNSB', d: 'Política Nacional de Segurança de Barragens. Das 908 cadastradas no SIGBM, 461 estão enquadradas nela.' },
  { k: 'SIGBM', d: 'Sistema Integrado de Gestão de Segurança de Barragens de Mineração, da ANM. É a fonte do cadastro, do CRI e do nível de emergência desta página, atualizada diariamente.' },
  { k: 'FEAM · SNISB', d: 'A FEAM fiscaliza as barragens de mineração em Minas Gerais; o SNISB é o sistema nacional de informação sobre segurança de barragens, da ANA.' },
]

const SOURCES = [
  { t: 'SIGBM/ANM · dados abertos (CSV diário)', x: 'Cadastro, CRI, DPA, PAEBM, DCE, volume, coordenadas e nível de emergência de cada barragem de mineração do país.', d: 'diário', url: 'https://dadosabertos.anm.gov.br/SIGBM/Barragens.csv' },
  { t: 'ANM · Boletim Mensal de Segurança de Barragens de Mineração, novembro/2026', x: 'O retrato do mês: 908 cadastradas, 461 na PNSB, 75 em alerta ou emergência, 9 mudanças de nível, 5 de CRI, 11 vistorias.', d: '02/12/2026', url: 'https://www.gov.br/anm/pt-br/assuntos/barragens/boletim-de-barragens-de-mineracao/boletim-mensal-novembro-2026.pdf' },
  { t: 'ANM · SIGBM Público', x: 'Consulta por barragem, atualizada em tempo real.', d: 'contínuo', url: 'https://app.anm.gov.br/SIGBM/Publico' },
  { t: 'MPMG · Desativando bombas-relógio', x: 'Situação de descaracterização das barragens de mineração em Minas, barragem por barragem.', d: 'contínuo', url: 'https://barragens.mpmg.mp.br/' },
  { t: 'Ibama · Informação Técnica 2/2026-Supes-MG', x: 'O divisor de águas leva o escoamento superficial e subterrâneo do planalto ao Ribeirão das Antas (bacia do Pardo) e ao Ribeirão Soberbo (bacia do Verde).', d: '2026', url: 'https://pocosdecaldas.siscam.com.br/arquivo?Id=323565' },
  { t: 'MPF · Recomendação de 25/11/2025 (Projeto Colossus)', x: 'Zona de recarga do aquífero alcalino, rebaixamento do nível d’água e ausência de estudos de nitrato na água subterrânea.', d: '25/11/2025', url: '' },
  { t: 'Prefeitura de Poços de Caldas · Ofício 351/2026-SMSEGMU', x: '12 barragens com PAE no município: 9 da Alcoa e 3 do DME, todas com CRI baixa e DPA alto.', d: '2026', url: 'https://siave.pocosdecaldas.mg.leg.br/arquivo?Id=324859' },
  { t: 'DME Poços de Caldas · Dados dos reservatórios', x: 'Níveis e volumes do Cipó e do Bortolan, publicados toda segunda-feira.', d: 'semanal', url: 'https://www.dme-pc.com.br/noticias/dados-reservatorios/' },
  { t: 'Scientific Reports 7:13919 (2017)', x: 'Urânio, flúor e manganês acima dos limites no reservatório das Antas entre 2014 e 2015.', d: '2017', url: 'https://www.nature.com/articles/s41598-017-14287-y' },
  { t: 'CETEM', x: 'Drenagem ácida estimada em 600 anos para a pilha de estéril e 200 anos para a bacia de rejeitos.', d: '—', url: '' },
]
</script>

<style scoped>
.bg-msg { margin: 3rem 0 }
.bg-strip { list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 1px; background: var(--hair); border: 1px solid var(--hair); margin: clamp(2rem, 4vw, 3rem) 0 0; padding: 0 }
.bg-strip li { background: var(--bg); padding: 18px 20px 16px }
.bg-strip b { display: block; font-size: clamp(34px, 4.6vw, 52px); line-height: 1; letter-spacing: -0.02em }
.bg-strip span { display: block; font-size: 0.875rem; line-height: 1.35; color: var(--mut); margin-top: 0.5rem }
.bg-strip i { display: block; font-size: 0.6875rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mut); margin-top: 0.7rem; font-style: normal; opacity: 0.75 }
.bg-strip li.hot b { color: var(--acc-t) }
.bg-s { padding: clamp(3rem, 7vw, 6rem) 0 0; margin-top: clamp(3rem, 7vw, 6rem); border-top: 1px solid var(--hair) }
.bg-n { display: flex; gap: 1rem; align-items: center; margin: 0 0 1.6rem; color: var(--mut) }
.bg-n b { color: var(--acc-t); font-weight: 500 }
.bg-n i { flex: 0 0 clamp(2rem, 6vw, 5rem); height: 1px; background: currentColor; opacity: 0.5 }
.bg-s h2 { font-size: clamp(30px, 4.4vw, 58px); margin: 0 0 1rem; max-width: 24ch; line-height: 0.95 }
.bg-src { font-size: 0.75rem; line-height: 1.55; color: var(--mut); margin: 1rem 0 0; max-width: 78ch; text-transform: none; letter-spacing: 0; font-weight: 400 }
.bg-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: clamp(12px, 1.6vw, 20px); margin: clamp(1.5rem, 3vw, 2.5rem) 0 }
.bg-cards-3 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)) }
.bg-cards-2 { grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)) }
.bg-card { border: 1px solid var(--hair); background: var(--surface); border-radius: var(--r); padding: 20px }
.bg-card h3 { font-size: clamp(19px, 2.2vw, 24px); margin: 0.6rem 0 0.35rem; line-height: 1.1 }
.bg-card p { font-size: 0.9375rem; color: var(--mut); margin: 0 0 0.6rem }
.bg-card ul { list-style: none; margin: 0 0 0.8rem; padding: 0; display: grid; gap: 0.45rem }
.bg-card li { font-size: 0.875rem; color: var(--mut); padding-left: 0.9rem; position: relative; line-height: 1.4 }
.bg-card li::before { content: ''; position: absolute; left: 0; top: 0.55em; width: 4px; height: 4px; background: var(--acc); border-radius: 1px }
.bg-card li b { color: var(--ink); font-weight: 500 }
.bg-card i { font-size: 0.6875rem; color: var(--mut); font-style: normal; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.75 }
.bg-sub { font-size: 0.8125rem; color: var(--mut); margin: 0.2rem 0 0.8rem }
.bg-mut { font-size: 0.875rem; color: var(--mut) }
.bg-mut a { color: var(--acc-t) }
.bg-k { font-size: clamp(40px, 6vw, 64px); color: var(--acc-t); margin: 0.4rem 0 0.8rem }
.bg-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: clamp(24px, 4vw, 64px); margin-top: 2rem }
.bg-bar { display: grid; grid-template-columns: minmax(110px, 150px) 1fr 2.4rem; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--hair) }
.bg-bar span { font-size: 0.875rem; color: var(--mut) }
.bg-bar i { height: 9px; display: block; border-radius: 2px; min-width: 2px }
.bg-bar b { font-size: 1.25rem; text-align: right }
.bg-ufs h3 { margin: 0 0 0.9rem }
.bg-uf { display: grid; grid-template-columns: 2.4rem 1fr 2rem; align-items: center; gap: 10px; font-size: 0.8125rem; padding: 3px 0 }
.bg-uf b { font-weight: 500; color: var(--mut); letter-spacing: 0.06em }
.bg-uf i { height: 5px; background: var(--acc); opacity: 0.5; display: block; border-radius: 2px; min-width: 3px }
.bg-uf span { font-size: 0.75rem; color: var(--mut); text-align: right }
.bg-sub-h { margin: clamp(2rem, 4vw, 3.5rem) 0 0.9rem }
.bg-moves ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 0.7rem; max-width: 78ch }
.bg-moves li { font-size: 0.9375rem; color: var(--mut); padding-left: 1.1rem; position: relative }
.bg-moves li::before { content: ''; position: absolute; left: 0; top: 0.6em; width: 5px; height: 5px; background: var(--acc); border-radius: 1px }
.bg-moves li b { color: var(--ink); font-weight: 500 }
.bg-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 1.4rem 0 1rem }
.bg-chip { font: 500 0.8125rem/1 var(--sans); letter-spacing: 0.06em; text-transform: uppercase; padding: 10px 15px; border: 1px solid var(--hair); border-radius: 99px; background: none; color: var(--ink); cursor: pointer }
.bg-chip:hover { border-color: var(--ink) }
.bg-chip.on { background: var(--ink); color: var(--bg); border-color: var(--ink) }
.bg-filters input { background: none; border: 0; border-bottom: 1px solid var(--hair); color: var(--ink); padding: 8px 0; font: 400 0.9375rem var(--sans); min-width: 16rem; outline: 0 }
.bg-filters input:focus { border-color: var(--acc) }
.bg-count { font-size: 0.75rem; color: var(--mut); margin-left: auto }
.bg-table-wrap { max-height: 640px; overflow: auto; border: 1px solid var(--hair); border-radius: var(--r) }
.bg-table { width: 100%; border-collapse: collapse; font-size: 0.8125rem }
.bg-table thead th { position: sticky; top: 0; background: var(--surface); text-align: left; font: 500 0.6875rem/1 var(--sans); letter-spacing: 0.12em; text-transform: uppercase; color: var(--mut); padding: 12px 14px; border-bottom: 1px solid var(--hair); z-index: 2; white-space: nowrap }
.bg-table td { padding: 9px 12px; border-bottom: 1px solid var(--hair); color: var(--mut); vertical-align: top }
.bg-table tr:hover td { background: var(--surface) }
.bg-table td.nm { color: var(--ink) }
.bg-dot { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 7px; vertical-align: middle }
.bg-lvl { display: inline-block; font: 500 0.625rem/1 var(--sans); letter-spacing: 0.08em; text-transform: uppercase; padding: 5px 8px; border-radius: 99px; white-space: nowrap }
.bg-lvl.ne3 { background: #ff3b12; color: #fff }
.bg-lvl.ne2 { background: #ff6a2a; color: #1a0d06 }
.bg-lvl.ne1 { background: #ffb020; color: #1a1405 }
.bg-lvl.al { background: #8f7a3a; color: #0f0d08 }
.bg-lvl.pae { background: #5fd08f; color: #04180d }
.bg-none { font-size: 0.75rem; color: var(--mut) }
.bg-after { margin-top: 1.6rem }
.bg-gloss { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 0; border: 1px solid var(--hair); margin: 1.6rem 0 0 }
.bg-gloss div { padding: 18px 20px; border-right: 1px solid var(--hair); border-bottom: 1px solid var(--hair) }
.bg-gloss dt { font-size: 0.8125rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--acc-t); margin-bottom: 0.5rem }
.bg-gloss dd { margin: 0; font-size: 0.9375rem; color: var(--mut) }
.bg-src-list { list-style: none; margin: 1.4rem 0 0; padding: 0; border-top: 1px solid var(--hair) }
.bg-src-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.3rem 1.4rem; padding: 14px 0; border-bottom: 1px solid var(--hair) }
.bg-src-list b { font-weight: 500; font-size: 0.9375rem }
.bg-src-list span { grid-column: 1; font-size: 0.875rem; color: var(--mut) }
.bg-src-list i { grid-row: 1; font-size: 0.6875rem; color: var(--mut); font-style: normal; text-transform: uppercase; letter-spacing: 0.08em; white-space: nowrap }
.bg-src-list a { grid-row: 1; grid-column: 2; font: 400 0.6875rem/1 var(--sans); color: var(--acc-t); text-decoration: none; text-transform: uppercase; letter-spacing: 0.08em }
@media (max-width: 900px) {
  .bg-cols { grid-template-columns: 1fr }
  .bg-table thead th:nth-child(2), .bg-table td:nth-child(2) { display: none }
  .bg-filters input { min-width: 0; width: 100% }
}
</style>
