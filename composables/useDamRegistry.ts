// Barragens: registro diário do SIGBM (ANM) + quadro do boletim mensal.
// Tudo que a página /barragens mostra sai daqui. Nenhum número é digitado à mão.
export type DamLevel = 'Emergência Nivel 3' | 'Emergência Nivel 2' | 'Emergência Nivel 1' | 'Nível de Alerta' | null

export interface Dam {
  id?: string
  name: string
  owner: string
  municipality?: string
  uf: string
  level: DamLevel
  cri?: string | null
  dpa?: string | null
  type?: string | null
  structure?: string | null
  status?: string | null
  ore?: string | null
  volume_m3?: number | null
  height_m?: number | null
  pnsb?: boolean | null
  paebm?: boolean | null
  dce_at?: string | null
  people_downstream?: string | null
  lat: number | null
  lon: number | null
  geo_source?: string
  geo_precision?: string | null
  km?: number
  mpmg_url?: string
}

export interface DamRegistry {
  generated_at: string
  source: { name: string; url: string; updated_at?: string }
  sources: { layer: string; name: string; url: string; format?: string; live?: boolean; as_of?: string }[]
  counts: { registered: number; alert_or_emergency: number; by_level: Record<string, number> }
  region: { cities: string[]; total: number; with_coordinates: number; dams: Dam[] }
  radius: { center: { name: string; lat: number; lon: number }; km: number; total: number; by_level: Record<string, number>; dams: Dam[] }
  country_alert: { total: number; with_coordinates: number; by_level: Record<string, number>; dams: Dam[] }
  country_urgent: Dam[]
  reservoirs: { as_of: string; reservoirs: { kind: string; name: string; level: string; volume_pct: number; date: string }[] }
}

export interface DamPath {
  total_km: number
  path: [number, number][]
  cum: number[]
  nodes: { name: string; km: number; err_km: number; type: string }[]
}

export interface DamGeo {
  brazil: [number, number][][]
  rivers: Record<string, [number, number][][]>
}

export const DAM_LEVEL_LABEL: Record<string, string> = {
  'Emergência Nivel 3': 'Emergência 3',
  'Emergência Nivel 2': 'Emergência 2',
  'Emergência Nivel 1': 'Emergência 1',
  'Nível de Alerta': 'Alerta',
}
export const DAM_LEVEL_KEY: Record<string, string> = {
  'Emergência Nivel 3': 'NE3',
  'Emergência Nivel 2': 'NE2',
  'Emergência Nivel 1': 'NE1',
  'Nível de Alerta': 'AL',
}
export const DAM_LEVEL_COLOR: Record<string, string> = { NE3: '#ff3b12', NE2: '#ff6a2a', NE1: '#ffb020', AL: '#8f7a3a', PAE: '#5fd08f' }

export function damLevelKey(d?: { level?: DamLevel } | null) {
  return (d?.level && DAM_LEVEL_KEY[d.level]) || 'PAE'
}
export function damLevelLabel(d?: { level?: DamLevel } | null) {
  return (d?.level && DAM_LEVEL_LABEL[d.level]) || 'Com PAE, sem nível'
}
export function damVolume(v?: number | null, en = false) {
  if (v == null) return '—'
  const dec = (n: number) => (en ? n.toFixed(2) : n.toFixed(2).replace('.', ','))
  if (v >= 1e6) return en ? `${dec(v / 1e6)} million m³` : `${dec(v / 1e6)} mi m³`
  return `${Math.round(v).toLocaleString(en ? 'en-US' : 'pt-BR')} m³`
}
export function damDate(iso?: string) {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return d ? `${d}/${m}/${y}` : iso
}

// Municípios do planalto usados nos rótulos do mapa (posição aproximada da sede).
export const DAM_PLATEAU_TOWNS = [
  { name: 'Caldas', lat: -21.9236, lon: -46.3861 },
  { name: 'Poços de Caldas', lat: -21.7878, lon: -46.5614 },
  { name: 'Andradas', lat: -22.0681, lon: -46.5694 },
  { name: 'Santa Rita de Caldas', lat: -22.0294, lon: -46.3369 },
  { name: 'Ibitiúra de Minas', lat: -22.0672, lon: -46.4074 },
  { name: 'Águas da Prata', lat: -21.9367, lon: -46.7167 },
  { name: 'S. J. da Boa Vista', lat: -21.9796, lon: -46.816 },
]

export function useDamRegistry() {
  const base = useRuntimeConfig().app.baseURL
  const { data } = useFetch<DamRegistry | null>(`${base}data/dam-registry.json`, { server: false, default: () => null })
  const { data: geo } = useFetch<DamGeo | null>(`${base}data/dam-geo.json`, { server: false, default: () => null })
  const { data: route } = useFetch<DamPath | null>(`${base}data/dam-path.json`, { server: false, default: () => null })

  const country = computed(() => data.value?.country_alert?.dams ?? [])
  const region = computed(() => data.value?.region?.dams ?? [])
  const urgent = computed(() => data.value?.country_urgent ?? [])
  const registered = computed(() => data.value?.counts?.registered ?? null)
  const alertTotal = computed(() => data.value?.counts?.alert_or_emergency ?? country.value.length)
  const byLevel = computed(() => {
    const acc: Record<string, number> = { NE3: 0, NE2: 0, NE1: 0, AL: 0 }
    for (const d of country.value) acc[damLevelKey(d)] = (acc[damLevelKey(d)] || 0) + 1
    return acc
  })
  const byUf = computed(() => {
    const acc = new Map<string, number>()
    for (const d of country.value) acc.set(d.uf, (acc.get(d.uf) || 0) + 1)
    return [...acc.entries()].sort((a, b) => b[1] - a[1])
  })
  const generatedAt = computed(() => damDate(data.value?.generated_at))
  const reservoirs = computed(() => data.value?.reservoirs?.reservoirs ?? [])
  const reservoirsAsOf = computed(() => data.value?.reservoirs?.as_of ?? '')

  // grupos do planalto alcalino
  const plateau = computed(() => {
    const inb = region.value.filter((d) => /NUCLEARES/i.test(d.owner || ''))
    const alcoa = region.value.filter((d) => /ALCOA/i.test(d.owner || ''))
    const dme = region.value.filter((d) => /^DME/i.test(d.owner || ''))
    const others = region.value.filter((d) => !inb.includes(d) && !alcoa.includes(d) && !dme.includes(d))
    return { inb, alcoa, dme, others }
  })

  return { data, geo, route, country, region, urgent, registered, alertTotal, byLevel, byUf, generatedAt, reservoirs, reservoirsAsOf, plateau }
}
