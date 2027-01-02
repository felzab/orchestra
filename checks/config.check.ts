// Holds schema/config.schema.json, which an editor reads, equal to the schema in mod/core/settings.ts, which the mod reads.
// The two would part in silence otherwise, and an editor would pass a value the mod refuses.
//
// After a change of the schema: node --test --test-update-snapshots checks/config.check.ts

import { join } from 'node:path'
import { test } from 'node:test'
import { configSchema } from '../mod/core/settings.ts'

test("the editor's copy of the schema is the one the mod reads", (t) => {
  // The text is whole as it stands; by itself the runner would write it as one JSON string.
  t.assert.fileSnapshot(`${JSON.stringify(configSchema, null, 2)}\n`, join(import.meta.dirname, '../schema/config.schema.json'), {
    serializers: [(text: string) => text],
  })
})
