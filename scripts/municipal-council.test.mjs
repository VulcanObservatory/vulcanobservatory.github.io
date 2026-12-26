import test from 'node:test'
import assert from 'node:assert/strict'
import { localPublicationDay, mergePartialCouncil, publishedOnPage, sectionLink } from './municipal-council.mjs'

test('Câmara details stay at the exact public site and cannot turn a listing into an article', () => {
  const listing = 'https://www.camara.example.test/noticias/'
  assert.equal(sectionLink('/noticia/123', listing, '/noticia/'), 'https://www.camara.example.test/noticia/123')
  assert.equal(sectionLink('/noticia/categoria/', listing, '/noticia/'), null)
  assert.equal(sectionLink('/contato/', listing, '/noticia/'), null)
  assert.equal(sectionLink('https://unrelated.example.test/noticia/123', listing), null)
  assert.equal(sectionLink('http://www.camara.example.test/noticia/123', listing), null)
})

test('publication uses labeled fields rather than arbitrary dates or modifications', () => {
  assert.equal(publishedOnPage(`<div>Reunião 11/12/2026</div><meta content='2026-12-25T01:30:00Z' property='article:published_time'>`), '2026-12-24')
  assert.equal(publishedOnPage(`<script type='application/ld+json'>{"@graph":[{"@type":"WebSite","datePublished":"2020-11-12"},{"@type":"NewsArticle","datePublished":"2026-12-13"}]}</script>`), '2026-12-13')
  assert.equal(publishedOnPage(`<p>Publicado em: 13/12/2026</p>`), '2026-12-13')
  assert.equal(publishedOnPage(`<time itemprop='dateModified' datetime='2026-12-24'></time><aside>Agenda para 25/12/2026</aside>`), null)
  assert.equal(localPublicationDay('2026-12-25'), '2026-12-25')
})

test('partial council data keeps the earlier dated copy and suppresses tracking duplicates', () => {
  const old = [{ title: 'Antiga', date: '2026-12-11', url: 'https://camara.example.test/noticia/1' }, { title: 'Outra', date: '2026-12-15', url: 'https://camara.example.test/noticia/2' }]
  const current = [{ title: 'Confirmada', date: '2026-12-12', url: 'https://camara.example.test/noticia/1?utm_source=feed' }]
  const result = mergePartialCouncil(current, old)
  assert.equal(result.kept, 1)
  assert.deepEqual(result.items, [old[1], current[0]])
})
