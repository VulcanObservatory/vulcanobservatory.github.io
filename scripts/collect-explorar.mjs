// Collects public data for the Explorar dashboard into public/data/explorar/*.json.
// Every source is written only if it passes a guard; a failing source keeps its last good file and the run exits non-zero.
import { appendFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { collectionStatus } from './collection-status.mjs'
import { csvRows, decodeCsv, parseClimate, parseReservoirCsv, reservoirSeries, writeJsonAtomic } from './explorar-inputs.mjs'
import { fetchPublic } from './public-fetch.mjs'

const OUT = 'public/data/explorar'
mkdirSync(OUT, { recursive: true })

// IBGE municipality codes (checked against servicodados.ibge.gov.br/api/v1/localidades).
const CITIES = [
  ['Caldas', 3110301, 'MG'], ['Poços de Caldas', 3151800, 'MG'], ['Águas da Prata', 3500402, 'SP'],
  ['Andradas', 3102605, 'MG'], ['Santa Rita de Caldas', 3159209, 'MG'], ['São João da Boa Vista', 3549102, 'SP'],
  ['Ibitiúra de Minas', 3129905, 'MG'],
  ['Bandeira do Sul', 3105301, 'MG'], ['Divinolândia', 3513900, 'SP'], ['Santo Antônio do Jardim', 3548104, 'SP'],
  ['Botelhos', 3108404, 'MG'], ['São Sebastião da Grama', 3550803, 'SP'], ['Vargem Grande do Sul', 3556404, 'SP'],
]
const now = new Date().toISOString()
const failures = []
const completed = []
const flags = process.argv.slice(2)
const scheduled = flags.includes('--scheduled')
const only = flags.filter((arg) => arg !== '--scheduled')
if (only.some((arg) => !['populacao', 'reservatorios', 'unidades', 'clima'].includes(arg))) throw new Error('unknown Explorar source')

async function get(url, as = 'json', options) {
  const bytes = await fetchPublic(url, options)
  return as === 'csv' ? decodeCsv(bytes) : JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
}
const previous = (name) => {
  const path = `${OUT}/${name}.json`
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}
function save(name, data, minItems = 1, status = 'ok') {
  if (!Array.isArray(data.items) || data.items.length < minItems) throw new Error(`${name}: too few items`)
  const prev = previous(name)
  if (prev?.items?.length && data.items.length < prev.items.length * 0.7) throw new Error(`${name}: coverage fell from ${prev.items.length} to ${data.items.length}`)
  writeJsonAtomic(`${OUT}/${name}.json`, { fetched_at: now, ...data, collection: { ...collectionStatus({ attemptedAt: now, collectedAt: now, status }), generated_at: now } })
  console.log(`ok ${name}: ${data.items.length} items`)
}
async function run(name, fn) {
  if (only.length && !only.includes(name)) return
  try { await fn(); completed.push(name) } catch (e) { failures.push(name); console.error(`FAIL ${name}: ${e.message}`) }
}

const CNUC_CATALOG = 'https://dados.mma.gov.br/dataset/unidadesdeconservacao'
function reference(name, validate) {
  const doc = JSON.parse(readFileSync(`${OUT}/${name}.json`, 'utf8'))
  if (!doc.fetched_at || !Number.isFinite(Date.parse(doc.fetched_at)) || !validate(doc)) {
    throw new Error(`${name}: saved reference did not pass validation; run with a reference refresh`)
  }
  console.log(`validated frozen ${name} reference dated ${doc.fetched_at}; not refreshed by the daily job`)
}

await run('populacao', async () => {
  if (scheduled) {
    reference('populacao', (doc) => {
      if (doc.period !== '2022' || !Array.isArray(doc.items) || doc.items.length !== CITIES.length) return false
      const byCode = new Map(doc.items.map((row) => [row.ibge, row]))
      return CITIES.every(([city, code]) => byCode.get(code)?.city === city && Number.isInteger(byCode.get(code).population) && byCode.get(code).population > 0)
    })
    return
  }
  const codes = CITIES.map((city) => city[1]).join(',')
  const url = `https://servicodados.ibge.gov.br/api/v3/agregados/4714/periodos/2022/variaveis/93?localidades=${encodeURIComponent(`N6[${codes}]`)}`
  const table = await get(url, 'json')
  const series = table?.[0]?.resultados?.[0]?.series
  if (String(table?.[0]?.id) !== '93' || !Array.isArray(series) || series.length !== CITIES.length) throw new Error('populacao: unexpected IBGE variable or geographic coverage')
  const rows = new Map()
  for (const row of series) {
    const code = Number(row.localidade?.id)
    if (rows.has(code)) throw new Error('populacao: repeated IBGE code')
    rows.set(code, row.serie?.['2022'])
  }
  const items = CITIES.map(([name, code]) => {
    const value = rows.get(code)
    if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) throw new Error(`populacao: no value for ${name}`)
    return { city: name, ibge: code, population: Number(value) }
  })
  save('populacao', { source: 'IBGE, Censo Demográfico 2022 (SIDRA tabela 4714)', source_url: 'https://sidra.ibge.gov.br/tabela/4714', period: '2022', items }, CITIES.length)
})

await run('reservatorios', async () => {
  const today = now.slice(0, 10), year = Number(today.slice(0, 4))
  const path = (y) => `https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/ear_reservatorio_di/EAR_DIARIO_RESERVATORIOS_${y}.csv`
  const current = parseReservoirCsv(await get(path(year), 'csv'), year, today)
  const stored = previous('reservatorios')?.items ?? []
  let lastYear = {}, supplement = 'not_needed'
  // Fetch the prior year only while it can fill the 120-day chart. A stale backup must never replace valid current measurements.
  if (Object.values(current).some((days) => days.size < 120)) {
    try { lastYear = parseReservoirCsv(await get(path(year - 1), 'csv'), year - 1, today); supplement = 'ok' }
    catch (error) { supplement = 'unavailable'; console.error(`ONS: historical supplement unavailable: ${error.message}`) }
  }
  const items = reservoirSeries(current, lastYear, stored)
  if (items.some((row) => row.series.length < (stored.find((old) => old.reservoir === row.reservoir)?.series?.length ?? 0))) throw new Error('ONS: shorter series than last good data')
  save('reservatorios', { source: 'ONS, Energia Armazenada Diária por Reservatório (dados abertos, CC-BY)', source_url: 'https://dados.ons.org.br/dataset/ear-diario-por-reservatorio', data_until: items.map((row) => row.latest[0]).sort()[0], coverage: { historical_supplement: supplement, days_by_reservoir: Object.fromEntries(items.map((row) => [row.reservoir, row.series.length])) }, note: 'Percentual de energia armazenada (EAR). Furnas e Caconde ficam na bacia do Rio Grande.', items }, 2, supplement === 'unavailable' && items.some((row) => row.series.length < 120) ? 'partial' : 'ok')
})

await run('unidades', async () => {
  if (scheduled) {
    reference('unidades', (doc) => doc.source_url === CNUC_CATALOG && doc.source.includes('março de 2026') && Array.isArray(doc.items) && doc.items.length > 0 && doc.items.every((row) => ['name', 'category', 'uf', 'municipalities'].every((key) => typeof row[key] === 'string' && row[key].trim().length > 0)))
    return
  }
  const url = 'https://dados.mma.gov.br/dataset/44b6dc8a-dc82-4a84-8d95-1b0da7c85dac/resource/bab6d474-d38d-457c-9092-755f23ebdc76/download/cnuc_2026_03_atualizado.csv'
  const rows = csvRows(await get(url, 'csv', { maxBytes: 12 * 1024 * 1024 }))
  const h = rows[0]; const ix = (n) => h?.indexOf(n) ?? -1
  const cols = { name: ix('Nome da UC'), esfera: ix('Esfera Administrativa'), cat: ix('Categoria de Manejo'), uf: ix('UF'), year: ix('Ano de Criação'), ato: ix('Ato Legal de Criação'), muni: ix('Municípios Abrangidos') }
  if (Object.values(cols).some((v) => v < 0)) throw new Error('unidades: columns changed')
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  const names = CITIES.map(([n, , uf]) => `${norm(n)} (${uf})`)
  const items = rows.slice(1).filter((r) => r[cols.muni] && names.some((n) => norm(r[cols.muni]).split(' - ').map((x) => x.trim()).includes(n)))
    .map((r) => ({ name: r[cols.name], sphere: r[cols.esfera], category: r[cols.cat], uf: r[cols.uf], year: +r[cols.year] || null, act: r[cols.ato], municipalities: r[cols.muni] }))
  save('unidades', { source: 'MMA, Cadastro Nacional de Unidades de Conservação (CNUC), atualização de março de 2026 (CC-BY)', source_url: CNUC_CATALOG, note: 'Lista por município. Não inclui polígonos.', items }, 1)
})

await run('clima', async () => {
  const y = Number(now.slice(0, 4))
  const url = `https://power.larc.nasa.gov/api/temporal/monthly/point?parameters=T2M,PRECTOTCORR&community=AG&longitude=-46.56&latitude=-21.79&start=${y - 10}&end=${y - 1}&format=JSON`
  const { items, expected } = parseClimate(await get(url), y - 10, y - 1)
  const old = previous('clima')?.items ?? []
  const represented = new Set(items.map((item) => item.ym))
  if (old.some((item) => item.ym >= `${y - 10}01` && !represented.has(item.ym))) throw new Error('NASA POWER: previously validated months missing from the new payload')
  save('clima', { source: 'NASA POWER (reanálise, dado modelado, não é estação meteorológica)', source_url: 'https://power.larc.nasa.gov/docs/services/api/temporal/monthly/', point: [-21.79, -46.56], data_until: items.at(-1).ym, coverage: { expected, valid: items.length }, items }, 100, items.length < expected ? 'partial' : 'ok')
})

const result = failures.length ? completed.length ? 'partial' : 'failed' : 'ok'
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `collection_result=${result}\n`)
console.log(`${result}: ${completed.length} validated, ${failures.length} failed`)
if (failures.length) { console.error('failed sources: ' + failures.join(', ')); process.exitCode = 1 }
