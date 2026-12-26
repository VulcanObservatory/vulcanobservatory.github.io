import { renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

export function csvRows(text, separator = ';') {
  let row = [], out = [], field = '', quoted = false, closed = false
  text = text.replace(/^\uFEFF/, '')
  function endField() { row.push(field); field = ''; closed = false }
  function endRow() { endField(); if (row.some((cell) => cell.trim())) out.push(row); row = [] }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') field += ch
      else if (text[i + 1] === '"') { field += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (ch === separator) endField()
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; endRow() }
    else if (ch === '"' && !field && !closed) quoted = true
    else if (closed && /[ \t]/.test(ch)) continue
    else if (closed || ch === '"') throw new Error('malformed CSV quoting')
    else field += ch
  }
  if (quoted) throw new Error('unterminated quoted CSV field')
  if (row.length || field || closed) endRow()
  return out
}

export const decodeCsv = (bytes) => {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { return new TextDecoder('windows-1252').decode(bytes) }
}

export const RESERVOIRS = ['Caconde', 'Furnas']
const isoDate = (value) => {
  const day = String(value ?? '').trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T\s]|$)/)?.[1]
  if (!day) return null
  const time = Date.parse(day)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? day : null
}

export function parseReservoirCsv(text, year, today) {
  const required = ['nom_reservatorio', 'ear_data', 'ear_reservatorio_percentual']
  let rows = [], columns = []
  for (const delim of [';', ',']) {
    // Reject a delimiter before tokenizing a potentially large CSV.
    if (!text.split(/\r?\n/, 1)[0].includes(delim)) continue
    rows = csvRows(text, delim)
    const header = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? []
    columns = required.map((name) => header.indexOf(name))
    if (columns.every((col) => col >= 0)) break
  }
  if (columns.length !== 3 || columns.some((index) => index < 0)) throw new Error('ONS: expected columns not found')
  const by = Object.fromEntries(RESERVOIRS.map((name) => [name, new Map()]))
  for (const row of rows.slice(1)) {
    const name = RESERVOIRS.find((r) => r.toUpperCase() === row[columns[0]]?.trim().toUpperCase())
    if (!name) continue
    const raw = row[columns[2]]?.trim()
    if (!raw) continue // Source can declare a day with no measurement.
    const day = isoDate(row[columns[1]])
    const number = /^\d+(?:[.,]\d+)?$/.test(raw) ? Number(raw.replace(',', '.')) : NaN
    if (!day || !day.startsWith(`${year}-`) || day > today || !Number.isFinite(number) || number < 0 || number > 100) throw new Error(`ONS: invalid measurement for ${name}`)
    const value = Math.round(number * 10) / 10
    const prev = by[name].get(day)
    if (prev !== undefined && prev !== value) throw new Error(`ONS: conflicting duplicate for ${name} ${day}`)
    by[name].set(day, value)
  }
  if (!RESERVOIRS.every((name) => by[name].size)) throw new Error('ONS: incomplete reservoir coverage')
  return by
}

export function reservoirSeries(current, previous = {}, stored = []) {
  return RESERVOIRS.map((name) => {
    const prior = stored.find((x) => x.reservoir === name)
    const series = new Map(prior?.series ?? [])
    for (const batch of [previous, current]) for (const [day, value] of batch[name] ?? []) series.set(day, value)
    const newest = Array.from(current[name].keys()).sort().at(-1)
    if (prior?.latest?.[0] && newest < prior.latest[0]) throw new Error(`ONS: ${name} would go back in time`)
    const days = [...series].sort(([a], [b]) => a.localeCompare(b)).slice(-120)
    return { reservoir: name, latest: days.at(-1), series: days }
  })
}

export function parseClimate(doc, firstYear, lastYear) {
  const p = doc?.properties?.parameter
  const items = []
  const yearCounts = {}
  for (let year = firstYear; year <= lastYear; year++) {
    for (let month = 1; month <= 12; month++) {
      const ym = `${year}${String(month).padStart(2, '0')}`
      const temp = p?.T2M?.[ym], rain = p?.PRECTOTCORR?.[ym]
      if (typeof temp !== 'number' || !Number.isFinite(temp) || temp < -90 || temp > 65 || typeof rain !== 'number' || !Number.isFinite(rain) || rain < 0) continue
      items.push({ ym, t2m: temp, rain_mm_day: rain })
      yearCounts[year] = (yearCounts[year] ?? 0) + 1
    }
  }
  const expected = (lastYear - firstYear + 1) * 12
  if (items.length < Math.ceil(expected * .9) || (yearCounts[lastYear] ?? 0) < 10) throw new Error('NASA POWER: insufficient paired monthly coverage')
  return { items, expected }
}

export function writeJsonAtomic(path, data) {
  const staged = `${path}.${randomUUID()}.tmp`
  try { writeFileSync(staged, JSON.stringify(data, null, 1), { flag: 'wx' }); renameSync(staged, path) }
  catch (err) { try { unlinkSync(staged) } catch {} throw err }
}

export async function fetchPublic(url, { fetcher = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), timeout = 25_000, maxBytes = 32 * 1024 * 1024, allowedOrigins = [new URL(url).origin] } = {}) {
  if (!allowedOrigins.includes(new URL(url).origin) || !url.startsWith('https://')) throw new Error('unexpected public source URL')
  for (let attempt = 0; attempt < 3; attempt++) {
    let retryDelay = 300 * (2 ** attempt)
    try {
      let target = url
      const signal = AbortSignal.timeout(timeout)
      for (let redirects = 0; redirects <= 2; redirects++) {
        const r = await fetcher(target, { redirect: 'manual', signal, headers: { 'user-agent': 'vulcan-observatory-collector (+https://vulcanobservatory.github.io/fontes/)' } })
        if ([301, 302, 303, 307, 308].includes(r.status)) {
          await r.body?.cancel(); const location = r.headers.get('location')
          if (!location) throw Object.assign(new Error('source redirect without location'), { permanent: true })
          const next = new URL(location, target)
          if (next.protocol !== 'https:' || next.username || next.password || !allowedOrigins.includes(next.origin)) throw Object.assign(new Error('source redirected outside approved origin'), { permanent: true })
          target = next.href
          continue
        }
        if (!r.ok) {
          await r.body?.cancel()
          const retry = r.headers.get('retry-after')
          if (retry) {
            const wait = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()
            if (Number.isFinite(wait) && wait > 5000) throw Object.assign(new Error(`HTTP ${r.status}: source requested a later retry`), { permanent: true, status: r.status })
            if (Number.isFinite(wait) && wait > 0) retryDelay = Math.max(retryDelay, wait)
          }
          throw Object.assign(new Error(`HTTP ${r.status}`), { permanent: ![408, 429, 500, 502, 503, 504].includes(r.status), status: r.status })
        }
        if (Number(r.headers.get('content-length')) > maxBytes) { await r.body?.cancel(); throw Object.assign(new Error('source response exceeds size limit'), { permanent: true }) }
        const chunks = []; let bytes = 0
        if (r.body) for await (const chunk of r.body) {
          bytes += chunk.length
          if (bytes > maxBytes) throw Object.assign(new Error('source response exceeds size limit'), { permanent: true })
          chunks.push(chunk)
        }
        if (!bytes) throw Object.assign(new Error('empty source response'), { permanent: true })
        return Buffer.concat(chunks, bytes)
      }
      throw Object.assign(new Error('too many source redirects'), { permanent: true })
    } catch (err) { if (err.permanent || attempt === 2) throw err; await sleep(retryDelay) }
  }
}
