// Additive metadata shared by collectors. Legacy dates and fields keep their meaning.
export function collectionStatus({ attemptedAt, collectedAt = null, status, retained = 0 }) {
  return { schema_version: 1, attempted_at: attemptedAt, collected_at: collectedAt, status, retained_count: retained }
}

export function lastCollection(items) {
  return items.map((item) => item.source?.collected_at)
    .filter((value) => typeof value === 'string' && Number.isFinite(Date.parse(value)))
    .sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null
}

export function sourceStatus(status) {
  if (status === 'ok') return 'ok'
  if (status === 'vazio' || status === 'sem itens recentes') return 'empty'
  if (typeof status === 'string' && status.startsWith('falhou')) return 'failed'
  return 'unknown'
}

function titleKey(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function reconcileHeadlines(previous, current) {
  const oldItems = previous.entities.filter((row) => row.type === 'noticia')
  const news = [], seenUrls = new Set(), seenTitles = new Set(), counts = new Map()
  const failed = current.health.filter((row) => sourceStatus(row.status) === 'failed')
  const choose = (item) => {
    const title = titleKey(item.title ?? item.name)
    if (!title || !item.url || seenUrls.has(item.url) || seenTitles.has(title)) return false
    seenUrls.add(item.url); seenTitles.add(title); news.push(item); return true
  }
  for (const item of current.items) choose(item)
  const fresh = news.length
  const searchQueryFailed = current.audit.searches?.some((row) => row.error)
  for (const item of oldItems) {
    const source = item.source ?? {}
    const reason = failed.find((s) => (s.url && s.url === source.url) || (!source.url && s.name === source.name))
    const searchFailed = ['google', 'bing'].includes(source.via) && searchQueryFailed
    if ((!fresh || reason || searchFailed) && choose(item)) {
      const id = reason?.id ?? (searchFailed ? 'news-search' : null)
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  const retained = news.length - fresh
  const status = !fresh ? (failed.length || searchQueryFailed ? 'failed' : 'empty') : (failed.length || searchQueryFailed ? 'partial' : 'ok')
  const attempted = current.audit.generated_at
  const metadata = collectionStatus({ attemptedAt: attempted, collectedAt: fresh ? attempted : (previous.news_collection?.collected_at ?? lastCollection(oldItems)), status, retained })
  const health = current.health.map((source) => {
    const kept = counts.get(source.id) ?? 0
    const statusCode = source.id === 'news-search' && searchQueryFailed && sourceStatus(source.status) !== 'failed' ? 'partial' : sourceStatus(source.status)
    return { ...source, status_code: statusCode, attempted_at: attempted, retained_count: kept }
  })
  return { news, metadata, health, fresh }
}
