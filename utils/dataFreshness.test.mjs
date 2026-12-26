import test from 'node:test'
import assert from 'node:assert/strict'
import { dataFreshness } from './dataFreshness.mjs'

const NOW = Date.parse('2026-12-26T12:00:00Z')
test('separates stale records from unavailable dates and scheduled reference windows', () => {
  const f = (date, max) => dataFreshness(date, max, NOW)
  assert.equal(f('2026-12-23T12:00:00Z', 3), 'current')
  assert.equal(f('2026-12-23T11:59:59Z', 3), 'stale')
  assert.equal(f('2026-12-02', 45), 'current')
  assert.equal(f('2026-12-02', 3), 'stale')
  assert.equal(f(null, 3), 'unavailable')
  assert.equal(f('bad', 3), 'unavailable')
  assert.equal(f('2026-12-27', 3), 'unavailable')
})
