import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeEgData } from './collect-eg.mjs'

test('writes the table that Explorar reads together with the summary and map layers', t => {
  const dir = mkdtempSync(join(tmpdir(), 'volcan-eg-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const claims = { type: 'FeatureCollection', features: [] }
  const processos = [['fixture-id', 'Fixture', 'TEST', 'TEST', 1, 0, 2026, 'MG']]
  const summary = { claims: processos.length, generated_at: '2026-12-26T12:00:00Z' }
  writeEgData({ agents: [], claims, protectedAreas: claims, processos, summary }, dir)
  assert.deepEqual(readdirSync(dir).sort(), ['eg-agents.json', 'eg-claims.geojson', 'eg-processos.json', 'eg-protected.geojson', 'eg-summary.json'])
  const get = (file) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  assert.deepEqual(get('eg-processos.json'), processos)
  assert.deepEqual(get('eg-summary.json'), summary)
})
