import { createHash } from 'node:crypto'
import { decodeEntities } from './lib.mjs'

const entities = (text = '') => decodeEntities(text.replace(/&#(x[\da-f]+|\d+);/gi, (entity, digits) => {
  const n = digits[0].toLowerCase() === 'x' ? parseInt(digits.slice(1), 16) : Number(digits)
  return n <= 0x10ffff && n > 0 && (n < 0xd800 || n > 0xdfff) ? entity : '\ufffd'
}))
const text = (value) => entities(value).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const tag = (xml, name) => xml.match(new RegExp(`<${name}(?=[\\s>])[^>]*(?<!/)>([\\s\\S]*?)<\\/${name}\\s*>`, 'i'))?.[1] ?? ''
const attrs = (start) => Object.fromEntries([...start.matchAll(/(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), entities(m[2] ?? m[3])]))

export function httpUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(entities(value.trim()), base)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key) || ['fbclid', 'gclid', 'mc_cid', 'mc_eid'].includes(key.toLowerCase())) url.searchParams.delete(key)
    return url.href
  } catch { return null }
}

export function publishedDate(value) {
  value = value?.trim() ?? ''
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value)
  const isoDay = value.match(/^(\d{4}-\d{2}-\d{2})(?:[Tt\s]|$)/)?.[1]
  if (isoDay) {
    const millis = Date.parse(isoDay)
    if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0, 10) !== isoDay) return null
  }
  if (dateOnly) return { published_at: value, published_precision: 'day' }
  const withZone = /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) || /^(?:[a-z]{3},\s+)?\d{1,2}\s+[a-z]{3}\s+\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?\s+(?:[+-]\d{4}|(?:UT|GMT|UTC))(?:\s*\([^)]*\))?$/i.test(value)
  if (!withZone || !Number.isFinite(Date.parse(value))) return null
  return { published_at: new Date(value).toISOString(), published_precision: 'timestamp' }
}

/** Parse only declared feed endpoints. HTML/error pages and malformed feed shapes are not empty feeds. */
export function readHeadlineFeed(input, { endpoint, engine } = {}) {
  const xml = input.replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '').trim()
  const root = xml.replace(/^(?:<\?[\s\S]*?\?>\s*)+/, '').match(/^<(rss|feed|rdf:RDF)(?=[\s>])/i)?.[1]
  if (!root || !new RegExp(`</${root}\\s*>$`, 'i').test(xml) || (/^rss$/i.test(root) && !/<channel(?=[\s>])[\s\S]*<\/channel\s*>/i.test(xml))) throw new Error('unexpected RSS/Atom document')
  const match = /<(item|entry)(?=[\s>])[^>]*>([\s\S]*?)<\/\1\s*>/gi
  // Mask CDATA when locating structural tags so article snippets do not count as feed items.
  const shape = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, (value) => ' '.repeat(value.length))
  const found = [...shape.matchAll(match)]
  if ((shape.match(/<(?:item|entry)(?=[\s>])/gi)?.length ?? 0) !== found.length) throw new Error('incomplete RSS/Atom items')
  let rejected = 0
  const items = []
  for (const record of found) {
    const entry = xml.slice(record.index, record.index + record[0].length)
    const alternates = [...entry.matchAll(/<link(?=[\s>])[^>]*>/gi)].map((m) => attrs(m[0])).filter((a) => a.href && (!a.rel || a.rel.toLowerCase() === 'alternate'))
    let link = httpUrl(text(tag(entry, 'link')) || alternates[0]?.href, endpoint)
    const sourceTag = entry.match(/<source(?=[\s>])[^>]*>/i)?.[0] ?? ''
    const source_url = httpUrl(attrs(sourceTag).url)
    if (engine === 'bing' && link && new URL(link).hostname.endsWith('.bing.com')) {
      const redirected = new URL(link).searchParams.get('url')
      if (redirected) link = httpUrl(redirected)
    }
    const source = text(tag(entry, 'source') || tag(entry, 'News:Source'))
    let title = text(tag(entry, 'title'))
    if (engine === 'google' && source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3))
    const timestamp = publishedDate(text(tag(entry, 'pubDate') || tag(entry, 'published') || tag(entry, 'dc:date')))
    if (!link || !title || !timestamp) { rejected++; continue }
    items.push({ title, link, ...timestamp, snippet: engine === 'google' ? '' : text(tag(entry, 'description') || tag(entry, 'summary')), source: source || new URL(link).hostname.replace(/^www\./, ''), source_url, ...(engine ? { via: engine } : {}) })
  }
  if (rejected && !items.length) throw new Error(`no valid dated headlines (${rejected} rejected)`)
  return { items, rejected }
}

const inSection = (url, root) => url.origin === root.origin && url.pathname.startsWith(`${root.pathname.replace(/\/$/, '')}/`)

export function ploneHeadlines(html, page) {
  const root = new URL(page)
  const articles = [...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article\s*>/gi)].filter((m) => attrs(m[1]).class?.split(/\s+/).includes('tileItem'))
  if (!articles.length) throw new Error('Plone listing markers not found')
  const items = []; let rejected = 0
  for (const article of articles) {
    const entry = article[2]
    const links = [...entry.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)]
    const main = links.find((m) => attrs(m[1]).class?.split(/\s+/).includes('summary'))
    const link = httpUrl(attrs(main?.[1] ?? '').href, `${root.origin}${root.pathname.replace(/\/$/, '')}/`)
    const title = text(main?.[2] ?? '')
    const publishedTime = [...entry.matchAll(/<time\b([^>]*)>/gi)].map((m) => attrs(m[1])).find((a) => a.itemprop === 'datePublished' || a.class?.split(/\s+/).includes('published'))
    const explicit = publishedTime?.datetime
    const byline = entry.match(/<span\b[^>]*class=["'][^"']*\bdocumentByLine\b[^"']*["'][^>]*>([\s\S]*)/i)?.[1]
    const chronological = text(byline ?? '').match(/\bpublicad[oa](?:\s+em)?\s+(\d{2})\/(\d{2})\/(\d{4})/i)
    const date = publishedDate(explicit || (chronological && `${chronological[3]}-${chronological[2]}-${chronological[1]}`))
    if (!link || !inSection(new URL(link), root) || !date || !title) { rejected++; continue }
    const snippet = text(entry.match(/<[^>]+class=["'][^"']*\bdescription\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|p|div)>/i)?.[1] ?? '')
    items.push({ title, link, snippet, ...date })
  }
  if (!items.length) throw new Error(`Plone listing has no eligible dated headlines (${rejected} rejected)`)
  return { items, rejected }
}

export function officialDomain(value, domain) {
  const url = httpUrl(value)
  if (!url) return false
  const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  return host === domain || host.endsWith(`.${domain}`)
}

export function headlineId(title, link) {
  const normalized = title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  return 'news-' + createHash('sha256').update(normalized + '\n' + (httpUrl(link) ?? '')).digest('hex').slice(0, 24)
}
