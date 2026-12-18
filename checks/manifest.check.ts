// Holds in the two manifests and the hooks file what `claude plugin validate --strict` accepts either way.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

type Entry = Record<string, unknown>

const read = (path: string): unknown => JSON.parse(readFileSync(join(import.meta.dirname, '..', path), 'utf8'))

const plugin = read('.claude-plugin/plugin.json') as Entry
const marketplace = read('.claude-plugin/marketplace.json') as { plugins: Entry[] }
const hooks = read('hooks/hooks.json') as Entry

void test('the plugin asks for the lowest release it was tried on', () => {
  // Below 2.1.347 a mod of several files fails its type check (docs/platform.md, D5).
  assert.deepEqual(plugin.engines, { 'claude-code': '>=2.1.347' })
})

void test('the plugin declares no option and no settings hook', () => {
  // A person's values stand in orchestra's own file, and every event goes to the mod.
  const barred = ['userConfig', 'hooks']
  assert.deepEqual(
    Object.keys(plugin).filter((key) => barred.includes(key)),
    [],
  )
  assert.deepEqual(Object.keys(hooks).sort(), ['description', 'modules'])
})

void test('the marketplace lists this plugin alone and gives it no version', () => {
  // With a version in both files the two can differ, so plugin.json alone holds it:
  // https://code.claude.com/docs/en/plugins/host-marketplace
  assert.deepEqual(marketplace.plugins, [{ name: plugin.name, source: './' }])
})
