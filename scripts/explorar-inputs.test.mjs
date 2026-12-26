import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { csvRows, decodeCsv, parseReservoirCsv, reservoirSeries, parseClimate, writeJsonAtomic } from './explorar-inputs.mjs'
import { fetchPublic } from './public-fetch.mjs'

const header = 'nom_reservatorio;ear_data;ear_reservatorio_percentual'
const ons = (rows, year = 2027) => parseReservoirCsv(`${header}\n${rows.join('\n')}`, year, `${year}-12-31`)

test('parse quoted multiline CSV, final row, BOM, and accented UTF-8 or Windows-1252', () => {
  assert.deepEqual(csvRows('\uFEFF"A";B\r\n"quoted;\nline";"Escaped ""quote"""'), [['A', 'B'], ['quoted;\nline', 'Escaped "quote"']])
  assert.throws(() => csvRows('A;B\n"not closed'), /unterminated/)
  assert.equal(decodeCsv(Buffer.from('São')), 'São')
  assert.equal(decodeCsv(Buffer.from([83, 227, 111])), 'São')
})

test('ONS prefers new rows, dedupes equal duplicates and retains history across years', () => {
  const rows = ons(['"FURNAS";2027-01-02;"64,5"', 'FURNAS;2027-01-02;64.5', 'CACONDE;2027-01-02T00:00:00;42'])
  const historical = ons(['FURNAS;2026-12-31;63.4', 'CACONDE;2026-12-31;41'], 2026)
  assert.deepEqual(reservoirSeries(rows, historical), [
    { reservoir: 'Caconde', latest: ['2027-01-02', 42], series: [['2026-12-31', 41], ['2027-01-02', 42]] },
    { reservoir: 'Furnas', latest: ['2027-01-02', 64.5], series: [['2026-12-31', 63.4], ['2027-01-02', 64.5]] },
  ])
  const comma = parseReservoirCsv('nom_reservatorio,ear_data,ear_reservatorio_percentual\nFURNAS,2027-01-01,50\nCACONDE,2027-01-01,40', 2027, '2027-01-02')
  assert.equal(comma.Furnas.get('2027-01-01'), 50)
})

test('ONS rejects missing basin, malformed values, bad calendar dates, and conflicts', () => {
  assert.throws(() => ons(['FURNAS;2027-01-01;50']), /coverage/)
  assert.throws(() => ons(['FURNAS;2027-01-01;Infinity', 'CACONDE;2027-01-01;50']), /invalid/)
  assert.throws(() => ons(['FURNAS;2027-02-30;50', 'CACONDE;2027-02-28;50']), /invalid/)
  assert.throws(() => ons(['FURNAS;2027-01-01;50', 'FURNAS;2027-01-01;51', 'CACONDE;2027-01-01;50']), /duplicate/)
  const rows = ons(['FURNAS;2027-01-01;50', 'CACONDE;2027-01-01;50'])
  assert.throws(() => reservoirSeries(rows, {}, [{ reservoir: 'Furnas', latest: ['2027-02-01', 60] }]), /back in time/)
})

test('NASA POWER requires valid paired monthly values from the requested period', () => {
  const t = {}, r = {}
  for (let m = 1; m <= 12; m++) { const k = `2020${String(m).padStart(2, '0')}`; t[k] = 20; r[k] = 0 }
  t['202013'] = 20; r['202013'] = 12
  const payload = { properties: { parameter: { T2M: t, PRECTOTCORR: r } } }
  assert.equal(parseClimate(payload, 2020, 2020).items.length, 12)
  r['202002'] = -999
  assert.equal(parseClimate(payload, 2020, 2020).items.some(({ ym }) => ym === '202002'), false)
  delete r['202005']
  assert.throws(() => parseClimate(payload, 2020, 2020), /coverage/)
})

test('bounded transport retries temporary failure, not 404 or off-origin redirects', async () => {
  const source = 'https://example.test/exact.csv', calls = [], waits = []
  const responses = [new Response('temporary', { status: 503, headers: { 'retry-after': '1' } }), new Response('ok')]
  const fetcher = async (url, options) => { calls.push([url, options.redirect]); return responses.shift() }
  assert.equal((await fetchPublic(source, { fetcher, sleep: async (ms) => { waits.push(ms) } })).toString(), 'ok')
  assert.deepEqual(calls, [[source, 'manual'], [source, 'manual']]); assert.deepEqual(waits, [1000])
  let attempts = 0
  await assert.rejects(fetchPublic(source, { fetcher: async () => { attempts++; return new Response('no', { status: 404 }) } }), /HTTP 404/)
  assert.equal(attempts, 1)
  await assert.rejects(fetchPublic(source, { fetcher: async () => new Response(null, { status: 302, headers: { location: 'https://unrelated.test/' } }) }), /approved origin/)
  await assert.rejects(fetchPublic(source, { fetcher: async () => new Response('long'), maxBytes: 2 }), /size limit/)
})

test('failed serialization leaves last valid bytes untouched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'explorar-qa-')), path = join(dir, 'data.json')
  try {
    writeJsonAtomic(path, { items: [1] }); const original = readFileSync(path, 'utf8')
    assert.throws(() => writeJsonAtomic(path, { item: 1n }))
    assert.equal(readFileSync(path, 'utf8'), original)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('partial collection announces failure and updates only its valid artifact', () => {
  const dir = mkdtempSync(join(tmpdir(), 'explorar-collection-qa-'))
  try {
    const output = join(dir, 'outputs'), stub = join(dir, 'fetch.mjs'), root = join(dir, 'public/data/explorar')
    mkdirSync(root, { recursive: true })
    const oldClimate = '{"items":[{"ym":"201901","t2m":20,"rain_mm_day":4}]}\n'
    writeFileSync(join(root, 'clima.json'), oldClimate)
    writeFileSync(stub, `
      const year = new Date().getUTCFullYear()
      globalThis.fetch = async (value) => {
        const u = new URL(value)
        if (u.href === 'https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/ear_reservatorio_di/EAR_DIARIO_RESERVATORIOS_'+year+'.csv') {
          return new Response('nom_reservatorio;ear_data;ear_reservatorio_percentual\\nFURNAS;'+year+'-01-01;60\\nCACONDE;'+year+'-01-01;50')
        }
        if (u.hostname === 'ons-aws-prod-opendata.s3.amazonaws.com' && u.pathname.endsWith((year-1)+'.csv')) return new Response('no supplement', {status:404})
        if (u.origin === 'https://power.larc.nasa.gov' && u.pathname === '/api/temporal/monthly/point' && u.searchParams.get('parameters') === 'T2M,PRECTOTCORR') return Response.json({properties:{parameter:{T2M:{},PRECTOTCORR:{}}}})
        throw new Error('unexpected URL in offline test')
      }
    `)
    const collector = fileURLToPath(new URL('collect-explorar.mjs', import.meta.url))
    const child = spawnSync(process.execPath, ['--import', stub, collector, 'reservatorios', 'clima'], { cwd: dir, env: { ...process.env, GITHUB_OUTPUT: output }, encoding: 'utf8', timeout: 6000 })
    assert.equal(child.status, 1, child.stderr)
    assert.match(child.stderr, /insufficient paired monthly coverage/)
    assert.equal(readFileSync(output, 'utf8'), 'collection_result=partial\n')
    assert.equal(readFileSync(join(root, 'clima.json'), 'utf8'), oldClimate)
    const valid = JSON.parse(readFileSync(join(root, 'reservatorios.json'), 'utf8'))
    assert.deepEqual(valid.items.map((row) => row.reservoir), ['Caconde', 'Furnas'])
    assert.equal(valid.collection.status, 'partial')
    assert.equal(valid.coverage.historical_supplement, 'unavailable')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
