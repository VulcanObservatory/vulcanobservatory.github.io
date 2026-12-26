// Per-municipality collector: one JSON per city in public/data/municipios/, built only from public sources.
// Every item keeps its source, URL and a date. A source that fails keeps the city's previous data for that block
// (marked stale) and is listed in "status", so the page never shows invented or silently missing data.
// Usage: node scripts/collect-municipios.mjs [slug ...]
import { gunzipSync } from 'node:zlib'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { decodeEntities, isExcluded } from './lib.mjs'
import { mapsForCity, writeChecked, applyEditor } from './gmaps-merge.mjs'
import { municipalBlock, reconcileMunicipalTables } from './collection-status.mjs'
import { MUNIC_TABLES, parseMunicTable, parseSidraIndicators, retainIndicators } from './municipal-sidra.mjs'
import { writeJsonAtomic } from './explorar-inputs.mjs'
import { localPublicationDay, mergePartialCouncil, publishedOnPage, readCouncil, sectionLink } from './municipal-council.mjs'
import { readHeadlineFeed } from './headline-sources.mjs'

const OUT = 'public/data/municipios'
const UA = 'VulcanObservatoryBot/0.3 (+https://github.com/guardioesdaterra/Vulcan-Observatory; contato via repositorio)'
const WORKER = process.env.VULCAN_API || 'https://vulcan-preview.earthguardians-host.workers.dev'
const now = new Date().toISOString()
const CITIES = JSON.parse(readFileSync(new URL('./municipios-config.json', import.meta.url), 'utf8')).cities
const argv = process.argv.slice(2)
const onlyBlocks = (argv.find((a) => a.startsWith('--blocks=')) ?? '').replace('--blocks=', '').split(',').filter(Boolean)
const only = argv.filter((a) => !a.startsWith('--'))
mkdirSync(OUT, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function get(url, { as = 'json', headers = {}, timeout = 40000, tries = 2 } = {}) {
  let err
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*', ...headers }, signal: AbortSignal.timeout(timeout), redirect: 'follow' })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      if (as === 'json') return await r.json()
      const buf = Buffer.from(await r.arrayBuffer())
      if (as === 'buf') return buf
      // Some feeds (Plone) send gzip bytes without a usable header, or declare latin-1: decode explicitly.
      const raw = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf
      const cs = ((r.headers.get('content-type') || '').match(/charset=([\w-]+)/i) || raw.subarray(0, 200).toString('latin1').match(/encoding="([\w-]+)"/i) || [])[1] || 'utf-8'
      return new TextDecoder(/^(iso-8859-1|latin1|windows-1252)$/i.test(cs) ? 'windows-1252' : 'utf-8').decode(raw)
    } catch (e) { err = e; await sleep(1200) }
  }
  throw new Error(`${err.message} ${url.slice(0, 120)}`)
}
const strip = (s) => decodeEntities(String(s ?? '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null)
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// ---------- sources ----------
async function wikipedia(c) {
  const sum = await get(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(c.wiki)}`)
  const rev = await get(`https://pt.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=timestamp&titles=${encodeURIComponent(c.wiki)}&format=json&formatversion=2`)
  const en = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(c.wiki_en || c.wiki)}`).catch(() => null)
  return {
    title: sum.title, description: sum.description ?? null, extract: sum.extract, url: sum.content_urls.desktop.page,
    revised: iso(rev.query?.pages?.[0]?.revisions?.[0]?.timestamp) ?? iso(sum.timestamp), license: 'CC BY-SA 4.0',
    en: en?.extract ? { extract: en.extract, url: en.content_urls.desktop.page } : null,
    image: sum.originalimage?.source ? { url: sum.thumbnail?.source ?? sum.originalimage.source, page: `https://pt.wikipedia.org/wiki/${encodeURIComponent(c.wiki)}` } : null,
  }
}
async function wikidata(c) {
  const j = await get(`https://www.wikidata.org/w/api.php?action=wbgetentities&sites=ptwiki&titles=${encodeURIComponent(c.wiki)}&props=claims&format=json`)
  const [id, e] = Object.entries(j.entities)[0]
  const cl = e.claims ?? {}
  const val = (p) => cl[p]?.map((x) => x.mainsnak?.datavalue?.value).filter(Boolean) ?? []
  const pops = (cl.P1082 ?? []).map((x) => ({ n: +x.mainsnak?.datavalue?.value?.amount, y: x.qualifiers?.P585?.[0]?.datavalue?.value?.time?.slice(1, 5) })).filter((x) => x.n && x.y).sort((a, b) => +b.y - +a.y)
  const area = val('P2046')[0]
  const ele = val('P2044')[0]
  return { qid: id, url: `https://www.wikidata.org/wiki/${id}`, population: pops[0] ? { value: pops[0].n, year: +pops[0].y } : null, area_km2: area ? +area.amount : null, elevation_m: ele ? +ele.amount : null, website: val('P856')[0] ?? null, ibge: val('P1585')[0] ?? null, license: 'CC0' }
}
async function photos(c) {
  const meta = (m, k) => strip(m?.[k]?.value ?? '')
  const q = `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${c.lat}|${c.lon}&ggsradius=10000&ggslimit=40&ggsnamespace=6&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=800&format=json&formatversion=2`
  const j = await get(q)
  const pages = j.query?.pages ?? []
  const items = pages.map((p) => { const ii = p.imageinfo?.[0]; if (!ii || !/^image\/(jpeg|png|webp)/.test(ii.mime)) return null; const m = ii.extmetadata
    return { title: p.title.replace(/^File:/, ''), url: ii.thumburl || ii.url, page: ii.descriptionurl, author: meta(m, 'Artist') || null, license: meta(m, 'LicenseShortName') || null, license_url: m?.LicenseUrl?.value ?? null, date: meta(m, 'DateTimeOriginal').slice(0, 40) || null, description: meta(m, 'ImageDescription').slice(0, 220) || null } }).filter((x) => x && x.license && x.author)
  if (!items.length) throw new Error('commons: no licensed images with author near the city')
  return { items: items.slice(0, 18), license_note: 'Wikimedia Commons: cada foto com autoria e licença própria', url: `https://commons.wikimedia.org/wiki/Special:NearBy#/coord/${c.lat},${c.lon}` }
}
async function inat(c) {
  const pl = await get(`https://api.inaturalist.org/v1/places/autocomplete?q=${encodeURIComponent(c.name)}`)
  const p = pl.results.find((x) => x.admin_level === 20 && new RegExp(`, ${c.uf}, BR$`).test(x.display_name) && norm(x.name) === norm(c.name))
  if (!p) throw new Error('inaturalist: municipality place not found')
  const base = `https://api.inaturalist.org/v1/observations/species_counts?place_id=${p.id}&quality_grade=research&locale=pt-BR`
  const top = await get(`${base}&per_page=12&rank=species`)
  await sleep(700)
  const iconic = await get(`${base}&per_page=0&hrank=species`).catch(() => null)
  const grp = {}
  for (const k of ['Aves', 'Mammalia', 'Reptilia', 'Amphibia', 'Insecta', 'Plantae', 'Fungi', 'Arachnida', 'Actinopterygii']) {
    await sleep(500)
    const r = await get(`${base}&per_page=0&iconic_taxa=${k}`).catch(() => null); if (r) grp[k] = r.total_results
  }
  const obs = await get(`https://api.inaturalist.org/v1/observations?place_id=${p.id}&quality_grade=research&per_page=0`).catch(() => null)
  return {
    place_id: p.id, place: p.display_name, url: `https://www.inaturalist.org/observations?place_id=${p.id}&quality_grade=research`, species_url: `https://www.inaturalist.org/observations?place_id=${p.id}&quality_grade=research&view=species`,
    species_total: top.total_results, observations_total: obs?.total_results ?? null, by_group: grp, quality: 'grau pesquisa (identificação confirmada pela comunidade)',
    top: top.results.map((r) => ({ name: r.taxon.name, common: r.taxon.preferred_common_name ?? null, count: r.count, url: `https://www.inaturalist.org/taxa/${r.taxon.id}`, photo: r.taxon.default_photo?.square_url ?? null, photo_credit: r.taxon.default_photo?.attribution ?? null, photo_license: r.taxon.default_photo?.license_code ?? null })),
    license: 'dados CC0/CC BY-NC por observador; fotos conforme crédito', iconic_ignored: iconic ? undefined : undefined,
  }
}
function dsDate(s) { const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null }
const MESES = { janeiro: '01', fevereiro: '02', 'março': '03', marco: '03', abril: '04', maio: '05', junho: '06', julho: '07', agosto: '08', setembro: '09', outubro: '10', novembro: '11', dezembro: '12' }
function ptDate(s) { const m = norm(s).match(/(\d{1,2}) de ([a-z]+) de (\d{4})/); return m && MESES[m[2]] ? `${m[3]}-${MESES[m[2]]}-${m[1].padStart(2, '0')}` : null }
async function dsNews(site, max) {
  const html = await readCouncil(site)
  const blocks = html.split('<article class="ds-noticia">').slice(1, max + 1)
  const items = []; let missing = 0
  for (const b of blocks) {
    const h = b.match(/ds-noticia__cabecalho"[^>]*href="([^"]+)"[\s\S]*?ds-noticia__titulo">([\s\S]*?)<\/h3>/)
    const url = h && sectionLink(h[1], site)
    if (!url) { missing++; continue }
    let date = localPublicationDay(ptDate(strip(b.match(/ds-noticia__quando">([\s\S]*?)<\/span>/)?.[1] ?? '')))
    let title = strip(h[2])
    const full = b.match(/ds-noticia__imagem"[^>]*title="([^"]+)"/)?.[1]
    if (full && title.endsWith('...')) title = strip(full)
    if (!date) {
      try { date = publishedOnPage(await readCouncil(url)) } catch {}
      await sleep(400)
    }
    if (!date || !title) { missing++; continue }
    items.push({ title, date, url })
  }
  if (!items.length) throw new Error('portal: no confirmed news cards')
  return { items, missing }
}
const MESES_ABBR = { jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06', jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12' }
function abbrDate(s) { const m = norm(s).match(/(\d{1,2})\s+([a-z]{3})\s+(\d{4})/); return m && MESES_ABBR[m[2]] ? `${m[3]}-${MESES_ABBR[m[2]]}-${m[1].padStart(2, '0')}` : null }
// The listing and selectors are per municipality; detail requests are limited to matched cards at the same site.
async function listNews(k, max = 8) {
  const html = await readCouncil(k.page)
  const blocks = html.split(k.split).slice(1, max + 1)
  const items = []; let missing = 0
  for (const b of blocks) {
    const lm = b.match(new RegExp(k.link)); const tm = b.match(new RegExp(k.title))
    if (!lm || !tm) { missing++; continue }
    const title = strip(tm[1])
    const url = sectionLink((k.link_prefix || '') + lm[1], k.page, k.link_prefix)
    if (title.length < 10 || !url) { missing++; continue }
    let date = null
    if (k.date) { const dm = b.match(new RegExp(k.date)); if (dm) date = localPublicationDay(ptDate(dm[1]) || dsDate(dm[1]) || abbrDate(dm[1])) }
    if (!date && k.date_in === 'detail') {
      try { date = publishedOnPage(await readCouncil(url)) } catch {}
      await sleep(400)
    }
    if (!date) { missing++; continue }
    items.push({ title, date, url })
  }
  if (!items.length) throw new Error('listing: no confirmed news cards')
  return { items, missing }
}
async function camara(c, ctx, previous) {
  const k = c.camara
  const out = { name: k.name, site: k.site, items: [], method: k.kind }
  let missing = 0
  if (k.kind === 'sapl') {
    const [j, tj] = await Promise.all([
      readCouncil(`${k.api}/api/materia/materialegislativa/?o=-data_apresentacao&page_size=40`, 'json'),
      readCouncil(`${k.api}/api/materia/tipomaterialegislativa/?page_size=100`, 'json').catch(() => null),
    ])
    if (!Array.isArray(j?.results)) throw new Error('SAPL: invalid list of bills')
    const tipos = new Map((Array.isArray(tj?.results) ? tj.results : []).map((t) => [t.id, t.descricao]))
    const oldTypes = new Map((previous?.items ?? []).map((item) => [item.url, item.type]))
    for (const matter of j.results) {
      const title = String(matter?.__str__ ?? '').trim(), text = strip(matter?.ementa)
      const url = sectionLink(matter?.link_detail_backend, k.api)
      const date = localPublicationDay(matter?.data_apresentacao)
      if (!title || !text || !url || !date) { missing++; continue }
      out.items.push({ title, text: text.slice(0, 320), type: tipos.get(matter.tipo) ?? oldTypes.get(url) ?? null, date, url })
      if (out.items.length >= 15) break
    }
    if (!Array.isArray(tj?.results)) missing++
    out.what = 'matérias legislativas mais recentes (SAPL, API aberta da Câmara)'
  } else if (k.kind === 'wp' || k.kind === 'rss') {
    const feed = readHeadlineFeed(await readCouncil(k.feed), { endpoint: k.feed })
    out.items = feed.items.map((row) => ({ title: row.title, ...(k.kind === 'rss' && row.snippet ? { text: row.snippet.slice(0, 240) } : {}), date: localPublicationDay(row.published_at), url: row.link })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15)
    missing = feed.rejected
    out.what = 'notícias do site da Câmara (feed RSS/Atom)'
  } else if (k.kind === 'ds' || k.kind === 'list') {
    const listing = k.kind === 'ds' ? await dsNews(k.site, 8) : await listNews(k, 8)
    out.items = listing.items; missing = listing.missing
    out.what = 'notícias do site da Câmara (listagem pública e publicação confirmada)'
  } else if (k.kind === 'link') { out.what = 'sem coleta automática: o site da Câmara não oferece feed nem API aberta'; return out }
  else throw new Error('camara: unknown collector')
  if (!out.items.length) throw new Error('camara: no confirmed items')
  const merged = mergePartialCouncil(out.items, missing ? previous?.items : [])
  return { ...out, items: merged.items, ...(missing ? { partial: true, retained_count: merged.kept, unconfirmed_count: missing } : {}) }
}
async function culture(c, ctx) {
  if (ctx.placesUnavailable) throw new Error('places API did not confirm the cultural places dataset')
  const rows = ctx.places.filter((p) => (p.city === c.name || (c.alias && p.city === c.alias)) && !isExcluded(p.name, p.url ?? p.sources?.[0]?.url) && !/sem nome/i.test(p.name || '') && String(p.name || '').trim())
  const kinds = {}
  for (const p of rows) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1
  const list = rows.filter((p) => p.kind !== 'ponto_turistico' || true).map((p) => ({ name: p.name, kind: p.kind, subtype: p.tags?.subtype ?? null, url: p.url ?? p.sources?.[0]?.url ?? null, source: p.sources?.[0]?.system ?? null, license: p.sources?.[0]?.license ?? null, verified: !!p.verified, lat: p.lat, lon: p.lon, updated: iso(p.updated_at) }))
  return { counts: kinds, total: rows.length, items: list, api: `${WORKER}/api/places`, note: 'Agregador: dados do Mapa da Cultura (MinC), da Floresta Ativista, do Fora do Eixo e da Mídia Ninja, além do OpenStreetMap, com fonte e data em cada item.' }
}
async function munic(c) {
  const items = []
  for (const [table, label, category, dimension] of MUNIC_TABLES) {
    try {
      const rows = await get(`https://apisidra.ibge.gov.br/values/t/${table}/n6/${c.ibge}/v/603/p/2021/c${category}/all/c12446/47692?formato=json`)
      items.push(parseMunicTable(rows, { table, label, classes: [{ nome: dimension }], municipality: c.ibge }))
    } catch (e) { items.push({ table, label, error: String(e.message).slice(0, 140) }) }
    await sleep(300)
  }
  return { survey: 'IBGE, Pesquisa de Informações Básicas Municipais (MUNIC) 2021, bloco Cultura', items }
}
async function pnab(c) {
  const links = JSON.parse(readFileSync('scripts/sources/pnab.json', 'utf8')).cities[c.pnab_key ?? c.name] ?? []
  const snc = c.ibge ? { name: 'Sistema Nacional de Cultura, adesão do município', url: `https://snc.cultura.gov.br/adesao/detalhar/${c.ibge}` } : null
  return { links, snc, note: 'Links oficiais e de imprensa levantados por cidade. O "status" diz o que cada link é. Valores e prazos devem ser lidos na fonte.', checked: JSON.parse(readFileSync('scripts/sources/pnab.json', 'utf8')).note ? '2026-12-05' : null }
}
let overpassDown = false
// Overpass is a shared public server and often at capacity: ask one query at a time, back off on 429/502/504, give up after the retries
// (the page then keeps the previous data, marked, or says there is no data). The municipality is addressed by its OSM relation id (Wikidata P402).
async function overpass(c, ctx) {
  if (overpassDown) throw new Error('overpass: unavailable (skipped after earlier failure in this run)')
  if (!c.osm_rel) throw new Error('overpass: no OSM relation id for this city')
  const area = `area(${3600000000 + c.osm_rel})->.a;`
  const run = async (body) => {
    const data = `[out:json][timeout:90];${area}${body}`
    const hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
    for (let i = 0; i < 5; i++) {
      const host = hosts[i % hosts.length]
      try {
        const r = await fetch(host, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(data), signal: AbortSignal.timeout(100000) })
        if (r.ok) { const j = await r.json(); if (!/runtime error/.test(j.remark ?? '')) return j }
      } catch {}
      await sleep(4000 * 2 ** i)
    }
    overpassDown = true
    throw new Error('overpass: unavailable (all attempts failed)')
  }
  // One query (one wait in the public queue): protected areas, named rivers and springs as elements, then three counts (waterways, water bodies, springs).
  const j = await run('(nwr(area.a)["boundary"="protected_area"];nwr(area.a)["leisure"="nature_reserve"];)->.p;way(area.a)["waterway"~"^(river|stream)$"]->.w;nwr(area.a)["natural"="water"]["water"~"^(reservoir|lake|pond)$"]->.l;way(area.a)["waterway"="river"]["name"]->.rv;nwr(area.a)["natural"="spring"]->.sp;.p out tags center 80;.rv out tags 80;.sp out tags center 60;.w out count;.l out count;.sp out count;')
  const counts = j.elements.filter((e) => e.type === 'count').map((e) => +(e.tags?.total ?? 0))
  const els = j.elements.filter((e) => e.type !== 'count')
  const seen = new Set()
  const uniq = (list, f) => list.filter((e) => e.tags?.name && !seen.has(f + e.tags.name) && seen.add(f + e.tags.name))
  const areas = uniq(els.filter((e) => e.tags.boundary === 'protected_area' || e.tags.leisure === 'nature_reserve'), 'a').map((e) => ({ name: e.tags.name, class: e.tags.protect_class ?? null, designation: e.tags.designation ?? e.tags.protection_title ?? null, url: `https://www.openstreetmap.org/${e.type}/${e.id}` }))
  const rivers = uniq(els.filter((e) => e.tags.waterway === 'river'), 'r').map((e) => ({ name: e.tags.name, url: `https://www.openstreetmap.org/${e.type}/${e.id}` }))
  const springs = uniq(els.filter((e) => e.tags.natural === 'spring'), 's').map((e) => ({ name: e.tags.name, url: `https://www.openstreetmap.org/${e.type}/${e.id}`, lat: e.lat ?? e.center?.lat ?? null, lon: e.lon ?? e.center?.lon ?? null }))
  const placesSprings = ctx.places.filter((p) => p.kind === 'nascente' && (p.city === c.name || (c.alias && p.city === c.alias))).map((p) => ({ name: p.name, url: p.url ?? p.sources?.[0]?.url ?? null, source: p.sources?.[0]?.system ?? 'banco de lugares do Vulcan', lat: p.lat, lon: p.lon }))
  return { areas, rivers, springs, places_springs: placesSprings, waterways: counts[0] ?? 0, water_bodies: counts[1] ?? 0, springs_total: counts[2] ?? 0, license: 'ODbL, © colaboradores do OpenStreetMap', url: `https://www.openstreetmap.org/relation/${c.osm_rel}`, note: 'Contagem de elementos mapeados no OSM, não é medição oficial. Nascentes mapeadas são aproximadas.' }
}
// Full CNUC list (MMA open data, newest CSV on the dataset page). The CSV is windows-1252, ';'-separated, with quoted fields.
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else q = false } else f += ch }
    else if (ch === '"') q = true
    else if (ch === ';') { row.push(f); f = '' }
    else if (ch === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = '' }
    else f += ch
  }
  if (f || row.length) { row.push(f); rows.push(row) }
  return rows
}
async function loadCnuc() {
  const page = await get('https://dados.mma.gov.br/dataset/unidadesdeconservacao', { as: 'text' })
  const urls = [...new Set([...page.matchAll(/https:\/\/dados\.mma\.gov\.br\/dataset\/[^"'\s]*download\/(cnuc_(\d{4})_(\d{2})[^"'\s]*\.csv)/g)].map((m) => ({ url: m[0], file: m[1], key: m[2] + m[3] })))]
  if (!urls.length) throw new Error('cnuc: no CSV link on the dataset page')
  urls.sort((x, y) => y.key.localeCompare(x.key))
  const buf = await get(urls[0].url, { as: 'buf', timeout: 90000 })
  const rows = parseCsv(new TextDecoder('windows-1252').decode(buf))
  const h = rows[0], ix = (name) => h.findIndex((x) => x.trim() === name)
  const col = { name: ix('Nome da UC'), sphere: ix('Esfera Administrativa'), cat: ix('Categoria de Manejo'), uf: ix('UF'), year: ix('Ano de Criação'), act: ix('Ato Legal de Criação'), mun: ix('Municípios Abrangidos'), area: ix('Área Ato Legal de Criação') }
  if (Object.values(col).some((v) => v < 0)) throw new Error('cnuc: unexpected CSV columns')
  const items = rows.slice(1).filter((r) => r[col.name]).map((r) => ({ name: r[col.name].trim(), sphere: r[col.sphere], category: r[col.cat], uf: r[col.uf], year: +r[col.year] || null, act: r[col.act], municipalities: r[col.mun] }))
  return { items, file: urls[0].file, url: urls[0].url }
}
async function cnuc(c, ctx) {
  if (!ctx.cnuc) ctx.cnuc = await loadCnuc()
  const key = `${norm(c.name)} (${c.uf.toLowerCase()})`
  const items = ctx.cnuc.items.filter((u) => u.municipalities.split(' - ').map((x) => norm(x.trim())).includes(key))
  const extra = (JSON.parse(readFileSync('scripts/sources/ucs-extra.json', 'utf8')).cities[c.slug] ?? [])
  return {
    items: items.map((u) => ({ name: u.name, sphere: u.sphere, category: u.category, year: u.year, act: u.act, covers: u.municipalities.replace(/ - /g, ', ') })),
    extra, source: `MMA, Cadastro Nacional de Unidades de Conservação (CNUC), arquivo ${ctx.cnuc.file} (CC BY)`, source_url: ctx.cnuc.url, list_url: 'https://dados.mma.gov.br/dataset/unidadesdeconservacao', total_in_cnuc: ctx.cnuc.items.length,
  }
}
// Sections of the full pt.wikipedia article. Each excerpt is the section's opening text, cut at a sentence end, with a link to the section.
async function wikisections(c) {
  const j = await get(`https://pt.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(c.wiki)}&format=json&formatversion=2`)
  const page = j.query?.pages?.[0]
  if (!page?.extract) throw new Error('wikipedia sections: empty article')
  const skip = /^(refer[êe]ncias|liga[çc][õo]es externas|ver tamb[ée]m|notas|bibliografia|ligações|galeria|ícones)/i
  const parts = page.extract.split(/^(={2,3}) (.+?) ={2,3}\s*$/m)
  const items = []
  for (let i = 1; i < parts.length; i += 3) {
    const level = parts[i].length, title = parts[i + 1].trim(), body = (parts[i + 2] ?? '').replace(/\n{2,}/g, '\n').trim()
    if (skip.test(title) || body.length < 80) continue
    let text = body.replace(/\s+/g, ' ')
    if (text.length > 700) { const cut = text.slice(0, 700); const k = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\u00a0')); text = k > 250 ? cut.slice(0, k + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…' }
    items.push({ title, level, text, url: `${page.fullurl}#${encodeURIComponent(title.replace(/ /g, '_'))}` })
  }
  if (!items.length) throw new Error('wikipedia sections: none usable')
  // One freely licensed image per section when the section embeds one (Commons file, with author and licence from Commons).
  try {
    const sec = await get(`https://pt.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page.title)}&prop=sections&format=json&formatversion=2`)
    const idx = new Map((sec.parse?.sections ?? []).map((x) => [x.line.replace(/<[^>]+>/g, '').trim(), x.index]))
    for (const it of items.slice(0, 12)) {
      const i = idx.get(it.title); if (!i) continue
      const pr = await get(`https://pt.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page.title)}&section=${i}&prop=images&format=json&formatversion=2`).catch(() => null)
      const files = (pr?.parse?.images ?? []).filter((f) => /\.(jpe?g|png|webp)$/i.test(f) && !/^(Flag|Bandeira|Brasão|Brasao|Coat|Commons|Wiki|Question|Ambox|Symbol|Padlock|Icon|Ícone)/i.test(f)).slice(0, 3)
      if (!files.length) continue
      const ij = await get(`https://commons.wikimedia.org/w/api.php?action=query&titles=${files.map((f) => encodeURIComponent('File:' + f)).join('|')}&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=640&format=json&formatversion=2`).catch(() => null)
      for (const pg of ij?.query?.pages ?? []) {
        const ii = pg.imageinfo?.[0], m = ii?.extmetadata
        const lic = strip(m?.LicenseShortName?.value ?? ''), au = strip(m?.Artist?.value ?? '')
        if (!ii || !/^image\/(jpeg|png|webp)/.test(ii.mime) || !au || !/^(CC BY|CC0|Public domain|PD)/i.test(lic)) continue
        it.photo = { url: ii.thumburl || ii.url, page: ii.descriptionurl, title: pg.title.replace(/^File:/, ''), author: au, license: lic, license_url: m?.LicenseUrl?.value ?? null }
        break
      }
    }
  } catch (e) { console.error(`wikisections photos ${c.slug}: ${e.message}`) }
  return { items: items.slice(0, 12), article: page.title, url: page.fullurl, license: 'CC BY-SA 4.0', license_url: 'https://creativecommons.org/licenses/by-sa/4.0/', note: 'Trechos do artigo da Wikipédia, cortados no fim de uma frase. Autoria: colaboradores da Wikipédia (histórico no link).' }
}
// Where to look for places to visit and stay. Only links out: nothing is copied from commercial sites (no reviews, photos or descriptions).
// Wikivoyage (CC BY-SA) is checked live; the search pages of Booking.com, Airbnb and Tripadvisor are plain deep links built from the city name.
async function visit(c) {
  const place = `${c.name}, ${c.uf === 'MG' ? 'Minas Gerais' : 'São Paulo'}, Brasil`
  const q = encodeURIComponent(place)
  const items = []
  try {
    const j = await get(`https://pt.wikivoyage.org/w/api.php?action=query&titles=${encodeURIComponent(c.name)}&redirects=1&prop=info&inprop=url&format=json&formatversion=2`)
    const pg = j.query?.pages?.[0]
    if (pg && !pg.missing) items.push({ kind: 'guia', label: 'Wikivoyage: guia de viagem', url: pg.fullurl, note: 'Texto colaborativo, CC BY-SA 4.0.', source: 'Wikivoyage', license: 'CC BY-SA 4.0' })
  } catch (e) { console.error(`wikivoyage ${c.slug}: ${e.message}`) }
  items.push(
    { kind: 'mapa', label: 'Mapa e lugares no OpenStreetMap', url: `https://www.openstreetmap.org/search?query=${q}`, note: 'Mapa colaborativo, ODbL.', source: 'OpenStreetMap', license: 'ODbL' },
    { kind: 'hospedagem', label: 'Hospedagem no Booking.com', url: `https://www.booking.com/searchresults.pt-br.html?ss=${q}`, note: 'Link para a busca do site. Preços e avaliações são do site.', source: 'Booking.com' },
    { kind: 'hospedagem', label: 'Hospedagem no Airbnb', url: `https://www.airbnb.com.br/s/${encodeURIComponent(c.name)}--${c.uf}--Brasil/homes`, note: 'Link para a busca do site. Preços e avaliações são do site.', source: 'Airbnb' },
    { kind: 'atrações', label: 'Atrações e roteiros no Tripadvisor', url: `https://www.tripadvisor.com.br/Search?q=${encodeURIComponent(c.name + ' ' + c.uf)}`, note: 'Link para a busca do site. Avaliações são do site.', source: 'Tripadvisor' },
  )
  return { items, note: 'Atalhos por cidade. Não copiamos conteúdo de sites comerciais; cada cartão leva à fonte original.' }
}
// Facts, geosites and two figures taken from an open-access paper (CC BY 4.0). Each item carries the journal page it comes from.
function geopark(c) {
  const j = JSON.parse(readFileSync('scripts/sources/geopark.json', 'utf8')), x = j.cities[c.slug]
  if (!x) return null // the paper does not mention this city
  return { ...x, paper: j.paper }
}
// Tourist spots with a current status (open or closed), a sourced history and ideas. Only what has a named source and date goes in
// scripts/sources/spots.json; the ideas are marked as suggestions, not facts.
function spots(c) {
  const j = JSON.parse(readFileSync('scripts/sources/spots.json', 'utf8')), x = j.cities[c.slug]
  if (!x) return null
  return { items: x, note: j.note }
}
function heritage(c) {
  const items = JSON.parse(readFileSync('scripts/sources/heritage.json', 'utf8')).cities[c.slug] ?? []
  return { items, note: 'Bens e lugares levantados em páginas primárias (prefeitura, dossiês técnicos). Cada item mostra fonte e data.' }
}
// Places to see and stay from OpenStreetMap (ODbL): name, category and a link to the map object. Nothing else is copied.
const OSMCAT = { attraction: 'atração', viewpoint: 'mirante', museum: 'museu', gallery: 'galeria', zoo: 'zoo', theme_park: 'parque temático', artwork: 'arte pública', hotel: 'hotel', guest_house: 'pousada', hostel: 'hostel', motel: 'motel', chalet: 'chalé', apartment: 'apartamento', camp_site: 'camping', waterfall: 'cachoeira', peak: 'pico', monument: 'monumento', memorial: 'memorial', church: 'igreja', ruins: 'ruínas', building: 'edifício histórico', spring: 'fonte', cave_entrance: 'gruta' }
const OSMSTAY = new Set(['hotel', 'guest_house', 'hostel', 'motel', 'chalet', 'apartment', 'camp_site'])
async function osmplaces(c) {
  if (!c.osm_rel) throw new Error('osmplaces: no OSM relation id')
  const q = `[out:json][timeout:90];area(${3600000000 + c.osm_rel})->.a;(nwr(area.a)["tourism"~"^(attraction|viewpoint|museum|gallery|zoo|theme_park|hotel|guest_house|hostel|motel|chalet|apartment|camp_site)$"]["name"];nwr(area.a)["natural"~"^(waterfall|peak|cave_entrance)$"]["name"];nwr(area.a)["historic"~"^(monument|memorial|ruins|building)$"]["name"];);out center tags 400;`
  const hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
  let j = null
  for (let i = 0; i < 4 && !j; i++) {
    try { const r = await fetch(hosts[i % 3], { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(60000) }); if (r.ok) { const x = await r.json(); if (!/runtime error/.test(x.remark ?? '')) j = x } } catch {}
    if (!j) await sleep(3000 * 2 ** i)
  }
  if (!j) throw new Error('osmplaces: overpass unavailable')
  const seen = new Set(), see = [], stay = []
  for (const e of j.elements) {
    const t = e.tags, key = t.natural === 'waterfall' || t.waterway === 'waterfall' ? 'waterfall' : (t.tourism ?? t.natural ?? t.historic), name = t.name
    if (!name || seen.has(name + key) || isExcluded(name, `https://www.openstreetmap.org/${e.type}/${e.id}`)) continue
    seen.add(name + key)
    const item = { name, category: OSMCAT[key] ?? key, url: `https://www.openstreetmap.org/${e.type}/${e.id}`, lat: e.lat ?? e.center?.lat ?? null, lon: e.lon ?? e.center?.lon ?? null }
    ;(OSMSTAY.has(key) ? stay : see).push(item)
  }
  const by = (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'pt')
  see.sort(by); stay.sort(by)
  return { see, stay, source: 'OpenStreetMap', license: 'ODbL', license_url: 'https://opendatacommons.org/licenses/odbl/1-0/', note: 'Dados colaborativos do OpenStreetMap: nome, categoria e link para o objeto no mapa. Podem estar incompletos.' }
}
// Waterfalls (cachoeiras) of the city: named OSM objects tagged waterway=waterfall or natural=waterfall (ODbL), plus
// approved Maps places already on the site whose name says so. Each item keeps its source link. Nothing is invented.
const FALLRE = /cachoeira|cascata|queda|salto |véu da noiva/i
async function falls(c, ctx) {
  if (!c.osm_rel) throw new Error('falls: no OSM relation id')
  const q = `[out:json][timeout:60];area(${3600000000 + c.osm_rel})->.a;(nwr(area.a)["waterway"="waterfall"]["name"];nwr(area.a)["natural"="waterfall"]["name"];);out center tags 200;`
  const hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']
  let j = null
  for (let i = 0; i < 6 && !j; i++) {
    try { const r = await fetch(hosts[i % hosts.length], { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(60000) }); if (r.ok) { const x = await r.json(); if (Array.isArray(x.elements) && !/runtime error/.test(x.remark ?? '')) j = x } } catch {}
    if (!j) await sleep(3000 * 2 ** i)
  }
  if (!j) throw new Error('falls: overpass unavailable')
  const seen = new Set(), items = []
  for (const e of j.elements) {
    const name = e.tags?.name, url = `https://www.openstreetmap.org/${e.type}/${e.id}`
    if (!name || seen.has(name.toLowerCase()) || isExcluded(name, url)) continue
    seen.add(name.toLowerCase())
    items.push({ name, url, source: 'OpenStreetMap', lat: e.lat ?? e.center?.lat ?? null, lon: e.lon ?? e.center?.lon ?? null })
  }
  for (const p of ctx.places ?? []) {
    if (!(p.city === c.name || (c.alias && p.city === c.alias)) || !FALLRE.test(p.name ?? '') || seen.has(p.name.toLowerCase())) continue
    const url = p.url ?? p.sources?.[0]?.url
    if (!url || isExcluded(p.name, url)) continue
    seen.add(p.name.toLowerCase())
    items.push({ name: p.name, url, source: p.sources?.[0]?.system ?? 'Mapa do Vulcan', lat: p.lat ?? null, lon: p.lon ?? null })
  }
  for (const m of mapsForCity(c, items).falls) items.push(m)
  items.sort((a, b) => a.name.localeCompare(b.name, 'pt'))
  return { items, source: 'OpenStreetMap (ODbL), Google Maps e lugares aprovados no mapa do Vulcan', license_url: 'https://opendatacommons.org/licenses/odbl/1-0/', note: 'Só cachoeiras com nome e fonte. Pode estar incompleto: quem conhece uma cachoeira que falta pode sugeri-la no mapa.' }
}
// Google Maps places (tourist spots and cultural spaces) for the city, minus what OSM already lists in osmplaces/falls.
function gmapsplaces(c) {
  const prev = existsSync(`${OUT}/${c.slug}.json`) ? JSON.parse(readFileSync(`${OUT}/${c.slug}.json`, 'utf8')) : { blocks: {} }
  const osm = [...(prev.blocks?.osmplaces?.see ?? []), ...(prev.blocks?.osmplaces?.stay ?? []), ...(prev.blocks?.falls?.items ?? []).filter((i) => i.source !== 'Google Maps')]
  writeChecked()
  const items = mapsForCity(c, osm).places
  if (!items.length) return null
  return { items, source: 'Google Maps', note: 'Nome, categoria, coordenada e link do Google Maps, com a data da coleta. Achados já listados no OpenStreetMap não se repetem.' }
}
async function ibge(c, ctx, previous) {
  const [census, estimate] = await Promise.allSettled([
    get(`https://apisidra.ibge.gov.br/values/t/4714/n6/${c.ibge}/v/93,6318,614/p/2022`).then((rows) => parseSidraIndicators(rows, { municipality: c.ibge, census: true })),
    get(`https://apisidra.ibge.gov.br/values/t/6579/n6/${c.ibge}/v/9324/p/last`).then((rows) => parseSidraIndicators(rows, { municipality: c.ibge })),
  ])
  for (const [label, result] of [['Censo 4714', census], ['Estimativa 6579', estimate]]) if (result.status === 'rejected') console.error(`${c.slug}/${label}: ${result.reason?.message ?? 'sem resposta válida'}`)
  return { ...retainIndicators({ panes: { ...census.value, ...estimate.value }, prior: previous, at: now }),
    url: 'https://sidra.ibge.gov.br/tabela/4714', estimate_url: 'https://sidra.ibge.gov.br/tabela/6579', source: 'IBGE, Censo Demográfico 2022 (SIDRA, tabela 4714) e estimativa de população (tabela 6579)' }
}
async function news(c, ctx, previous) {
  const ents = ctx.entities.filter((e) => e.type === 'noticia' && (e.city === c.name || e.city === c.alias))
  const fromPipe = ctx.news.filter((n) => n.city === c.name || n.city === c.alias)
  const items = [...fromPipe.map((n) => ({ title: n.title, url: n.url ?? n.link, source: n.source?.name ?? n.source, date: (n.published_at ?? n.date ?? '').slice(0, 10) || null })), ...ents.map((e) => ({ title: e.name, url: e.url, source: e.source.name, date: (e.published_at ?? e.source.collected_at ?? '').slice(0, 10), collected: !e.published_at }))]
  let partial = false
  if (c.prefeitura?.kind === 'ds') {
    try {
      const got = await dsNews(c.prefeitura.site, 8)
      items.push(...got.items.map((item) => ({ ...item, source: c.prefeitura.name })))
      partial = got.missing > 0
    } catch (e) { partial = true; console.error(`prefeitura ${c.slug}: ${e.message}`) }
  }
  const oldPortal = partial ? (previous?.items ?? []).filter((item) => item.source === c.prefeitura?.name) : []
  const merged = mergePartialCouncil(items, oldPortal)
  if (partial && !merged.items.length) throw new Error('prefeitura: no confirmed items or retained copy')
  return { items: merged.items.slice(0, 40), ...(partial ? { partial: true, retained_count: merged.kept } : {}) }
}

// ---------- run ----------
const ctx = { places: [], placesUnavailable: false, entities: [], news: [], cnuc: null }
try {
  if (!onlyBlocks.length || onlyBlocks.some((block) => ['culture', 'falls'].includes(block))) {
    const places = (await get(`${WORKER}/api/places`)).places
    if (!Array.isArray(places)) throw new Error('places API response did not contain a list')
    ctx.places = places
  }
} catch (e) {
  ctx.placesUnavailable = true
  console.error('places API:', e.message)
  if (existsSync(OUT + '/_places.json')) ctx.places = JSON.parse(readFileSync(OUT + '/_places.json', 'utf8'))
}
// A cached places list may help other composite blocks but is not a fresh source.
if (!ctx.placesUnavailable && ctx.places.length) writeFileSync(OUT + '/_places.json', JSON.stringify(ctx.places))
if (existsSync('public/data/entities.json')) ctx.entities = JSON.parse(readFileSync('public/data/entities.json', 'utf8')).entities
for (const f of ['public/data/news.json', 'public/data/noticias.json']) if (existsSync(f)) { const j = JSON.parse(readFileSync(f, 'utf8')); ctx.news = j.items ?? j.entities ?? (Array.isArray(j) ? j : []); break }

const BLOCKS = [['wikipedia', wikipedia], ['wikidata', wikidata], ['photos', photos], ['inat', inat], ['camara', camara], ['culture', culture], ['munic', munic], ['pnab', pnab], ['osm', overpass], ['wikisections', wikisections], ['ibge', ibge], ['heritage', heritage], ['spots', spots], ['geopark', geopark], ['osmplaces', osmplaces], ['falls', falls], ['gmapsplaces', gmapsplaces], ['visit', visit], ['cnuc', cnuc], ['news', news]]
const references = new Set(['pnab', 'heritage', 'spots', 'geopark'])
const composite = new Set(['news', 'falls', 'gmapsplaces', 'visit'])
const index = { generated_at: now, cities: [] }
let failed = 0
for (const c of CITIES) {
  if (only.length && !only.includes(c.slug)) continue
  const file = `${OUT}/${c.slug}.json`
  const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { blocks: {} }
  const doc = { slug: c.slug, name: c.name, uf: c.uf, ibge: c.ibge, lat: c.lat, lon: c.lon, generated_at: now, blocks: {}, status: [] }
  for (const [id, fn] of BLOCKS) {
    const previous = prev.blocks?.[id]
    const mode = references.has(id) || (id === 'camara' && c.camara?.kind === 'link') ? 'reference' : composite.has(id) ? 'composite' : 'remote'
    const context = { id, mode, previous, at: now }
    const checked = !onlyBlocks.length || onlyBlocks.includes(id)
    let outcome
    if (!checked) outcome = municipalBlock({ ...context, checked: false })
    else {
      try {
        let data = await fn(c, ctx, previous)
        const partial = (id === 'munic' && data?.items?.some((row) => row.error)) || (id === 'falls' && ctx.placesUnavailable) || (['ibge', 'camara', 'news'].includes(id) && data?.partial)
        if (id === 'munic' && data?.items?.length && data.items.every((row) => row.error)) throw new Error('IBGE MUNIC: no table could be confirmed')
        if (id === 'munic' && data?.items) data = reconcileMunicipalTables(data, previous, now)
        const retained = ['ibge', 'camara', 'news'].includes(id) ? data?.retained_count ?? 0 : id === 'munic' ? data?.items?.filter((row) => row.stale).length ?? 0 : 0
        outcome = municipalBlock({ ...context, data, partial, retained })
      } catch (error) {
        failed++; console.error(`FAIL ${c.slug}/${id}: ${error.message}`)
        outcome = municipalBlock({ ...context, error })
      }
    }
    if (outcome.block) doc.blocks[id] = outcome.block
    doc.status.push(outcome.status)
    if (!checked) continue
    await sleep(250)
  }
  applyEditor(doc)
  writeJsonAtomic(file, doc)
  const b = doc.blocks
  const counts = { news: b.news?.items?.length ?? 0, camara: b.camara?.items?.length ?? 0, photos: b.photos?.items?.length ?? 0, species: b.inat?.species_total ?? 0, culture: b.culture?.total ?? 0, pnab_links: b.pnab?.links?.length ?? 0, ucs: b.cnuc?.items?.length ?? 0, osm_areas: b.osm?.areas?.length ?? 0 }
  index.cities.push({ slug: c.slug, name: c.name, uf: c.uf, counts, failed: doc.status.filter((s) => !s.ok).map((s) => s.id) })
  console.log(c.slug, JSON.stringify(counts))
}
if (!only.length) writeJsonAtomic(`${OUT}/index.json`, index)
if (failed) console.error(`${failed} block(s) failed (previous data kept where it existed)`)
