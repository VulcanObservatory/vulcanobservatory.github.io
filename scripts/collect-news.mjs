// Headlines (title + link + source + date, no article text) for the Poços de Caldas plateau.
// Sources: municipal RSS, regional RSS (filtered), Bing News RSS and Google News RSS searches per city and topic.
// Every candidate goes through news-filter.mjs. Cities that end up with fewer than MIN_PER_CITY headlines get a second,
// wider round of queries and a looser (but still place + topic) rule. Rejected items are logged for audit.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { fetchPublic } from './public-fetch.mjs'
import { scoreItem, decide } from './news-filter.mjs'
import { headlineNoise } from '../utils/headlineNoise.mjs'
import { reconcileHeadlines } from './collection-status.mjs'
import { headlineId, officialDomain, ploneHeadlines, readHeadlineFeed } from './headline-sources.mjs'

const cfg = JSON.parse(readFileSync(new URL('./news-sources.json', import.meta.url)))
const MAX_AGE_DAYS = 400, MIN_PER_CITY = 4, MAX_PER_CITY = 40
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function fetchListing(value) {
  const url = new URL(value)
  const alternate = url.hostname.startsWith('www.') ? url.hostname.slice(4) : `www.${url.hostname}`
  const bytes = await fetchPublic(url.href, { timeout: 15_000, maxBytes: 3 * 1024 * 1024, allowedOrigins: [url.origin, `https://${alternate}`] })
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { return new TextDecoder('windows-1252').decode(bytes) }
}


const q = (s) => encodeURIComponent(s)
// Bing returns nothing for OR queries, so it gets the place plus each topic word as its own simple query.
const bingQueries = (query) => {
  const m = query.match(/^((?:"[^"]+"|[^\s"]+)(?: MG| SP)?)\s+(.*)$/)
  if (!/ OR /.test(query) || !m) return [query]
  return [m[1], ...m[2].split(' OR ').slice(0, 2).map((t) => `${m[1]} ${t}`)]
}
const searchUrls = (query) => [
  ...bingQueries(query).map((b) => ['bing', `https://www.bing.com/news/search?q=${q(b)}&format=rss&setlang=pt-BR&cc=BR`]),
  ['google', `https://news.google.com/rss/search?q=${q(query + ' when:400d')}&hl=pt-BR&gl=BR&ceid=BR:pt-419`],
]

async function gather(queries, log, requested) {
  const jobs = queries.flatMap((query) => searchUrls(query).map(([engine, url]) => ({ query, engine, url })))
    .filter(({ url }) => { if (requested.has(url)) return false; requested.add(url); return true })
  const items = []
  // Keep provider requests bounded and merge in declared order, not network arrival order.
  for (let i = 0; i < jobs.length; i += 4) {
    const results = await Promise.all(jobs.slice(i, i + 4).map(async ({ query, engine, url }) => {
      try {
        const got = readHeadlineFeed(await fetchListing(url), { endpoint: url, engine })
        return { items: got.items, log: { query, engine, items: got.items.length, rejected: got.rejected } }
      } catch (e) { return { items: [], log: { query, engine, items: 0, error: String(e.message ?? e) } } }
    }))
    for (const result of results) { items.push(...result.items); log.push(result.log) }
    if (i + 4 < jobs.length) await sleep(400)
  }
  return items
}

async function gatherPlone(health) {
  const items = []
  for (const s of cfg.plone ?? []) {
    const seen = new Set()
    let rejected = 0, succeeded = 0, failed = 0
    for (let pg = 0; pg < s.pages; pg++) {
      try {
        const url = new URL(s.url)
        url.searchParams.set('b_start:int', String(pg * 30))
        const result = ploneHeadlines(await fetchListing(url), s.url)
        const unique = result.items.filter((item) => { if (seen.has(item.link)) return false; seen.add(item.link); return true })
        if (!unique.length) { failed++; break } // Unexpected pagination loop, not success.
        items.push(...unique.map((row) => ({ ...row, source: s.name, via: 'portal', feed_url: s.url })))
        rejected += result.rejected; succeeded++
      } catch { failed++ }
      if (pg + 1 < s.pages) await sleep(1500)
    }
    health.push({ id: s.id, name: s.name, url: s.url, kind: s.kind, status: !succeeded ? 'falhou' : failed || rejected ? 'partial' : 'ok', items: seen.size, rejected, pages_confirmed: succeeded, pages_attempted: succeeded + failed })
  }
  return items
}

async function gatherFeeds(health) {
  const items = []
  for (const s of cfg.feeds) {
    try {
      const feed = readHeadlineFeed(await fetchListing(s.url), { endpoint: s.url })
      for (const row of feed.items) items.push({ ...row, snippet: '', source: s.name, via: 'rss', municipal: s.city ?? null, feed_url: s.url })
      health.push({ id: s.id, name: s.name, url: s.url, kind: s.kind, status: !feed.items.length ? 'empty' : feed.rejected ? 'partial' : 'ok', items: feed.items.length, rejected: feed.rejected })
    } catch (e) { health.push({ id: s.id, name: s.name, url: s.url, kind: s.kind, status: 'falhou', items: 0, note: String(e.message ?? e) }) }
  }
  return items
}

const normTitle = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80)

export async function collectNews() {
  const now = new Date().toISOString(), health = [], searchLog = [], requested = new Set()
  const maxAge = Date.parse(now) - MAX_AGE_DAYS * 864e5
  const seen = new Map(), rejected = [], kept = []
  const consider = (c, wide, city = false) => {
    const published = Date.parse(c.published_at)
    if (!Number.isFinite(published) || published < maxAge || published > Date.now() + 864e5) return
    const noise = headlineNoise(c)
    if (noise) { if (!wide) rejected.push({ title: c.title, source: c.source, date: c.published_at.slice(0, 10), score: 0, reason: noise, url: c.link }); return }
    const key = normTitle(c.title)
    if (seen.has(key)) return
    const s = scoreItem({ title: c.title, snippet: c.snippet, municipal: c.municipal })
    const d = decide(s, { wide, city })
    if (!d.keep) { if (!wide) rejected.push({ title: c.title, source: c.source, date: c.published_at.slice(0, 10), score: Math.round(s.score * 10) / 10, reason: d.reason, url: c.link }); return }
    seen.set(key, true)
    kept.push({ id: headlineId(c.title, c.link), type: 'noticia', name: c.title, title: c.title, url: c.link, published_at: c.published_at, published_precision: c.published_precision, date_basis: ['google', 'bing'].includes(c.via) ? 'syndication' : 'published', city: s.primary, cities: s.cities, temas: s.themes, score: Math.round(s.score * 10) / 10, tier: d.tier, verified: false, source: { name: c.source, url: c.feed_url ?? c.link, collected_at: now, via: c.via } })
  }
  // Round 1
  const annotate = (items) => {
    for (const item of items) {
      const official = cfg.official.find((x) => officialDomain(item.source_url ?? item.link, x.site))
      if (official) { item.source = official.name; if (official.city) item.municipal = official.city }
    }
    return items
  }
  const pool = [...await gatherFeeds(health), ...await gatherPlone(health), ...await gather(cfg.queries.core, searchLog, requested), ...await gather(cfg.official.map((o) => o.q), searchLog, requested)]
  annotate(pool)
  health.push(...cfg.official.map((o) => { const n = pool.filter((c) => c.source === o.name).length; return { id: 'off-' + o.site, name: o.name, url: 'https://' + o.site, kind: o.kind, status: n ? 'ok' : 'sem itens recentes', items: n } }))
  const cands = [...pool]
  for (const c of cands) consider(c, false)
  // Round 2: wider queries and the looser rule, only for cities below the minimum.
  const count = () => Object.fromEntries(cfg.cities.map((c) => [c, kept.filter((k) => k.city === c).length]))
  const poor = cfg.cities.filter((c) => count()[c] < MIN_PER_CITY)
  if (poor.length) {
    const extra = await gather(poor.flatMap((c) => (cfg.queries.wide[c] ?? []).concat(cfg.queries.wideAll.map((t) => `"${c}" ${t}`))), searchLog, requested)
    annotate(extra)
    cands.push(...extra)
    for (const c of extra) consider(c, true)
    for (const c of cands) consider(c, true) // re-read everything with the looser rule, still place + topic
  }
  // Round 3: a city still under the minimum gets its most recent headlines that name it in the title (no topic needed, no blocked subjects), tier 'cidade'.
  const still = cfg.cities.filter((c) => count()[c] < MIN_PER_CITY)
  for (const c of cands.filter((x) => still.some((cc) => scoreItem({ title: x.title, municipal: x.municipal }).primary === cc)).sort((a, b) => b.published_at.localeCompare(a.published_at))) {
    const p = scoreItem({ title: c.title, municipal: c.municipal }).primary
    if (count()[p] >= MIN_PER_CITY) continue
    consider(c, true, true)
  }
  // Cap per city, newest first.
  kept.sort((a, b) => b.published_at.localeCompare(a.published_at))
  const per = {}, final = kept.filter((k) => (per[k.city] = (per[k.city] ?? 0) + 1) <= MAX_PER_CITY)
  const counts = Object.fromEntries(cfg.cities.map((c) => [c, final.filter((k) => k.city === c).length]))
  counts['Região'] = final.filter((k) => k.city === 'Região').length
  const audit = { generated_at: now, candidates: cands.length, kept: final.length, rejected: rejected.length, per_city: counts, searches: searchLog, rejected_sample: rejected.sort((a, b) => b.score - a.score).slice(0, 150) }
  const searchItems = searchLog.reduce((sum, entry) => sum + entry.items, 0)
  health.push({ id: 'news-search', name: 'Bing News + Google News (busca por município e tema)', url: 'https://news.google.com', kind: 'busca de notícias', status: searchItems ? searchLog.some((l) => l.error || l.rejected) ? 'partial' : 'ok' : searchLog.some((l) => l.error) ? 'falhou' : 'empty', items: searchItems })
  return { items: final, health, audit }
}

/** CLI: refresh only the headlines inside public/data (entities.json keeps every other entity untouched). */
if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await collectNews()
  mkdirSync('public/data', { recursive: true })
  const f = 'public/data/entities.json'
  const prev = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { entities: [] }
  const { news, metadata, health, fresh } = reconcileHeadlines(prev, r)
  if (!news.length) { console.error('no headlines or previous snapshot; leaving published files untouched'); process.exit(1) }
  writeFileSync(f, JSON.stringify({ ...prev, ...(fresh ? { news_generated_at: metadata.attempted_at } : {}), news_collection: metadata, entities: [...prev.entities.filter((e) => e.type !== 'noticia'), ...news] }))
  writeFileSync('public/data/news-audit.json', JSON.stringify({ ...r.audit, collection: metadata }))
  const hf = 'public/data/health.json'
  const h = existsSync(hf) ? JSON.parse(readFileSync(hf, 'utf8')) : { sources: [] }
  const ids = new Set(health.map((x) => x.id))
  h.sources = [...h.sources.filter((s) => !ids.has(s.id) && !String(s.id).startsWith('off-') && !['jornal-da-regiao', 'jornal-cidade-rc'].includes(s.id)), ...health]
  writeFileSync(hf, JSON.stringify({ ...h, news_collection: metadata }))
  console.log('headlines', metadata.status, 'fresh', fresh, 'retained', metadata.retained_count, 'rejected', r.audit.rejected)
}
