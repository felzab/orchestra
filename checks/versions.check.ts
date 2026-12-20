// Holds the changelog to the plugin's version.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { version } = JSON.parse(read('.claude-plugin/plugin.json')) as { version: string }

test("the changelog's newest heading is the plugin's version", () => {
  assert.equal(/^## \[(.*?)\]/m.exec(read('CHANGELOG.md'))?.[1], version)
})
