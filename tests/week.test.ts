// What Claude is told as the week moves, and what goes on after the reset of the five hours.
import type { EngineInterface, SessionMeasureInput, TurnCompleteInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { noteTurn } from '../mod/events/turn.ts'
import { noteWeek, waitForReset } from '../mod/events/week.ts'
import { whyHeld } from '../mod/io/week-held.ts'
import { awayTexts } from '../mod/text/away.ts'
import { opening } from '../mod/text/week.ts'
import { data, makeCaller } from './caller.ts'
import { now, settle, standIn } from './engine.ts'

const hour = 3_600_000
const minute = 60_000
const at = new Date(now).toISOString()
const ended: TurnCompleteInput = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' }
const failed = { ...ended, reason: 'error' } as TurnCompleteInput

function sit(share: number, work: Partial<Work> = {}) {
  const engine = makeCaller({ work, files: { [`${data}/my-settings.json`]: '{"usageStopPercent": 80}' } })
  const week = (percentUsed: number, resetsIn = 5) => ({
    kind: 'seven_day' as const,
    percentUsed,
    resetsAt: new Date(now + resetsIn * hour).toISOString(),
  })
  const rateLimits = [week(share)]
  const $ = standIn(engine.$, { session: { usage: () => Promise.resolve({ rateLimits }) } })
  const measured: SessionMeasureInput = { context: { window: 1_000_000 }, rateLimits, changed: ['rateLimits'] }
  return { ...engine, $, measured, move: (percent: number, resetsIn?: number) => rateLimits.splice(0, 1, week(percent, resetsIn)) }
}

type Limited = Omit<ReturnType<typeof sit>, 'measured' | 'move'>
/** The same at the limit of five hours, which begin anew in an hour. */
function limited(share = 10, work: Partial<Work> = { awaySince: at }, percentUsed = 100, resetsAt = new Date(now + hour).toISOString()): Limited {
  const engine = sit(share, work)
  const rateLimits = [...engine.measured.rateLimits, { kind: 'five_hour', percentUsed, ...(resetsAt === '' ? {} : { resetsAt }) }]
  return { ...engine, $: standIn(engine.$, { session: { usage: () => Promise.resolve({ rateLimits }) } }) }
}

test('at the stop the conversation is told once in the middle of its turn, with the message for the person', async () => {
  const { $, appended, measured, move, record } = sit(81)
  await noteWeek($, measured)
  const [told] = appended
  expect(told?.text).toContain('commit what stands, end this turn, and tell them')
  expect(told?.text).toContain('81 % of your weekly limit is used, and orchestra stops at 80 %')
  expect(told?.text).toContain('send its check first')
  move(82)
  await noteWeek($, measured)
  expect(appended.length).toBe(1)
  // An agent that is held then does not bring the message a second time.
  expect(await whyHeld($, record(), 'agent')).toContain('still holds')
  // The person can have the week set back to full.
  move(2)
  await noteWeek($, measured)
  move(81)
  await noteWeek($, measured)
  expect(appended.length).toBe(2)
  // The next week begins at the same hour, and may be used up elsewhere before this conversation goes on.
  move(81, 5 + 7 * 24)
  await noteWeek($, measured)
  expect(appended.length).toBe(3)
})

test('nothing is said below the stop, of a work that is stopped or over, and on an account without a week', async () => {
  for (const { $, appended, measured } of [sit(79), sit(81, { stoppedAt: at }), sit(81, { endedAt: at })]) {
    await noteWeek($, measured)
    expect(appended).toEqual([])
  }
  const { $, appended, measured, steps } = sit(81)
  await noteWeek($, { ...measured, rateLimits: [{ kind: 'five_hour', percentUsed: 99 }] })
  expect([appended, steps]).toEqual([[], []])
})

test('what waits at the weekly stop does not go on behind the reset, whoever is there and however the turn ended', async () => {
  for (const [turn, awaySince] of [[ended, null], [ended, at], [failed, at]] as const) {
    const { $, submitted } = limited(81, { awaySince })
    await waitForReset($, turn)
    await $.clock.sleep(6 * hour)
    await settle($)
    expect([turn.reason, awaySince, submitted]).toEqual([turn.reason, awaySince, []])
  }
})

test('behind the five-hour limit the work of somebody who is away goes on five minutes after the reset, where nothing else began', async () => {
  const change = (work: Partial<Work>) => ({ files, record }: Limited) =>
    void files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), ...work }))
  const nothing = () => undefined
  const cases: readonly (readonly [string, Limited, TurnCompleteInput, (engine: Limited) => void, boolean])[] = [
    ['away', limited(), failed, nothing, true],
    ['a turn that ended well', limited(), ended, nothing, false],
    ['here', limited(10, {}), failed, nothing, false],
    ['another error', limited(10, { awaySince: at }, 99), failed, nothing, false],
    ['no time of the reset', limited(10, { awaySince: at }, 100, ''), failed, nothing, false],
    ['back since', limited(), failed, change({ awaySince: null }), false],
    ['stopped since', limited(), failed, change({ stoppedAt: at }), false],
    ['a turn began since', limited(), failed, () => { noteTurn({ text: '', turnId: 'by Claude Code' }) }, false],
    ["an agent's turn began since", limited(), failed, () => { noteTurn({ text: '', turnId: 't9', agentId: 'a1' }) }, true],
  ]
  for (const [what, engine, turn, meanwhile, isGoingOn] of cases) {
    const { $, submitted } = engine
    await waitForReset($, turn)
    meanwhile(engine)
    await $.clock.sleep(hour + 4 * minute)
    await settle($)
    expect([what, submitted]).toEqual([what, []])
    await $.clock.sleep(minute)
    await settle($)
    expect([what, submitted]).toEqual([what, isGoingOn ? [`${opening} ${awayTexts.alone}`] : []])
  }
})

test('the wait goes by the clock of the computer, whatever that does meanwhile', async () => {
  const wait = async (clock: (engine: Limited) => Promise<void>, change: Partial<Pick<EngineInterface, 'session'>> = {}) => {
    const engine = limited()
    await waitForReset(engine.$, failed)
    Object.assign(engine.$, change)
    await clock(engine)
    await settle(engine.$)
    return engine.submitted.length
  }
  // Asleep over the reset, it goes on within a minute of being awake, and once alone.
  const asleep = async ({ $, jump }: Limited) => {
    jump(9 * hour)
    await $.clock.sleep(minute)
    await settle($)
    await $.clock.sleep(minute)
  }
  expect(await wait(asleep)).toBe(1)
  // Set back a little just before, it waits for the same moment once more.
  const setBack = async ({ $, jump }: Limited) => {
    await $.clock.sleep(hour + 4 * minute)
    jump(-10 * minute)
    await $.clock.sleep(5 * minute)
  }
  expect(await wait(setBack)).toBe(0)
  expect(await wait(async (engine) => (await setBack(engine), engine.$.clock.sleep(6 * minute)))).toBe(1)
  // Another turn ended well since.
  expect(await wait(async (engine) => (await waitForReset(engine.$, ended), asleep(engine)))).toBe(0)
  // Another conversation runs in this window by then.
  const { $ } = limited()
  expect(await wait(asleep, { session: { ...$.session, id: () => Promise.resolve('another') } })).toBe(0)
})

test('where the clock is ahead and the limit still holds, it is tried again a while later and not at once', async () => {
  const { $, submitted, jump } = limited()
  jump(6 * hour)
  await waitForReset($, failed)
  await $.clock.sleep(4 * minute)
  await settle($)
  expect(submitted.length).toBe(0)
  await $.clock.sleep(minute)
  await settle($)
  expect(submitted.length).toBe(1)
})
