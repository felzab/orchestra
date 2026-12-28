// The line at the end of a turn that names what is due, and that each thing is named once.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { type DueFacts, nameDue } from '../mod/core/due.ts'
import type { Helper, LedgerEntry, LogLine, Session } from '../mod/core/records.ts'
import { dueLine } from '../mod/events/due.ts'
import { makeScope } from '../mod/events/session.ts'
import { findLiveSession } from '../mod/io/holder.ts'
import { dueTexts } from '../mod/text/due.ts'
import { data, held, makeCaller, me, recorded, run } from './caller.ts'

const at = '2026-01-02T12:00:00+01:00'
const session = recorded.sessions[0] as Session
const helper = (name: string, state: Helper['state']): Helper => ({ name, session: session.name, state, report: null, job: 'check' })
const entry = (id: string, kind: string, given: Partial<LedgerEntry> = {}): LedgerEntry => ({
  ...{ id, at, kind, text: `Text of ${id}`, holder: 'coordinator' },
  ...given,
})
const left = (isOn: boolean): LogLine => ({ at, kind: 'away', session: session.name, conversation: me, isOn })

const base: DueFacts = { session, isWeekHeld: false, isAway: false, helpers: [], running: [], entries: [], log: [] }
const lineOf = (facts: Partial<DueFacts>): string | null => nameDue({ ...base, ...facts }, []).line

const reset = entry('L-1', 'dispatch', { trigger: 'reset', agent: 'CHECK' })
const lifted = entry('L-2', 'dispatch', { trigger: 'go-on', agent: 'CHECK' })
const slot = entry('L-3', 'dispatch', { trigger: 'slot', agent: 'CHECK' })
const answered = entry('L-4', 'action', { trigger: 'reported:CHECK' })
const failed = entry('L-5', 'action', { trigger: 'reported:CHECK-2' })
const pending = entry('L-6', 'action', { trigger: 'reported:CHECK-3' })
const ofAgent = entry('L-7', 'question', { agent: 'CHECK' })
const toPerson = entry('L-8', 'question', { holder: 'person' })
const asked = entry('L-9', 'question', { holder: 'person', askedAt: at })
const plain = entry('L-10', 'step')
const helpers = [helper('CHECK', 'reported'), helper('CHECK-2', 'failed'), helper('CHECK-3', 'running')]
const all = [reset, lifted, slot, answered, failed, pending, ofAgent, toPerson, asked, plain]

test('the line names each thing whose time has come, in one order, and no other', () => {
  const says = (...sentences: readonly string[]) => [dueTexts.opening, ...sentences].join(' ')
  const ofReset = dueTexts.entry('L-1', dueTexts.weekFree, reset.text)
  const ofLift = dueTexts.entry('L-2', dueTexts.wentOn, lifted.text)
  const ofSlot = dueTexts.entry('L-3', dueTexts.slotFree, slot.text)
  const ofAnswer = dueTexts.entry('L-4', dueTexts.reported('CHECK'), answered.text)
  const ofEnd = dueTexts.entry('L-5', dueTexts.unreported('CHECK-2'), failed.text)
  const ofQuestion = dueTexts.question('L-7', 'CHECK', true)
  const cases: readonly (readonly [string, Partial<DueFacts>, string | null])[] = [
    ['nothing', { entries: [pending, asked, plain] }, null],
    ['no agent runs', {}, says(ofReset, ofLift, ofSlot, ofAnswer, ofEnd, ofQuestion, dueTexts.unasked(1))],
    // Its end names what waits for a free place.
    ['an agent runs', { running: ['CHECK-3'] }, says(ofReset, ofLift, ofAnswer, ofEnd, ofQuestion, dueTexts.unasked(1))],
    ['the agent that asked runs', { running: ['CHECK'], entries: [ofAgent] }, says(dueTexts.question('L-7', 'CHECK', false))],
    ['the week holds new agents', { isWeekHeld: true }, says(ofAnswer, ofEnd, ofQuestion, dueTexts.unasked(1))],
    ['the person stopped the work', { session: { ...session, stoppedAt: at } }, says(ofQuestion)],
    ['the person is away', { isAway: true, running: ['CHECK-3'], entries: [toPerson] }, null],
    ['two questions to the person', { entries: [toPerson, { ...toPerson, id: 'L-11' }] }, says(dueTexts.unasked(2))],
  ]
  for (const [name, facts, says] of cases) expect([name, lineOf({ entries: all, helpers, ...facts })]).toEqual([name, says])
})

test('a work that lies still while the person is away is taken up again, once for each time they leave', () => {
  const away = { isAway: true, log: [left(true)] }
  expect(lineOf(away)).toBe(`${dueTexts.opening} ${dueTexts.alone}`)
  const silences: readonly Partial<DueFacts>[] = [
    { isAway: false },
    { running: ['CHECK'] },
    { isWeekHeld: true },
    { session: { ...session, stoppedAt: at } },
    { session: { ...session, end: at } },
    { log: null },
  ]
  for (const silent of silences) expect([silent, lineOf({ ...away, ...silent })]).toEqual([silent, null])
  const first = nameDue({ ...base, ...away }, [])
  expect(nameDue({ ...base, ...away }, first.told).line).toBeNull()
  expect(nameDue({ ...base, isAway: true, log: [left(true), left(false), left(true)] }, first.told).line).toContain(dueTexts.alone)
})

test('each thing is named once, and again once its own state has changed', () => {
  const facts = { ...base, helpers, entries: [toPerson, answered] }
  const first = nameDue(facts, ['of the week'])
  expect(nameDue(facts, first.told)).toEqual({ line: null, told: first.told })
  // What another text noted there stays.
  expect(first.told).toContain('of the week')
  const second = nameDue({ ...facts, entries: [toPerson, answered, { ...toPerson, id: 'L-11' }] }, first.told)
  expect(second.line).toBe(`${dueTexts.opening} ${dueTexts.unasked(2)}`)
  // One that was no longer due in between is named anew.
  expect(nameDue(facts, nameDue({ ...facts, entries: [] }, second.told).told).line).toBe(first.line)
})

test("a turn's end reads what is due from the work's files, and notes what it named", async () => {
  const lines = (...all: readonly object[]) => all.map((one) => `${JSON.stringify(one)}\n`).join('')
  const { $, state } = makeCaller({
    files: {
      [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, away: { since: at } }),
      [`${data}/shop/agents/CHECK.json`]: JSON.stringify(helpers[0]),
      [`${data}/shop/ledger/0001.jsonl`]: lines({ ...answered, event: 'open' }, { ...plain, event: 'open' }),
      [`${data}/shop/log/0001.jsonl`]: lines(left(true)),
    },
  })
  state.set('heldWork', 'shop')
  const own = { ...$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
  const scope = await makeScope(own, run)
  const live = await findLiveSession(own, scope)
  if (live === null) throw new Error('no session is live')
  const line = `${dueTexts.opening} ${dueTexts.entry('L-4', dueTexts.reported('CHECK'), answered.text)} ${dueTexts.alone}`
  expect(await dueLine(own, scope, live)).toBe(line)
  expect(await dueLine(own, scope, live)).toBeNull()
})
