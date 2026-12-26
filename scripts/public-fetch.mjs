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
