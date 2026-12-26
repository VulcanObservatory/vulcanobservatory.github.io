import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MUNIC_TABLES, parseMunicTable, parseSidraIndicators, retainIndicators } from './municipal-sidra.mjs'

const city = 3102605, at = '2026-12-26T14:00:00.000Z'
const head = { D1C: 'Município (Código)', D1N: 'Município', D2C: 'Variável (Código)', D2N: 'Variável', D3N: 'Ano' }
const row = (variable, value, year = '2022') => ({ D1C: String(city), D2C: String(variable), D2N: 'nome pode mudar', D3N: year, V: value })

test('SIDRA census identifies codes, tolerates reordered columns, and rejects wrong territory or period', () => {
  const data = [head, row(614, '123.1'), row(93, '39821'), row(6318, '323.5')]
  assert.deepEqual(parseSidraIndicators(data, { municipality: city, census: true }), { population: { value: 39821, year: 2022 }, area_km2: { value: 323.5, year: 2022 }, density: { value: 123.1, year: 2022 } })
  assert.throws(() => parseSidraIndicators(data, { municipality: 3500402, census: true }), /municipality/)
  assert.throws(() => parseSidraIndicators([head, row(93, '1', '2021')], { municipality: city, census: true }), /year/)
  assert.throws(() => parseSidraIndicators([head, row(93, '1'), row(93, '2')], { municipality: city, census: true }), /population/)
})

test('estimate and census fail separately, retaining the prior value and its original date', () => {
  const last = '2026-12-17T14:00:00.000Z'
  const pop = { value: 39000, year: 2022 }, oldEstimate = { value: 40000, year: 2025 }
  const prior = { fetched_at: last, population: pop, estimate: oldEstimate, indicator_status: { estimate: { collected_at: '2026-12-10' } } }
  const out = retainIndicators({ panes: { population: pop, estimate: { value: 39600, year: 2024 } }, prior, at })
  assert.deepEqual(out.estimate, oldEstimate)
  assert.equal(out.indicator_status.estimate.collected_at, '2026-12-10')
  assert.equal(out.indicator_status.population.collected_at, at)
  assert.equal(out.partial, true); assert.equal(out.retained_count, 1)
  assert.throws(() => retainIndicators({ panes: {}, prior, at }), /neither census nor estimate/)
  assert.deepEqual(parseSidraIndicators([head, row(9324, '41000', '2026')], { municipality: city }), { estimate: { value: 41000, year: 2026 } })
})

test('MUNIC preserves a valid negative category and does not accept totals or empty sentinel rows as answers', () => {
  const [table, label, , dimension] = MUNIC_TABLES[0]
  const opts = { table, label, classes: [{ nome: dimension }], municipality: city }
  const metadata = { ...head, D4N: dimension }
  const base = { ...row(603, '1', '2021'), D2N: 'Número de municípios' }
  const data = [metadata, { ...base, D4N: 'Total' }, { ...base, D4N: 'Não' }, { ...base, D4N: 'Não' }]
  assert.deepEqual(parseMunicTable(data, opts).answers, [{ variable: base.D2N, value: 1, cats: ['Não'] }])
  assert.throws(() => parseMunicTable([metadata, { ...base, D4N: 'Total' }], opts), /no confirmed/)
  assert.throws(() => parseMunicTable([metadata, { ...base, D4N: 'Sim', V: '...' }], opts), /no confirmed/)
  assert.throws(() => parseMunicTable([metadata, { ...base, D4N: 'Sim', D3N: '2025' }], opts), /year/)
})

test('targeted municipality and block collect only the declared SIDRA resources, offline', () => {
  const dir = mkdtempSync(join(tmpdir(), 'municipal-sidra-qa-'))
  try {
    const stub = join(dir, 'stub.mjs'), trace = join(dir, 'trace.txt')
    writeFileSync(stub, `import { appendFileSync } from 'node:fs';
      const trace = ${JSON.stringify(trace)};
      const city = '${city}', header = ${JSON.stringify(head)};
      const tables = ${JSON.stringify(MUNIC_TABLES)};
      const row = (code, value, year) => ({ D1C:city, D2C:String(code), D2N:'Categoria', D3N:year, V:value });
      globalThis.fetch = async (value) => {
        const url = new URL(value);
        appendFileSync(trace, url.href + '\\n');
        if (url.origin !== 'https://apisidra.ibge.gov.br') throw new Error('unexpected network source');
        if (url.pathname === '/values/t/4714/n6/'+city+'/v/93,6318,614/p/2022') return Response.json([header, row(93, '30100','2022'), row(6318,'100','2022'), row(614,'301','2022')]);
        if (url.pathname === '/values/t/6579/n6/'+city+'/v/9324/p/last') return Response.json([header,row(9324,'32000','2026')]);
        const table = tables.find(([id, , category]) => url.pathname === '/values/t/'+id+'/n6/'+city+'/v/603/p/2021/c'+category+'/all/c12446/47692');
        if (table) return Response.json([{...header,D4N:table[3]}, {...row(603,'1','2021'),D4N:'Não'}]);
        throw new Error('unexpected SIDRA endpoint');
      };
    `)
    const script = fileURLToPath(new URL('collect-municipios.mjs', import.meta.url))
    const proc = spawnSync(process.execPath, ['--import', stub, script, 'andradas', '--blocks=ibge,munic'], { cwd: dir, encoding: 'utf8', timeout: 7000 })
    assert.equal(proc.status, 0, proc.stderr)
    const requests = readFileSync(trace, 'utf8').trim().split('\n')
    assert.equal(requests.length, 6)
    assert.ok(requests.every((url) => url.startsWith('https://apisidra.ibge.gov.br/values/')))
    const output = JSON.parse(readFileSync(join(dir, 'public/data/municipios/andradas.json'), 'utf8'))
    assert.equal(output.blocks.ibge.estimate.value, 32000)
    assert.equal(output.blocks.munic.items.length, 4)
    assert.ok(output.blocks.munic.items.every((item) => item.year === '2021' && item.answers[0].cats[0] === 'Não'))
    assert.equal(output.status.find(({ id }) => id === 'culture').status, 'not_checked')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
