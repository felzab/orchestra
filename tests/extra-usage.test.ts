// Usage credits: whether the person is asked about them once their word sets the week's stop to 100, and what the answer
// lets through. The report is stubbed in the form Claude Code 2.1.354 gave it on Windows, with nothing of the account.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { extraUsageTexts } from '../mod/text/extra-usage.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

const workPath = `${data}/shop/work.json`
const { stop, goOn } = extraUsageTexts

/** What the report prints, with these limits of the account. */
const printed = (limits: JsonObject | null): string =>
  [{ type: 'system' }, { type: 'assistant', usage_report: { rate_limits: limits } }, { type: 'result' }]
    .map((line) => `${JSON.stringify(line)}\n`)
    .join('')
const enabled = (isEnabled: boolean): string => printed({ seven_day: {}, extra_usage: { is_enabled: isEnabled } })

interface Given {
  /** What the report prints and its exit code, or `null` where it does not come in time. */
  readonly report?: { readonly stdout: string; readonly exitCode?: number } | null
  /** The person's answers. A dialog with none left was closed. */
  readonly answers?: readonly string[]
  readonly work?: Partial<Work>
}

/** The work `shop`, whose week is used up. */
function folderOf({ report = { stdout: enabled(true) }, answers = [], work = {} }: Given = {}) {
  const { files } = worked(me)
  const record = { ...(JSON.parse(files?.[workPath] ?? '{}') as Work), ...work }
  const engine = makeCaller({
    env: { HOME: '/home/ada', CLAUDE_CODE_EXECPATH: '/opt/claude' },
    files: { ...files, [workPath]: JSON.stringify(record) },
    answers,
  })
  const asked: { readonly argv: readonly string[]; readonly timeoutMs?: number }[] = []
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve([]) },
    plugin: { name: 'orchestra', root: '/plugin' },
    process: {
      run: (argv: readonly string[], init: { readonly timeoutMs?: number }) => {
        if (!argv.includes('/usage')) return Promise.reject(new Error(`$.process.run(${argv[0] ?? ''}) failed to start: ENOENT`))
        asked.push({ argv, ...init })
        return report === null
          ? Promise.reject(new Error('$.process.run(/opt/claude) timed out'))
          : Promise.resolve({ exitCode: 0, stderr: '', ...report })
      },
    },
    session: {
      ...engine.$.session,
      usage: () =>
        Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed: 100, resetsAt: '2026-01-02T20:00:00Z' }] }),
    },
  } as unknown as EngineInterface
  const call = async (operation: string, input: JsonObject): Promise<string> =>
    (await answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)).text
  return {
    ...engine,
    reports: asked,
    call,
    toTheLimit: () =>
      call('rule', { words: 'run to the limit', reach: 'session', sets: { usageStopPercent: 100 } }),
    isHeld: async () => {
      const scope = await makeScope($, run)
      const answers = await Promise.all(makeRegistry($).dispatchHolds.map((hold) => hold.ask(scope, 'S1-BUILD')))
      return answers.some((answer) => answer !== null)
    },
  }
}

test('the person is asked where usage credits are on, and only their yes lets an agent start once the week is used up', async () => {
  const away = { since: recorded.createdAt }
  const cases: readonly (readonly [string, Given, { asks: boolean; isHeld: boolean; says: string | null }])[] = [
    ['yes', { answers: [goOn] }, { asks: true, isHeld: false, says: extraUsageTexts.goesOn }],
    ['no', { answers: [stop] }, { asks: true, isHeld: true, says: extraUsageTexts.stops }],
    ['other words', { answers: ['Yes, up to 20 euros\n'] }, { asks: true, isHeld: true, says: extraUsageTexts.ownWords('Yes, up to 20 euros') }],
    ['no words', { answers: [' '] }, { asks: true, isHeld: true, says: extraUsageTexts.stops }],
    ['a closed dialog', {}, { asks: true, isHeld: true, says: extraUsageTexts.stops }],
    ['away', { answers: [goOn], work: { away } }, { asks: false, isHeld: true, says: extraUsageTexts.away }],
    ['off', { report: { stdout: enabled(false) } }, { asks: false, isHeld: true, says: null }],
    ['off, while away', { report: { stdout: enabled(false) }, work: { away } }, { asks: false, isHeld: true, says: null }],
    ['no such field', { report: { stdout: printed({ seven_day: {} }) } }, { asks: false, isHeld: true, says: null }],
    ['no limits', { report: { stdout: printed(null) } }, { asks: false, isHeld: true, says: extraUsageTexts.unread }],
    ['no report', { report: { stdout: 'not a report\n' } }, { asks: false, isHeld: true, says: extraUsageTexts.unread }],
    ['a failure', { report: { stdout: enabled(true), exitCode: 1 } }, { asks: false, isHeld: true, says: extraUsageTexts.unread }],
    ['out of time', { report: null }, { asks: false, isHeld: true, says: extraUsageTexts.unread }],
  ]
  const every = [extraUsageTexts.goesOn, extraUsageTexts.stops, extraUsageTexts.ownWords('Yes, up to 20 euros'), extraUsageTexts.away, extraUsageTexts.unread]
  for (const [what, given, { asks, isHeld, says }] of cases) {
    const folder = folderOf(given)
    const text = await folder.toTheLimit()
    expect([what, every.filter((one) => text.includes(one))]).toEqual([what, says === null ? [] : [says]])
    expect([what, folder.asked.length, await folder.isHeld()]).toEqual([what, asks ? 1 : 0, isHeld])
    // The person's own words are a ruling, and their answer to the program's dialog is none.
    expect((folder.files.get(`${data}/shop/rulings.jsonl`) ?? '').trim().split('\n')).toHaveLength(1)
  }
})

test('the Claude Code that runs is asked for its report without a model, and each word of the person asks anew', async () => {
  const folder = folderOf({ answers: [goOn] })
  await folder.toTheLimit()
  expect(await folder.isHeld()).toBe(false)
  expect(folder.asked[0]).toContain('the rest waits until the week begins anew on Friday at ')
  expect(folder.reports).toEqual([
    {
      argv: [
        ...['/opt/claude', '-p', '/usage', '--safe-mode', '--no-session-persistence'],
        ...['--output-format', 'stream-json', '--verbose'],
      ],
      timeoutMs: 30_000,
    },
  ])
  // Its dialog is closed, and the yes before it counts no more.
  await folder.toTheLimit()
  expect([folder.asked.length, folder.reports.length, await folder.isHeld()]).toEqual([2, 2, true])
  // Nothing of the report but the person's answer is kept.
  const kept = [...folder.files.values(), ...folder.logged.map(({ text }) => text)].join('\n')
  expect(kept).not.toContain('is_enabled')
})

test('a session that begins with a stop of 100 asks for itself, since the yes to an earlier one is over', async () => {
  const sessions = recorded.sessions.map((session) => ({ ...session, end: recorded.createdAt }))
  const lamp = { work: 'lamp', kind: 'research', request: ['Which lamp fits us?'] }
  for (const [usageStopPercent, count] of [[100, 1], [99, 0]] as const) {
    const folder = folderOf({ answers: [goOn, goOn], work: { end: { at: recorded.createdAt, how: 'done' }, sessions } })
    folder.files.set('/plugin/.claude-plugin/plugin.json', '{"version":"1.0.0"}')
    // Nobody could be asked while no session was open.
    await folder.call('config', { set: { usageStopPercent } })
    expect(folder.asked).toEqual([])
    const text = await folder.call('open', lamp)
    expect([usageStopPercent, folder.asked.length, text.includes(extraUsageTexts.goesOn), await folder.isHeld()]).toEqual([usageStopPercent, count, count === 1, count === 0])
    // The same session is asked once.
    await folder.call('open', { work: 'lamp', request: ['And which table?'] })
    expect([usageStopPercent, folder.asked.length]).toEqual([usageStopPercent, count])
  }
})

test("a stop of 100 set in the person's settings asks as their word does, and any other stop or a work without a session does not", async () => {
  const [session] = recorded.sessions
  const ended = session === undefined ? [] : [{ ...session, end: recorded.createdAt }]
  const cases: readonly (readonly [string, Given, number, boolean])[] = [
    ['100', {}, 100, true],
    ['99', {}, 99, false],
    ['no open session', { work: { sessions: ended } }, 100, false],
  ]
  for (const [what, given, usageStopPercent, asks] of cases) {
    const folder = folderOf({ answers: [goOn], ...given })
    const text = await folder.call('config', { set: { usageStopPercent } })
    expect([what, folder.asked.length, text.endsWith(`\n${extraUsageTexts.goesOn}`)]).toEqual([what, asks ? 1 : 0, asks])
  }
})
