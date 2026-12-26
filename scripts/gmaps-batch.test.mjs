import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readCandidateBatch } from './gmaps-batch.mjs'

test('a city with a missing or invalid result cannot reuse another city file', () => {
  let dataPath
  const first = readCandidateBatch(['fixture 1'], (input, output) => {
    dataPath = output
    assert.match(readFileSync(input, 'utf8'), /fixture 1/)
    writeFileSync(output, '{"place_id":"a"}\n')
  })
  assert.deepEqual(first, [{ place_id: 'a' }])
  assert.equal(existsSync(dataPath), false)
  assert.throws(() => readCandidateBatch(['fixture 2'], (_, output) => assert.notEqual(output, dataPath)), { code: 'ENOENT' })
  assert.throws(() => readCandidateBatch(['fixture 3'], (_, output) => writeFileSync(output, 'not JSON')), SyntaxError)
  assert.deepEqual(readCandidateBatch(['fixture 4'], (_, output) => writeFileSync(output, '')), [])
})
