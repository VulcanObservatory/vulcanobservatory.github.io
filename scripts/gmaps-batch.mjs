import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Each invocation must produce its own output file, never reuse the previous city's.
export function readCandidateBatch(queries, run, tempRoot = tmpdir()) {
  const dir = mkdtempSync(join(tempRoot, 'vulcan-map-batch-'))
  try {
    const input = join(dir, 'queries.txt'), output = join(dir, 'result.jsonl')
    writeFileSync(input, queries.join('\n') + '\n')
    run(input, output)
    return readFileSync(output, 'utf8').split(/\r?\n/).filter((row) => row.trim()).flatMap((row) => JSON.parse(row)).filter(Boolean)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
