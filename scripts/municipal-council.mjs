import { gunzipSync } from 'node:zlib'
import { fetchPublic } from './public-fetch.mjs'
import { httpUrl, publishedDate } from './headline-sources.mjs'
import { decodeEntities } from './lib.mjs'

const limit = 3 * 1024 * 1024
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3]]))
export const clean = (value) => decodeEntities(String(value ?? '').replace(/&#(x[\da-f]+|\d+);/gi, (entity, number) => {
  const n = number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number)
  return n <= 0x10ffff && n > 0 && (n < 0xd800 || n > 0xdfff) ? entity : '\ufffd'
})).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

export async function readCouncil(url, as = 'text') {
  const u = new URL(url)
  const alternate = u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`
  let bytes = await fetchPublic(u.href, { timeout: 15_000, maxBytes: limit, allowedOrigins: [u.origin, `https://${alternate}`] })
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes, { maxOutputLength: limit })
  let body
  try { body = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { body = new TextDecoder('windows-1252').decode(bytes) }
  return as === 'json' ? JSON.parse(body) : body
}

export function sectionLink(raw, page, prefix) {
  const url = httpUrl(raw, page)
  if (!url) return null
  const origin = new URL(page), target = new URL(url)
  const host = (u) => u.hostname.toLowerCase().replace(/^www\./, '')
  if (target.protocol !== 'https:' || target.port !== origin.port || host(target) !== host(origin) || (prefix && !target.pathname.startsWith(prefix))) return null
  if (prefix === '/noticia/' && (/^\/noticia\/(?:categoria(?:\/|$))?$/i.test(target.pathname) || /^\/noticia\/categoria\//i.test(target.pathname))) return null
  return target.href
}

export function localPublicationDay(value) {
  const d = publishedDate(value)
  return d?.published_precision === 'day' ? d.published_at : d?.published_at ? new Date(d.published_at).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : null
}

export function publishedOnPage(html) {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(match[0])
    if (['article:published_time', 'datepublished'].includes((a.property || a.name || a.itemprop || '').toLowerCase())) {
      const d = localPublicationDay(a.content)
      if (d) return d
    }
  }
  for (const match of html.matchAll(/<time\b[^>]*>/gi)) {
    const a = attrs(match[0])
    if (a.itemprop === 'datePublished' || a.class?.split(/\s+/).some((name) => ['published', 'date-published'].includes(name))) {
      const d = localPublicationDay(a.datetime)
      if (d) return d
    }
  }
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attrs(match[1]).type !== 'application/ld+json') continue
    try {
      const doc = JSON.parse(match[2]); const rows = Array.isArray(doc) ? doc : doc?.['@graph'] ?? [doc]
      for (const row of rows) {
        if (![].concat(row?.['@type'] ?? []).some((type) => /(?:^|\/)(?:NewsArticle|Article|BlogPosting)$/i.test(type))) continue
        const d = localPublicationDay(row.datePublished)
        if (d) return d
      }
    } catch {}
  }
  // A labeled date is a fallback; calendar dates elsewhere on the page are not publication evidence.
  const s = clean(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' '))
  const explicit = s.match(/\bpublicad[oa](?:\s+em)?\s*:?\s+(\d{2})\/(\d{2})\/(\d{4})\b/i)
  return explicit ? localPublicationDay(`${explicit[3]}-${explicit[2]}-${explicit[1]}`) : null
}

export function mergePartialCouncil(items, prior = []) {
  const rows = [], seen = new Set()
  let kept = 0
  for (const [batch, old] of [[items, false], [prior, true]]) {
    for (const item of batch) {
      const key = httpUrl(item.url)
      if (!key || seen.has(key)) continue
      seen.add(key); rows.push(item)
      if (old) kept++
    }
  }
  return { items: rows.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))), kept }
}
