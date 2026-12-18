// Holds the mod to what Claude Code's built-in guard lets run on a company's login, where a hook it passes over would
// stop working without a word: https://code.claude.com/docs/en/plugins/mods/admin
//
// Run from the repository's root: node --test "checks/**/*.check.ts"

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'

interface Report {
  contents: { modules: { hooks: { pattern: string }[]; uses: { calls: string[] } }[] }[]
}

// The events of that page's table, "Know which hooks of a user's mod don't run", but for `prompt.context` and
// `settings.read`, which the mod may hook, since it does without their answer there. The page names three kinds of
// `session.append`, and says that a hook on all kinds misses them too. A glob (`*`) and a negation (`!`) take in events
// of the table.
const barredHook =
  /[*!]|^classic\.|^(prompt\.(compose|section|attachment)|skill\.prompt|attribution\.text|telemetry\.log|session\.(compact|append))$/
// It answers only a mod that a company's settings switch on.
const barredCall = /\bsession\.identity\b/

void test('the mod hooks no event and makes no call that the built-in guard bars', (t) => {
  const root = join(import.meta.dirname, '..')
  const argv = ['scripts/claude.ts', 'plugin', 'validate', '--strict', '--json', '.']
  const run = spawnSync(process.execPath, argv, { cwd: root, encoding: 'utf8' })
  if (run.status === 127 && process.env.CI === undefined) {
    t.skip('no claude was found to read the mod with')
    return
  }
  assert.equal(run.status, 0, run.stdout + run.stderr)

  const { contents } = JSON.parse(run.stdout) as Report
  const mods = contents.flatMap((entry) => entry.modules)
  assert.equal(mods.length, 1, 'the report names one mod')
  const hooks = mods.flatMap((mod) => mod.hooks.map((hook) => hook.pattern))
  assert.deepEqual(
    hooks.filter((hook) => barredHook.test(hook)),
    [],
  )
  const calls = mods.flatMap((mod) => mod.uses.calls)
  assert.deepEqual(
    calls.filter((call) => barredCall.test(call)),
    [],
  )
})
