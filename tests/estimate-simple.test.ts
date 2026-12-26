// When a work without a plan will be done and what it takes of the week, as the person who types the command reads it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { timeAt } from '../mod/core/time.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { opening } from '../mod/text/due.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { simpleEndTexts as texts } from '../mod/text/estimate-simple.ts'
import { callOf, data, held, inProject, makeCaller, me, recorded, run } from './caller.ts'

const now = Date.parse('2026-01-02T14:02:00Z')
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const clock = (minutes: number): string => at(minutes).slice(11, 16)

/** Minutes against now. Without `end` the work goes on. */
interface Made {
  readonly start: number
  readonly check?: number
  /** When a further wish came into the open session, and when whoever checks it got a message on that. */
  readonly wish?: number
  readonly asked?: number
  readonly end?: number
  readonly week?: readonly [number, number]
  readonly session?: Partial<Work['sessions'][0]>
  readonly plan?: JsonObject
}

function filesOf(name: string, { start, check, wish, asked, end, week = [40, 40], session, plan }: Made): Record<string, string> {
  const folder = `${data}/${name}`
  const usage = { kind: 'usage', session: `${name}-1`, conversation: me, resetsAt: '2026-01-05T00:00:00.000Z', agents: 0 }
  const [first] = recorded.sessions
  const own = { ...first, name: `${name}-1`, start: at(start), end: end === undefined ? null : at(end), conversations: [{ id: me, title: null, since: at(start) }], ...session }
  const readings = [{ at: at(start), when: 'start', percent: week[0] }, ...(end === undefined ? [] : [{ at: at(end), when: 'end', percent: week[1] }])]
  const line = { session: `${name}-1`, conversation: me }
  const later = [
    ...(wish === undefined ? [] : [{ ...line, at: at(wish), kind: 'wentOn', operation: 'open' }]),
    ...(asked === undefined ? [] : [{ ...line, at: at(asked), kind: 'messaged', agent: 'CHECK', round: 2 }]),
  ]
  return {
    [`${folder}/work.json`]: JSON.stringify({ ...recorded, name, end: end === undefined ? null : { at: at(end), how: 'done' }, sessions: [own] }),
    [`${folder}/log/0001.jsonl`]: [...readings.map((one) => ({ ...usage, ...one })), ...later].map((one) => `${JSON.stringify(one)}\n`).join(''),
    ...(check === undefined ? {} : { [`${folder}/agents/CHECK.json`]: JSON.stringify({ name: 'CHECK', session: `${name}-1`, state: 'reported', report: null, job: 'check', rounds: 1, dispatchedAt: at(check) }) }),
    ...(plan === undefined ? {} : { [`${folder}/plan.json`]: JSON.stringify(plan) }),
  }
}

/** Three of the person's own, of 12, 20 and 47 minutes, the check and what it brought 5, 8 and 9 of them. */
const own: readonly Made[] = [
  { start: -500, check: -493, end: -488 },
  { start: -400, check: -388, end: -380, week: [40, 41] },
  { start: -300, check: -262, end: -253 },
]
const plan = { format: 1, sessions: [] }

function folderOf(past: readonly Made[], open: Made | null, { share = 41, holder = me, files = {} }: { readonly share?: number; readonly holder?: string; readonly files?: Record<string, string> } = {}) {
  const works = past.map((one, index) => filesOf(`old-${String(index)}`, one))
  const standing = open === null ? {} : { ...filesOf('shop', open), [held]: JSON.stringify({ conversation: holder, title: 'shop-1', work: 'shop' }) }
  const engine = inProject(makeCaller({ now, files: Object.assign({ '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }, ...works, standing, files) as Record<string, string> }))
  if (open !== null) engine.state.set('heldWork', 'shop')
  const submitted: string[] = []
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
    session: { ...engine.$.session, surfaces: () => Promise.resolve([]), usage: () => Promise.resolve({ rateLimits: [{ kind: 'seven_day', percentUsed: share, resetsAt: '2026-01-05T00:00:00.000Z' }] }) },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  } as unknown as EngineInterface
  return {
    submitted,
    call: async (operation: string, input: JsonObject = {}) => (await answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)).text,
    async type(): Promise<string> {
      const typed = { command: 'orchestra:estimate', args: '', origin: { kind: 'composer' } } as const
      const answer = await answerCommand($, { ...typed, presentation: { isFullscreen: false, columns: 80 } }, run)
      await $.clock.sleep(1)
      return answer?.text ?? ''
    },
  }
}

test('the typed estimate names the end of a work without a plan by the ended ones on this computer, or why it names none', async () => {
  const [building, sent] = [{ start: -10 }, { start: -30, check: -4 }]
  const slept = { start: -2000, check: -1990, end: -990 }
  const cases: readonly (readonly [string, readonly Made[], Made, string])[] = [
    ['building', own, building, `Your last 3 such works mostly took 12 to 47 minutes in all, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 5 to 9 minutes more.`],
    ['building for longer than any', own, { start: -48 }, 'It takes longer than they did, so I name no end. Once it is built'],
    // Sent out at 13:58, so between 14:03 and 14:07 and mostly at 14:06, each told in steps of five minutes.
    ['being checked', own, sent, `Probably done around ${clock(3)}, by ${clock(8)} if it goes as usual.`],
    ['being checked, with one time for the likely and the longest', own, { start: -30, check: -7 }, `Probably done by ${clock(3)} if it goes as usual.`],
    ['checked for longer than any', own, { start: -30, check: -14 }, 'The check and what it brings take longer than usual, so I name no end.'],
    ['one in which the computer slept', [...own, slept], building, 'Your last 4 such works mostly took 12 to 47 minutes in all'],
    ['one of two in which the computer slept', [...own.slice(0, 1), slept], building, 'Your last 2 such works mostly took about 12 minutes in all'],
    ['two that both count', own.slice(0, 2), building, 'Your last 2 such works mostly took 12 to 20 minutes in all'],
    ['one with a plan and one that nobody checked', [...own, { start: -99, check: -98, end: -1, plan }, { start: -99, end: -1 }], building, 'Your last 3 such works'],
    ['too few, one checks', own.slice(0, 1), { start: -10, session: { way: 'simple' } }, `Such works took 1 to 23 minutes in all, mostly under 10, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 1 to 10 minutes more. That goes by trials, until two`],
    ['too few, two check', own.slice(0, 1), { start: -10, session: { way: 'thorough' } }, `Such works took 3 to 29 minutes in all, mostly under 20, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 3 to 20 minutes more. That goes by trials, until two`],
    ['too few, one is checking', [], { start: -30, check: 0, session: { way: 'simple' } }, `Probably done around ${clock(3)}, by ${clock(13)} if it goes as usual. That goes by trials, until two`],
    ['too few, two are checking', [], { start: -30, check: 0, session: { way: 'thorough' } }, `Probably done around ${clock(13)}, between ${clock(3)} and ${clock(23)}. That goes by trials, until two`],
    ['taken up by another conversation', own, { start: -900, session: { conversations: [{ id: 'other', title: null, since: at(-900) }, { id: me, title: null, since: at(-1) }] } }, 'Your last 3 such works mostly took 12 to 47 minutes in all. Once it is built'],
    ['nobody checks it', own, { start: -3, session: { way: 'quick' } }, texts.quick],
    ['stopped', own, { ...sent, session: { stoppedAt: at(-1) } }, estimateTexts.noEndNow({ kind: 'stopped' })],
  ]
  for (const [name, past, open, says] of cases) {
    const folder = folderOf(past, open)
    expect([name, await folder.type()]).toEqual([name, expect.stringContaining(says)])
    expect([name, folder.submitted]).toEqual([name, name === 'stopped' ? [] : [`${opening} ${texts.look}`]])
  }
})

test('the typed estimate says that nobody looks over a plan of which nothing is left to build', async () => {
  const item = { id: 'S1', title: 'The till', paths: ['a.ts'], requirements: [], premises: [] }
  for (const [landed, isSaid] of [[{ landed: '4d5e6f7' }, true], [{}, false]] as const) {
    const said = await folderOf([], { start: -10, plan: { ...plan, items: [{ ...item, ...landed }] } }).type()
    expect([isSaid, said.endsWith(estimateTexts.nobodyLooks)]).toEqual([isSaid, isSaid])
  }
})

test('the weekly stop holds back the end of a work whose check is still to go out, and of no other', async () => {
  const waiting = { [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify({ id: 'L-1', at: at(-3), event: 'open', kind: 'dispatch', text: 'Dispatch CHECK-2', holder: 'coordinator', trigger: 'reset', agent: 'CHECK-2' })}\n` }
  const cases: readonly (readonly [string, Made, Record<string, string>, string])[] = [
    ['no check yet', { start: -10 }, {}, 'There is no end to tell now'],
    ['a second one waits', { start: -30, check: -4 }, waiting, 'There is no end to tell now'],
    ['the check is out', { start: -30, check: -4 }, {}, 'Probably done around'],
    ['a wish came since', { start: -30, check: -14, wish: -5 }, {}, 'There is no end to tell now'],
    ['a wish came since, and its check is out', { start: -30, check: -14, wish: -5, asked: -4 }, {}, 'Probably done around'],
    ['nobody checks it', { start: -3, session: { way: 'quick' } }, {}, texts.quick],
  ]
  for (const [name, open, files, says] of cases) {
    const folder = folderOf(own, open, { share: 94, files })
    expect([name, await folder.call('estimate')]).toEqual([name, expect.stringContaining(says)])
    expect([name, (await folder.call('status')).includes('Probably done around')]).toEqual([name, name.endsWith('check is out')])
  }
})

test('it says what the work and the last ones took of the week, in the whole points that the account gives', async () => {
  const cases: readonly (readonly [number, readonly Made[], string])[] = [
    [40, own, 'less than 1 % of your week was used, with all else you used Claude for. The last 3 took about 1 % of the week together.'],
    [43, own.toSpliced(1, 1), 'about 3 % of your week was used, with all else you used Claude for. The last 2 took less than 1 % of the week each.'],
  ]
  for (const [share, past, says] of cases) expect(await folderOf(past, { start: -10 }, { share }).type()).toContain(says)
})

test('Claude reads the same end by a call and in status, and a start says beforehand what such works took', async () => {
  const folder = folderOf(own, { start: -30, check: -4 })
  for (const operation of ['estimate', 'status']) expect([operation, await folder.call(operation)]).toEqual([operation, expect.stringContaining('Probably done around')])
  expect(folder.submitted).toEqual([])
  // Before the check there is no moment to name.
  expect(await folderOf(own, { start: -10 }).call('status')).not.toContain('such works')
  const elsewhere = folderOf(own, { start: -30, check: -4 }, { holder: 'other' })
  expect([await elsewhere.type(), elsewhere.submitted]).toEqual([expect.stringContaining(estimateTexts.notFromHere), []])
  for (const input of [{}, { new: true }] as readonly JsonObject[]) {
    expect(await folderOf(own, null).call('begin', input)).toContain('Their last 3 such works mostly took 12 to 47 minutes. The last 3 took about 1 % of the week together.')
    expect(await folderOf([], null).call('begin', input)).toContain(
      'In trials such works took 1 to 23 minutes, mostly under 10, where one agent checks, and 3 to 29 minutes, mostly under 20, where two do. Tell them only the one for the level you choose. Say nothing of their week',
    )
  }
})
