import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { journalEditionLinks } from './journalEditionLinks.mjs'

const read = p => JSON.parse(readFileSync(p, 'utf8'))
const regional = read('public/jornal/index.json').issues.map(i => [i, undefined])
const cities = read('public/jornal/cidades/index.json').cities.flatMap(c => c.issues.map(i => [i, c.slug]))

test('each renderable Journal link resolves to a local file or one of three known archive PDFs', () => {
  const remote = new Set()
  for (const [issue, city] of [...regional, ...cities]) {
    const links = journalEditionLinks('/', issue, city)
    if (links.externalPdf) {
      assert.equal(links.csv, links.pdf.replace(/\.pdf$/, '.csv')); assert.equal(links.json, null)
      remote.add(links.pdf)
    } else if (links.pdf) assert.ok(existsSync(`public${links.pdf}`), links.pdf)
    for (const p of [links.html, links.json, links.csv]) if (p?.startsWith('/')) assert.ok(existsSync(`public${p}`), p)
  }
  assert.equal(remote.size, 3)
  for (const url of remote) assert.match(url, /^https:\/\/vulcao\.org\/jornal\/.*monthly-2026-11-30\.pdf$/)
  assert.equal(journalEditionLinks('/preview/', { file: 'one.pdf' }, 'caldas').pdf, '/preview/jornal/cidades/caldas/one.pdf')
  assert.equal(journalEditionLinks('/', { file: '../private.pdf' }).pdf, null)
})
