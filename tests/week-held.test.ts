// What the week holds back, by the figure Claude Code gives the session, and the yes to paid use above it.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { askCredits } from '../mod/io/credits.ts'
import { liftHold, readWeek } from '../mod/io/usage.ts'
import { whyHeld } from '../mod/io/week-held.ts'
import { creditTexts, momentOf, onToLimit, weekTexts } from '../mod/text/week.ts'
import { data, makeCaller } from './caller.ts'
import { now, standIn } from './engine.ts'

const inHours = (hours: number): string => new Date(now + hours * 3_600_000).toISOString()

interface Given {
  /** The share of the week. `none` is an account without a weekly window, or a week that has just begun anew. */
  readonly share?: number | 'none'
  readonly settings?: object
  readonly work?: Partial<Work>
  readonly resetsAt?: string
}

function sit({ share = 81, settings = {}, work = {}, resetsAt = inHours(48) }: Given = {}) {
  const engine = makeCaller({ work, files: { [`${data}/my-settings.json`]: JSON.stringify({ usageStopPercent: 80, ...settings }) } })
  const week = { share }
  const usage = () =>
    Promise.resolve(
      week.share === 'none'
        ? { rateLimits: [], promptCache: {} }
        : { rateLimits: [{ kind: 'five_hour', percentUsed: 99 }, { kind: 'seven_day', percentUsed: week.share, resetsAt }] },
    )
  return { ...engine, week, $: standIn(engine.$, { session: { usage } }) }
}

test('an agent is held from the stop on, and a check of the finished work goes out up to two points above it', async () => {
  for (const [given, agent, check] of [
    [{ share: 79 }, false, false],
    [{ share: 80 }, true, false],
    [{ share: 82 }, true, false],
    [{ share: 83 }, true, true],
    [{ share: 'none' }, false, false],
    // A yes to paid use counts at the limit alone.
    [{ share: 90, work: { mayUseCredits: true } }, true, true],
    [{ share: 90, work: { settings: { usageStopPercent: 100 } } }, false, false],
    [{ share: 100, work: { settings: { usageStopPercent: 100 } } }, true, true],
    [{ share: 100, work: { settings: { usageStopPercent: 100 }, mayUseCredits: true } }, false, false],
  ] as const) {
    const { $, record } = sit(given)
    const held = [await whyHeld($, record(), 'agent'), await whyHeld($, record(), 'check')].map((why) => why !== null)
    expect([given, ...held]).toEqual([given, agent, check])
  }
})

test('the first refusal hands on the message for the person, a second one does not, and another stop or week does again', async () => {
  const { $, week, record, files } = sit()
  const stand = { share: 81, stop: 80, resetsAt: inHours(48), continueAfterReset: false, untilReset: null }
  const first = await whyHeld($, record(), 'agent')
  expect(first).toBe(weekTexts.held('shop', stand))
  for (const part of ['what is left of "shop" waits', '"run to the limit"', onToLimit, 'send its check first', momentOf(inHours(48), ' at ')]) {
    expect(first).toContain(part)
  }
  week.share = 83
  expect(await whyHeld($, record(), 'agent')).toBe(weekTexts.stillHeld({ ...stand, share: 83 }))
  files.set(`${data}/my-settings.json`, '{"usageStopPercent": 82}')
  expect(await whyHeld($, record(), 'agent')).toBe(weekTexts.held('shop', { ...stand, share: 83, stop: 82 }))
  // Raised above the share, the stop holds nothing, though it was reached before.
  files.set(`${data}/my-settings.json`, '{"usageStopPercent": 90}')
  expect(await whyHeld($, record(), 'agent')).toBe(null)
})

test('whoever was told that a reset is too far ahead to go on by itself is told once it is near enough', async () => {
  const { $, record } = sit({ settings: { continueAfterReset: true }, resetsAt: inHours(25) })
  expect(await whyHeld($, record(), 'agent')).toContain('so I do not go on by myself')
  await $.clock.sleep(2 * 3_600_000)
  expect(await whyHeld($, record(), 'agent')).toContain('I go on by myself once the week has begun anew')
})

test('at the limit itself nobody is offered to run to it, and no check is sent first', async () => {
  const { $, record } = sit({ share: 100 })
  const text = await whyHeld($, record(), 'check')
  expect([text?.includes('run to the limit'), text?.includes('send its check first')]).toEqual([false, false])
})

test('once the week has begun anew an agent waits for a message of the person, unless they let the work go on by itself', async () => {
  for (const continueAfterReset of [false, true]) {
    const { $, week, record } = sit({ settings: { continueAfterReset } })
    await whyHeld($, record(), 'agent')
    week.share = 'none'
    expect(await whyHeld($, record(), 'check')).toBe(continueAfterReset ? null : weekTexts.waits)
    await liftHold($)
    expect(await whyHeld($, record(), 'check')).toBe(null)
  }
})

test('an account without a week is told from one whose figure has not come yet', async () => {
  const kindOf = async (usage: object): Promise<string> => {
    const { $ } = makeCaller()
    return (await readWeek(standIn($, { session: { usage: () => Promise.resolve({ rateLimits: [], ...usage }) } }))).kind
  }
  expect([await kindOf({}), await kindOf({ promptCache: {} })]).toEqual(['notReadYet', 'noWeeklyWindow'])
})

// The report is in the form Claude Code 2.1.354 gave it on Windows, with nothing of the account.
const printed = (limits: object | null): string =>
  [{ type: 'system' }, { type: 'assistant', usage_report: { rate_limits: limits } }, { type: 'result' }]
    .map((line) => `${JSON.stringify(line)}\n`)
    .join('')
const enabled = (isEnabled: boolean): string => printed({ seven_day: {}, extra_usage: { is_enabled: isEnabled } })

/** A work that runs to the limit, whose person gives these answers. */
function atLimit(report: string | null, answers: readonly string[] = [], work: Partial<Work> = {}) {
  const engine = makeCaller({
    answers,
    work: { mayUseCredits: null, settings: { usageStopPercent: 100 }, ...work },
    env: { HOME: '/home/ada', CLAUDE_CODE_EXECPATH: '/opt/claude' },
  })
  const calls: (readonly string[])[] = []
  const run = (argv: readonly string[]) => {
    calls.push(argv)
    return report === null ? Promise.reject(new Error('timed out')) : Promise.resolve({ exitCode: 0, stdout: report, stderr: '' })
  }
  return { ...engine, calls, $: standIn(engine.$, { process: { run } }) }
}

test('only the option for paid use is a yes, and the answer is kept, so that no later call asks again', async () => {
  const { goOn, stop } = creditTexts
  const own = `${creditTexts.ownWords('Yes, up to 20 euros')} ${onToLimit}`
  const away = `${creditTexts.away} ${onToLimit}`
  const cases: readonly (readonly [string, ReturnType<typeof atLimit>, number, boolean | null, string | null])[] = [
    ['yes', atLimit(enabled(true), [goOn]), 1, true, creditTexts.goesOn],
    ['no', atLimit(enabled(true), [stop]), 1, false, creditTexts.stops],
    ['other words', atLimit(enabled(true), ['Yes, up to 20 euros\n']), 1, false, own],
    ['a closed dialog', atLimit(enabled(true)), 1, false, creditTexts.stops],
    ['away', atLimit(enabled(true), [goOn], { awaySince: inHours(0) }), 0, null, away],
    ['switched off', atLimit(enabled(false)), 0, false, null],
    ['no limits', atLimit(printed(null)), 0, null, creditTexts.unread],
    ['no report', atLimit('not a report\n'), 0, null, creditTexts.unread],
    ['out of time', atLimit(null), 0, null, creditTexts.unread],
  ]
  for (const [what, { $, asked, record, calls }, questions, answer, says] of cases) {
    expect([what, await askCredits($, record())]).toEqual([what, says])
    expect([what, asked.length, record().mayUseCredits]).toEqual([what, questions, answer])
    await askCredits($, record())
    expect([what, calls.length]).toEqual([what, answer === null ? 2 : 1])
  }
})

test('nobody is asked about paid use where the work stops below the limit, and the report is asked of the Claude Code that runs', async () => {
  const below = atLimit(enabled(true), [], { settings: { usageStopPercent: 99 } })
  expect([await askCredits(below.$, below.record()), below.calls]).toEqual([null, []])
  const { $, record, calls } = atLimit(enabled(false))
  await askCredits($, record())
  expect(calls[0]?.slice(0, 5)).toEqual(['/opt/claude', '-p', '/usage', '--safe-mode', '--no-session-persistence'])
})
