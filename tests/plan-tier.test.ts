import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { settingOf } from '../mod/core/config.ts'
import type { Scope } from '../mod/core/types.ts'
import { readSettings } from '../mod/io/config.ts'
import { readTier } from '../mod/io/plan-tier.ts'
import { makeEngine } from './engine.ts'

const app = '/opt/claude-app/claude'

interface Host {
  /** What `claude auth status` prints, or `null` where no answer comes. */
  readonly prints: string | null
  readonly exitCode?: number
  /** The program that is there: on the path, the desktop app's own, or none. */
  readonly program?: 'claude' | typeof app | null
}

/** A computer with this Claude Code, and the commands that were started on it. */
function sit({ prints, exitCode = 0, program = 'claude' }: Host) {
  const engine = makeEngine(program === app ? { env: { CLAUDE_CODE_EXECPATH: app } } : {})
  const started: string[] = []
  const run = ([name = '', ...args]: readonly string[]) => {
    if (name !== program) return Promise.reject(new Error(`$.process.run(${name}) failed to start: ENOENT`))
    started.push([name, ...args].join(' '))
    if (args[0] === '--version') return Promise.resolve({ exitCode: 0, stdout: '2.1.354 (Claude Code)', stderr: '' })
    return prints === null ? new Promise(() => undefined) : Promise.resolve({ exitCode, stdout: prints, stderr: '' })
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

// It stands first, since only before the first answer does a read show whether it asks.
test('the plan is asked for where no stop is stored, once, and again only where it is wanted anew', async () => {
  const { $, files, started } = sit({ prints: '{"planTier": "max_20x"}' })
  const mine = `${data}/my-settings.json`
  const stop = async () => (await readSettings($, scope)).inForce.usageStopPercent
  files.set(mine, '{"usageStopPercent": 80}')
  expect(await stop()).toEqual({ value: 80, source: 'person' })
  expect(started).toEqual([])
  files.delete(mine)
  expect(await Promise.all([stop(), stop()])).toEqual(Array(2).fill({ value: 95, source: 'default' }))
  const once = ['claude --version', 'claude auth status']
  expect(started).toEqual(once)

  // No answer is kept as well.
  const none = sit({ prints: '{}' })
  expect(await readTier(none.$, true)).toBe(null)
  expect(await stop()).toEqual({ value: 80, source: 'default' })
  expect([none.started, started]).toEqual([once, once])
})

const stopOn = (tier: string | null) =>
  settingOf('usageStopPercent', { session: null, rulings: [], project: {}, person: {}, defaultBranch: null, tier })

test('the weekly stop is 95 on Ultra alone, and 80 where another plan or none comes back', async () => {
  const cases: readonly (readonly [string, Host, number])[] = [
    ['Ultra', { prints: '{"loggedIn": true, "planTier": "max_20x"}' }, 95],
    ['Ultra, with the desktop app alone', { prints: '{"planTier": "max_20x"}', program: app }, 95],
    ['another plan', { prints: '{"planTier": "max_5x"}' }, 80],
    ['a plan without a name', { prints: '{"planTier": null}' }, 80],
    ['signed out', { prints: '{"loggedIn": false}', exitCode: 1 }, 80],
    ['no JSON', { prints: 'error: unknown command' }, 80],
    ['no program', { prints: '', program: null }, 80],
    ['no answer', { prints: null }, 80],
  ]
  for (const [name, host, value] of cases) {
    const { $ } = sit(host)
    const tier = readTier($, true)
    if (host.prints === null) await $.clock.sleep(5000)
    expect([name, stopOn(await tier)]).toEqual([name, { value, source: 'default' }])
  }
})
