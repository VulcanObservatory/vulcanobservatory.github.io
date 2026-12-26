import test from 'node:test'
import assert from 'node:assert/strict'
import { headlineNoise } from './headlineNoise.mjs'

const search = { city: 'Santa Rita de Caldas', published_at: '2026-12-17T00:00:00Z', source: { name: 'Prefeitura Municipal de Santa Rita de Caldas', via: 'google' } }

test('search metadata does not disguise a portal label, a file path or an obsolete bid as a fresh headline', () => {
  assert.match(headlineNoise({ ...search, title: 'PREFEITURA MUN PREFEITURA MUNICIPAL DE SANTA RITA DE CALDAS IPAL DE SANTA RITA DE CALDAS' }), /cabeçalho/)
  assert.match(headlineNoise({ ...search, title: 'ESTADO DE MINAS GERAIS PREFEITURA MUNICIPAL DE SANTA RITA DE CALDAS' }), /cabeçalho/)
  assert.match(headlineNoise({ ...search, title: 'Z:\\Arquivo\\Plano-diretor.png' }), /arquivo/)
  assert.match(headlineNoise({ ...search, title: 'Processo licitatório 20/2007 – pregão 31/2007' }), /período anterior/)
})

test('keeps real reporting and recently dated records; does not filter direct-source historical releases', () => {
  assert.equal(headlineNoise({ ...search, title: 'Prefeitura Municipal de Santa Rita de Caldas amplia programa para nascentes' }), null)
  assert.equal(headlineNoise({ ...search, title: 'Reportagem atual explica o pregão 31/2007' }), null)
  assert.equal(headlineNoise({ ...search, title: 'Pregão 21/2025 para recuperar manancial' }), null)
  assert.equal(headlineNoise({ ...search, via: 'rss', title: 'Processo licitatório 20/2007 – pregão 31/2007' }), null)
})
