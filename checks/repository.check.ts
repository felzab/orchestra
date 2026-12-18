// Holds each command the project's settings deny for both shell tools. A rule for one tool leaves the other free, and
// nothing says so: https://code.claude.com/docs/en/tools-reference, "PowerShell tool".
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const settings = JSON.parse(readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8')) as {
  permissions: { deny: string[] }
}

/** What stands between the brackets of each rule for one tool. */
const commands = (tool: string) =>
  settings.permissions.deny
    .filter((rule) => rule.startsWith(`${tool}(`))
    .map((rule) => rule.slice(tool.length))
    .sort()

void test('each command denied in one shell tool is denied in the other', () => {
  assert.notEqual(commands('Bash').length, 0, 'the settings deny something')
  assert.deepEqual(commands('PowerShell'), commands('Bash'))
})
