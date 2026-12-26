// Google Maps source (gosom/google-maps-scraper, MIT) for waterfalls, tourist points and cultural spaces in the 13 municipalities.
// Output: public/data/gmaps-candidates.json. These are CANDIDATES for review: nothing here is published to the site by itself.
// Only public place facts are kept: name, category, coordinates, address text, Maps link, rating counts. No phone, e-mail, website, reviews, photos.
// Usage: GMAPS_BIN=./gms node scripts/collect-gmaps.mjs [--only slug] [--dry]
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { km } from './lib.mjs'
import { curate } from './gmaps-curate.mjs'
import { readCandidateBatch } from './gmaps-batch.mjs'
import { collectionStatus, lastCollection } from './collection-status.mjs'

const now = new Date().toISOString()
const BIN = process.env.GMAPS_BIN || 'google-maps-scraper'
const cfg = JSON.parse(readFileSync('scripts/municipios-config.json', 'utf8')).cities
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : (process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] == null ? true : process.argv[i + 1]) }
const ONLY = arg('only'), DRY = !!arg('dry')
const OUT = 'public/data/gmaps-candidates.json'
// category -> [Maps queries, kind used by the platform]
const CATS = {
  cachoeira: { kind: 'nascente', label: 'Cachoeira', q: ['cachoeira', 'poço natural cachoeira trilha'] },
  turismo: { kind: 'ponto_turistico', label: 'Ponto turístico', q: ['ponto turístico', 'mirante', 'parque ecológico trilha'] },
  cultura: { kind: 'espaco_cultural', label: 'Espaço cultural', q: ['centro cultural', 'museu', 'teatro', 'casa de cultura'] },
}
const RADIUS = { 'pocos-de-caldas': 14000, 'sao-joao-da-boa-vista': 12000 }
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const toks = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 2 && !['de', 'da', 'do', 'dos', 'das', 'municipal', 'cidade'].includes(w)))
const load = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return null } }

// What the platform already has: OSM entities, live places (non-agent kinds) from the Worker, local approved copy if present.
const known = []
for (const e of load('public/data/entities.json')?.entities ?? []) if (e.type !== 'noticia' && e.lat != null) known.push({ name: e.name, lat: e.lat, lon: e.lon, src: 'OSM' })
const pl = load('public/data/municipios/_places.json'); for (const p of Array.isArray(pl) ? pl : pl?.places ?? []) if (p.lat != null && p.kind !== 'agente_cultural') known.push({ name: p.name, lat: p.lat, lon: p.lon, src: 'lugar do site' })
if (!DRY) try {
  const r = await fetch((process.env.VULCAN_API || 'https://vulcan-preview.earthguardians-host.workers.dev') + '/api/places', { signal: AbortSignal.timeout(20000) })
  if (r.ok) for (const p of (await r.json()).places ?? []) if (p.lat != null && p.kind !== 'agente_cultural' && p.sources?.[0]?.system !== 'Google Maps') known.push({ name: p.name, lat: p.lat, lon: p.lon, src: p.sources?.[0]?.system === 'OpenStreetMap' ? 'OSM' : 'lugar do site' })
} catch { /* offline: local copies only */ }

// Rebuilt every run from raw Maps titles (kept as maps_title) so cleaning and filters always apply; earlier finds are re-judged, not trusted.
const previous = load(process.env.PREV_RAW || OUT)?.candidates ?? []
const found = new Map(previous.map((c) => [c.place_id, { ...c, name: c.maps_title || c.name }]))
const checked = new Set(), failed = []
const cities = cfg.filter((c) => !ONLY || c.slug === ONLY)
if (!cities.length) throw new Error('Unknown city; existing candidate file unchanged')
let fresh = 0, seenRaw = 0
for (const city of cities) {
  const queries = []
  for (const [cat, d] of Object.entries(CATS)) for (const q of d.q) queries.push({ cat, text: `${q} em ${city.name}, ${city.uf}, Brasil` })
  if (DRY) { console.log(city.slug, queries.length, 'queries'); continue }
  let rows
  try {
    rows = readCandidateBatch(queries.map(({ text }) => text), (input, output) => execFileSync(BIN, ['-input', input, '-json', '-results', output, '-depth', '2', '-lang', 'pt-BR', '-fast-mode', '-geo', `${city.lat},${city.lon}`, '-radius', String(RADIUS[city.slug] || 10000), '-zoom', '12', '-c', '1', '-exit-on-inactivity', '60s'], { stdio: 'ignore', timeout: 6 * 60e3 }))
  } catch (error) { failed.push(city.slug); console.error(city.slug, 'collection failed:', error.message.slice(0, 100)); continue }
  for (const r of rows) {
    seenRaw++
    const lat = r.latitude, lon = r.longitude
    if (!r.place_id || !r.title || lat == null || lon == null) continue
    const addrCity = r.complete_address?.city || ''
    const inRegion = cfg.some((c) => norm(c.name) === norm(addrCity))
    if (!inRegion || km({ lat, lon }, { lat: city.lat, lon: city.lon }) > (RADIUS[city.slug] || 10000) / 1000 + 4) continue
    const cats = [r.category, ...(r.categories || [])].filter(Boolean)
    const text = norm(r.title + ' ' + cats.join(' '))
    const cat = /cachoeira|queda|salto|po[cç]o/.test(text) ? 'cachoeira' : /museu|teatro|cultur|biblioteca|galeria|cinema|centro de artes/.test(text) ? 'cultura' : /mirante|parque|trilha|turist|atra[cç][aã]o|jardim|gruta|reserva|pico|serra|lago|represa/.test(text) ? 'turismo' : null
    if (!cat) continue
    checked.add(r.place_id)
    if (found.has(r.place_id)) continue
    const c = { id: 'gmaps-' + r.place_id, place_id: r.place_id, name: r.title.trim(), maps_title: r.title.trim(), kind: CATS[cat].kind, category_label: CATS[cat].label, gmaps_category: r.category || cats[0] || '', city: city.name, city_slug: city.slug, lat, lon, address: r.address || '', rating: r.review_rating || null, reviews: r.review_count || 0, source: { name: 'Google Maps', url: r.link, collected_at: now }, status: 'candidate', verified: false }
    found.set(r.place_id, c); fresh++
  }
}
if (!DRY) {
  if (failed.length === cities.length) throw new Error('No city batch validated; previous candidate file unchanged')
  const rawCount = found.size
  const { kept, stats, examples } = curate([...found.values()], known)
  const candidates = kept.sort((a, b) => a.city.localeCompare(b.city) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
  const collection = collectionStatus({ attemptedAt: now, collectedAt: seenRaw ? now : lastCollection(previous), status: failed.length ? 'partial' : seenRaw ? 'ok' : 'empty', retained: candidates.filter((row) => !checked.has(row.place_id)).length })
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), collection: { ...collection, requested_cities: cities.map((city) => city.slug), failed_cities: failed }, note: 'Candidatos vindos do Google Maps. Nao sao publicados sem revisao; cada item traz fonte, link e data.', tool: 'gosom/google-maps-scraper v1.30.1', raw_count: rawCount, filtered: stats, filtered_examples: examples, known_places_compared: known.length, candidates }))
  console.log(`raw ${rawCount}, kept ${candidates.length}, known ${known.length}`); console.log(stats)
}
