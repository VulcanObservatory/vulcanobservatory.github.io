// Daily and on-demand headlines use the same snapshot and freshness rules.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { reconcileHeadlines } from './collection-status.mjs'
import sources from './news-sources.json' with { type: 'json' }

const managedNewsIds = new Set([
  ...sources.feeds.map(({ id }) => id), ...(sources.plone ?? []).map(({ id }) => id),
  'news-search', 'jornal-da-regiao', 'jornal-cidade-rc',
])
const compareEntity = (a, b) => ['city', 'type', 'name'].reduce((cmp, field) => cmp || String(a[field] ?? '').localeCompare(String(b[field] ?? '')), 0)
export const isOsmEntity = (row) => row.type !== 'noticia' && String(row.id ?? '').startsWith('osm-')

function readSnapshot(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error; return fallback }
}

export function loadHeadlineSnapshot(dir = 'public/data') {
  return {
    entities: readSnapshot(join(dir, 'entities.json'), { entities: [] }),
    health: readSnapshot(join(dir, 'health.json'), { sources: [] }),
  }
}

export function buildHeadlineSnapshot(previous, current, daily) {
  const { news, metadata, health: newsHealth, fresh } = reconcileHeadlines(previous.entities, current)
  const otherEntities = previous.entities.entities.filter(({ type }) => type !== 'noticia')
  const places = daily ? [...otherEntities.filter((row) => !isOsmEntity(row)), ...daily.osm].sort(compareEntity) : otherEntities
  if ((!daily && !news.length) || (!places.length && !news.length)) {
    throw new Error('No usable collection or previous snapshot; leaving headline files untouched.')
  }
  const dailyIds = new Set((daily?.health ?? []).map(({ id }) => id))
  const currentNewsIds = new Set(newsHealth.map(({ id }) => id))
  const untouchedHealth = previous.health.sources.filter(({ id }) => !managedNewsIds.has(id) && !currentNewsIds.has(id) && !String(id).startsWith('off-') && !dailyIds.has(id))
  return {
    'entities.json': {
      ...previous.entities, ...(daily ? { generated_at: daily.generatedAt } : {}),
      ...(fresh ? { news_generated_at: metadata.attempted_at } : {}), news_collection: metadata,
      entities: [...places, ...news],
    },
    'health.json': {
      ...previous.health, ...(daily ? { generated_at: daily.generatedAt } : {}), news_collection: metadata,
      sources: [...(daily?.health ?? []), ...untouchedHealth, ...newsHealth],
    },
    'news-audit.json': { ...current.audit, collection: metadata },
  }
}

export function writeHeadlineSnapshot(previous, current, { dir = 'public/data', daily } = {}) {
  // Build and serialize everything before altering any files; the Git commit publishes all three together.
  const snapshot = buildHeadlineSnapshot(previous, current, daily)
  const files = Object.entries(snapshot).map(([name, value]) => [name, JSON.stringify(value)])
  mkdirSync(dir, { recursive: true })
  for (const [name, content] of files) writeFileSync(join(dir, name), content)
  const details = snapshot['news-audit.json'].collection
  console.log('headlines', details.status, 'retained', details.retained_count, 'rejected', current.audit.rejected)
  return snapshot
}
