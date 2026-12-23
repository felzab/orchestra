import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Scope } from '../mod/core/types.ts'
import { readSettings } from '../mod/io/config.ts'
import { readTier } from '../mod/io/plan-tier.ts'
import { makeEngine } from './engine.ts'

const running = '/opt/claude-app/claude'
const ultra = '{"loggedIn": true, "planTier": "max_20x"}'

/** What a program answers to `auth status`: a text, or `late` for none at all and `broken off` as where the person stops the call. */
type Answers = Readonly<Record<string, string>>

/** A computer with these programs, of which `CLAUDE_CODE_EXECPATH` names `running` where it is there. */
function sit(programs: Answers, files: Readonly<Record<string, string>> = {}) {
  const engine = makeEngine({ files, env: running in programs ? { CLAUDE_CODE_EXECPATH: running } : {} })
  const started: string[] = []
  const run = ([name = '', ...args]: readonly string[]) => {
    const answer = programs[name]
    if (answer === undefined) return Promise.reject(new Error(`$.process.run(${name}) failed to start: ENOENT`))
    started.push([name, ...args].join(' '))
    if (answer === 'late') return new Promise(() => undefined)
    if (answer === 'broken off') return Promise.reject(new Error(`$.process.run(${name}) was aborted`))
    return Promise.resolve({ exitCode: 0, stdout: answer, stderr: '' })
  }
  return { $: { ...engine.$, process: { run } } as unknown as EngineInterface, files: engine.files, started }
}

const data = '/home/ada/.local/share/orchestra'
const scope: Scope = {
  place: { conversation: 'me', workspace: '/shop', workspaceKey: 'key', roots: { data, cache: '', passedOver: [] } },
  signal: new AbortController().signal,
  patience: { msLeft: 30_000 },
  whatBars: () => Promise.resolve(null),
}
const stopIn = async ($: EngineInterface) => (await readSettings($, scope)).inForce.usageStopPercent

// It stands first, since only before the first answer does a read show whether it asks.
test('the plan is asked for where no stop is stored, and once, but for a call that was broken off', async () => {
  const mine = `${data}/my-settings.json`
  const { $, files, started } = sit({ claude: ultra }, { [mine]: '{"usageStopPercent": 80}' })
  expect(await stopIn($)).toEqual({ value: 80, source: 'person' })
  expect(started).toEqual([])

  expect((await stopIn(sit({ claude: 'broken off' }).$)).value).toBe(80)
  files.delete(mine)
  expect(await Promise.all([stopIn($), stopIn($)])).toEqual(Array(2).fill({ value: 95, source: 'default' }))
  expect((await stopIn($)).value).toBe(95)
  expect(started).toEqual(['claude auth status'])
})

test('the weekly stop is 95 on Ultra alone, and an earlier plan stands where none comes back anew', async () => {
  // The stop where no plan was known before, and where it was Ultra.
  const cases: readonly (readonly [string, Answers, number, number])[] = [
    ['Ultra', { claude: ultra }, 95, 95],
    ['the running program before another', { [running]: ultra, claude: '{"planTier": "max_5x"}' }, 95, 95],
    ['another plan', { claude: '{"planTier": "max_5x"}' }, 80, 80],
    ['signed out', { claude: '{"loggedIn": false}' }, 80, 80],
    ['no JSON', { claude: 'error: unknown command' }, 80, 95],
    ['no program', {}, 80, 95],
    ['no answer', { claude: 'late' }, 80, 95],
    ['a call broken off', { claude: 'broken off' }, 80, 95],
  ]
  for (const [name, programs, ...stops] of cases) {
    const found: unknown[] = []
    for (const earlier of ['{}', ultra]) {
      await readTier(sit({ claude: earlier }).$, true)
      const { $ } = sit(programs)
      const tier = readTier($, true)
      if (programs.claude === 'late') await $.clock.sleep(5000)
      await tier
      found.push((await stopIn($)).value)
    }
    expect([name, ...found]).toEqual([name, ...stops])
  }
})

test('where no plan came back the next read does not ask again', async () => {
  const none: readonly Answers[] = [{}, { claude: 'error: unknown command' }, { claude: '{}' }]
  for (const programs of none) {
    await readTier(sit({ claude: '{}' }).$, true)
    await readTier(sit(programs).$, true)
    const next = sit({ claude: ultra })
    expect([(await stopIn(next.$)).value, next.started]).toEqual([80, []])
  }
})
