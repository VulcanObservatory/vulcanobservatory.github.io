import test from 'node:test'
import assert from 'node:assert/strict'
import { officialDomain, ploneHeadlines, readHeadlineFeed, publishedDate } from './headline-sources.mjs'

test('RSS skips malformed or undated individual rows, preserves useful items, and recognizes tracked URLs', () => {
  const xml = `<rss version='2.0'><channel>
    <item><title>Bad date</title><link>https://example.test/old</link><pubDate>2028-02-30</pubDate></item>
    <item><title><![CDATA[Água &amp; solo]]></title><link>https://example.test/noticia?i=7&amp;utm_source=rss#top</link><pubDate>Fri, 04 Dec 2026 12:35:35 +0000</pubDate></item>
    <item><title>&#999999999999999999;</title><link>https://example.test/other</link><dc:date>2026-12-04</dc:date></item>
  </channel></rss>`
  const out = readHeadlineFeed(xml)
  assert.equal(out.rejected, 1)
  assert.equal(out.items[0].title, 'Água & solo')
  assert.equal(out.items[0].link, 'https://example.test/noticia?i=7')
  assert.equal(out.items[0].published_precision, 'timestamp')
  assert.equal(out.items[1].published_at, '2026-12-04')
  assert.equal(out.items[1].published_precision, 'day')
})

test('Atom chooses alternate link and publication date, not feed link or modification', () => {
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
    <title>Chuva em Caldas</title><link rel='self' href='/entry.xml'/><link rel='alternate' href='/artigo'/>
    <updated>2026-12-16T10:00:00Z</updated><published>2026-12-04T09:00:00-03:00</published>
  </entry></feed>`
  const item = readHeadlineFeed(atom, { endpoint: 'https://regional.example.test/feed' }).items[0]
  assert.equal(item.link, 'https://regional.example.test/artigo')
  assert.equal(item.published_at, '2026-12-04T12:00:00.000Z')
  assert.throws(() => readHeadlineFeed(atom.replace(/<published>.*<\/published>/, ''), { endpoint: 'https://regional.example.test/feed' }), /no valid dated/)
  assert.equal(publishedDate('2026-12-04T10:23:00'), null)
})

test('redirect/HTML errors and truncated XML are not a valid empty feed', () => {
  assert.throws(() => readHeadlineFeed('<html><title>New address</title></html>'), /unexpected RSS/)
  assert.throws(() => readHeadlineFeed('<rss><channel><item></channel></rss>'), /incomplete/)
  assert.deepEqual(readHeadlineFeed('<rss><channel><title>Empty feed</title></channel></rss>'), { items: [], rejected: 0 })
})

test('ANM Plone only takes dated local articles and ignores unrelated dates and URLs', () => {
  const section = 'https://www.gov.br/anm/pt-br/assuntos/noticias'
  const node = (url) => `<article class='tileItem visualIEFloatFix'><a href='${url}' class='url summary'>Uma notícia</a>
  <span class='description'>Agenda de 15/11/2026</span><span class='documentByLine'><span class='hiddenStructure'>publicado</span><span><i class='icon-day'></i> 23/12/2026</span></span></article>`
  const data = ploneHeadlines(node('boletim') + node('https://example.test/similar'), section)
  assert.equal(data.rejected, 1)
  assert.equal(data.items[0].link, `${section}/boletim`)
  assert.equal(data.items[0].published_at, '2026-12-23')
  assert.equal(data.items[0].published_precision, 'day')
  assert.throws(() => ploneHeadlines(node('boletim').replace('publicado', 'atualizado'), section), /no eligible/)
})

test('attribution requires actual matching host; Bing URL extraction never follows an invalid destination', () => {
  assert.equal(officialDomain('https://www.caldas.mg.gov.br/relatorio', 'caldas.mg.gov.br'), true)
  assert.equal(officialDomain('https://fake.example/x?domain=caldas.mg.gov.br', 'caldas.mg.gov.br'), false)
  assert.equal(officialDomain('https://caldas.mg.gov.br.fake.example/', 'caldas.mg.gov.br'), false)
  const rss = `<rss><channel><item><title>Reportagem</title><link>https://www.bing.com/news/link?url=${encodeURIComponent('https://regional.example.test/noticia/')}</link><pubDate>2026-12-13</pubDate></item></channel></rss>`
  assert.equal(readHeadlineFeed(rss, { engine: 'bing' }).items[0].link, 'https://regional.example.test/noticia/')
})

test('headline ids do not collide merely because titles have the same long opening phrase', async () => {
  const { headlineId } = await import('./headline-sources.mjs')
  const a = headlineId('Secretaria Municipal de Meio Ambiente anuncia ações nas nascentes', 'https://example.test/1')
  const b = headlineId('Secretaria Municipal de Meio Ambiente anuncia ações nos parques', 'https://example.test/2')
  assert.notEqual(a, b)
  assert.equal(a, headlineId('Secretaria Municipal de Meio Ambiente anuncia ações nas nascentes', 'https://example.test/1?utm_medium=rss'))
})
