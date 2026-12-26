// Daily collector: runs every source, never fails the whole run because one source failed, writes static JSON.
import { writeFileSync, mkdirSync } from 'node:fs'
import { collectOsm } from './collect-osm.mjs'
import { collectNews } from './collect-news.mjs'
import { collectEg, writeEgData } from './collect-eg.mjs'
import { collectDam } from './collect-dam.mjs'
import { isOsmEntity, loadHeadlineSnapshot, writeHeadlineSnapshot } from './headline-publication.mjs'

mkdirSync('public/data', { recursive: true })
const previous = loadHeadlineSnapshot()
const prev = previous.entities.entities
const health = []
let osm = []
try { osm = await collectOsm(); health.push({ id: 'osm', name: 'OpenStreetMap (Overpass)', url: 'https://www.openstreetmap.org', kind: 'mapa aberto', status: 'ok', items: osm.length }) }
catch (e) { osm = prev.filter(isOsmEntity); health.push({ id: 'osm', name: 'OpenStreetMap (Overpass)', url: 'https://www.openstreetmap.org', kind: 'mapa aberto', status: 'falhou, mantendo dados anteriores', items: osm.length, note: String(e.message ?? e) }) }
const r = await collectNews()
// EG-Maps datasets: on failure the previous files stay as they are.
try {
  const eg = await collectEg()
  writeEgData(eg)
  health.push({ id: 'eg-maps', name: 'EG-Maps (Mapa Cultura, Floresta Ativista, ANM)', url: 'https://guardioesdaterra.github.io/EG-Maps/vulcan-observatory/', kind: 'dados da organização', status: 'ok', items: eg.agents.length + eg.claims.features.length })
} catch (e) { health.push({ id: 'eg-maps', name: 'EG-Maps (Mapa Cultura, Floresta Ativista, ANM)', url: 'https://guardioesdaterra.github.io/EG-Maps/vulcan-observatory/', kind: 'dados da organização', status: 'falhou, mantendo dados anteriores', items: 0, note: String(e.message ?? e) }) }
// ANM dam bulletin: on failure the previous file stays.
try { const d = await collectDam(); writeFileSync('public/data/dam-board.json', JSON.stringify(d)); health.push({ id: 'anm-barragens', name: 'ANM, boletim mensal de barragens', url: d.source.url, kind: 'dado oficial', status: 'ok', items: d.region_dams.length }) }
catch (e) { health.push({ id: 'anm-barragens', name: 'ANM, boletim mensal de barragens', url: 'https://www.gov.br/anm/pt-br/assuntos/barragens/boletim-de-barragens-de-mineracao', kind: 'dado oficial', status: 'falhou', items: 0 }) }
const snapshot = writeHeadlineSnapshot(previous, r, { daily: { osm, health, generatedAt: new Date().toISOString() } })
console.log('entities', snapshot['entities.json'].entities.length, 'sources', snapshot['health.json'].sources.map((h) => `${h.id}:${h.status}`).join(' '))
