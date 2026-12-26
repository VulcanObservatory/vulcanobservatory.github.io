const DAY = 86_400_000

// Provenance dates describe the payload, not the time a page was opened.
export function dataFreshness(timestamp, maxDays, now = Date.now()) {
  const at = typeof timestamp === 'string' && timestamp.trim() ? Date.parse(timestamp) : NaN
  if (!Number.isFinite(at) || at > now) return 'unavailable'
  return now - at > maxDays * DAY ? 'stale' : 'current'
}
