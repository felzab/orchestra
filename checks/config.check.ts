// Holds schema/config.schema.json, which an editor reads, equal to the schema in mod/core/config.ts, which the mod reads.
// The two would part in silence otherwise, and an editor would pass a value the mod refuses.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"
// After a change of the schema: node --test --test-update-snapshots checks/config.check.ts

import { join } from 'node:path'
import { test } from 'node:test'
import { format, resolveConfig } from 'prettier'
import { configSchema } from '../mod/core/config.ts'

test("the editor's copy of the schema is the one the mod reads", async (t) => {
  const path = join(import.meta.dirname, '../schema/config.schema.json')
  const copy = await format(JSON.stringify(configSchema), { ...(await resolveConfig(path)), filepath: path })
  // The text is whole as it stands; by itself the runner would write it as one JSON string.
  t.assert.fileSnapshot(copy, path, { serializers: [(text: string) => text] })
})
