import { headlineId, httpUrl } from './headline-sources.mjs'
import { headlineNoise } from '../utils/headlineNoise.mjs'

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
  if (['ok', 'partial', 'empty'].includes(status)) return status
  if (status === 'vazio' || status === 'sem itens recentes') return 'empty'
  if (typeof status === 'string' && status.startsWith('falhou')) return 'failed'
  return 'unknown'
}

function titleKey(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function reconcileHeadlines(previous, current) {
  const oldItems = previous.entities.filter((row) => row.type === 'noticia')
  const news = [], seenUrls = new Set(), seenTitles = new Set(), seenIds = new Set(), counts = new Map()
  const byUrl = new Map(), byTitle = new Map()
  for (const item of oldItems) {
    const link = httpUrl(item.url)
    const title = titleKey(item.title ?? item.name)
    if (link && !byUrl.has(link)) byUrl.set(link, item)
    if (title && !byTitle.has(title)) byTitle.set(title, item)
  }
  const degraded = current.health.filter((row) => ['failed', 'partial'].includes(sourceStatus(row.status)))
  const affected = current.health.filter((row) => ['failed', 'partial', 'empty'].includes(sourceStatus(row.status)))
  const choose = (item, currentItem = false) => {
    if (headlineNoise(item)) return false
    const rawTitle = item.title ?? item.name
    const title = titleKey(rawTitle)
    const link = httpUrl(item.url)
    if (!title || !link || seenUrls.has(link) || seenTitles.has(title)) return false
    let chosen = item
    if (currentItem) {
      const oldId = (byUrl.get(link) ?? byTitle.get(title))?.id
      const id = [oldId, item.id].find((value) => value && !seenIds.has(value)) ?? headlineId(rawTitle, link)
      chosen = { ...item, id }
    }
    if (chosen.id) seenIds.add(chosen.id)
    seenUrls.add(link); seenTitles.add(title); news.push(chosen); return true
  }
  for (const item of current.items) choose(item, true)
  const fresh = news.length
  const searchFailures = new Set((current.audit.searches ?? []).filter((row) => row.error || row.rejected).map((row) => row.engine))
  const searchQueryFailed = searchFailures.size > 0
  for (const item of oldItems) {
    const source = item.source ?? {}
    const reason = affected.find((s) => (s.url && s.url === source.url) || (!source.url && s.name === source.name))
    const searchFailed = searchFailures.has(source.via)
    if ((!fresh || reason || searchFailed) && choose(item)) {
      const id = reason?.id ?? (searchFailed ? 'news-search' : null)
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  const retained = news.length - fresh
  const status = !fresh ? (degraded.length || searchQueryFailed ? 'failed' : 'empty') : (degraded.length || searchQueryFailed ? 'partial' : 'ok')
  const attempted = current.audit.generated_at
  const metadata = collectionStatus({ attemptedAt: attempted, collectedAt: fresh ? attempted : (previous.news_collection?.collected_at ?? lastCollection(oldItems)), status, retained })
  const health = current.health.map((source) => {
    const kept = counts.get(source.id) ?? 0
    const statusCode = source.id === 'news-search' && searchQueryFailed && sourceStatus(source.status) !== 'failed' ? 'partial' : sourceStatus(source.status)
    return { ...source, status_code: statusCode, attempted_at: attempted, retained_count: kept }
  })
  return { news, metadata, health, fresh }
}

export function municipalBlock({ id, mode, previous, at, data, error, checked = true, partial = false, retained: retainedCount = 0 }) {
  const retained = !!previous
  // Do not infer remote collection for an older reference or composite's legacy fetched_at.
  const priorCollected = previous?.collection?.collected_at ?? (mode === 'remote' ? previous?.fetched_at ?? null : null)
  const statusRecord = (status, legacy, collectedAt = priorCollected, kept = 0) => ({
    id, ...legacy, mode,
    ...collectionStatus({ attemptedAt: checked ? at : null, collectedAt, status, retained: kept }),
  })
  if (!checked) return { block: previous, status: statusRecord('not_checked', { ok: true, kept: true }, priorCollected, Number(retained)) }
  if (error) return { block: retained ? { ...previous, stale: true } : undefined, status: statusRecord('failed', { ok: false, error: String(error.message ?? error).slice(0, 160), kept_previous: retained }, priorCollected, Number(retained)) }
  if (data === null) return { block: undefined, status: statusRecord('not_applicable', { ok: true, skipped: true }, null) }
  const state = partial ? 'partial' : mode === 'reference' ? 'reference' : 'ok'
  const collectedAt = mode === 'remote' ? at : null
  const status = statusRecord(state, { ok: true }, collectedAt, retainedCount)
  return { block: { fetched_at: at, ...data, collection: { ...collectionStatus({ attemptedAt: at, collectedAt, status: state, retained: retainedCount }), mode, generated_at: at } }, status }
}

export function reconcileMunicipalTables(data, previous, at) {
  const byTable = new Map((previous?.items ?? []).filter((row) => !row.error).map((row) => [row.table, row]))
  return { ...data, items: data.items.map((row) => {
    if (!row.error) return { ...row, collected_at: at }
    const old = byTable.get(row.table)
    if (!old) return row
    return { ...old, stale: true, collected_at: old.collected_at ?? previous.collection?.collected_at ?? previous.fetched_at ?? null }
  }) }
}

export function institutionalDates(date, basis) {
  return { date, date_basis: basis, published_at: basis === 'published' ? date : null }
}

export function institutionalSource(row) {
  if (row.source_id) return row.source_id
  if (row.org === 'INB' && row.topic === 'barragens') return 'inb-barragem-caldas'
  return { INB: 'inb-noticias', CNEN: 'cnen', ANSN: 'ansn', 'IRD/CNEN': 'ird', 'LAPOC/CNEN': row.kind === 'relatorio' ? 'lapoc-relatorios' : 'lapoc', Ibama: 'ibama' }[row.org]
}

export function reconcileInstitutional(previous, fresh, sources, now) {
  const ok = new Set(sources.filter((row) => sourceStatus(row.status) !== 'failed').map((row) => row.id))
  const known = new Set(fresh.map((row) => row.url))
  const merged = [...fresh]
  for (const row of previous) {
    const id = institutionalSource(row)
    if (!known.has(row.url) && !ok.has(id)) {
      merged.push({ ...row, ...(id ? { source_id: id } : {}), retained: true })
      known.add(row.url)
    }
  }
  const hasFailure = sources.some((row) => sourceStatus(row.status) === 'failed')
  return {
    merged,
    metadata: collectionStatus({ attemptedAt: now, collectedAt: fresh.length ? now : lastCollection(merged), status: hasFailure ? fresh.length ? 'partial' : 'failed' : fresh.length ? 'ok' : 'empty', retained: merged.length - fresh.length }),
  }
}
