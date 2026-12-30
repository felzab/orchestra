// What Claude is told as the week moves, and what goes on after the reset.
import type { SessionMeasureInput, TurnCompleteInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { noteTurn, noteWeek, waitForReset } from '../mod/events/week.ts'
import { whyHeld } from '../mod/io/week-held.ts'
import { awayTexts } from '../mod/text/away.ts'
import { opening, weekTexts } from '../mod/text/week.ts'
import { data, makeCaller } from './caller.ts'
import { now, settle, standIn } from './engine.ts'

const hour = 3_600_000
const ended: TurnCompleteInput = { answer: 'done', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' }

function sit(share: number, { settings = {}, work = {}, hours = 5 }: { settings?: object; work?: Partial<Work>; hours?: number } = {}) {
  const engine = makeCaller({ work, files: { [`${data}/my-settings.json`]: JSON.stringify({ usageStopPercent: 80, ...settings }) } })
  const week = (percentUsed: number) => ({ kind: 'seven_day' as const, percentUsed, resetsAt: new Date(now + hours * hour).toISOString() })
  const rateLimits = [week(share)]
  const $ = standIn(engine.$, { session: { usage: () => Promise.resolve({ rateLimits }) } })
  const measured: SessionMeasureInput = { context: { window: 1_000_000 }, rateLimits, changed: ['rateLimits'] }
  return { ...engine, $, measured, move: (percent: number) => rateLimits.splice(0, 1, week(percent)) }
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
})

test('nothing is said below the stop, of a work that is stopped or over, and on an account without a week', async () => {
  const at = new Date(now).toISOString()
  for (const { $, appended, measured } of [sit(79), sit(81, { work: { stoppedAt: at } }), sit(81, { work: { endedAt: at } })]) {
    await noteWeek($, measured)
    expect(appended).toEqual([])
  }
  // Once the week has begun anew the work waits for the person, and nothing is to be stopped.
  const anew = sit(1)
  anew.state.set('waitsForPerson', 81)
  await noteWeek(anew.$, anew.measured)
  expect(anew.appended).toEqual([])
  const { $, appended, measured, steps } = sit(81)
  await noteWeek($, { ...measured, rateLimits: [{ kind: 'five_hour', percentUsed: 99 }] })
  expect([appended, steps]).toEqual([[], []])
})

test('what follows the reset is told by how far it lies and by what the person set', () => {
  const at = new Date(now + hour).toISOString()
  const stand = { share: 81, stop: 80, resetsAt: at, continueAfterReset: false, untilReset: hour }
  const texts = [
    [stand, 'say now that I should go on by myself then', '"set" as {"continueAfterReset":true}'],
    [{ ...stand, continueAfterReset: true }, 'I go on by myself once the week has begun anew', '"set" as {"continueAfterReset":false}'],
    [{ ...stand, continueAfterReset: true, untilReset: null }, 'That is more than a day away, so I do not go on by myself', 'write me a message here'],
  ] as const
  for (const [one, ...parts] of texts) for (const part of parts) expect(weekTexts.stopBuilding('shop', one)).toContain(part)
})

test('behind the five-hour limit the work of somebody who is away goes on five minutes after the reset, where nothing else began', async () => {
  const at = new Date(now).toISOString()
  const failed = { ...ended, reason: 'error' } as TurnCompleteInput
  type Limited = Omit<ReturnType<typeof sit>, 'measured' | 'move'>
  const limited = (share = 10, work: Partial<Work> = { awaySince: at }, percentUsed = 100, resetsAt: string | undefined = new Date(now + hour).toISOString()): Limited => {
    const engine = sit(share, { work })
    const rateLimits = [...engine.measured.rateLimits, { kind: 'five_hour', percentUsed, ...(resetsAt === '' ? {} : { resetsAt }) }]
    return { ...engine, $: standIn(engine.$, { session: { usage: () => Promise.resolve({ rateLimits }) } }) }
  }
  const change = (work: Partial<Work>) => ({ files, record }: Limited) =>
    void files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), ...work }))
  const nothing = () => undefined
  const cases: readonly (readonly [string, Limited, TurnCompleteInput, (engine: Limited) => void, boolean])[] = [
    ['away', limited(), failed, nothing, true],
    ['a turn that ended well', limited(), ended, nothing, false],
    ['here', limited(10, {}), failed, nothing, false],
    ['another error', limited(10, { awaySince: at }, 99), failed, nothing, false],
    ['no time of the reset', limited(10, { awaySince: at }, 100, ''), failed, nothing, false],
    ['held by the week', limited(81), failed, nothing, false],
    ['back since', limited(), failed, change({ awaySince: null }), false],
    ['stopped since', limited(), failed, change({ stoppedAt: at }), false],
    ['a turn began since', limited(), failed, () => { noteTurn({ text: '', turnId: 'by Claude Code' }) }, false],
    ["an agent's turn began since", limited(), failed, () => { noteTurn({ text: '', turnId: 't9', agentId: 'a1' }) }, true],
  ]
  for (const [what, engine, turn, meanwhile, isGoingOn] of cases) {
    const { $, submitted } = engine
    await waitForReset($, turn)
    meanwhile(engine)
    await $.clock.sleep(hour + 4 * 60_000)
    await settle($)
    expect([what, submitted]).toEqual([what, []])
    await $.clock.sleep(60_000)
    await settle($)
    expect([what, submitted]).toEqual([what, isGoingOn ? [`${opening} ${awayTexts.alone}`] : []])
  }
})

test('after the reset the work goes on by itself where the person lets it, and else not', async () => {
  const goesOn = { settings: { continueAfterReset: true } }
  const at = new Date(now).toISOString()
  type Case = readonly [string, ReturnType<typeof sit>, (engine: ReturnType<typeof sit>) => void, boolean]
  const nothing = () => undefined
  const cases: readonly Case[] = [
    ['by their setting', sit(81, goesOn), nothing, true],
    ['for this work alone', sit(81, { work: { settings: { continueAfterReset: true } } }), nothing, true],
    ['not by their setting', sit(81), nothing, false],
    ['below the stop', sit(79, goesOn), nothing, false],
    ['more than a day ahead', sit(81, { ...goesOn, hours: 25 }), nothing, false],
    ['changed since', sit(81, goesOn), ({ files }) => files.set(`${data}/my-settings.json`, '{"usageStopPercent": 80}'), false],
    ['stopped since', sit(81, goesOn), ({ files, record }) => files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), stoppedAt: at })), false],
    ['ended since', sit(81, goesOn), ({ files, record }) => files.set(`${data}/works/shop/work.json`, JSON.stringify({ ...record(), endedAt: at })), false],
  ]
  for (const [what, engine, meanwhile, isGoingOn] of cases) {
    const { $, submitted } = engine
    // Each turn's end sets it anew, and the end of an agent's turn does not take it back.
    await waitForReset($, ended)
    await waitForReset($, ended)
    await waitForReset($, { ...ended, agentId: 'a1' })
    meanwhile(engine)
    await $.clock.sleep(5 * hour)
    await settle($)
    expect([what, submitted]).toEqual([what, []])
    await $.clock.sleep(60_000 + 20 * hour)
    await settle($)
    expect([what, submitted]).toEqual([what, isGoingOn ? [`${opening} ${weekTexts.begun}`] : []])
  }
})
