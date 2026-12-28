// When a work without a plan will be done and what it takes of the week, as the person who types the command reads it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { timeAt } from '../mod/core/time.ts'
import type { LastWork } from '../types/index.d.ts'
import { answerCommand } from '../mod/events/command.ts'
import { readTier } from '../mod/io/plan-tier.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { opening } from '../mod/text/due.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { simpleEndTexts as texts } from '../mod/text/estimate-simple.ts'
import { simpleTexts } from '../mod/text/simple.ts'
import { callOf, data, held, inProject, makeCaller, me, recorded, run } from './caller.ts'
import { loadLimit } from './engine.ts'

const now = new Date(2026, 0, 2, 14, 2).getTime()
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
  /** How many agents its session had sent out by its end. */
  readonly sent?: number
  readonly workspace?: string
  readonly session?: Partial<Work['sessions'][0]>
  readonly plan?: JsonObject
}

function filesOf(name: string, { start, check, wish, asked, end, week = [40, 40], sent = 0, workspace = '/shop', session, plan }: Made): Record<string, string> {
  const folder = `${data}/${name}`
  const usage = { kind: 'usage', session: `${name}-1`, conversation: me, resetsAt: '2026-01-05T00:00:00.000Z', agents: 0 }
  const [first] = recorded.sessions
  const own = { ...first, name: `${name}-1`, start: at(start), end: end === undefined ? null : at(end), conversations: [{ id: me, title: null, since: at(start) }], ...session }
  const readings = [{ at: at(start), when: 'start', percent: week[0] }, ...(end === undefined ? [] : [{ at: at(end), when: 'end', percent: week[1], agents: sent }])]
  const line = { session: `${name}-1`, conversation: me }
  const later = [
    ...(wish === undefined ? [] : [{ ...line, at: at(wish), kind: 'wentOn', operation: 'open' }]),
    ...(asked === undefined ? [] : [{ ...line, at: at(asked), kind: 'messaged', agent: 'CHECK', round: 2 }]),
  ]
  return {
    [`${folder}/work.json`]: JSON.stringify({ ...recorded, name, workspace, end: end === undefined ? null : { at: at(end), how: 'done' }, sessions: [own] }),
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

function folderOf(past: readonly Made[], open: Made | null, { share = 41, holder = me, files = {}, kept }: { readonly share?: number | 'none'; readonly holder?: string; readonly files?: Record<string, string>; readonly kept?: LastWork } = {}) {
  const works = past.map((one, index) => filesOf(`old-${String(index)}`, one))
  const standing = open === null ? {} : { ...filesOf('shop', open), [held]: JSON.stringify({ conversation: holder, title: 'shop-1', work: 'shop' }) }
  const engine = inProject(makeCaller({ now, files: Object.assign({ '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }, ...works, standing, files) as Record<string, string> }))
  if (open !== null) engine.state.set('heldWork', 'shop')
  if (kept !== undefined) engine.state.set('reckonedBy', kept)
  const submitted: string[] = []
  const running: string[] = []
  const $ = {
    ...engine.$,
    plugin: { name: 'orchestra', root: '/plugin' },
    agent: { list: () => Promise.resolve(running.map((name) => ({ id: `a-${name}`, name, status: 'running' }))) },
    session: { ...engine.$.session, surfaces: () => Promise.resolve([]), usage: () => Promise.resolve({ rateLimits: share === 'none' ? [] : [{ kind: 'seven_day', percentUsed: share, resetsAt: '2026-01-05T00:00:00.000Z' }], promptCache: {} }) },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  } as unknown as EngineInterface
  return {
    ...{ submitted, running, files: engine.files, git: (...args: readonly string[]): string => engine.made.run('/shop', args).stdout.trim() },
    call: async (operation: string, input: JsonObject = {}) => (await answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)).text,
    async type(command = 'estimate'): Promise<string> {
      const typed = { command: `orchestra:${command}`, args: '', origin: { kind: 'composer' } } as const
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
    ['building since yesterday', own, { start: -1440 }, `and this one began yesterday around ${clock(-1440)}. It takes longer`],
    // Sent out at 13:58, so between 14:03 and 14:07 and mostly at 14:06, each told in steps of five minutes.
    ['being checked', own, sent, `Probably done around ${clock(3)}, by ${clock(8)} if it goes as usual.`],
    ['being checked, with one time for the likely and the longest', own, { start: -30, check: -7 }, `Probably done by ${clock(3)} if it goes as usual.`],
    ['checked for longer than any', own, { start: -30, check: -14 }, 'The check and what it brings take longer than usual, so I name no end.'],
    ['one in which the computer slept', [...own, slept], building, 'Your last 4 such works mostly took 12 to 47 minutes in all'],
    ['one of two in which the computer slept', [...own.slice(0, 1), slept], building, 'Your last 2 such works mostly took about 12 minutes in all'],
    ['two that both count', own.slice(0, 2), building, 'Your last 2 such works mostly took 12 to 20 minutes in all'],
    ['one with a plan and one that nobody checked', [...own, { start: -99, check: -98, end: -1, plan }, { start: -99, end: -1 }], building, 'Your last 3 such works'],
    ['too few, one checks', own.slice(0, 1), { start: -10, session: { way: 'simple' } }, `Such works took 1 to 40 minutes in all, mostly under 10, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 1 to 27 minutes more. That goes by trials, until two`],
    ['too few, two check', own.slice(0, 1), { start: -10, session: { way: 'thorough' } }, `Such works took 3 to 44 minutes in all, mostly under 20, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 3 to 32 minutes more. That goes by trials, until two`],
    ['too few, one is checking', [], { start: -30, check: 0, session: { way: 'simple' } }, `Probably done around ${clock(3)}, by ${clock(28)} if it goes as usual. That goes by trials, until two`],
    ['too few, two are checking', [], { start: -30, check: 0, session: { way: 'thorough' } }, `Probably done around ${clock(13)}, between ${clock(3)} and ${clock(33)}. That goes by trials, until two`],
    ['taken up by another conversation', own, { start: -900, session: { conversations: [{ id: 'other', title: null, since: at(-900) }, { id: me, title: null, since: at(-1) }] } }, 'Your last 3 such works mostly took 12 to 47 minutes in all. Once this one is built'],
    ['nobody checks it', own, { start: -3, session: { way: 'quick' } }, texts.quick],
    ['stopped', own, { ...sent, session: { stoppedAt: at(-1) } }, estimateTexts.noEndNow({ kind: 'stopped' })],
  ]
  for (const [name, past, open, says] of cases) {
    const folder = folderOf(past, open)
    const said = await folder.type()
    expect([name, said]).toEqual([name, expect.stringContaining(says)])
    expect([name, said.includes(texts.toldBefore)]).toEqual([name, false])
    expect([name, folder.submitted]).toEqual([name, name === 'stopped' ? [] : [`${opening} ${texts.look}`]])
  }
})

/** At this minute against now: so many lines were built, this agent was sent out, or answered, or a wish came. */
type Step = readonly [number, 'built', number] | readonly [number, 'locked', number] | readonly [number, 'sent' | 'answered' | 'wished', string]

/** A work in Git of which this much was built and checked. An agent that has not answered is still at it. */
function inParts(steps: readonly Step[], { share = 41, start = -200, holder = me, isLater = false } = {}) {
  const folder = folderOf(own, { start }, { share, holder })
  const { files, running, git } = folder
  const work = JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work
  const before = work.sessions.map((one) => ({ ...one, name: 'shop-0', end: at(start) }))
  const sessions = [...(isLater ? before : []), ...work.sessions.map((one) => ({ ...one, branch: 'main', isBranchOurs: false, beganAt: git('rev-parse', 'HEAD') }))]
  files.set(`${data}/shop/work.json`, JSON.stringify({ ...work, sessions }))
  for (const [index, [minutes, what, which]] of steps.entries()) {
    if (what === 'built' || what === 'locked') {
      files.set(`/shop/${what === 'built' ? `${String(index)}.ts` : 'pnpm-lock.yaml'}`, `line of ${String(index)}\n`.repeat(which))
      git('add', '-A')
      git('commit', '-m', 'more')
    } else if (what === 'sent') {
      running.push(which)
      files.set(`${data}/shop/agents/${which}.json`, JSON.stringify({ name: which, session: 'shop-1', state: 'running', report: null, agentId: `a-${which}`, job: 'check', rounds: 1, dispatchedAt: at(minutes) }))
    } else if (what === 'wished') {
      const log = `${data}/shop/log/0001.jsonl`
      files.set(log, `${files.get(log) ?? ''}${JSON.stringify({ session: 'shop-1', conversation: me, at: at(minutes), kind: 'wentOn', operation: 'open' })}\n`)
    } else {
      running.splice(running.indexOf(which), 1)
      files.set(`${data}/shop/reports/${which}.1.json`, JSON.stringify({ name: which, round: 1, at: at(minutes), commit: git('rev-parse', 'HEAD'), unstructured: 'A sum is 2 cents short.' }))
    }
  }
  return folder
}

test('a work built in parts names no end that is only that of the part checked last, and a large one has Claude name it by what is measured', { timeoutMs: loadLimit }, async () => {
  const usual = `robably done around ${clock(3)}, by ${clock(8)} if it goes as usual.`
  const soFar = `The check of what stands so far, with what it brings, is p${usual} I cannot tell whether more is built after it.`
  const measured = (lines: string, began = `around ${clock(-200)}, 3.5 hours`): string =>
    `The work began ${began} ago, and ${lines} changed lines, not counting lock files, are committed so far. The time since includes every pause, as while the computer slept, a question waited, the work was stopped or the week was used up.`
  const byClaude = (lines: string): string =>
    `${measured(lines)} Where they ask how long it takes, name first one rough time when it will be done, with an earliest and a latest, as a guess; in a work in stages that of this stage, and say so. Then say in half a sentence what it rests on. Reckon it from what is still open of what was agreed for it and from the pace so far without such pauses, with the check and what it brings behind it.`
  const building = `Your last 3 such works mostly took 12 to 47 minutes in all, and this one began at ${clock(-200)}. It takes longer than they did, so I name no end. Once it is built, the check and what it brings mostly take 5 to 9 minutes more. Where you told them a longer time for what is being built now, name one rough end by that instead, as a guess, counted from its start and with each pause since then added; where that has passed, say so and name a new one from what is still open.`
  const first: readonly Step[] = [[-150, 'built', 900], [-100, 'sent', 'CHECK'], [-90, 'answered', 'CHECK']]
  const second: readonly Step[] = [[-9, 'built', 900], [-4, 'sent', 'CHECK'], [-2, 'answered', 'CHECK'], [-1, 'built', 301]]
  /** What `estimate` says, and whether `status` says it too, which is silent on the end while more of a small work is being built. */
  const cases: readonly (readonly [string, readonly Step[], string, boolean])[] = [
    ['one part, its repair under way', [[-9, 'built', 900], [-4, 'sent', 'CHECK'], [-2, 'answered', 'CHECK'], [-1, 'built', 300]], `P${usual}`, true],
    ['the second part is being built', second, byClaude('1,201'), false],
    ['the check of the second part is out', [...first, [-9, 'built', 800], [-4, 'sent', 'CHECK-2']], soFar, true],
    ['that one has answered', [...first, [-9, 'built', 800], [-4, 'sent', 'CHECK-2'], [-2, 'answered', 'CHECK-2'], [-1, 'built', 20]], soFar, true],
    ['that one answered long ago', [...first, [-40, 'built', 800], [-30, 'sent', 'CHECK-2'], [-20, 'answered', 'CHECK-2']], byClaude('1,700'), true],
    // Of so many lines the times of small works say nothing, whether a check is out or not.
    ['many lines are built and nobody checks them yet', [[-9, 'built', 2500]], byClaude('2,500'), true],
    ['one line fewer is', [[-9, 'built', 2499]], building, false],
    ['a lock file came with it', [[-10, 'built', 2499], [-9, 'locked', 6000]], building, false],
    ['the check of many lines is out', [[-9, 'built', 2500], [-4, 'sent', 'CHECK']], byClaude('2,500'), true],
    ['that of one line fewer is', [[-9, 'built', 2499], [-4, 'sent', 'CHECK']], `P${usual}`, true],
    ['the check of a part is out behind which many lines stand', [...first, [-9, 'built', 1600], [-4, 'sent', 'CHECK-2']], byClaude('2,500'), true],
    ['that of one line fewer in all is', [...first, [-9, 'built', 1599], [-4, 'sent', 'CHECK-2']], soFar, true],
    // What a check saw before the last wish is no part of what that one brought.
    ['a small wish came into a large work', [[-150, 'built', 2500], [-100, 'sent', 'CHECK'], [-90, 'answered', 'CHECK'], [-20, 'wished', 'a colour'], [-9, 'built', 400]], building, false],
    ['a large wish came into a large work', [[-150, 'built', 2500], [-100, 'sent', 'CHECK'], [-90, 'answered', 'CHECK'], [-20, 'wished', 'a colour'], [-9, 'built', 2600]], byClaude('5,100'), true],
  ]
  for (const [name, steps, says, isInStatus] of cases) {
    const folder = inParts(steps)
    expect([name, (await folder.call('estimate')).split('\n\n')[1]]).toEqual([name, says])
    expect([name, (await folder.call('status')).includes(`\n- ${says}\n`)]).toEqual([name, isInStatus])
  }
  // Whoever types a command reads what is measured, and who names the end: Claude by itself only behind `estimate`.
  const since = measured('6,000', `yesterday around ${clock(-1440)}, 24 hours`)
  const large = (holder = me, isLater = false) => inParts([[-9, 'built', 6000], [-4, 'sent', 'CHECK']], { start: -1440, holder, isLater })
  const there = `${since} For a rough time, ask Claude in the conversation the work belongs to how long it still takes.`
  expect(await large().type()).toContain(`${since} Claude now names a rough time for the end.`)
  expect(await large().type('status')).toContain(`it checks the work. ${since} For a rough time, ask Claude how long it still takes.`)
  // Where the work does not go on, no turn of Claude's follows, and Claude knows nothing of it.
  for (const command of ['estimate', 'status']) expect([command, await large('other').type(command)]).toEqual([command, expect.stringContaining(there)])
  const later = await large(me, true).type()
  for (const says of [since.replace('The work', 'This part of the work'), 'Since this part of the work began, about 1 % of your week was used']) expect(later).toContain(says)
  // The check of the second part is still to go out, so the weekly stop holds it back.
  expect(await inParts(second, { share: 94 }).call('estimate')).toContain('There is no end to tell now')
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
    [40, own, 'less than 1 % of your week was used, with all else you used Claude for. The last 3 such works took about 1 % of the week together.'],
    [43, own.toSpliced(1, 1), 'about 3 % of your week was used, with all else you used Claude for. The last 2 such works took less than 1 % of the week each.'],
  ]
  for (const [share, past, says] of cases) expect(await folderOf(past, { start: -10 }, { share }).type()).toContain(says)
})

test('the end tells Claude what the work took of the week, for a person who asks', async () => {
  const asked = simpleTexts.ifAsked(texts.ofWeek(3, false))
  for (const [share, isSaid] of [[43, true], ['none', false]] as const) {
    const said = await folderOf([], { start: -10, session: { way: 'quick' } }, { share }).call('end')
    expect([share, said.includes(simpleTexts.onlyWords), said.includes(asked)]).toEqual([share, true, isSaid])
  }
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
    expect(await folderOf(own, null).call('begin', input)).toContain('Their last 3 such works mostly took 12 to 47 minutes. In trials a whole new look or a workbook took up to 40 minutes, and up to 44 where two agents check: name that instead for such a work where theirs were shorter. For a far larger work name instead')
    expect(await folderOf([], null).call('begin', input)).toContain(
      'In trials such works took 1 to 40 minutes, mostly under 10, where one agent checks, and 3 to 44 minutes, mostly under 20, where two do. The longest were a whole new look and a workbook, so name the upper end alone for such a work. Tell them only the one for the level you choose, as it stands and with no guess of your own.',
    )
  }
})

/** Has Claude Code name this plan of the account, `null` for none. */
async function setPlan(planTier: string | null): Promise<void> {
  const asked = () => Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ planTier }), stderr: '' })
  await readTier({ ...makeCaller({}).$, process: { run: asked } } as unknown as EngineInterface, true)
}

test('a start says for a work without a plan how long it takes and how much of the week by their own, and by three large works and their plan where these are too few or too small', async () => {
  const opening = 'Reckoned from three works, one of about 6,400 to 28,700 changed lines takes about 0.5 to 6.4 % of a week on Ultra, and for its size the most where several agents check.'
  const order = (share: string): string =>
    ` A smaller one takes less and a larger one more, in proportion to its size: 50,000 changed lines would take about ${share} % of a week on their plan. ` +
    'Tell them, as a rough guess from three works, what that makes of their week for the size you expect; below 1 % say "less than 1 %".'
  const left = (stop: number): string =>
    ` 41 % of this week is used, and the work stops at ${String(stop)} %. Where it needs more than is left until then, say so in that question and ask beside it which part comes first.`
  const nobody = 'Say nothing of their week, since nobody can tell how much their plan holds.'
  const trials = 'In trials such works took 1 to 40 minutes, mostly under 10, where one agent checks, and 3 to 44 minutes, mostly under 20, where two do. The longest were a whole new look and a workbook, so name the upper end alone for such a work. Tell them only the one for the level you choose, as it stands and with no guess of your own.'
  const newLook = 'In trials a whole new look or a workbook took up to 40 minutes, and up to 44 where two agents check: name that instead for such a work where theirs were shorter.'
  const large =
    'For a far larger work name instead, as a rough guess from three works, the 47 to 467 minutes that about 6,400 to 28,700 changed lines took, the longest where several agents checked. ' +
    'A still larger one takes longer in proportion to its size: 50,000 changed lines would take some 6 to 15 hours. Say of such a one that this is reckoned from those three works and that nobody has built one that large this way.'
  const forLarger = (share: string, ofLarger: string): string =>
    'For a work far larger than those, tell them instead what this makes for its size, as a rough guess from three works: about 6,400 to 28,700 changed lines take ' +
    `about ${share} % of a week on their plan, and 50,000 would take about ${ofLarger} %.`
  // Without a reading of the week they say how long such a work takes alone.
  const unread = Object.fromEntries(own.map((_, index) => [`${data}/old-${String(index)}/log/0001.jsonl`, '']))
  const cases: readonly (readonly [string, string | null, readonly Made[], number | 'none', string, Record<string, string>?])[] = [
    ['Ultra', 'max_20x', [], 41, `${texts.beforeYes} ${trials} ${large} ${opening}${order('4 to 11')}${left(95)}`],
    ['Max', 'max_5x', [], 41, `${opening} By Anthropic's own figures a week on Max holds half as much as one on Ultra. So on their plan it takes about 1.1 to 13 %.${order('9 to 22')}${left(80)}`],
    ['Pro', 'pro', [], 41, `${opening} By Anthropic's own figures a week on Pro holds a tenth as much as one on Ultra. So on their plan it takes about 5.4 to 64 %.${order('43 to 111')}${left(80)}`],
    ['no plan known', null, [], 41, `${trials} ${large} ${nobody}`],
    ['no weekly limit', 'pro', [], 'none', `${trials} ${large}`],
    ['their own say how long alone', 'max_20x', own, 41, `Their last 3 such works mostly took 12 to 47 minutes. ${newLook} ${large} ${opening}${order('4 to 11')}${left(95)}`, unread],
    ['two of their own say it, on Ultra', 'max_20x', own.slice(0, 2), 41, `${texts.beforeYes} Their last 2 such works mostly took 12 to 20 minutes. ${newLook} ${large} The last 2 such works took about 1 % of the week together. ${forLarger('0.5 to 6.4', '4 to 11')}${left(95)}`],
    ['their own say it, on Pro', 'pro', own, 41, `The last 3 such works took about 1 % of the week together. ${forLarger('5.4 to 64', '43 to 111')}${left(80)}`],
    ['their own say it, with no plan known', null, own, 41, `${large} The last 3 such works took about 1 % of the week together.`],
    ['their own, and no weekly limit any more', 'pro', own, 'none', `Their last 3 such works mostly took 12 to 47 minutes. ${newLook} ${large}`],
  ]
  for (const [name, planTier, past, share, says, files] of cases) {
    await setPlan(planTier)
    const said = (await folderOf(past, null, { share, files }).call('begin')).split('\n').find((line) => line.startsWith(texts.beforeYes))
    expect([name, said?.slice(-says.length)]).toEqual([name, says])
  }
})

test('a start says for a work with a plan what an agent takes of the week, by the project itself or by the trials on each plan', async () => {
  const opening = 'For the playback of a work that goes by a plan:'
  const staysOn = 'Say in the playback of a work that goes by a plan that it goes on only while this window is open and the computer awake.'
  const order = 'Name in it, as a rough guess, what the agents you expect would take of their week by that, and that it can be more. Where that is above 100 %, say that it is more than one whole week.'
  const trials = `${opening} How much of a week an agent takes has not been measured in this project yet. In two large works of orchestra's own it was 0.16 to 0.18 % on Ultra, repairs included.`
  const nobody = `${opening} Say of the week only that nobody can tell yet whether it holds the work, since nobody has measured what an agent takes of it.`
  const half = `${opening} In an earlier work of this project each agent took about 0.5 % of the week, with all else they used Claude for. ${order}`
  const measured = { start: -900, end: -800, week: [40, 44], sent: 8, plan } as const
  const cases: readonly (readonly [string, string | null, readonly Made[], number | 'none', string | null])[] = [
    ['Ultra', 'max_20x', own, 41, `${trials} ${order}`],
    ['Max', 'max_5x', own, 41, `${trials} By Anthropic's own figures a week on Max holds half as much as one on Ultra. So on their plan an agent takes about 0.32 to 0.36 %. ${order}`],
    ['Pro', 'pro', [], 41, `${trials} By Anthropic's own figures a week on Pro holds a tenth as much as one on Ultra. So on their plan an agent takes about 1.6 to 1.8 %. ${order}`],
    ["an organisation's plan", 'other', own, 41, nobody],
    ['no plan known', null, [], 41, nobody],
    ['measured by the last work', 'pro', [{ ...measured, start: -990, end: -950, week: [40, 60] }, measured], 41, half],
    ['measured by one before the last', 'pro', [measured, ...own], 41, half],
    ['measured in another project alone', null, [{ ...measured, workspace: '/till' }], 41, nobody],
    ['no weekly limit', 'pro', [measured], 'none', null],
  ]
  for (const [name, planTier, past, share, says] of cases) {
    await setPlan(planTier)
    for (const input of [{}, { new: true }] as readonly JsonObject[]) {
      const said = (await folderOf(past, null, { share }).call('begin', input)).split('\n').filter((line) => line.endsWith(staysOn))
      expect([name, said]).toEqual([name, [says === null ? staysOn : `${says} ${staysOn}`]])
    }
  }
  // While the last work was open this conversation kept what the one before it had taken.
  const kept = { work: 'old-0', kind: 'build', factors: null, minutes: {}, points: 2 } as const
  expect(await folderOf([measured], null, { kept }).call('begin')).toContain(half)
})
