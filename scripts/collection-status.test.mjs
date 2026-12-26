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
  const repeated = item('Edicao anterior', 'https://example.invalid/syndicate', now)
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
  const out = reconcileHeadlines({ entities: [retained] }, result([item('Nova', 'https://example.invalid/new', now)], [{ id: 'news-search', status: 'ok' }], [{ error: 'timeout' }]))
  assert.equal(out.metadata.status, 'partial')
  assert.equal(out.health[0].status_code, 'partial')
  assert.equal(out.health[0].retained_count, 1)
  assert.equal(out.news[1].source.collected_at, last)
})
