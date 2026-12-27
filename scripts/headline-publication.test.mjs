import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildHeadlineSnapshot, loadHeadlineSnapshot, writeHeadlineSnapshot } from './headline-publication.mjs'

const older = '2026-12-20T07:30:00.000Z'
const attempted = '2026-12-26T06:23:00.000Z'
const dailyTime = '2026-12-26T07:32:00.000Z'
const sourceUrl = 'https://example.invalid/rss'
const article = (name, collected) => ({ id: name, type: 'noticia', name, city: 'Caldas', url: `https://example.invalid/${name}`, published_at: '2026-12-19', source: { url: sourceUrl, collected_at: collected } })
const old = article('Antiga', older), current = article('Nova', attempted)
const osm = { id: 'osm-1', type: 'nascente', city: 'Caldas', name: 'Anterior' }, newOsm = { ...osm, id: 'osm-2', name: 'Nova' }
const otherPlace = { id: 'curated-1', type: 'ponto_turistico', city: 'Caldas', name: 'Manual' }
const unknownSource = { id: 'unrelated', status: 'ok', purpose: 'custom' }
const oldOsmHealth = { id: 'osm', status: 'ok', items: 1 }
const previous = {
  entities: { generated_at: older, news_generated_at: older, custom: true, entities: [osm, otherPlace, old] },
  health: { generated_at: older, custom: true, sources: [oldOsmHealth, unknownSource, { id: 'off-obsolete' }, { id: 'jornal-cidade-rc' }] },
}
const makeCurrent = ({ items = [current], status = 'ok' } = {}) => ({ items, health: [{ id: 'caldas-prefeitura', url: sourceUrl, status }], audit: { generated_at: attempted, searches: [], rejected: 0 } })
const daily = { osm: [newOsm], health: [{ id: 'osm', status: 'ok', items: 1, updated: true }], generatedAt: dailyTime }

for (const scenario of [{}, { status: 'falhou', items: [] }, { status: 'partial' }]) {
  test(`daily and ad hoc commit the same headline snapshot (${scenario.status ?? 'ok'})`, () => {
    const input = makeCurrent(scenario)
    const individual = buildHeadlineSnapshot(previous, input)
    const combined = buildHeadlineSnapshot(previous, input, daily)
    for (const output of [individual, combined]) {
      assert.deepEqual(output['entities.json'].news_collection, output['news-audit.json'].collection)
      assert.deepEqual(output['health.json'].news_collection, output['news-audit.json'].collection)
      assert.equal(output['entities.json'].custom, true)
      assert.equal(output['health.json'].custom, true)
      assert.ok(output['health.json'].sources.includes(unknownSource))
      assert.ok(output['health.json'].sources.every((row) => !['off-obsolete', 'jornal-cidade-rc'].includes(row.id)))
    }
    assert.deepEqual(individual['news-audit.json'], combined['news-audit.json'])
    assert.deepEqual(individual['entities.json'].entities.filter((e) => e.type === 'noticia'), combined['entities.json'].entities.filter((e) => e.type === 'noticia'))
    assert.equal(individual['entities.json'].generated_at, older)
    assert.equal(individual['health.json'].generated_at, older)
    assert.equal(combined['entities.json'].generated_at, dailyTime)
    assert.equal(combined['health.json'].generated_at, dailyTime)
    assert.deepEqual(individual['entities.json'].entities.slice(0, 2), [osm, otherPlace])
    assert.deepEqual(combined['entities.json'].entities.slice(0, 2), [newOsm, otherPlace])
    assert.ok(individual['health.json'].sources.includes(oldOsmHealth))
    assert.equal(combined['health.json'].sources.filter((s) => s.id === 'osm').length, 1)
    assert.equal(individual['entities.json'].news_generated_at, input.items.length ? attempted : older)
    if (scenario.status === 'falhou') {
      const retained = individual['entities.json'].entities.find((e) => e.type === 'noticia')
      assert.deepEqual(retained, old)
      assert.equal(individual['news-audit.json'].collection.retained_count, 1)
    }
  })
}

test('writing touches only the snapshot paths and is non-destructive for a missing or broken baseline', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'headline-publication-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  writeFileSync(join(folder, 'untouched.json'), '{"external":true}')
  const empty = loadHeadlineSnapshot(folder)
  assert.throws(() => writeHeadlineSnapshot(empty, makeCurrent({ items: [] }), { dir: folder }), /leaving headline files untouched/)
  assert.deepEqual(readdirSync(folder), ['untouched.json'])
  const written = writeHeadlineSnapshot(previous, makeCurrent(), { dir: folder, daily })
  for (const [name, expected] of Object.entries(written)) assert.deepEqual(JSON.parse(readFileSync(join(folder, name), 'utf8')), expected)
  assert.equal(readFileSync(join(folder, 'untouched.json'), 'utf8'), '{"external":true}')
  writeFileSync(join(folder, 'entities.json'), '{broken')
  assert.throws(() => loadHeadlineSnapshot(folder), SyntaxError)
})
