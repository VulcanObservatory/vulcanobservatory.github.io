import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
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

test('isolated Câmara run retains earlier items when an SAPL row cannot be verified', () => {
  const dir = mkdtempSync(join(tmpdir(), 'municipal-council-qa-'))
  try {
    const stub = join(dir, 'fake.mjs'), trace = join(dir, 'trace.txt'), out = join(dir, 'public/data/municipios')
    const previous = { title: 'Matéria anterior', date: '2026-12-08', url: 'https://sapl.andradas.mg.leg.br/materia/99' }
    mkdirSync(out, { recursive: true }); const city = join(out, 'andradas.json')
    writeFileSync(city, JSON.stringify({ blocks: { camara: { items: [previous], fetched_at: '2026-12-08T23:00:00Z' } } }))
    writeFileSync(stub, `import { appendFileSync } from 'node:fs';
      globalThis.fetch = async (value) => {
        const url = new URL(value); appendFileSync(${JSON.stringify(trace)}, url.href + '\\n');
        if (url.origin !== 'https://sapl.andradas.mg.leg.br') throw new Error('unexpected URL');
        if (url.pathname === '/api/materia/materialegislativa/') return Response.json({ results: [
          { __str__: 'Confirmada', ementa: 'Um texto', tipo: 1, data_apresentacao: '2026-12-24', link_detail_backend: '/materia/100' },
          { __str__: 'Sem origem', ementa: 'Um texto', tipo: 2, data_apresentacao: '2026-12-25', link_detail_backend: 'https://unexpected.example/' },
        ] });
        if (url.pathname === '/api/materia/tipomaterialegislativa/') return Response.json({ results: [{ id: 1, descricao: 'Projeto' }] });
        throw new Error('unexpected URL');
      };
    `)
    const script = fileURLToPath(new URL('collect-municipios.mjs', import.meta.url))
    const proc = spawnSync(process.execPath, ['--import', stub, script, 'andradas', '--blocks=camara'], { cwd: dir, encoding: 'utf8', timeout: 6000 })
    assert.equal(proc.status, 0, proc.stderr)
    const requests = readFileSync(trace, 'utf8').trim().split('\n')
    assert.equal(requests.length, 2)
    assert.ok(requests.every((url) => url.startsWith('https://sapl.andradas.mg.leg.br/api/materia/')))
    const published = JSON.parse(readFileSync(city, 'utf8'))
    assert.equal(published.blocks.camara.collection.status, 'partial')
    assert.equal(published.blocks.camara.collection.retained_count, 1)
    assert.equal(published.blocks.camara.items[0].type, 'Projeto')
    assert.deepEqual(published.blocks.camara.items[1], previous)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
