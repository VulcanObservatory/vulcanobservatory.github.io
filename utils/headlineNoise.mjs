const normalized = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Search engines can return a portal header or index an old public file as a new hit. */
export function headlineNoise({ title, name, city, municipal, published_at, via, source } = {}) {
  if (!['google', 'bing'].includes(via ?? source?.via)) return null
  const raw = String(title ?? name ?? '').trim()
  if (/^(?:[a-z]:\\|file:\/\/)/i.test(raw)) return 'nome de arquivo, não manchete'
  const headline = normalized(raw)
  const place = normalized(municipal ?? city)
  const publisher = normalized(typeof source === 'string' ? source : source?.name)
  if (publisher && /^(?:prefeitura|camara) municipal\b/.test(publisher) && headline === publisher) return 'cabeçalho do portal'
  if (place && /\b(?:prefeitura|camara)\b/.test(headline)) {
    const parts = place.split(' ')
    const expected = new Set(['prefeitura', 'camara', 'municipal', 'mun', 'ipal', 'estado', 'minas', 'gerais', 'sao', 'paulo', 'mg', 'sp', 'de', 'do', 'da', ...parts])
    const words = headline.split(' ')
    if (words.every((word) => expected.has(word))) return 'cabeçalho do portal'
  }
  if (/^(?:processo licitatorio|pregao|edital|concorrencia|tomada de precos)\b/.test(headline)) {
    const years = [...raw.matchAll(/\b\d{1,8}\s*\/\s*((?:19|20)\d{2})\b/g)].map((match) => Number(match[1]))
    const displayed = Number(String(published_at ?? '').slice(0, 4))
    if (displayed > 1900 && years.length && Math.max(...years) < displayed - 1) return 'documento de período anterior retornado pela busca'
  }
  return null
}
