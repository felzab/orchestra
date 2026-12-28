// When a work will be done and what it takes of the week, as the person who types the command reads it.
import { expect, test } from 'claude-code/testing'
import type { Session, Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { timeAt } from '../mod/core/time.ts'
import { answerCommand } from '../mod/events/command.ts'
import { readTier } from '../mod/io/plan-tier.ts'
import { makeScope } from '../mod/io/scope.ts'
import { noteWeek } from '../mod/io/week-log.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { opening } from '../mod/text/due.ts'
import { estimateTexts as texts } from '../mod/text/estimate.ts'
import { checkTexts } from '../mod/text/check.ts'
import { callOf, data, held, inProject, makeCaller, me, run, sessionRecord, workRecord } from './caller.ts'
import { loadLimit, standIn } from './engine.ts'

const now = new Date(2026, 0, 2, 14, 2).getTime()
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const clock = (minutes: number): string => at(minutes).slice(11, 16)

/** Minutes against now. Without `end` the work goes on. */
interface Made {
  readonly start: number
  readonly check?: number
  /** When somebody went out to read how it is made, who got a message a minute later. */
  readonly read?: number
  /** When a further wish came into the open session, and when whoever checks it got a message on that. */
  readonly wish?: number
  readonly asked?: number
  readonly end?: number
  readonly week?: readonly [number, number]
  /** When the week began anew by its end, where it did meanwhile. */
  readonly newWeek?: string
  readonly workspace?: string
  readonly session?: Partial<Session>
}

function filesOf(name: string, { start, check, read, wish, asked, end, week = [40, 40], newWeek, workspace = '/shop', session }: Made): Record<string, string> {
  const folder = `${data}/${name}`
  const usage = { kind: 'usage', session: `${name}-1`, conversation: me, resetsAt: '2026-01-05T00:00:00.000Z' }
  const own = sessionRecord({ name: `${name}-1`, start: at(start), end: end === undefined ? null : at(end), ...session })
  const readings = [{ at: at(start), when: 'start', percent: week[0] }, ...(end === undefined ? [] : [{ at: at(end), when: 'end', percent: week[1], ...(newWeek === undefined ? {} : { resetsAt: newWeek }) }])]
  const line = { session: `${name}-1`, conversation: me }
  const later = [
    ...(wish === undefined ? [] : [{ ...line, at: at(wish), kind: 'wentOn', operation: 'open' }]),
    ...(asked === undefined ? [] : [{ ...line, at: at(asked), kind: 'messaged', agent: 'CHECK', round: 2 }]),
    ...(read === undefined ? [] : [{ ...line, at: at(read + 1), kind: 'messaged', agent: 'CHECK-2', round: 2 }]),
  ]
  const agent = (called: string, sentAt: number, more: object = {}) => ({
    [`${folder}/agents/${called}.json`]: JSON.stringify({ name: called, session: `${name}-1`, state: 'reported', report: null, rounds: 1, dispatchedAt: at(sentAt), ...more }),
  })
  return {
    [`${folder}/work.json`]: JSON.stringify(workRecord({ name, workspace, end: end === undefined ? null : { at: at(end), how: 'done' }, sessions: [own] })),
    [`${folder}/log/0001.jsonl`]: [...readings.map((one) => ({ ...usage, ...one })), ...later].map((one) => `${JSON.stringify(one)}\n`).join(''),
    ...(check === undefined ? {} : agent('CHECK', check)),
    ...(read === undefined ? {} : agent('CHECK-2', read, { errand: { where: '', asks: 'howMade' } })),
  }
}

/** Three of the person's own, of 12, 20 and 47 minutes, the check and what it brought 5, 8 and 9 of them. */
const own: readonly Made[] = [
  { start: -500, check: -493, end: -488 },
  { start: -400, check: -388, end: -380, week: [40, 41] },
  { start: -300, check: -262, end: -253 },
]

function folderOf(past: readonly Made[], open: Made | null, { share = 41, holder = me, files = {}, waits }: { readonly share?: number | 'none'; readonly holder?: string; readonly files?: Record<string, string>; readonly waits?: number } = {}) {
  const works = past.map((one, index) => filesOf(`old-${String(index)}`, one))
  const standing = open === null ? {} : { ...filesOf('shop', open), [held]: JSON.stringify({ conversation: holder, title: 'shop-1', work: 'shop' }) }
  const engine = inProject(makeCaller({ now, files: Object.assign({ '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}' }, ...works, standing, files) as Record<string, string> }))
  if (open !== null) engine.state.set('heldWork', 'shop')
  if (waits !== undefined) engine.state.set('waitsForPerson', waits)
  const submitted: string[] = []
  const running: string[] = []
  const $ = standIn(engine.$, {
    agent: { list: () => Promise.resolve(running.map((name) => ({ id: `a-${name}`, name, status: 'running' }))) },
    session: { usage: () => Promise.resolve({ rateLimits: share === 'none' ? [] : [{ kind: 'seven_day', percentUsed: share, resetsAt: '2026-01-05T00:00:00.000Z' }], promptCache: {} }) },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  })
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

test('the typed estimate names the end of a work by the ended ones on this computer, or why it names none', async () => {
  const [building, sent] = [{ start: -10 }, { start: -30, check: -4 }]
  const slept = { start: -2000, check: -1990, end: -990 }
  const cases: readonly (readonly [string, readonly Made[], Made, string])[] = [
    ['building', own, building, `Your last 3 such works mostly took 12 to 47 minutes in all, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 5 to 9 minutes more.`],
    ['building for longer than any', own, { start: -48 }, 'It takes longer than they did, so I name no end. Once it is built'],
    ['building since yesterday', own, { start: -1440 }, `and this one began yesterday at ${clock(-1440)}. It takes longer`],
    // Sent out at 13:58, so between 14:03 and 14:07 and mostly at 14:06, each told in steps of five minutes.
    ['being checked', own, sent, `Probably done around ${clock(3)}, by ${clock(8)} if it goes as usual.`],
    ['being checked, with one time for the likely and the longest', own, { start: -30, check: -7 }, `Probably done by ${clock(3)} if it goes as usual.`],
    ['checked for longer than any', own, { start: -30, check: -14 }, 'The check and what it brings take longer than usual, so I name no end.'],
    // Whoever read how a work is made was no check, neither in this one nor in theirs.
    ['read for how it is made', own.map((one) => ({ ...one, read: one.start + 1 })), { ...building, read: -5 }, `and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 5 to 9 minutes more.`],
    ['one in which the computer slept', [...own, slept], building, 'Your last 4 such works mostly took 12 to 47 minutes in all'],
    ['one of two in which the computer slept', [...own.slice(0, 1), slept], building, 'Your last 2 such works mostly took about 12 minutes in all'],
    ['two that both count', own.slice(0, 2), building, 'Your last 2 such works mostly took 12 to 20 minutes in all'],
    ['one that nobody checked', [...own, { start: -99, end: -1 }], building, 'Your last 3 such works'],
    ['too few, one checks', own.slice(0, 1), { start: -10, session: { way: 'simple' } }, `Such works took 1 to 40 minutes in all, mostly under 10, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 1 to 27 minutes more. That goes by trials, until two`],
    ['too few, two check', own.slice(0, 1), { start: -10, session: { way: 'thorough' } }, `Such works took 3 to 44 minutes in all, mostly under 20, and this one began at ${clock(-10)}. Once it is built, the check and what it brings mostly take 3 to 32 minutes more. That goes by trials, until two`],
    ['too few, one is checking', [], { start: -30, check: 0, session: { way: 'simple' } }, `Probably done around ${clock(3)}, by ${clock(28)} if it goes as usual. That goes by trials, until two`],
    ['too few, two are checking', [], { start: -30, check: 0, session: { way: 'thorough' } }, `Probably done around ${clock(13)}, between ${clock(3)} and ${clock(33)}. That goes by trials, until two`],
    ['taken up by another conversation', own, { start: -900, session: { conversations: [{ id: 'other', title: null, since: at(-900) }, { id: me, title: null, since: at(-1) }] } }, 'Your last 3 such works mostly took 12 to 47 minutes in all. Once this one is built'],
    ['nobody checks it', own, { start: -3, session: { way: 'quick' } }, texts.quick],
    ['stopped', own, { ...sent, session: { stoppedAt: at(-1) } }, texts.noEndNow({ kind: 'stopped' })],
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
      files.set(`${data}/shop/agents/${which}.json`, JSON.stringify({ name: which, session: 'shop-1', state: 'running', report: null, agentId: `a-${which}`, rounds: 1, dispatchedAt: at(minutes), reads: git('rev-parse', 'HEAD') }))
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
  const measured = (lines: string, began = `at ${clock(-200)}, 3.5 hours`): string =>
    `The work began ${began} ago, and ${lines} changed lines, not counting lock files, are committed so far. The time since includes every pause, as while the computer slept, a question waited, the work was stopped or the week was used up.`
  const byClaude = (lines: string): string =>
    `${measured(lines)} Where they ask how long it takes, name first one rough time when it will be done, with an earliest and a latest, as a guess; in a work in stages that of this stage, and say so. Then say in half a sentence what it rests on. Reckon it from what is still open of what was agreed for it and from the pace so far without such pauses, with the check and what it brings behind it.`
  const building = `Your last 3 such works mostly took 12 to 47 minutes in all, and this one began at ${clock(-200)}. It takes longer than they did, so I name no end. Once it is built, the check and what it brings mostly take 5 to 9 minutes more. Where you told them a longer time for what is being built now, name one rough end by that instead, as a guess, counted from its start and with each pause since then added; where that has passed, say so and name a new one from what is still open.`
  const first: readonly Step[] = [[-150, 'built', 900], [-100, 'sent', 'CHECK'], [-90, 'answered', 'CHECK']]
  const second: readonly Step[] = [...first, [-9, 'built', 800], [-4, 'sent', 'CHECK-2'], [-2, 'answered', 'CHECK-2'], [-1, 'built', 301]]
  /** What `estimate` says, and whether `status` says it too, which is silent on the end while more of a small work is being built. */
  const cases: readonly (readonly [string, readonly Step[], string, boolean])[] = [
    ['one part, its repair under way', [[-9, 'built', 900], [-4, 'sent', 'CHECK'], [-2, 'answered', 'CHECK'], [-1, 'built', 800]], `P${usual}`, true],
    ['one more part is being built', second, byClaude('2,001'), false],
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
  const since = measured('6,000', `yesterday at ${clock(-1440)}, 24 hours`)
  const large = (holder = me, isLater = false) => inParts([[-9, 'built', 6000], [-4, 'sent', 'CHECK']], { start: -1440, holder, isLater })
  const there = `${since} For a rough time, ask Claude in the conversation the work belongs to how long it still takes.`
  expect(await large().type()).toContain(`${since} Claude now names a rough time for the end.`)
  expect(await large().type('status')).toContain(`**What happens next**\n${since} For a rough time, ask Claude how long it still takes.`)
  // Where the work does not go on, no turn of Claude's follows, and Claude knows nothing of it.
  for (const command of ['estimate', 'status']) expect([command, await large('other').type(command)]).toEqual([command, expect.stringContaining(there)])
  const later = await large(me, true).type()
  for (const says of [since.replace('The work', 'This part of the work'), 'Since this part of the work began, about 1 % of your week was used']) expect(later).toContain(says)
  // The check of that part is still to go out, so the weekly stop holds it back.
  expect(await inParts(second, { share: 94 }).call('estimate')).toContain('There is no end to tell now')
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
  // Once the week has begun anew it waits for the person, and from elsewhere nobody can tell what holds.
  const asks = { [`${data}/my-settings.json`]: JSON.stringify({ continueAfterReset: false }) }
  expect(await folderOf(own, { start: -10 }, { share: 2, files: asks, waits: 95 }).call('estimate')).toContain(texts.noEndNow({ kind: 'anew' }))
  expect(await folderOf(own, { start: -10 }, { share: 94, holder: 'other' }).type()).toContain(texts.noEndNow({ kind: 'elsewhere' }))
})

test('it says what the work and the last ones took of the week, in the whole points that the account gives', async () => {
  const cases: readonly (readonly [number, readonly Made[], string])[] = [
    [40, own, 'less than 1 % of your week was used, with all else you used Claude for. The last 3 such works took about 1 % of the week together.'],
    [43, own.toSpliced(1, 1), 'about 3 % of your week was used, with all else you used Claude for. The last 2 such works took less than 1 % of the week each.'],
    // Of one in which the week began anew nobody can tell what it took.
    [43, own.map((one, index) => (index === 0 ? one : { ...one, week: [40, 44], newWeek: '2026-01-12T00:00:00.000Z' })), 'about 3 % of your week was used, with all else you used Claude for.\n'],
  ]
  for (const [share, past, says] of cases) expect(await folderOf(past, { start: -10 }, { share }).type()).toContain(says)
})

test('the end tells Claude what the work took of the week, for a person who asks', async () => {
  const asked = checkTexts.ifAsked(texts.ofWeek(3, false))
  for (const [share, isSaid] of [[43, true], ['none', false]] as const) {
    const said = await folderOf([], { start: -10, session: { way: 'quick' } }, { share }).call('end')
    expect([share, said.includes(checkTexts.onlyWords), said.includes(asked)]).toEqual([share, true, isSaid])
  }
})

test('Claude reads the same end by a call and in status, and a start says beforehand what such works took', async () => {
  const folder = folderOf(own, { start: -30, check: -4 })
  for (const operation of ['estimate', 'status']) expect([operation, await folder.call(operation)]).toEqual([operation, expect.stringContaining('Probably done around')])
  expect(folder.submitted).toEqual([])
  // Before the check there is no moment to name.
  expect(await folderOf(own, { start: -10 }).call('status')).not.toContain('such works')
  const elsewhere = folderOf(own, { start: -30, check: -4 }, { holder: 'other' })
  expect([await elsewhere.type(), elsewhere.submitted]).toEqual([expect.stringContaining(texts.notFromHere), []])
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
  await readTier(standIn(makeCaller({}).$, { process: { run: asked } }), true)
}

test('a start says how long it takes and how much of the week by their own, and by three large works and their plan where these are too few or too small', async () => {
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
  const read = (ofWeek = ''): string =>
    `Above about 5,000 changed lines, and at any size where they ask for the best code, one agent first reads how it is made and you correct what they name. In a large project that adds about an hour and a half${ofWeek}, in a work in stages for each of them, and in a small one a few minutes, as a rough guess from three works.`
  const readOf = (share: string): string => read(` and about ${share} % of a week on their plan`)
  const forLarger = (share: string, ofLarger: string): string =>
    'For a work far larger than those, tell them instead what this makes for its size, as a rough guess from three works: about 6,400 to 28,700 changed lines take ' +
    `about ${share} % of a week on their plan, and 50,000 would take about ${ofLarger} %.`
  // Without a reading of the week they say how long such a work takes alone.
  const unread = Object.fromEntries(own.map((_, index) => [`${data}/old-${String(index)}/log/0001.jsonl`, '']))
  const cases: readonly (readonly [string, string | null, readonly Made[], number | 'none', string, Record<string, string>?])[] = [
    ['Ultra', 'max_20x', [], 41, `${texts.beforeYes} ${trials} ${large} ${readOf('0.6')} ${opening}${order('4 to 11')}${left(95)}`],
    ['Max', 'max_5x', [], 41, `${readOf('1.2')} ${opening} By Anthropic's own figures a week on Max holds half as much as one on Ultra. So on their plan it takes about 1.1 to 13 %.${order('9 to 22')}${left(80)}`],
    ['Pro', 'pro', [], 41, `${readOf('6.1')} ${opening} By Anthropic's own figures a week on Pro holds a tenth as much as one on Ultra. So on their plan it takes about 5.4 to 64 %.${order('43 to 111')}${left(80)}`],
    ['no plan known', null, [], 41, `${trials} ${large} ${read()} ${nobody}`],
    ['no weekly limit', 'pro', [], 'none', `${trials} ${large} ${read()}`],
    ['their own say how long alone', 'max_20x', own, 41, `Their last 3 such works mostly took 12 to 47 minutes. ${newLook} ${large} ${readOf('0.6')} ${opening}${order('4 to 11')}${left(95)}`, unread],
    ['two of their own say it, on Ultra', 'max_20x', own.slice(0, 2), 41, `${texts.beforeYes} Their last 2 such works mostly took 12 to 20 minutes. ${newLook} ${large} ${readOf('0.6')} The last 2 such works took about 1 % of the week together. ${forLarger('0.5 to 6.4', '4 to 11')}${left(95)}`],
    ['their own say it, on Pro', 'pro', own, 41, `The last 3 such works took about 1 % of the week together. ${forLarger('5.4 to 64', '43 to 111')}${left(80)}`],
    ['their own say it, with no plan known', null, own, 41, `${large} ${read()} The last 3 such works took about 1 % of the week together.`],
    ['their own, and no weekly limit any more', 'pro', own, 'none', `Their last 3 such works mostly took 12 to 47 minutes. ${newLook} ${large} ${read()}`],
  ]
  for (const [name, planTier, past, share, says, files] of cases) {
    await setPlan(planTier)
    const said = (await folderOf(past, null, { share, files }).call('begin')).split('\n').find((line) => line.startsWith(texts.beforeYes))
    expect([name, said?.slice(-says.length)]).toEqual([name, says])
  }
})

test("a session's start and end leave one line each with the share of the week, and one whose week cannot be read none", async () => {
  const { $, files } = makeCaller({ now, files: { [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }), ...filesOf('shop', { start: -10, check: -4 }) } })
  files.delete(`${data}/shop/log/0001.jsonl`)
  let percent: number | null = null
  const usage = () => Promise.resolve({ rateLimits: percent === null ? [] : [{ kind: 'seven_day', percentUsed: percent, resetsAt: '2026-01-05T00:00:00.000Z' }] })
  const own = standIn($, { session: { usage } })
  const scope = await makeScope(own, run)
  const note = async (share: number | null, when: 'start' | 'end'): Promise<void> => {
    percent = share
    await noteWeek(own, scope, when)
  }
  await note(null, 'start')
  expect(files.has(`${data}/shop/log/0001.jsonl`)).toBe(false)
  await note(10, 'start')
  // Another conversation goes on with the session.
  await note(12, 'start')
  const work = JSON.parse(files.get(`${data}/shop/work.json`) ?? '') as Work
  files.set(`${data}/shop/work.json`, JSON.stringify({ ...work, sessions: work.sessions.map((one) => ({ ...one, end: at(0) })) }))
  // The person ruled for this session alone, which has its end by now.
  const ruling = { number: 1, at: at(0), session: 'shop-1', question: null, options: [], answer: 'To 85.' }
  files.set(`${data}/shop/rulings.jsonl`, `${JSON.stringify({ ...ruling, reach: 'session', source: 'chat', sets: { usageStopPercent: 85 } })}\n`)
  // An agent of another session counts for that one.
  files.set(`${data}/shop/agents/OLD.json`, (files.get(`${data}/shop/agents/CHECK.json`) ?? '').replace('"CHECK"', '"OLD"').replace('"shop-1"', '"shop-0"'))
  await note(12, 'end')
  await note(40, 'end')
  const lines = (files.get(`${data}/shop/log/0001.jsonl`) ?? '').trim().split('\n').map((line) => JSON.parse(line) as unknown)
  expect(lines).toMatchObject([
    { kind: 'usage', session: 'shop-1', when: 'start', percent: 10 },
    { kind: 'usage', session: 'shop-1', when: 'end', percent: 12 },
  ])
})
