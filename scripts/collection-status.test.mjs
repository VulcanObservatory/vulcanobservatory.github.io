import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcileHeadlines, collectionStatus, sourceStatus } from './collection-status.mjs'

const last = '2026-12-16T08:00:00Z'
const now = '2026-12-26T08:00:00Z'
const source = { id: 'rss-a', name: 'Feed A', url: 'https://example.invalid/feed', status: 'falhou' }
const item = (title, url, collected = last, extra = {}) => ({ type: 'noticia', title, url, published_at: '2026-12-01', source: { name: 'Feed A', url: source.url, collected_at: collected, ...extra } })
const prior = { entities: [item('Edição anterior', 'https://example.invalid/previous')], news_generated_at: '2026-12-25T08:00:00Z' }
const result = (items, health = [], searches = []) => ({ items, health, audit: { generated_at: now, searches } })

test('no replacement does not restamp retained news or change the publication day', () => {
  const out = reconcileHeadlines(prior, result([], [source]))
  assert.deepEqual(out.news, prior.entities)
  assert.deepEqual(out.metadata, collectionStatus({ attemptedAt: now, collectedAt: last, status: 'failed', retained: 1 }))
  assert.equal(out.health[0].retained_count, 1)
  assert.equal(out.health[0].status_code, 'failed')
})

test('partial results retain the failed feed, with the fresh equivalent winning deduplication', () => {
  const repeated = { ...item('Edicao anterior', 'https://example.invalid/syndicate', now), id: 'news-example' }
  const distinct = item('Distinta', 'https://example.invalid/old')
  const out = reconcileHeadlines({ entities: [...prior.entities, distinct] }, result([repeated, repeated], [source]))
  assert.deepEqual(out.news, [repeated, distinct])
  assert.equal(out.metadata.collected_at, now)
  assert.equal(out.metadata.status, 'partial')
  assert.equal(out.metadata.retained_count, 1)
})

test('empty is not a failure and there is no invented first collection time', () => {
  const out = reconcileHeadlines({ entities: [] }, result([], [{ ...source, status: 'sem itens recentes' }]))
  assert.equal(out.metadata.status, 'empty')
  assert.equal(out.metadata.collected_at, null)
  assert.equal(sourceStatus('vazio'), 'empty')
})

test('search failure keeps search-sourced articles, not a fresh timestamp on a retained article', () => {
  const retained = item('Busca anterior', 'https://example.invalid/old', last, { via: 'bing' })
  const out = reconcileHeadlines({ entities: [retained] }, result([item('Nova', 'https://example.invalid/new', now)], [{ id: 'news-search', status: 'ok' }], [{ engine: 'bing', error: 'timeout' }]))
  assert.equal(out.metadata.status, 'partial')
  assert.equal(out.health[0].status_code, 'partial')
  assert.equal(out.health[0].retained_count, 1)
  assert.equal(out.news[1].source.collected_at, last)
})

test('municipal metadata distinguishes reference, remote, skipped, and failed retention', async () => {
  const { municipalBlock } = await import('./collection-status.mjs')
  const prior = { fetched_at: last, title: 'Previous' }
  const reference = municipalBlock({ id: 'geopark', mode: 'reference', previous: prior, at: now, data: { title: 'Reference' } })
  assert.equal(reference.block.collection.collected_at, null)
  assert.equal(reference.block.collection.generated_at, now)
  assert.equal(reference.status.status, 'reference')
  const copy = municipalBlock({ id: 'wikipedia', mode: 'remote', previous: prior, at: now, checked: false })
  assert.equal(copy.block, prior)
  assert.equal(copy.status.attempted_at, null)
  assert.equal(copy.status.collected_at, last)
  const error = municipalBlock({ id: 'wikipedia', mode: 'remote', previous: prior, at: now, error: new Error('synthetic timeout') })
  assert.equal(error.block.fetched_at, last)
  assert.equal(error.block.stale, true)
  assert.equal(error.status.collected_at, last)
  assert.equal(error.status.attempted_at, now)
  const updated = municipalBlock({ id: 'wikipedia', mode: 'remote', previous: prior, at: now, data: {} })
  assert.equal(updated.block.collection.collected_at, now)
  const skipped = municipalBlock({ id: 'geopark', mode: 'reference', previous: prior, at: now, data: null })
  assert.equal(skipped.status.status, 'not_applicable')
  assert.equal(skipped.block, undefined)
})

test('an incomplete MUNIC refresh does not erase confirmed data of the failed table', async () => {
  const { reconcileMunicipalTables } = await import('./collection-status.mjs')
  const before = { fetched_at: last, items: [{ table: 1, answers: ['old'] }] }
  const out = reconcileMunicipalTables({ items: [{ table: 1, error: 'timeout' }, { table: 2, answers: ['new'] }, { table: 3, error: 'timeout' }] }, before, now)
  assert.deepEqual(out.items, [
    { table: 1, answers: ['old'], stale: true, collected_at: last },
    { table: 2, answers: ['new'], collected_at: now },
    { table: 3, error: 'timeout' },
  ])
})

test('institutional outages retain the right INB source and do not treat lastmod as published', async () => {
  const { reconcileInstitutional, institutionalDates } = await import('./collection-status.mjs')
  const dam = { org: 'INB', topic: 'barragens', url: 'https://example.invalid/dam', source: { collected_at: last } }
  const successful = { org: 'INB', topic: 'unidade de Caldas', url: 'https://example.invalid/old-news' }
  const fresh = { org: 'INB', source_id: 'inb-noticias', url: 'https://example.invalid/new-news' }
  const r = reconcileInstitutional([dam, successful], [fresh], [{ id: 'inb-barragem-caldas', status: 'falhou' }, { id: 'inb-noticias', status: 'ok' }], now)
  assert.deepEqual(r.merged, [fresh, { ...dam, source_id: 'inb-barragem-caldas', retained: true }])
  assert.equal(r.metadata.status, 'partial')
  assert.equal(r.metadata.retained_count, 1)
  assert.equal(institutionalDates('2026-03-14', 'updated').published_at, null)
  assert.equal(institutionalDates('2026-03-14', 'published').published_at, '2026-03-14')
})

test('known equivalent headlines keep their published id for the Jornal snapshot', () => {
  const old = { ...item('Relatório anterior', 'https://example.invalid/doc?v=1'), id: 'news-legacy' }
  const refreshed = { ...item('Relatório com título corrigido', 'https://example.invalid/doc?v=1&utm_source=news', now), id: 'news-new' }
  const out = reconcileHeadlines({ entities: [old] }, result([refreshed]))
  assert.equal(out.news.length, 1)
  assert.equal(out.news[0].id, old.id)
  assert.equal(out.news[0].source.collected_at, now)
})
