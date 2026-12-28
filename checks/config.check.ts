// Holds schema/config.schema.json, which an editor reads, equal to the schema in mod/core/config.ts, which the mod reads.
// The two would part in silence otherwise, and an editor would pass a value the mod refuses. It holds too that something
// acts on each entry, since one that is stored and shown alone looks to the person as if it did.
//
// After a change of the schema: node --test --test-update-snapshots checks/config.check.ts

import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { configSchema } from '../mod/core/config.ts'

test("the editor's copy of the schema is the one the mod reads", (t) => {
  const path = join(import.meta.dirname, '../schema/config.schema.json')
  const copy = `${JSON.stringify(configSchema, null, 2)}\n`
  // The text is whole as it stands; by itself the runner would write it as one JSON string.
  t.assert.fileSnapshot(copy, path, { serializers: [(text: string) => text] })
})

/** What stores and shows every entry decides nothing by one, so a reading there counts as none. */
const storesOrShows = /^mod\/(text\/|core\/config\.ts|io\/config\.ts|ops\/(config|rule))/

test('something acts on each entry of the schema', () => {
  const root = join(import.meta.dirname, '..')
  const program = globSync('mod/**/*.ts', { cwd: root })
    .filter((path) => !storesOrShows.test(path.replaceAll('\\', '/')))
    .map((path) => readFileSync(join(root, path), 'utf8'))
    .join('\n')
  // It is read apart from the others, which can be what broke.
  const ownWay: Readonly<Record<string, string>> = { faultReports: 'await readFaultReports(' }
  const unread = Object.keys(configSchema.properties).filter((key) => {
    const readings = [ownWay[key] ?? `inForce.${key}`, `inForce['${key}']`, `settingOf('${key}'`]
    return !readings.some((reading) => program.includes(reading))
  })
  assert.deepEqual(unread, [])
})
