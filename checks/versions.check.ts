// Holds the plugin's version equal in the three files that state it.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { version } = JSON.parse(read('.claude-plugin/plugin.json')) as { version: string }

test("package.json bears the plugin's version", () => {
  assert.equal((JSON.parse(read('package.json')) as { version: string }).version, version)
})

test("the changelog's newest heading is the plugin's version", () => {
  assert.equal(/^## \[(.*?)\]/m.exec(read('CHANGELOG.md'))?.[1], version)
})
