// Holds schema/config.schema.json, which an editor reads, equal to the schema in mod/core/config.ts, which the mod reads.
// The two would part in silence otherwise, and an editor would pass a value the mod refuses. It holds too that something
// acts on each entry, since one that is stored and shown alone looks to the person as if it did.
//
// After a change of the schema: node --test --test-update-snapshots checks/config.check.ts

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { configSchema } from '../mod/core/config.ts'

test("the editor's copy of the schema is the one the mod reads", (t) => {
  const path = join(import.meta.dirname, '../schema/config.schema.json')
  const copy = `${JSON.stringify(configSchema, null, 2)}\n`
  // The text is whole as it stands; by itself the runner would write it as one JSON string.
  t.assert.fileSnapshot(copy, path, { serializers: [(text: string) => text] })
})

/**
 * A module that takes each value in force to decide something, with how it does where that is no look into the settings.
 * What stores and shows every entry, as `config` and the set-up do, counts as none.
 */
const readers: Readonly<Record<string, readonly [string, string?]>> = {
  usageStopPercent: ['io/week-held.ts'],
  continueAfterReset: ['events/week-stop.ts'],
  // It is read apart from the others, which can be what broke.
  faultReports: ['io/fault.ts', 'await readFaultReports('],
  publishPages: ['ops/show-publish.ts'],
  thoroughness: ['ops/open.ts'],
  reviewFixRounds: ['ops/fix-rounds.ts'],
  agentModel: ['core/model.ts'],
  searchTimeLimitSeconds: ['events/search-limit.ts'],
  keepWorkingFilesDays: ['io/sweep.ts'],
  base: ['io/session-cut.ts'],
  gate: ['ops/gate.ts'],
  'land.steps': ['io/land-steps.ts'],
  'tree.setup': ['io/tree-setup.ts'],
}

test('something acts on each entry of the schema', () => {
  const unread = Object.keys(configSchema.properties).filter((key) => {
    const [file, call] = readers[key] ?? []
    if (file === undefined) return true
    const text = readFileSync(join(import.meta.dirname, '../mod', file), 'utf8')
    return ![call ?? `inForce.${key}`, `inForce['${key}']`, `settingOf('${key}'`].some((read) => text.includes(read))
  })
  assert.deepEqual(unread, [])
})
