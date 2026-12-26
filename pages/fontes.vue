<template>
  <main>
    <PageHead :kicker="t('Transparência')" :title="t('Fontes')" :lede="t('Saúde da coleta diária, fonte a fonte. Uma fonte que falha não derruba as outras; o erro fica visível aqui até voltar.')" />
    <div class="fs-row fs-pg fs-r"><FaunaSil id="scinax" /></div>
    <p class="mono">{{ t('O Observatório é um agregador. Os dados de cultura vêm do Mapa da Cultura (MinC), da Floresta Ativista, do Fora do Eixo e da Mídia Ninja, além do OpenStreetMap. Cada item mostra a fonte e a data.') }}</p>
    <p class="mono">{{ L('Relatório de coleta gerado em', 'Collection report generated on') }} {{ fmt(health.generated_at) }}</p>
    <ul v-if="warnings.length" class="source-notices" role="status">
      <li v-for="item in warnings" :key="item.name"><b>{{ item.name }}</b>: {{ item.state === 'stale' ? L(`referência com mais de ${item.days} dias`, `reference is more than ${item.days} days old`) + ' (' + fmt(item.at) + ')' : L('não foi possível confirmar a data da fonte', 'could not confirm the source date') }}.</li>
    </ul>
    <div class="tbl-wrap">
      <p v-if="!health.sources.length && status !== 'pending'" class="mono" role="status">{{ L('O relatório de fontes não está disponível.', 'The source report is unavailable.') }}</p>
      <table v-if="health.sources.length" class="velvet">
        <thead><tr><th align="left">Fonte</th><th align="left">Tipo</th><th align="left">Estado</th><th align="right">Itens</th></tr></thead>
        <tbody><tr v-for="s in (all ? health.sources : health.sources.slice(0, 6))" :key="s.id">
          <td><a :href="s.url" target="_blank" rel="noopener">{{ s.name }}</a></td><td>{{ s.kind }}</td>
          <td><span class="badge" :class="s.status === 'ok' ? 'ok' : 'warn'">{{ s.status }}</span><span v-if="s.note" class="muted"> · {{ s.note }}</span></td>
          <td align="right">{{ s.items }}</td></tr></tbody>
      </table>
      <div v-if="health.sources.length > 6" class="ml-m"><button type="button" class="btn line ml-b" :aria-expanded="all" @click="all = !all">{{ all ? t('Ver menos') : t('Ver mais') }}<span class="mono ml-c">{{ all ? '' : ` +${health.sources.length - 6}` }}</span></button></div>
    </div>
  </main>
    <div class="fs-row fs-pg fs-r"><FaunaSil id="puma" /></div>
</template>

<script setup lang="ts">
import { dataFreshness } from '~/utils/dataFreshness.mjs'
const all = ref(false)
const { t, locale } = useLocale()
const L = (pt: string, en: string) => locale.value === 'en' ? en : pt
const base = useRuntimeConfig().app.baseURL
const { data, status } = await useFetch<{ generated_at?: string; sources: any[] }>(`${base}data/health.json`, { server: false, default: () => ({ sources: [] }) })
const health = computed(() => ({ generated_at: data.value?.generated_at, sources: Array.isArray(data.value?.sources) ? data.value.sources : [] }))
const warnings = ref<{ name: string; at: string; days: number; state: string }[]>([])
onMounted(async () => {
  const feeds = [
    ['health.json', L('Coleta diária', 'Daily collection'), 'generated_at', 3],
    ['eg-summary.json', L('ANM, processos e áreas protegidas', 'ANM, claims and protected areas'), 'generated_at', 3],
    ['dam-board.json', L('Boletim mensal de barragens', 'Monthly dam bulletin'), 'data_until', 45],
    ['terras-raras-municipios.json', L('Terras raras por município', 'Rare earths by city'), 'generated_at', 3],
    ['municipios/index.json', L('Fichas municipais', 'City records'), 'generated_at', 3],
    ['explorar/reservatorios.json', L('ONS, coleta de reservatórios', 'ONS, reservoir data collection'), 'fetched_at', 3],
  ] as const
  const now = Date.now()
  warnings.value = (await Promise.all(feeds.map(async ([file, name, date, days]) => {
    let at = ''
    try {
      const response = await fetch(`${base}data/${file}`, { signal: AbortSignal.timeout(12000) })
      if (response.ok) at = (await response.json())?.[date] ?? ''
    } catch { /* Report unavailable, not a false current reading. */ }
    return { name, at, days, state: dataFreshness(at, days, now) }
  }))).filter(item => item.state !== 'current')
})
const fmt = (d?: string) => d && Number.isFinite(Date.parse(d)) ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(locale.value === 'en' ? 'en-GB' : 'pt-BR') : L('sem data', 'no date')
useHead({ title: 'Fontes · Vulcan Observatory' })
</script>

<style scoped>
.source-notices { border-inline-start:3px solid var(--acc-t, var(--acc)); padding: .6rem 1.5rem; margin:1rem 0 }
</style>
