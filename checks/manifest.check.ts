// Holds in the two manifests and the hooks file what `claude plugin validate --strict` accepts either way, and holds CI
// to the lowest release the plugin asks for.
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

type Entry = Record<string, unknown>

const readText = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')
const read = (path: string): unknown => JSON.parse(readText(path))

const plugin = read('.claude-plugin/plugin.json') as Entry & { engines: Record<string, string> }
const marketplace = read('.claude-plugin/marketplace.json') as { plugins: Entry[] }
const hooks = read('hooks/hooks.json') as Entry

for (const workflow of ['gate', 'drives']) {
  test(`each matrix of ${workflow}.yml opens with the lowest release the plugin asks for`, () => {
    // docs/platform.md, D5, says why it is this release.
    const lowest = /^>=(\d+\.\d+\.\d+)$/.exec(plugin.engines['claude-code'] ?? '')?.[1]
    assert.ok(lowest !== undefined, 'the manifest names one lowest release')
    const matrices = [...readText(`.github/workflows/${workflow}.yml`).matchAll(/^ *claude: (.*?),/gm)]
    assert.notEqual(matrices.length, 0, 'the workflow has a matrix of releases')
    for (const [, first] of matrices) assert.equal(first, `["${lowest}"`)
  })
}

test('the plugin declares no option and no settings hook', () => {
  // A person's values stand in orchestra's own file, and every event goes to the mod.
  const barred = ['userConfig', 'hooks']
  assert.deepEqual(
    Object.keys(plugin).filter((key) => barred.includes(key)),
    [],
  )
  assert.deepEqual(Object.keys(hooks).sort(), ['description', 'modules'])
})

test('the marketplace lists this plugin alone and gives it no version', () => {
  // With a version in both files the two can differ, so plugin.json alone holds it:
  // https://code.claude.com/docs/en/plugins/host-marketplace
  assert.deepEqual(marketplace.plugins, [{ name: plugin.name, source: './' }])
})
