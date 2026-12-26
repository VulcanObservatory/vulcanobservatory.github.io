export const MUNIC_TABLES = [
  [9703, 'Plano Municipal de Cultura', 1529, 'Existência de Plano Municipal de Cultura'],
  [9706, 'Fundo Municipal (cultura e saúde)', 1536, 'Existência de Fundo Municipal de cultura e saúde'],
  [9702, 'Conferência Municipal de Cultura nos últimos 4 anos', 1528, 'Realização de Conferência Municipal de Cultura nos últimos 4 anos'],
  [9705, 'Legislação municipal de proteção ao patrimônio cultural', 1535, 'Existência de legislação municipal de proteção ao patrimônio cultural e previsão de tombamento'],
]

const folded = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase()

function sidraRows(payload, municipality, year, name) {
  if (!Array.isArray(payload) || payload.length < 2 || !payload[0] || !payload.slice(1).every((row) => row && typeof row === 'object')) throw new Error(`${name}: empty or invalid SIDRA response`)
  const [head, ...rows] = payload
  const keys = Object.keys(head)
  const geography = keys.find((key) => /^D\d+C$/.test(key) && /^municipio.*codigo/.test(folded(head[key])))
  const period = keys.find((key) => /^D\d+N$/.test(key) && /^(ano|periodo)$/.test(folded(head[key])))
  if (!geography || !period) throw new Error(`${name}: missing municipal or period dimension`)
  if (!rows.every((row) => String(row[geography]) === String(municipality) && /^\d{4}$/.test(row[period]) && (!year || Number(row[period]) === year))) throw new Error(`${name}: unexpected IBGE municipality or year`)
  const years = [...new Set(rows.map((row) => Number(row[period])))]
  if (years.length !== 1) throw new Error(`${name}: mixed years`)
  return { head, rows, year: years[0] }
}

export function parseMunicTable(payload, { table, label, classes, municipality }) {
  const { head, rows, year } = sidraRows(payload, municipality, 2021, `MUNIC ${table}`)
  const keys = Object.keys(head).filter((key) => /^D\d+N$/.test(key))
  const variable = keys.find((key) => folded(head[key]) === 'variavel')
  const dims = classes.map(({ nome }) => keys.find((key) => folded(head[key]) === folded(nome)))
  if (!variable || dims.some((dim) => !dim) || new Set(dims).size !== dims.length) throw new Error(`MUNIC ${table}: missing classification dimensions`)
  const answers = [], seen = new Set()
  for (const row of rows) {
    const cats = dims.map((key) => row[key]).filter((name) => typeof name === 'string' && name.trim() && folded(name) !== 'total')
    if (!cats.length || !/^[1-9]\d*$/.test(row.V) || typeof row[variable] !== 'string' || !row[variable].trim()) continue
    const answer = { variable: row[variable], value: Number(row.V), cats }
    if (!Number.isSafeInteger(answer.value)) throw new Error(`MUNIC ${table}: invalid count`)
    const key = JSON.stringify(answer)
    if (!seen.has(key)) { seen.add(key); answers.push(answer) }
  }
  // For the binary MUNIC tables, no categorized answer means the requested municipality was not confirmed.
  if (!answers.length) throw new Error(`MUNIC ${table}: no confirmed classified answer`)
  return { table, label, year: String(year), answers, url: `https://sidra.ibge.gov.br/tabela/${table}` }
}

export function parseSidraIndicators(payload, { municipality, census = false }) {
  const { head, rows, year } = sidraRows(payload, municipality, census ? 2022 : null, census ? 'Censo 4714' : 'Estimativa 6579')
  const variable = Object.keys(head).find((key) => /^D\d+C$/.test(key) && /^variavel.*codigo/.test(folded(head[key])))
  if (!variable) throw new Error('SIDRA: missing variable code column')
  const numerical = (code, integer = false) => {
    const entries = rows.filter((row) => String(row[variable]) === code)
    if (entries.length !== 1 || !/^\d+(?:\.\d+)?$/.test(entries[0].V)) return null
    const value = Number(entries[0].V)
    return Number.isFinite(value) && value > 0 && (!integer || Number.isSafeInteger(value)) ? { value, year } : null
  }
  if (!census) {
    const estimate = numerical('9324', true)
    if (!estimate) throw new Error('SIDRA 6579: invalid population estimate')
    return { estimate }
  }
  const population = numerical('93', true)
  if (!population) throw new Error('SIDRA 4714: no validated census population')
  return { population, area_km2: numerical('6318'), density: numerical('614') }
}

export function retainIndicators({ panes, prior, at }) {
  const fields = ['population', 'area_km2', 'density', 'estimate']
  const items = {}, status = {}
  let fresh = 0, retained = 0
  for (const key of fields) {
    const candidate = panes[key], old = prior?.[key]
    const usable = candidate && !(old?.year && candidate.year < old.year)
    items[key] = usable ? candidate : old ?? null
    if (usable) fresh++
    else if (old) retained++
    status[key] = { status: usable ? 'ok' : old ? 'retained' : 'unavailable', collected_at: usable ? at : old ? prior?.indicator_status?.[key]?.collected_at ?? prior?.collection?.collected_at ?? prior?.fetched_at ?? null : null }
  }
  if (!fresh) throw new Error('IBGE: neither census nor estimate yielded a validated indicator')
  return { ...items, indicator_status: status, ...(fresh < fields.length ? { partial: true, retained_count: retained } : {}) }
}
