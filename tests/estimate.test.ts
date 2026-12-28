// `estimate` as it answers: the likely end over the counted minutes, the four states in words, the work that does not fit
// into the week, the lines it leaves in the log, and the command somebody types in the conversation at work or beside it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { type Reach, saidIn, toldAt } from '../mod/core/likely.ts'
import type { Helper, LogLine, Plan, PlannedItem, Session, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { Call, Caller, EndFacts, JsonObject, OrderFacts } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { makeScope } from '../mod/events/session.ts'
import { savingsPart } from '../mod/ops/brief-savings.ts'
import { readTier } from '../mod/io/plan-tier.ts'
import { answerCall } from '../mod/ops/do.ts'
import { describeFigures } from '../mod/ops/end-final.ts'
import { endInOneLine, estimateAtEnd } from '../mod/ops/estimate.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { statusTexts } from '../mod/text/status.ts'
import { stopTexts } from '../mod/text/stop.ts'
import { callOf, data, held, inProject, logged, makeCaller, me, recorded, run } from './caller.ts'
import { loadLimit } from './engine.ts'

/** Noon of a Friday on the clock of the computer that runs this. */
const now = new Date(2026, 0, 2, 12).getTime()
/** The moment so many minutes from now. */
const at = (minutes: number): string => timeAt(now + minutes * 60_000)
const monday = new Date(2026, 0, 5, 4).toISOString()

const item = (id: string, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id, title: id, paths: [`src/${id}.ts`], requirements: [], premises: [] },
  ...given,
})
const agent = (on: string, job: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name: `${on}-${job}`, session: 'shop-2', state: 'reported', report: 'a.md', item: on, job },
  ...given,
})
const running = { state: 'running', report: null } as const
const line = (kind: string, fields: JsonObject, session = 'shop-2'): LogLine => ({
  ...{ at: at(0), kind, session, conversation: me },
  ...fields,
})
/** The week took two points for four agents of the session before. */
const week = [['start', 10, 0], ['end', 12, 4]].map(([when = '', percent = 0, agents = 0]) =>
  line('usage', { when, percent, agents, resetsAt: monday, stop: 80, at: at(-600) }, 'shop-1'),
)
/** An agent with the line of its first report, `minutes` after it went out. */
const measured = (name: string, job: string, minutes: number, given: Partial<Helper> = {}) => ({
  helper: agent('S1', job, { name, dispatchedAt: at(-300), ...given }),
  line: line('reported', { at: at(-300 + minutes), agent: name, round: 1 }, given.session),
})
const old = { session: 'shop-1', item: 'S9' }

interface Given {
  readonly kind?: Work['kind']
  readonly plan?: Partial<Plan>
  readonly change?: Partial<Session>
  readonly helpers?: readonly Helper[]
  readonly lines?: readonly LogLine[]
  /** What the one open entry of the ledger waits for: the message that sends a writer back. */
  readonly waitsFor?: string
  /** The week as Claude Code gives it, or `none` for an account without a weekly window. */
  readonly percent?: number | 'none'
  /** When the week begins anew. */
  readonly resetsAt?: string
  /** The person's stop, and whether the work goes on by itself once the week begins anew. */
  readonly stop?: number
  readonly goesOn?: boolean
  /** Whose the folder is. */
  readonly holder?: string
  /** How many agents the person lets run at once. */
  readonly atOnce?: number
}

const back = (trigger: string) => ({
  ...{ id: 'L-1', at: at(0), event: 'open', kind: 'message', text: 'Send it back.', holder: 'coordinator' },
  ...{ trigger, agent: 'S1-BUILD' },
})
const ruling = { number: 1, at: at(0), session: 'shop-2', question: null, options: [], answer: 'So.', reach: 'work', source: 'chat' }
const rulingsPath = `${data}/shop/rulings.jsonl`
const stopAt = (stop: number, goesOn = false): string =>
  `${JSON.stringify({ ...ruling, sets: { usageStopPercent: stop, continueAfterReset: goesOn } })}\n`

/** A folder in whose second session a conversation works. Only at `thorough` is the whole work read once more behind it. */
function shop({ kind = 'build', plan = {}, change = {}, helpers = [], lines = [], percent, waitsFor, stop = 80, goesOn = false, holder = me, resetsAt = monday, atOnce }: Given) {
  const [first] = recorded.sessions
  const second = { number: 2, name: 'shop-2', branch: 'shop-2', way: 'simple', end: null, ...change }
  const engine = makeCaller({
    now,
    ...(atOnce === undefined ? {} : { env: { HOME: '/home/ada', CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS: String(atOnce) } }),
    files: {
      [held]: JSON.stringify({ conversation: holder, title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, kind, sessions: [{ ...first, way: 'simple', end: at(-600) }, { ...first, ...second }] }),
      [`${data}/shop/plan.json`]: JSON.stringify({ format: 1, sessions: [], ...plan }),
      ...Object.fromEntries(helpers.map((one) => [`${data}/shop/agents/${one.name}.json`, JSON.stringify(one)])),
      ...(lines.length === 0 ? {} : { [`${data}/shop/log/0001.jsonl`]: lines.map((one) => `${JSON.stringify(one)}\n`).join('') }),
      ...(waitsFor === undefined ? {} : { [`${data}/shop/ledger/0001.jsonl`]: `${JSON.stringify(back(waitsFor))}\n` }),
      [rulingsPath]: stopAt(stop, goesOn),
    },
  })
  const seen = { percent, resetsAt }
  const usage = () =>
    Promise.resolve({
      rateLimits: typeof seen.percent === 'number' ? [{ kind: 'seven_day', percentUsed: seen.percent, resetsAt: seen.resetsAt }] : [],
      ...(seen.percent === undefined ? {} : { promptCache: {} }),
    })
  const own = { agent: { list: () => Promise.resolve([]) }, session: { ...engine.$.session, usage } }
  const $ = { ...engine.$, ...own } as unknown as EngineInterface
  return {
    ...engine,
    $,
    seen,
    estimate: async (caller: Caller = 'coordinator') => (await answerCall($, makeRegistry($), callOf('estimate', caller), run)).text,
    /** What the end of an agent adds, or `null`. */
    notice: async () => estimateAtEnd($, await makeScope($, run)),
    type: () =>
      answerCommand(
        $,
        { command: 'orchestra:estimate', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 40 } },
        run,
      ),
  }
}

/** The lines of the log, all or those of one kind. */
const linesOf = ({ files }: ReturnType<typeof shop>, only?: string): readonly LogLine[] =>
  (files.get(`${data}/shop/log/0001.jsonl`) ?? '').split('\n').flatMap((text) => (text === '' ? [] : [JSON.parse(text) as LogLine])).filter(({ kind }) => only === undefined || kind === only)
/** Adds that an end was told, half an hour ago where `said` says no other time. */
const tells = (one: ReturnType<typeof shop>, said: JsonObject): void => {
  const lines = [...linesOf(one), line('toldEnd', { at: at(-30), as: [], ...said })]
  one.files.set(`${data}/shop/log/0001.jsonl`, lines.map((told) => `${JSON.stringify(told)}\n`).join(''))
}

/** What the reader of savings and the note of the ending are told of the end. */
async function toldOf({ $, files }: ReturnType<typeof shop>): Promise<{ readonly order: string; readonly ending: string }> {
  const [folder, scope] = [`${data}/shop`, await makeScope($, run)]
  const session = (JSON.parse(files.get(`${folder}/work.json`) ?? '') as Work).sessions[1] as Session
  const lines = linesOf({ files } as ReturnType<typeof shop>)
  return {
    order: await savingsPart($).text({ session, folder, scope } as unknown as OrderFacts),
    ending: String(await describeFigures($, { call: scope, session, folder, lines } as unknown as EndFacts)),
  }
}

/** Five items with two edges, and a sixth that was given up. */
const five = [
  item('S1', { landed: '0a1b2c3' }),
  item('S2'),
  item('S3', { after: ['S1', 'S6'] }),
  item('S4', { after: ['S2'] }),
  item('S5'),
  item('S6', { dropped: 'Nobody needs it.' }),
]
const built = measured('S1-BUILD', 'build', 20)
const measures = [
  built,
  // An earlier session counts only for a job that none of this one has reported on.
  measured('OLD-BUILD', 'build', 60, old),
  ...Object.entries({ 'review-code': 10, 'review-words': 5, 'review-proof': 15, 'review-intent': 25, exercise: 30 }).map(
    ([job, minutes]) => measured(`OLD-${job}`, job, minutes, old),
  ),
]
const atWork = [
  // It takes up the work of one whose report was sent back.
  agent('S2', 'build', { ...running, dispatchedAt: at(-12) }),
  agent('S2', 'build', { name: 'S2-BUILD', dispatchedAt: at(-90) }),
  // It has worked for longer than its job takes.
  agent('S5', 'build', { ...running, dispatchedAt: at(-35) }),
  // S1 was read before it landed.
  agent('S1', 'review-code'),
  // It ended without a report, so it measures nothing and its item is to be built anew.
  agent('S3', 'build', { state: 'stopped', report: null, dispatchedAt: at(-200) }),
]
/** The session before ran six agents for 60 minutes where it had counted 3 for 30, so twice of both. */
const before = line('counted', { at: at(-301), minutes: 30, agents: 3, parts: 9 }, 'shop-1')
const planted = {
  plan: { items: five },
  helpers: [...measures.map(({ helper }) => helper), ...atWork],
  // A repair measures nothing.
  lines: [before, ...measures.map((one) => one.line), line('reported', { at: at(-20), agent: 'S1-BUILD', round: 2 })],
} satisfies Given

const unknownShare = { kind: 'share', points: null } as const
const byWeek = { kind: 'week', resetsAt: monday, goesOn: false } as const
const byPerson = { kind: 'stopped' } as const
const noPause = { isAhead: false, move: null, resetsAt: null }
/** Behind who is still to come, where nobody has measured what they take of the week. */
const weekUnknown = estimateTexts.weekUnmeasured(0, unknownShare)
/** Twice the counted figure, with the half and the double of it. */
const twice = (count: number): Reach => ({ from: count, likely: 2 * count, to: 4 * count })
const ends = (minutes: number, all = 5, open = 4, isGuessed = false): string =>
  estimateTexts.ends(
    { basis: 'last', minutes: twice(minutes), agents: twice(0) },
    { parts: { all, open, toBegin: open, waiting: 0, planned: 0, isBegun: true }, points: null, now, end: toldAt(now + 2 * minutes * 60_000, 2 * minutes), pause: noPause, isGuessed },
  )

test('the end is twice the one the plan gives by hand, with the repairs of what is read', async () => {
  const build = ['build', 'build'] as const
  const reads = ['review-code', 'build', 'review-code', 'build', 'review-code', 'review-code'] as const
  const whole = ['review-intent', 'review-code', 'review-words', 'review-proof', 'exercise'] as const
  const landed = five.map((one) => ({ ...one, landed: '0a1b2c3' }))
  const reported = measures.map(({ helper }) => helper)
  const quick = { way: 'quick' } as const
  const stopped = { stoppedAt: at(-5) }
  const over = { change: quick, plan: { items: landed }, helpers: reported }
  const repair = measured('OLD-FIX', 'fix', 12, old)
  const repairs = {
    helpers: [...reported, agent('S1', 'fix', { ...running, name: 'S1-FIX', dispatchedAt: at(-3) })],
    lines: [...planted.lines, repair.line],
  }
  const words = measured('OLD-WORDS', 'review-words', 5, old)
  const readers = Array<string>(5).fill('review-code')
  const unread = planted.lines.filter((one) => one.agent !== 'OLD-review-code')
  const some = (...ids: readonly string[]) => ({ items: five.filter(({ id }) => ids.includes(id)) })
  const cases: readonly (readonly [string, Given, readonly string[]])[] = [
    // S2 has 8 of its 20 minutes left, and S4 takes 20 behind it.
    ['quick', { change: quick }, [ends(28), estimateTexts.toCome(build, unknownShare), weekUnknown]],
    // One after the other, S3 takes 20 beside them.
    ['one agent at a time', { change: quick, atOnce: 1 }, [ends(48), estimateTexts.toCome(build, unknownShare), weekUnknown]],
    // S2 8 and 10, S4 20 and 10, and behind each reading a repair for 10 and a second look for 5. At the end 30 for the
    // longest of those who take the whole, beside whom two read the whole work once more. Behind them a repair for 10, a
    // second look for 15, and once more 30 to try it out.
    ['thorough', { change: { way: 'thorough' } }, [ends(33 + 45 + 30 + 55), estimateTexts.toCome([...reads, ...whole, 'review-intent', 'review-intent'], unknownShare), weekUnknown]],
    ['billed by use', { change: quick, percent: 'none' }, [ends(28), estimateTexts.toCome(build, { kind: 'use', model: 'opus' })]],
    ['held by the week', { change: quick, percent: 96 }, [estimateTexts.held(twice(28), byWeek), estimateTexts.toCome(build, unknownShare)]],
    ['held by the person', { change: { ...quick, ...stopped } }, [estimateTexts.held(twice(28), byPerson), estimateTexts.toCome(build, unknownShare)]],
    // The other two reviewers took 5 and 25, so 15 stands in, and 7.5 for a second look. Whoever uses the whole beside its
    // reader takes 30, and 15 for the second look.
    ['a job nobody has measured', { lines: unread }, [ends(40.5 + 52.5 + 55, 5, 4, true), estimateTexts.toCome([...reads, 'review-code', 'exercise'], unknownShare, readers), weekUnknown]],
    ['no job measured', { lines: [] }, [estimateTexts.notMeasured([...readers, ...Array<string>(4).fill('build'), 'exercise']), estimateTexts.noOwnTime, weekUnknown]],
    [
      'the same while the stop stands',
      { change: stopped, lines: unread, plan: some('S1', 'S2') },
      [estimateTexts.held(twice(40.5 + 55), byPerson), estimateTexts.toCome(['review-code', 'review-code', 'exercise'], unknownShare, ['review-code', 'review-code'])],
    ],
    // S5 is due now, and its reader takes 10 and brings 15. Whoever uses the whole takes 30 and brings 25.
    ['one that is late', { plan: some('S1', 'S5') }, [ends(80, 2, 1), estimateTexts.toCome(['review-code', 'review-code', 'exercise'], unknownShare), weekUnknown]],
    ['nothing but one that is late', { change: quick, plan: some('S1', 'S5'), helpers: planted.helpers.filter((one) => one.item !== 'S2') }, [ends(0, 2, 1), estimateTexts.lastOnes]],
    [
      'a review',
      { ...over, kind: 'review', change: {}, plan: { items: [item('S1', { paths: [] }), item('S2', { paths: [] })] } },
      [ends(20, 2, 2), estimateTexts.toCome(['review-code', 'review-code', 'review-code'], unknownShare), weekUnknown],
    ],
    ['no item', { plan: {} }, [estimateTexts.noItem, estimateTexts.noOwnTime]],
    ['between two sessions', { change: { end: at(0) } }, [estimateTexts.noSession, estimateTexts.noOwnTime]],
    ['all done', over, [estimateTexts.nothingLeft]],
    // The level calls for no repair, and one waits all the same.
    ['a repair the week holds', { ...over, percent: 96, waitsFor: 'reset' }, [estimateTexts.held(null, byWeek)]],
    ["a repair the person's stop holds", { ...over, change: { ...quick, ...stopped }, waitsFor: 'go-on' }, [estimateTexts.held(null, byPerson)]],
    ['the same with an agent at work', { ...over, ...repairs, percent: 96, waitsFor: 'reset' }, [estimateTexts.held(null, byWeek)]],
    ['a repair nothing holds any more', { ...over, percent: 3, waitsFor: 'reset' }, [estimateTexts.nothingLeft]],
    // Every item landed and was read, and what was found is being repaired. The week lets that end.
    ['a repair at work', { ...over, helpers: [...repairs.helpers, repair.helper], lines: repairs.lines, percent: 96 }, [ends(9, 5, 0), estimateTexts.lastOnes]],
    // Sent again a minute ago, it has 5 of the 6 minutes left that a second round takes, whenever it first went out.
    [
      'a repair sent again',
      {
        ...over,
        helpers: [...reported, repair.helper, agent('S1', 'fix', { ...running, name: 'S1-FIX', rounds: 2, dispatchedAt: at(-130) })],
        lines: [...repairs.lines, line('messaged', { at: at(-1), agent: 'S1-FIX', round: 2 })],
      },
      [ends(5, 5, 0), estimateTexts.lastOnes],
    ],
    // It takes half of a build.
    ['a repair nobody has measured', { ...over, helpers: repairs.helpers }, [ends(7, 5, 0, true), `${estimateTexts.lastOnes} ${estimateTexts.guessed(['fix']).join('')}`]],
    // One reader stands for the other, and only the other was measured. It has 4 of 5 minutes left.
    [
      'a reader of the other kind',
      {
        plan: { items: [item('S1', { paths: ['docs/a.md'] })] },
        helpers: [built.helper, ...measures.slice(1, 2).map(({ helper }) => helper), words.helper, agent('S1', 'review-code', { ...running, dispatchedAt: at(-1) })],
        lines: [before, built.line, ...measures.slice(1, 2).map((one) => one.line), words.line],
      },
      [ends(4 + 10 + 2.5, 1, 1, true), `${estimateTexts.lastOnes} ${estimateTexts.guessed(['review-code']).join('')}`],
    ],
  ]
  for (const [name, given, said] of cases) {
    expect([name, await shop({ ...planted, ...given }).estimate()]).toEqual([name, said.join('\n\n')])
  }
  // Who typed it is told of no other person.
  for (const given of [{ lines: [] }, { plan: {} }, { change: { end: at(0) } }]) {
    expect(await shop({ ...planted, ...given }).estimate('person')).not.toContain(estimateTexts.noOwnTime)
  }
  const cut = shop(planted)
  cut.files.set(`${data}/shop/agents/CUT.json`, '{')
  expect((await cut.type())?.exitCode).toBe(1)
})

/** Six items of which `landed` have landed, in a first session whose builder took 60 minutes and whose reader 20. */
const first = (landed: number, helpers: readonly ReturnType<typeof measured>[]): Given => ({
  plan: { items: Array.from({ length: 6 }, (_none, index) => item(`S${String(index + 1)}`, index < landed ? { landed: '0a1b2c3' } : {})) },
  helpers: helpers.map(({ helper }) => helper),
  lines: helpers.map((one) => one.line),
})
const both = [measured('A', 'build', 60), measured('B', 'review-code', 20), measured('C', 'exercise', 20)]
const notIn = 'Not counted: time spent waiting for your answers, with the computer off or with the week used up.'

test('each state is said in words, and a first session names no time before one was built and read', async () => {
  const said = async (given: Given) => (await shop(given).estimate()).split('\n\n')[0]
  const plan = 'The plan calls for 14 agents on 6 parts so far, and repairs usually add more. A time can come once the first part is done.'
  for (const helpers of [[], both.slice(0, 1)]) {
    expect(await said(first(0, helpers))).toBe(`There is no measured figure yet of when this is done. ${plan}`)
  }
  // Nobody looks for faults at the level quick, and a review mends none of its own accord.
  for (const [given, agents] of [[{ change: { way: 'quick' } }, '1 agent'], [{ kind: 'review' }, '1 agent']] as const) {
    expect(await said({ ...given, plan: { items: [item('S1')] } })).toBe(`There is no measured figure yet of when this is done. The plan calls for ${agents} on 1 part so far.`)
  }
  // Five more to build at once and to read, for 60 and 20, and one each who reads and who uses the whole for 20. Behind either reading a repair
  // takes 30 and the second look 10.
  expect(await said(first(1, both))).toBe(
    '1 of 6 parts is done. The rest takes at least 3 hours, and often two to four times that. A likely time comes once 2 parts are done.',
  )
  expect(await said(first(2, both))).toBe(
    'As a rough guess, this is done today around 18:00, in about 6 hours; it can take between 3 and 12 hours. ' +
      `Based on the measured times of the agents so far. ${notIn}`,
  )
  // Behind a session that took far more than it counted, which is held at twice, for each agent half a point of the week.
  const later = { ...first(0, both), lines: [...week, line('counted', { at: at(-301), minutes: 5, agents: 1, parts: 9 }, 'shop-1')] }
  const olds = [measured('OLD-1', 'build', 60, old), measured('OLD-2', 'review-code', 20, old), ...[3, 4, 5].map((n) => measured(`OLD-${String(n)}`, 'exercise', 9, old))]
  const third = { ...later, helpers: olds.map(({ helper }) => helper), lines: [...later.lines, ...olds.map((one) => one.line)] }
  expect(await said({ ...third, percent: 10 })).toBe(
    'This will probably be done today around 18:00, in about 6 hours; it can take between 3 and 12 hours. ' +
      `The rest will use about 35 % of your week, perhaps 18 to 53 %. Based on how an earlier session went. ${notIn}`,
  )
  const paragraphs = (await shop({ ...third, percent: 69 }).estimate()).split('\n\n')
  expect(paragraphs.slice(0, 3)).toEqual([
    'This will probably not fit into your week: 69 % is used, and the rest needs about 35 % more, perhaps 18 to 53 %. ' +
      'At 80 % the work pauses. From Monday at 04:00 it can go on once you write. What is finished by then stays.',
    'Without the pause at your weekly stop this would probably be done today around 18:00, in about 6 hours; it can take between 3 and 12 hours. ' +
      `Based on how an earlier session went. ${notIn}`,
    estimateTexts.askFirst,
  ])
  // The pause comes after 120 minutes. It goes on by itself where at most a day is left then until the week begins anew.
  const goesOn = { ...third, percent: 69, goesOn: true }
  expect(await shop(goesOn).estimate()).toContain(' From Monday at 04:00 it can go on once you write. What')
  expect(await shop({ ...goesOn, resetsAt: at(20 * 60) }).estimate()).toContain(
    ' At 80 % the work pauses and goes on by itself from Saturday at 08:00, if this computer is on and this conversation open. What',
  )
})

test('a plan of one part gets a time from the trials, named as thin, until it was built and read', async () => {
  const one = { items: [item('S1')] }
  const [builder, reader] = [measured('A', 'build', 60), measured('B', 'review-proof', 20)]
  const guess = 'As a thin guess, resting on only three trials of orchestra with a plan of one part, this takes 23 to 33 minutes in all; yours can take longer.'
  const rest = ' The plan calls for 2 agents on 1 part so far, and repairs usually add more. A time measured in this work comes once the part has been read.'
  const began = (minutes: number, given: Partial<Session> = {}) => ({ change: { start: at(minutes), ...given } })
  const built = { helpers: [builder.helper], lines: [builder.line] }
  const late = 'Only three trials of orchestra with a plan of one part, a thin basis, say how long this takes: 23 to 33 minutes in all. This work has already taken longer, so I name no end.'
  const twice = [{ id: 'other', title: null, since: at(-900) }, { id: me, title: null, since: at(-1) }]
  const cases: readonly (readonly [string, Given, string, string])[] = [
    ['just begun', began(-5), `${guess} It began at 11:55.`, rest],
    ['built and not read yet', { ...began(-20), ...built }, `${guess} It began at 11:40.`, rest],
    ['going on for longer than the trials', began(-34), late, rest],
    ['taken up by another conversation', began(-900, { conversations: twice }), guess, rest],
  ]
  for (const [name, given, wanted, behind] of cases) {
    const made = shop({ ...given, plan: one })
    expect([name, (await made.estimate()).split('\n\n')[0]]).toEqual([name, `${wanted}${behind}`])
    expect([name, (await answerCall(made.$, makeRegistry(made.$), callOf('status', 'coordinator'), run)).text]).toEqual([name, expect.stringContaining(`- ${wanted}\n`)])
  }
  // Behind the stop that holds it there is no end, and how long it took says nothing.
  expect((await shop({ ...began(-900, { stoppedAt: at(-800) }), plan: one }).estimate()).split('\n\n').slice(0, 2)).toEqual([estimateTexts.noEndNow({ kind: 'stopped' }), `${guess}${rest}`])
  const read = await shop({ ...began(-20), plan: one, helpers: [builder.helper, reader.helper, agent('S1', 'fix', { ...running, dispatchedAt: at(-1) })], lines: [builder.line, reader.line] }).estimate()
  expect(read).toStartWith('As a rough guess, this is done today around')
  expect(read).not.toContain('trials')
})

test('drafts whose approval the person took back are to be made once more, until somebody has', async () => {
  const requirement = { id: 'REQ-1', statement: 'Two looks.', source: 'sentence 1', proof: 'A look.', kind: 'look', evidence: [{ at: at(-100), kind: 'look', what: 'ruling 1', result: 'So.', commit: null, landing: null }] } as const
  const drafts = item('S1', { paths: [`${data}/shop/design/look`], requirements: ['REQ-1'] })
  const drawn = measured('S1-BUILD', 'build', 20)
  const of = async (isBack: boolean, lines: readonly LogLine[] = []) => {
    const made = shop({ change: { way: 'quick' }, plan: { items: [drafts], requirements: [requirement] }, helpers: [drawn.helper], lines: [drawn.line, ...lines] })
    const back = { ...ruling, number: 2, answer: 'No, not that one.', withdraws: 1 }
    if (isBack) made.files.set(rulingsPath, `${stopAt(80)}${JSON.stringify(back)}\n`)
    return made.estimate()
  }
  expect(await of(false)).toBe(estimateTexts.nothingLeft)
  expect(await of(true)).toContain('Still to come: 1 agent (1 that builds).')
  expect(await of(true, [line('messaged', { at: at(-50), agent: 'S1-BUILD', round: 2 })])).toBe(estimateTexts.nothingLeft)
})

test('an end told with a pause is no end to be late for, and that the pause will probably not come is said once', { timeoutMs: loadLimit }, async () => {
  // As above, 33 % of the week are likely to be used, and 49 at the most.
  const olds = [measured('OLD-1', 'build', 60, old), measured('OLD-2', 'review-code', 20, old), ...[3, 4, 5].map((n) => measured(`OLD-${String(n)}`, 'exercise', 9, old))]
  const counted = line('counted', { at: at(-301), minutes: 5, agents: 1, parts: 9 }, 'shop-1')
  const begin = (percent: number, given: Given = {}) => shop({ ...first(0, []), helpers: olds.map(({ helper }) => helper), lines: [...week, counted, ...olds.map((one) => one.line)], percent, ...given })
  const answerOf = async (one: ReturnType<typeof shop>, place: 'estimate' | 'status', caller: Caller = 'coordinator') => (await answerCall(one.$, makeRegistry(one.$), callOf(place, caller), run)).text
  const named = (said: string): string => estimateTexts.nameEnd(said).slice(0, -1)
  const paused = 'The end last told stands: around 18:00, without the pause at the weekly stop.'
  const fits = 'This will probably be done before your week runs full after all: today around 18:00'

  const one = begin(69)
  expect(await one.notice()).toContain('Without the pause at your weekly stop this would probably be done today around 18:00')
  // It is likely to fit, and it need not.
  one.seen.percent = 40
  expect(await one.notice()).toBe(paused)
  // Whoever asks meanwhile reads of the same pause.
  const without = 'Without the pause at your weekly stop this would probably be done today around 18:00'
  expect(await answerOf(one, 'status')).toContain(`- ${without}; with it, not before Monday at 04:00.`)
  expect(await one.estimate()).toStartWith(`${without}, in about 6 hours; it can take between 3 and 12 hours. With it, not before Monday at 04:00.`)
  // The log holds it too, for a conversation that was closed and opened again.
  one.state.clear()
  expect(await one.notice()).toBe(paused)
  one.seen.percent = 20
  expect(await one.notice()).toStartWith(named(`${fits}, in about 6 hours; it can take between 3 and 12 hours.`))
  one.state.clear()
  expect(await one.notice()).toBe('The end last told stands: around 18:00.')
  // Should it come after all, that is news again.
  one.seen.percent = 69
  expect(await one.notice()).toStartWith(named('This will probably not fit into your week: 69 % is used'))
  expect(await one.notice()).toBe(paused)

  // Whoever asks reads it, and Claude's own look passes it on.
  for (const ask of ['estimate', 'status'] as const) {
    const asked = begin(69)
    await asked.notice()
    asked.seen.percent = 20
    const answer = async (): Promise<string> => (await answerCall(asked.$, makeRegistry(asked.$), callOf(ask, 'coordinator'), run)).text
    expect([ask, (await answer()).includes(ask === 'status' ? estimateTexts.nameEnd(`${fits}.`) : fits), (await answer()).includes('after all')]).toEqual([ask, true, false])
  }

  // Three days on, in a new week, the pause is why it is later, also behind a night in which all was closed. Told with none,
  // it is late.
  for (const [percent, wanted, closes] of [[69, 'This will', false], [69, 'This will', true], [10, 'Later than I said (on Friday around 18:00): This will', true]] as const) {
    const after = begin(percent)
    await after.notice()
    if (closes) after.state.clear()
    await after.$.clock.sleep(3 * 86_400_000)
    Object.assign(after.seen, { percent: 3, resetsAt: at(10 * 1440) })
    expect(await after.notice()).toStartWith(named(`${wanted} probably be done today around 18:00`))
  }

  // The week begins anew before the end that was told, so the pause has been once it has.
  const early = begin(69, { resetsAt: at(300) })
  expect(await early.notice()).toContain('Without the pause at your weekly stop this would probably be done today around 18:00')
  await early.$.clock.sleep(310 * 60_000)
  Object.assign(early.seen, { percent: 2, resetsAt: at(300 + 7 * 1440) })
  const text = await answerOf(early, 'status')
  expect(text).toContain(`- ${estimateTexts.nameEnd('This will probably be done today around 23:00.')}\n`)
  expect(await early.notice()).toBe('The end last told stands: around 23:00.')
  // The new week can run full as well, which is news once more.
  early.seen.percent = 69
  expect([await early.notice(), await early.notice()].map((text) => text?.includes('will probably not fit into your week'))).toEqual([true, false])

  // It is news to Claude, with the question what comes first, also where the person looked up the end before.
  for (const [place, caller] of [['status', 'coordinator'], ['estimate', 'person']] as const) {
    const looked = begin(69)
    await looked.notice()
    await looked.$.clock.sleep(3 * 86_400_000)
    Object.assign(looked.seen, { resetsAt: at(10 * 1440) })
    expect(await answerOf(looked, place, caller)).toMatch(/without the pause at your weekly stop/i)
    const isAsked = async () => (await looked.notice())?.includes(estimateTexts.askFirst)
    expect([place, await isAsked(), await isAsked()]).toEqual([place, true, false])
  }

  // So it is where nobody asked in between.
  const anew = begin(69)
  await anew.notice()
  await anew.$.clock.sleep(3 * 86_400_000)
  Object.assign(anew.seen, { resetsAt: at(10 * 1440) })
  expect(await anew.notice()).toContain('will probably not fit into your week')

  // In the same week a told end that has passed is late where no pause came, and not where the person let the work run on
  // from the stop.
  for (const [percent, stop, isLate] of [[72, 80, true], [82, 100, false]] as const) {
    const past = begin(69)
    await past.notice()
    await past.$.clock.sleep(600 * 60_000)
    past.seen.percent = percent
    past.files.set(rulingsPath, stopAt(stop))
    expect([percent, (await past.notice())?.includes('Later than I said (around 18:00): ')]).toEqual([percent, isLate])
  }
})

test('where no pause can come any more, no answer names the one that was told', async () => {
  const olds = [measured('OLD-1', 'build', 60, old), measured('OLD-2', 'exercise', 9, old)]
  const given = {
    ...{ plan: { items: [item('S1')] }, helpers: olds.map(({ helper }) => helper) },
    lines: [...week, line('counted', { at: at(-301), minutes: 5, agents: 1, parts: 9 }, 'shop-1'), ...olds.map((one) => one.line)],
  }
  // What is left fits above the stop, or extra usage carries it past the limit.
  for (const more of [{ percent: 81, change: { way: 'quick' } }, { percent: 95, stop: 100, change: { way: 'quick', mayUseCredits: true } }] as const) {
    const one = shop({ ...given, ...more })
    tells(one, { at: at(-60), end: at(120), parts: 1, as: ['paused'] })
    expect(await one.notice()).toBe('The end last told stands: around 14:00.')
    const status = (await answerCall(one.$, makeRegistry(one.$), callOf('status', 'coordinator'), run)).text
    expect(status).toContain('\n- This will probably be done today around 14:00.\n')
    expect(await one.estimate()).toStartWith('This will probably be done today around 14:00, in about 2 hours')
  }
})

test('the least a work can take is told once, also once Claude Code was closed, and is not the first end that was told', async () => {
  const one = shop(first(1, both))
  expect(await one.notice()).toStartWith(estimateTexts.nameEnd('1 of 6 parts is done. The rest takes at least 3 hours').slice(0, -1))
  for (const closes of [false, true]) {
    if (closes) one.state.clear()
    expect([closes, await one.notice()]).toEqual([closes, null])
  }
  expect(linesOf(one, 'toldEnd')).toMatchObject([{ end: at(180), parts: 6, as: ['least', 'week'] }])
  // With a second part landed a time is told for the first time, and the ending holds that one against the real end.
  one.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], ...first(2, []).plan }))
  expect(await one.notice()).toStartWith(estimateTexts.nameEnd('As a rough guess, this is done today around 18:00').slice(0, -1))
  const { order, ending } = await toldOf(one)
  expect([order, ending].map((text) => /18:00/.test(text) && !/15:00/.test(text))).toEqual([true, true])
})

interface Ended {
  readonly end?: number | null
  readonly workspace?: string
  readonly isMeasured?: boolean
  readonly builds?: number
  /** The minutes it first counted. */
  readonly counted?: number
  /** Whether its first agent reads too, as in a review. */
  readonly isReview?: boolean
  /** Whether the coordinator built it itself, so that its first agent reads too. */
  readonly isByHand?: boolean
  /** The job of whoever read it: `review-proof` where that one used it as well, as in a build of one part. */
  readonly reader?: 'review-code' | 'review-proof'
  /** Whether only its first agent went out. */
  readonly isAlone?: boolean
  /** How many points of the week it took, where both readings of it stand in its log. */
  readonly took?: number
}
/** The files of an ended work: 40 minutes were counted, and its builder took 40, or `builds`, and the reader behind it 20. */
function endedWork(name: string, { end = -200, workspace = '/shop', isMeasured = true, builds = 40, counted = 40, isReview = false, isByHand = false, isAlone = false, reader = 'review-code', took }: Ended) {
  const own = `${name}-1`
  const both = [['S1-BUILD', isReview || isByHand ? reader : 'build', -260 - builds, -260], ['S1-READER', reader, -260, -240]] as const
  const agents = isAlone ? both.slice(0, 1) : both
  const lines = [
    line('counted', { at: at(-400), minutes: counted, agents: 2, parts: 1 }, own),
    ...agents.map(([agentName, , , to]) => line('reported', { at: at(to), agent: agentName, round: 1 }, own)),
    ...(took === undefined ? [] : [[-400, 'start', 10, 0] as const, [-200, 'end', 10 + took, 2] as const]).map(([minutes, when, percent, sent]) =>
      line('usage', { at: at(minutes), when, percent, agents: sent, resetsAt: monday, stop: 80 }, own),
    ),
  ]
  const sessions = recorded.sessions.map((one) => ({ ...one, name: own, end: at(-200) }))
  return Object.entries({
    'work.json': JSON.stringify({ ...recorded, name, kind: isReview ? 'review' : 'build', workspace, sessions, end: end === null ? null : { at: at(end), how: 'done' } }),
    ...Object.fromEntries(agents.map(([agentName, job, from]) => [`agents/${agentName}.json`, JSON.stringify(agent('S1', job, { name: agentName, session: own, dispatchedAt: at(from) }))])),
    ...(isMeasured ? { 'log/0001.jsonl': lines.map((one) => `${JSON.stringify(one)}\n`).join('') } : {}),
  }).map(([path, text]) => [`${data}/${name}/${path}`, text] as const)
}

test("a work's first session takes its time from the project's newest ended work that left a figure, and says so", async () => {
  const plan = { plan: { items: [item('S1')] } }
  // Its builder has the name of the other work's and took 20 minutes, and three readers of 20 are still to come.
  const begun = { plan: { items: [item('S1', { landed: '0a1b2c3' }), item('S2')] }, helpers: [built.helper], lines: [built.line] }
  const read = measured('S1-REVIEW-CODE', 'review-code', 20)
  const own = { ...begun, helpers: [built.helper, read.helper], lines: [built.line, read.line] }
  const none = `${estimateTexts.standIn({ from: 23, to: 33 }, Date.parse(recorded.sessions[0]?.start ?? ''), now)} The plan calls for 2 agents on 1 part so far, and repairs usually add more. A time measured in this work comes once the part has been read.`
  // 60 minutes are counted, and 20 and 10 for a repair and the second look. That work took one and a half times what it had
  // counted.
  const rough = 'As a rough guess, this is done today around 14:'
  const whole = `${rough}30, in about 2.5 hours; it can take between 1 and 4.5 hours. Based on how an earlier work of this project went. ${notIn}`
  const alone = whole.replace('14:30, in about 2.5 hours; it can take between 1 and 4.5 hours', '16:00, in about 4 hours; it can take between 2 and 8 hours')
  const cases: readonly (readonly [string, Given, readonly Ended[], string])[] = [
    ['one that ended', plan, [{}], whole],
    ['the newest measured nothing', plan, [{ end: -5000, builds: 100 }, { isMeasured: false }, { end: -4000 }], whole],
    ['one still open', plan, [{ end: null }], none],
    ['one of another folder', plan, [{ workspace: '/bakery' }], none],
    ['a newer one of another kind', plan, [{ isReview: true }, { end: -4000 }], whole],
    ['one of another kind alone', plan, [{ isReview: true }], none],
    ['one the coordinator built itself alone', plan, [{ isByHand: true }], none],
    // One agent leaves no factor. Its 40 minutes stand for the reader too, and what is counted is taken twice.
    ['one of a single agent, and a whole one of another kind', plan, [{ isAlone: true }, { isReview: true }], alone],
    // What it was all about was measured by an older one alone.
    ['a newer one the coordinator built itself', plan, [{ isByHand: true }, { end: -4000 }], whole],
    ['the same, where each had one agent', plan, [{ isByHand: true, isAlone: true }, { isAlone: true, end: -4000 }], alone],
    ['a review behind a build of a single agent', { ...plan, kind: 'review' }, [{ isAlone: true }, { end: -4000 }], whole.replace('14:30, in about 2.5 hours; it can take between 1 and 4.5 hours', '12:30, in about 30 minutes; it can take between 15 minutes and 1 hour')],
    ['a newer one of a single agent', plan, [{ isAlone: true, builds: 10 }, { end: -4000 }], whole],
    // S2 takes 20 to build and 20 to read, the whole 20 to read, and behind either reading 20 more.
    ['agents of the same names', begun, [{}], whole.replace('1 and 4.5 hours', '1.5 and 5 hours')],
    // The project's first work counted before anything was measured, so a fixed factor of two stands in.
    ['one that counted too early', plan, [{ counted: 0 }], whole.replace('14:30, in about 2.5 hours; it can take between 1 and 4.5 hours', '15:00, in about 3 hours; it can take between 1.5 and 6 hours')],
    // S1 is still to be read, and S2 comes to the same as above. Who reads was measured by that work alone.
    ['the same, where this work has measured the builds itself', begun, [{ counted: 0 }], whole.replace('14:30, in about 2.5 hours; it can take between 1 and 4.5 hours', '15:30, in about 3.5 hours; it can take between 1.5 and 6.5 hours')],
    ['the same, where this work has measured each job itself', own, [{ counted: 0 }], whole.replace('14:30, in about 2.5 hours; it can take between 1 and 4.5 hours', '15:30, in about 3.5 hours; it can take between 1.5 and 6.5 hours').replace('how an earlier work of this project went', 'the measured times of the agents so far')],
  ]
  for (const [name, given, works, wanted] of cases) {
    const one = shop(given)
    const reader = given === plan ? 'review-proof' : 'review-code'
    const files = works.flatMap((work, index) => endedWork(`old-${String(index)}`, { ...(work.isReview === true ? {} : { reader }), ...work }))
    for (const [path, text] of files) one.files.set(path, text)
    const status = (await answerCall(one.$, makeRegistry(one.$), callOf('status', 'coordinator'), run)).text
    const told = (await one.estimate()).split('\n\n')[0]
    // The works are looked through once in a conversation.
    for (const [path] of files) one.files.delete(path)
    const again = (await one.estimate()).split('\n\n')[0]
    expect([name, status.includes(rough.replace(/ 14:$/, '')), status.includes('trials of orchestra'), told, again]).toEqual([name, wanted !== none, wanted === none, wanted, wanted])
  }

  // Behind a session of its own the last work gives a job that nobody here has measured. Its reader took 20, and the
  // builders here 60.
  const olds = ['OLD-1', 'OLD-2'].map((name) => measured(name, 'build', 60, old))
  const second = shop({ ...plan, helpers: olds.map(({ helper }) => helper), lines: [before, ...olds.map((past) => past.line)] })
  for (const [path, text] of endedWork('old-0', { reader: 'review-proof' })) second.files.set(path, text)
  const answer = await second.estimate()
  expect(answer).toStartWith('This will probably be done today around 16:00')
  expect(answer).not.toContain('similar agents')

  // A review that goes on as a build within the conversation looks for one of its new kind.
  const turned = shop(plan)
  for (const [path, text] of [{ isReview: true }, { end: -4000, reader: 'review-proof' as const }].flatMap((work, index) => endedWork(`old-${String(index)}`, work))) turned.files.set(path, text)
  const file = `${data}/shop/work.json`
  const known = JSON.parse(turned.files.get(file) ?? '') as object
  turned.files.set(file, JSON.stringify({ ...known, kind: 'review' }))
  expect(await turned.estimate()).toStartWith(`${rough.replace('14:', '12:')}45, in about 45 minutes`)
  turned.files.set(file, JSON.stringify({ ...known, kind: 'build' }))
  expect(await turned.estimate()).toContain('14:30, in about 2.5 hours')
})

test('behind a session that only planned, 25 agents are told as about 38, and behind one that built as five times as many', async () => {
  // Nobody reads at the level quick, so each part is one agent, which took half a point of the week each before.
  const plan = { items: Array.from({ length: 25 }, (_one, index) => item(`S${String(index + 1)}`)) }
  const took = ['OLD-1', 'OLD-2'].map((name) => measured(name, 'build', 20, { session: 'shop-1', item: 'P1' }))
  const lines = [...week, line('counted', { at: at(-301), minutes: 0, agents: 0, parts: 2 }, 'shop-1'), ...took.map((one) => one.line)]
  const shareBehind = async (name: string): Promise<string | undefined> => {
    const one = shop({ plan, lines, helpers: took.map(({ helper }) => helper), change: { way: 'quick' }, percent: 10 })
    for (const [path, text] of one.files) one.files.set(path, text.replaceAll('"shop-1"', `"${name}"`))
    return /about ([\d.]+ % of your week, perhaps [\d.]+ to [\d.]+) %/u.exec(await one.estimate())?.[1]
  }
  expect([await shareBehind('shop-plan'), await shareBehind('shop-1')]).toEqual(['19 % of your week, perhaps 9.4 to 28', '63 % of your week, perhaps 31 to 94'])
})

test("a work's first session says by the project's last work whether the week holds it, and else that nobody can say", async () => {
  // Three to build and to read, and one each who reads and who uses the whole, at a point of the week each.
  const plan = { plan: { items: ['S1', 'S2', 'S3'].map((id) => item(id)) } }
  const begin = (given: Given, ...works: readonly Ended[]) => {
    const one = shop({ ...plan, ...given })
    for (const [path, text] of works.flatMap((work, index) => endedWork(`old-${String(index)}`, work))) one.files.set(path, text)
    return one
  }
  const unknown = 'Nobody can say yet whether your week holds this work, since how much of a week an agent takes has not been measured yet.'
  const full = 'This will probably not fit into your week: 79 % is used, and the rest needs about 8 % more, perhaps 8 to 24 %.'
  const each = "Each agent took about 1 % of the week in an earlier work of this project, as measured."
  const one = begin({ percent: 79 }, { took: 2 })
  const answer = await one.estimate()
  expect(answer).toStartWith(full)
  for (const words of [estimateTexts.askFirst, each]) expect(answer).toContain(words)
  expect(answer).not.toContain(unknown)
  expect(await begin({ percent: 79 }, { took: 2 }).notice()).toContain(full)
  const later = begin({ plan: { ...plan.plan, sessions: [{ number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }] } }, { took: 2 })
  const approval = callOf('estimate', 'coordinator', { agents: [{ session: 'shop-3', count: 4 }] })
  expect((await answerCall(later.$, makeRegistry(later.$), approval, run)).text).toStartWith('- shop-3: 4 agents, about 4 % of the week')

  // What this work has measured itself comes first, half a point here.
  expect(await begin({ percent: 79, lines: week }, { took: 2 }).estimate()).toContain('Each agent has taken about 0.5 % of the week so far, as measured.')

  // With a time and with none.
  for (const works of [[], [{}]]) {
    const said = await begin({ percent: 79 }, ...works).estimate()
    expect([works.length, said.split(unknown).length, said.includes('not fit')]).toEqual([works.length, 2, false])
  }
  expect(await begin({ percent: 79 }, {}).notice()).toContain(unknown)
  // The newest one ran over the week's new beginning, and the one before it measured a share.
  const older = await begin({ percent: 79 }, {}, { took: 2, end: -900 }).estimate()
  expect([older.includes(full), older.includes(each), older.includes(unknown)]).toEqual([true, true, false])
  // Where an account pays by use there is no week, and at the stop nobody asks whether it holds.
  for (const percent of ['none', 81] as const) expect([percent, (await begin({ percent }, {}).estimate()).includes(unknown)]).toEqual([percent, false])
  // The stop goes by what this work measured alone, so eight agents of a hundredth of a point each are held all the same.
  expect(await begin({ percent: 81 }, { took: 0.02 }).estimate()).toStartWith('There is no end to tell now: the weekly stop holds new agents back.')
})

for (const from of [0, 3]) test(`on Ultra, Max and Pro a project that has measured nothing hears what two works of orchestra's own say of the week, and on any other plan that nobody can say: from plan ${String(from)}`, async () => {
  // At this level each part is one agent.
  const sessions = [{ number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }] as const
  const large = { percent: 20, plan: { items: Array.from({ length: 63 }, (_, index) => item(`S${String(index + 1)}`)), sessions }, change: { way: 'quick' } } as const
  const ofTrials = "In two large works of orchestra's own it was 0.16 to 0.18 % on Ultra, repairs included."
  const ofPlan = (name: string, part: string): string => ` By Anthropic's own figures a week on ${name} holds ${part} as much as one on Ultra.`
  // What the 63 agents of the plan would take, and the 100 and the 60 that a call names.
  const cases = [
    ['max_20x', {}, `${ofTrials} By that, the 63 agents still to come would take about 10 to 11 % of your week; it can be more.`, 'about 16 to 18 % of your week;', 'about 9.6 to 11 % of your week;'],
    ['max_5x', {}, `${ofTrials}${ofPlan('Max', 'half')} By that, the 63 agents still to come would take about 20 to 23 % of your week; it can be more.`, 'about 32 to 36 % of your week;', 'about 19 to 22 % of your week;'],
    ['pro', {}, `${ofTrials}${ofPlan('Pro', 'a tenth')} By that, the 63 agents still to come would take more than one whole week, about 101 to 113 % of yours; it can be more.`, 'more than one whole week, about 160 to 180 % of yours;', 'about 96 to 108 % of your week, so perhaps more than one whole week;'],
    // Claude Code's names for a plan of an organisation, and for one of Max that it does not know.
    ['other', {}, weekUnknown, weekUnknown, weekUnknown],
    ['max_other', {}, weekUnknown, weekUnknown, weekUnknown],
    // Two points were measured for the two agents of an earlier work.
    ['pro', { took: 2 }, 'Each agent took about 1 % of the week', 'about 100 % of the week', 'about 60 % of the week'],
  ] as const
  for (const [planTier, work, says, ofHundred, ofSixty] of cases.slice(from, from + 3)) {
    const one = shop(large)
    for (const [path, text] of endedWork('old-0', work)) one.files.set(path, text)
    const asked = () => Promise.resolve({ exitCode: 0, stdout: JSON.stringify({ planTier }), stderr: '' })
    expect(await readTier({ ...one.$, process: { run: asked } } as unknown as EngineInterface, true)).toBe(planTier)
    const said = await one.estimate()
    expect([planTier, said]).toEqual([planTier, expect.stringContaining(says)])
    expect([planTier, said.includes(ofTrials), said.includes(weekUnknown)]).toEqual([planTier, says.startsWith(ofTrials), says === weekUnknown])
    // For the approval of a plan it goes by the number that the call gives.
    for (const [count, share] of [[100, ofHundred], [60, ofSixty]] as const) {
      const { text } = await answerCall(one.$, makeRegistry(one.$), callOf('estimate', 'coordinator', { agents: [{ session: 'shop-3', count }] }), run)
      expect([planTier, count, text]).toEqual([planTier, count, expect.stringContaining(share)])
    }
  }
  expect(await readTier({ ...shop({}).$, process: { run: () => Promise.resolve({ exitCode: 0, stdout: '{}', stderr: '' }) } } as unknown as EngineInterface, true)).toBeNull()
})

test('the first order of a session names its end and what the week does not hold, once and before anybody goes out', { timeoutMs: loadLimit }, async () => {
  const items = ['S1', 'S2', 'S3'].map((id) => item(id))
  const begin = (given: Given, ...works: readonly Ended[]) => {
    const one = shop({ plan: { items }, ...given })
    for (const [path, text] of works.flatMap((work, index) => endedWork(`old-${String(index)}`, work))) one.files.set(path, text)
    const project = inProject(one)
    project.made.run('/shop', ['switch', '-c', 'shop-2'])
    const $ = { ...project.$, plugin: { root: '/plugin' } } as unknown as EngineInterface
    const order = async (on: string, over: object = {}) => {
      const own = { ...$, ...over }
      const { exitCode, text } = await answerCall(own, makeRegistry(own), callOf('brief', 'coordinator', { item: on, job: 'build' }), run)
      expect([on, exitCode, text.includes(`"name": "${on}-BUILD"`) ? "" : text]).toEqual([on, 0, ""])
      return text
    }
    return { ...one, order }
  }
  const opening = estimateTexts.nameEnd('').slice(0, -1)
  const told = (one: ReturnType<typeof shop>) => linesOf(one).map(({ kind }) => kind).filter((kind) => ['counted', 'toldEnd', 'weekFull'].includes(kind))

  const one = begin({ percent: 79 }, { took: 2 })
  const first = await one.order('S1')
  expect(first).toContain(`${opening}This will probably not fit into your week: 79 % is used, and the rest needs about 8 % more`)
  expect(first).toContain('As a rough guess and without the pause at your weekly stop, this is done today around 16:00')
  // The order that has just been written waits for the answer as well.
  const waits = 'What is ordered above waits for that too: make the call once it is settled what comes first, and where another part does, take its order back with `discard`.'
  expect(first).toContain(`${estimateTexts.askFirst} ${waits}`)
  expect(told(one)).toEqual(['counted', 'weekFull', 'toldEnd'])
  expect(saidIn(linesOf(one), 'shop-2')).toMatchObject([{ end: at(240), parts: 3, as: ['paused', 'week'] }])
  expect(await one.order('S2')).not.toContain(opening)
  expect(await one.estimate()).toStartWith('As a rough guess and without the pause at your weekly stop, this is done today around 16:00')

  // Where the week holds the work there is nothing to ask, and with one part neither.
  const fits = await begin({ percent: 20 }, { took: 2 }).order('S1')
  expect([fits.includes(`${opening}As a rough guess, this is done today around 16:00`), fits.includes(estimateTexts.askFirst), fits.includes(waits)]).toEqual([true, false, false])
  // Behind a start by a script nobody hears an end, so only the week is told, and that where parts can still be put in order.
  for (const [percent, count, isTold] of [[20, 3, false], [79, 3, true], [79, 1, false]] as const) {
    const script = begin({ percent, plan: { items: items.slice(0, count) } }, { took: 4 })
    script.state.set('startOrigin', 'sdk')
    const text = await script.order('S1')
    expect([percent, count, text.includes('will probably not fit into your week'), text.includes(opening)]).toEqual([percent, count, isTold, false])
    expect([percent, count, told(script)]).toEqual([percent, count, ['counted', ...(isTold ? ['weekFull'] : [])]])
  }
  // Once parts have come into the plan there is, also behind a conversation that was closed, and that is asked once.
  for (const [goes, closes] of [['order', false], ['order', true], ['notice', false]] as const) {
    const single = begin({ percent: 79, plan: { items: items.slice(0, 1) } }, { took: 4 })
    const has = (text: string | null) => [text?.includes('will probably not fit into your week'), text?.includes(estimateTexts.askFirst)]
    expect(has(await single.order('S1'))).toEqual([true, false])
    expect(has(await single.notice())).toEqual([false, false])
    single.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items }))
    if (closes) single.state.clear()
    const next = goes === 'order' ? await single.order('S2') : await single.notice()
    expect([goes, closes, has(next), next?.includes(waits)]).toEqual([goes, closes, [true, true], goes === 'order'])
    expect(has(await single.notice())).toEqual([false, false])
    expect(has(await single.order('S3'))).toEqual([false, false])
  }

  // With one part to begin the end alone holds that it was told, and what was told of a week that is over says nothing of the next.
  const last = begin({ percent: 79, plan: { items: items.slice(0, 1) } }, { took: 4 })
  await last.notice()
  await last.$.clock.sleep(3 * 86_400_000)
  Object.assign(last.seen, { resetsAt: at(10 * 1440) })
  expect([await last.notice(), await last.notice()].map((text) => text?.includes('will probably not fit into your week'))).toEqual([true, false])
  // Asked in the week before, the person is asked in this one too once there is more than one part to begin.
  const grown = begin({ percent: 79 }, { took: 4 })
  const plan = (count: number) => grown.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items: items.slice(0, count) }))
  const isAsked = async () => (await grown.notice())?.includes(estimateTexts.askFirst)
  expect(await isAsked()).toBe(true)
  await grown.$.clock.sleep(3 * 86_400_000)
  Object.assign(grown.seen, { resetsAt: at(10 * 1440) })
  plan(1)
  expect(await isAsked()).toBe(false)
  plan(3)
  expect([await isAsked(), await isAsked()]).toEqual([true, false])

  // Who typed for the end before has read it. What comes first nobody has asked them.
  for (const [percent, wanted] of [[20, false], [79, true]] as const) {
    const typed = begin({ percent }, { took: 2 })
    await typed.estimate('person')
    const text = await typed.order('S1')
    expect([percent, text.includes(opening), text.includes(estimateTexts.askFirst)]).toEqual([percent, wanted, wanted])
  }

  // `status` names the end alone, so the first order adds what it takes of the week, and the second is silent.
  for (const [works, wanted] of [[{ took: 2 }, 'of your week'], [{}, weekUnknown]] as const) {
    const looked = begin({ percent: 20 }, works)
    expect((await answerCall(looked.$, makeRegistry(looked.$), callOf('status', 'coordinator'), run)).text).toContain('this is done today around 16:00')
    expect([wanted, (await looked.order('S1')).includes(wanted), (await looked.order('S2')).includes(opening)]).toEqual([wanted, true, false])
  }

  // Behind the pause the first order says when it is done now, and so does one behind an end that passed in the night.
  for (const percent of [79, 20]) {
    const next = begin({ percent }, { took: 2 })
    await next.order('S1')
    await next.$.clock.sleep(3 * 86_400_000)
    Object.assign(next.seen, { percent: 3, resetsAt: at(10 * 1440) })
    const text = await next.order('S2')
    expect([percent, text.includes(`${opening}${percent === 79 ? '' : 'Later than I said (on Friday around 16:00): '}As a rough guess, this is done today around 16:00`)]).toEqual([percent, true])
  }

  // Nothing was measured, so nothing is said, nor noted as what this session first counted.
  const none = begin({ percent: 79 })
  expect(await none.order('S1')).not.toContain(opening)
  expect(told(none)).toEqual([])

  // The order stands whatever becomes of the end, or the same call made again would send out a second agent.
  const broken = begin({ percent: 79 }, { took: 2 })
  const set = (key: { key: string }, value: unknown) => (key.key === 'reckonedBy' ? Promise.reject(new Error('planted')) : (broken.$.state.set as (...all: unknown[]) => Promise<unknown>)(key, value))
  expect(await broken.order('S1', { state: { ...broken.$.state, set } })).not.toContain(opening)
})

test('a time is told as somebody says it', () => {
  const said = (from: number, likely: number, to: number): string => {
    const agents = { from: 0, likely: 0, to: 0 }
    const parts = { all: 6, open: 6, toBegin: 6, waiting: 0, planned: 6, isBegun: true }
    return estimateTexts.ends({ basis: 'last', minutes: { from, likely, to }, agents }, { parts, points: 1, now, end: toldAt(now + likely * 60_000, likely), pause: noPause, isGuessed: false }).split(' Based on')[0] ?? ''
  }
  const done = 'This will probably be done'
  expect([said(0, 0, 0), said(1, 2, 3), said(23, 46, 69), said(500, 1000, 1500), said(1500, 3000, 4500), said(5000, 10_000, 15_000)]).toEqual([
    `${done} any moment now; it has already taken longer than usual.`,
    // A range that is told as the time itself is none, and a time of the clock would be past before it is read.
    `${done} in about 5 minutes.`,
    `${done} today around 12:45, in about 45 minutes; it can take between 25 minutes and 1 hour.`,
    `${done} tomorrow around 04:30, in about 17 hours; it can take between 8.5 and 25 hours.`,
    `${done} on Sunday around 14:00, in about 50 hours; it can take between 25 and 75 hours.`,
    `${done} on ${at(10_000).slice(0, 10)} around 10:30, in about 167 hours; it can take between 83 and 250 hours.`,
  ])
})

test('an end a few minutes away is named in one form, whoever asks and however often', async () => {
  // The builder has three minutes left, and one and a half times that is likely.
  const one = shop({
    ...{ change: { way: 'quick' }, plan: { items: [item('S1', { landed: '0a1b2c3' }), item('S2')] } },
    ...{ helpers: [built.helper, agent('S2', 'build', { ...running, dispatchedAt: at(-17) })], lines: [built.line] },
  })
  const status = async () => (await answerCall(one.$, makeRegistry(one.$), callOf('status', 'person'), run)).text
  for (const text of [await one.estimate('person'), await one.estimate(), await status()]) expect(text).toContain('As a rough guess, this is done in about 5 minutes')
  expect(await one.notice()).toBe('The end last told stands: in about 5 minutes.')
})

test('the first count stands in the log once, and each new end that was told, whoever asked', async () => {
  const write = (engine: ReturnType<typeof shop>, given: Given) => {
    for (const one of given.helpers ?? []) engine.files.set(`${data}/shop/agents/${one.name}.json`, JSON.stringify(one))
    const path = `${data}/shop/log/0001.jsonl`
    const lines = (given.lines ?? []).map((one) => `${JSON.stringify(one)}\n`)
    engine.files.set(path, `${engine.files.get(path) ?? ''}${lines.join('')}`)
  }
  const one = shop(first(0, []))
  await one.estimate('person')
  expect(logged(one)).toEqual([])
  await one.estimate()
  expect([linesOf(one, 'counted'), linesOf(one, 'toldEnd')]).toMatchObject([[{ minutes: 0, agents: 14, parts: 6 }], []])
  // Both have reported, and the plan is cut to two parts, of which a rough time is told.
  write(one, first(0, both))
  one.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items: [item('S1'), item('S2')] }))
  const status = () => answerCall(one.$, makeRegistry(one.$), callOf('status', 'person'), run)
  await one.estimate('person')
  await one.estimate()
  await status()
  expect(linesOf(one, 'counted')).toHaveLength(1)
  // 60 to build S2, 20 to read it and 20 for the whole, and behind either reading 40 for a repair and the second look,
  // twice.
  expect(linesOf(one, 'toldEnd')).toMatchObject([{ end: at(360), parts: 2 }])
  // S1 is built and read. S2 and behind it S3 take 120 minutes each, and the whole 60.
  one.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items: ['S1', 'S2', 'S3'].map((id, index) => item(id, index === 0 ? {} : { after: [`S${String(index)}`] })) }))
  expect((await status()).text).toContain('Later than I said (around 18:00), since the plan has grown: As a rough guess, this is done today around 22:00')
  expect(linesOf(one, 'toldEnd')).toMatchObject([{ end: at(360) }, { end: at(600), parts: 3 }])
})

test('who takes a stopped session up again hears at once that the end told before has passed, and once', async () => {
  // Told the evening before as 23:00. S2 has the report of its first builder, so S3, S4 and S5 are built side by side, for
  // twice 20 minutes.
  const cut = planted.helpers.map((one) => (one.state === 'running' ? { ...one, state: 'stopped' } as const : one))
  const one = shop({
    ...{ plan: planted.plan, helpers: cut, change: { way: 'quick', stoppedAt: at(-700) } },
    lines: [...planted.lines, line('toldEnd', { at: at(-880), end: at(-780), parts: 5, as: [] })],
  })
  const project = inProject(one)
  project.made.run('/shop', ['switch', '-c', 'shop-2'])
  one.state.set('typedStart', { page: 'start', turnId: 'one' })
  const $ = { ...project.$, plugin: { root: '/plugin' } } as unknown as EngineInterface
  const begin = async () => (await answerCall($, makeRegistry($), callOf('begin', 'coordinator'), run)).text
  expect(await begin()).toContain(`\n\n${estimateTexts.nameEnd('Later than I said (yesterday around 23:00): This will probably be done today around 12:40.')}`)
  // Claude's own look names none, and the first agent's end says it no second time.
  expect(await begin()).not.toContain('This will probably')
  expect(await one.notice()).toBe('The end last told stands: around 12:40.')

  // Whoever says so in words hears it too.
  const said = shop({
    ...{ plan: planted.plan, helpers: cut, change: { way: 'quick', stoppedAt: at(-700) } },
    lines: [...planted.lines, line('toldEnd', { at: at(-880), end: at(-780), parts: 5, as: [] })],
  })
  const goOn = async () => (await answerCall(said.$, makeRegistry(said.$), callOf('stop', 'coordinator', { goOn: true }), run)).text
  expect(await goOn()).toBe([stopTexts.lifted, estimateTexts.nameEnd('Later than I said (yesterday around 23:00): This will probably be done today around 12:40.')].join('\n\n'))
  expect(await goOn()).toBe(stopTexts.noStop)
})

test("an end says how many parts wait for the person's own answer", async () => {
  const items = [item('S1', { requirements: ['REQ-1'] }), item('S2', { requirements: ['REQ-2'] }), item('S3')]
  const one = shop({ ...planted, plan: { items } })
  const status = async () => (await answerCall(one.$, makeRegistry(one.$), callOf('status', 'person'), run)).text
  for (const text of [await one.estimate(), await status()]) expect(text).not.toContain('part waits')
  const asked = { ...{ id: 'L-1', at: at(0), event: 'open', kind: 'question', text: 'REQ-1 and REQ-9: which one?', holder: 'person' }, from: 'shop-2-REQUIREMENTS-REVIEW-INTENT' }
  one.files.set(`${data}/shop/ledger/0001.jsonl`, `${JSON.stringify(asked)}\n`)
  expect(await one.estimate()).toContain(`${notIn} 1 part waits for your answer now.`)
  expect(await status()).toContain(', or later, since 1 part waits for your answer.')
})

test('while a stop holds the work, the answer says what lets it go on, also where that is the reset itself or a message', async () => {
  const none = 'There is no end to tell now: '
  const limit = ' Before that, "run to the limit" lets it go on, as long as less than 100 % of the week is used.'
  const left = ' Once it goes on, what is left probably takes about 55 minutes; it can take between 30 minutes and 2 hours.'
  const saturday = at(20 * 60)
  const cases: readonly (readonly [string, Given, number | null, string])[] = [
    ['at the stop', { percent: 96 }, null, `the weekly stop holds new agents back. Once the week has begun anew, on Monday at 04:00, a written message lets the work go on.${limit}`],
    ['with the reset near, by itself', { percent: 96, goesOn: true, resetsAt: saturday }, null, `the weekly stop holds new agents back. Once the week has begun anew, on Saturday at 08:00, the work goes on by itself, if this computer is on and this conversation open.${limit}`],
    ['with the reset more than a day away', { percent: 96, goesOn: true }, null, `the weekly stop holds new agents back. Once the week has begun anew, on Monday at 04:00, a written message lets the work go on.${limit}`],
    ['the week begun anew', { percent: 3 }, 96, 'the week has begun anew, and what is left waits for you: write Claude a message and it goes on.'],
    ["the person's own stop", { change: { way: 'quick', stoppedAt: at(-5) } }, null, 'the work was stopped, and no new agent starts until it is taken up again, by typing `/orchestra:start` or by saying so.'],
    // Only the conversation at work knows whether the rest fits above the stop.
    ['typed beside the conversation at work', { percent: 96, holder: 'other' }, null, 'whether the week lets the work go on shows in the conversation it belongs to.'],
  ]
  for (const [name, given, waits, says] of cases) {
    const one = shop({ ...planted, change: { way: 'quick' }, ...given })
    if (waits !== null) one.state.set('waitsForPerson', waits)
    expect([name, (await one.estimate('person')).split('\n\n')[0]]).toEqual([name, `${none}${says}${left}`])
  }
})

test('that the work does not fit is told once, and again once the stop or the extra usage has changed', async () => {
  const path = `${data}/shop/work.json`
  const given = { ...planted, lines: [...week, ...planted.lines], change: { way: 'thorough' } as const, stop: 98 }
  // 13 agents are to come, so 26 at half a point each.
  const one = shop({ ...given, percent: 88 })
  const has = async (caller?: Caller) => {
    const text = await one.estimate(caller)
    // Whatever was told before, no end is named as if the pause did not come.
    expect([text.includes('This will probably be done'), text.includes('Without the pause at your weekly stop')]).toEqual([false, true])
    // The moment the week begins anew is named once, whichever sentence holds it.
    expect([text.split('Monday at 04:00').length, text.includes(' With it, not before Monday at 04:00. The rest')]).toEqual([2, !text.includes('will probably not fit')])
    return [text.includes(' % is used, and the rest needs about 13 % more'), text.includes(estimateTexts.askFirst)]
  }
  expect(await has()).toEqual([true, true])
  // The week fills further.
  one.seen.percent = 93
  expect(await has()).toEqual([false, false])
  // The person who asks for it is told each time, and asked nothing.
  expect(await has('person')).toEqual([true, false])
  one.files.set(rulingsPath, stopAt(97))
  expect(await has()).toEqual([true, true])
  expect(await has()).toEqual([false, false])
  const work = JSON.parse(one.files.get(path) ?? '') as Work
  const extra = work.sessions.map((session) => ({ ...session, mayUseCredits: true }))
  one.files.set(path, JSON.stringify({ ...work, sessions: extra }))
  expect(await has()).toEqual([true, true])

  // One that ran to the limit is told and not asked, and extra usage carries it past the limit.
  const limit = (mayUseCredits: boolean) => shop({ ...given, percent: 95, stop: 100, change: { ...given.change, mayUseCredits } }).estimate()
  expect([await limit(false), await limit(true)].map((text) => [text.includes('will probably not fit'), text.includes(estimateTexts.askFirst)])).toEqual([[true, false], [false, false]])
  expect(await shop({ ...given, percent: 60 }).estimate()).not.toContain('not fit')
  expect([estimateTexts.lastOnes, ...estimateTexts.guessed(['review-code', 'review-code', 'fix'])]).toEqual([
    'No further agent is planned after those at work now; repairs can still follow.',
    'Not measured yet and counted like similar agents, so only roughly: 2 agents that read the code and 1 agent that repairs.',
  ])
  // Of these 326 minutes 60 fall into this week.
  expect(await shop({ ...given, percent: 88, resetsAt: at(60) }).estimate()).not.toContain('not fit')
})

test('an end that moved says from which one, by the clock of the day it was told for, and that the plan has grown', async () => {
  const told = (move: 'later' | 'earlier' | 'gone', end: number, hasGrown = false): string =>
    estimateTexts.moved(move, { at: at(-60), end: at(end), parts: 3, isLeast: false, as: [] }, now, hasGrown)
  expect([told('later', 60), told('later', 60, true), told('earlier', 26 * 60), told('later', -13 * 60), told('gone', 60, true)]).toEqual([
    'Later than I said (around 13:00): ',
    'Later than I said (around 13:00), since the plan has grown: ',
    'Earlier than I said (tomorrow around 14:00): ',
    'Later than I said (yesterday around 23:00): ',
    'The time I said (around 13:00) no longer holds, since the plan has grown: ',
  ])

  // Three parts are told a rough time. With six a first one would wait for a quarter of them to land, and one that was told
  // moves instead where one of the six waits for another.
  const one = shop({ ...first(0, both), plan: { items: ['S1', 'S2', 'S3'].map((id) => item(id)) } })
  // The person who types it has been told it as well.
  expect(await one.estimate('person')).toStartWith('As a rough guess, this is done today around 18:00')
  one.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items: [1, 2, 3, 4, 5, 6].map((id) => item(`S${String(id)}`, id === 4 ? { after: ['S3'] } : {})) }))
  expect(await one.estimate()).toStartWith('Later than I said (around 18:00), since the plan has grown: As a rough guess, this is done today around 22:00')
  expect(await one.estimate()).toStartWith('As a rough guess, this is done today around 22:00')

  // Two of eight parts have landed, and a ninth leaves fewer than a quarter. The end told lies in the range of what is likely now.
  const nine = first(2, both)
  const grown = shop({ ...nine, plan: { items: [...(nine.plan?.items ?? []), item('S7'), item('S8'), item('S9')] } })
  tells(grown, { end: at(510), parts: 8 })
  expect(await grown.notice()).toBe('The end last told stands: around 20:30.')
  expect(await grown.estimate()).toStartWith('As a rough guess, this is done today around 20:30')
})

test('an end that hardly moved is told as it was told last, whichever conversation told it', async () => {
  // 163 minutes are counted, so 326 are likely, and 17:00 is no move from there.
  const given = { ...planted, change: { way: 'thorough' } as const }
  const told = (...ends: readonly number[]) => ({ ...given, lines: [...planted.lines, ...ends.map((end) => line('toldEnd', { at: at(-90), end: at(end), parts: 4, as: [] }))] })
  const one = shop(told(30, 300))
  const status = async (): Promise<string> => (await answerCall(one.$, makeRegistry(one.$), callOf('status', 'coordinator'), run)).text
  // The one that was here before told 12:30 first and 17:00 last.
  expect(await status()).toContain('done today around 17:00')
  expect(await one.estimate()).toStartWith('This will probably be done today around 17:00')
  // It keeps the parts it was told for, or a later move would not say that the plan has grown.
  expect(saidIn(linesOf(one), 'shop-2').at(-1)).toMatchObject({ end: at(300), parts: 4, as: ['week'] })
  expect(await shop(told(30, 60)).estimate()).toStartWith('Later than I said (around 13:00), since the plan has grown: This will probably be done today around 17:30')
})

test('of two conversations that had the folder in turn the one that told an end last is gone by', async () => {
  // 17:30 is reckoned, which is a move from neither end.
  const other = shop({ ...planted, change: { way: 'thorough' } })
  tells(other, { at: at(-90), end: at(240), parts: 5 })
  tells(other, { end: at(300), parts: 5, conversation: 'other' })
  expect(await other.estimate('person')).toStartWith('This will probably be done today around 17:00')

  // What the other one told is taken back once, also where Claude Code was closed and opened behind that.
  const read = measured('S1-REVIEW-CODE', 'review-code', 20)
  const back = shop({
    ...{ plan: { items: [item('S1', { landed: '0a1b2c3' }), item('S2')] }, helpers: [read.helper] },
    lines: [read.line, line('toldEnd', { at: at(-60), end: at(30), parts: 1, as: [] }), { ...line('toldEnd', { at: at(-30), end: at(150), parts: 2, as: [] }), conversation: 'other' }],
  })
  expect(await back.notice()).toContain('The time I said (around 14:30) no longer holds: ')
  for (const closes of [false, true]) {
    if (closes) back.state.clear()
    expect([await back.notice(), (await back.estimate()).includes('no longer holds')]).toEqual([null, false])
  }
  // A time that can be told again is news then, though it is the one taken back.
  back.state.clear()
  back.files.set(`${data}/shop/plan.json`, JSON.stringify({ format: 1, sessions: [], items: [item('S1', { landed: '0a1b2c3' }), item('S2', { landed: '0a1b2c3' })] }))
  expect(await back.notice()).toStartWith(estimateTexts.nameEnd('As a rough guess, this is done today around 14:30').slice(0, -1))

  // That it is due any moment is said once as well.
  const late = shop({
    ...{ plan: { items: [item('S1')] }, change: { way: 'quick' }, helpers: [built.helper, agent('S1', 'fix', { ...running, name: 'S1-FIX', dispatchedAt: at(-60) }), measured('OLD-FIX', 'fix', 12, old).helper] },
    lines: [built.line, measured('OLD-FIX', 'fix', 12, old).line, line('toldEnd', { at: at(-90), end: at(-30), parts: 1, as: [] })],
  })
  expect(await late.notice()).toContain('any moment now; it has already taken longer than usual')
  late.state.clear()
  expect(await late.notice()).toBe('The end last told stands: any moment now.')
})

test("Claude's own look at the status names an end that moved for the person, once", async () => {
  const answer = async (one: ReturnType<typeof shop>, caller: Caller) => (await answerCall(one.$, makeRegistry(one.$), callOf('status', caller), run)).text
  const moved = () => shop({ ...planted, lines: [...planted.lines, line('toldEnd', { at: at(-30), end: at(30), parts: 5, as: [] })] })
  const said = 'Later than I said (around 12:30): This will probably be done today around 16:30.'
  const one = moved()
  expect(await answer(one, 'coordinator')).toContain(`- ${estimateTexts.nameEnd(said)}\n`)
  // It counts as told, so nothing says it a second time.
  expect(await one.notice()).toBe('The end last told stands: around 16:30.')
  expect(await answer(one, 'coordinator')).toContain('\n- This will probably be done today around 16:30.\n')
  const typed = await answer(moved(), 'person')
  expect([typed.includes(said), typed.includes(estimateTexts.nameEnd('').slice(0, -1))]).toEqual([true, false])
  // That nobody is planned any more is said once as well. Who typed for it has read it, and what Claude looked up for itself
  // nobody has.
  for (const [caller, wanted] of [['person', false], ['coordinator', true]] as const) {
    const over = shop({ change: { way: 'quick' }, plan: { items: [item('S1', { landed: '0a1b2c3' })] } })
    expect(await answer(over, caller)).toContain(estimateTexts.nothingLeft)
    expect([caller, (await over.notice())?.includes(estimateTexts.nothingLeft) === true]).toEqual([caller, wanted])
  }
  // Beside the conversation at work nothing is kept, so its next notice still tells it.
  expect(await answer(shop({ ...planted, holder: 'other' }), 'coordinator')).not.toContain(estimateTexts.nameEnd('').slice(0, -1))
})

test('behind a start by a script nobody is told an end, but that the week does not hold the work', async () => {
  const opening = estimateTexts.nameEnd('').slice(0, -1)
  const over = { change: { way: 'quick' }, plan: { items: [item('S1', { landed: '0a1b2c3' })] } } as const
  const moved = { ...planted, lines: [...planted.lines, line('toldEnd', { at: at(-30), end: at(30), parts: 5, as: [] })] }
  for (const [name, given] of [['nobody is planned any more', over], ['a first end', planted], ['one that moved', moved]] as const) {
    for (const origin of ['composer', 'sdk'] as const) {
      const one = shop(given)
      one.state.set('startOrigin', origin)
      const before = linesOf(one, 'toldEnd').length
      const status = (await answerCall(one.$, makeRegistry(one.$), callOf('status', 'coordinator'), run)).text
      expect([name, origin, status.includes(opening)]).toEqual([name, origin, origin === 'composer' && given !== over])
      const other = shop(given)
      other.state.set('startOrigin', origin)
      const notice = await other.notice()
      expect([name, origin, notice?.startsWith(opening) ?? null]).toEqual([name, origin, origin === 'composer' ? true : null])
      // The log says of nobody that they were told, while the count of the session is kept.
      expect([name, origin, linesOf(other, 'toldEnd').length > before, linesOf(other, 'counted').filter(({ session }) => session === 'shop-2').length]).toEqual([name, origin, origin === 'composer', 1])
    }
  }
  const full = shop({ ...planted, lines: [...week, ...planted.lines], percent: 78 })
  full.state.set('startOrigin', 'sdk')
  const notice = await full.notice()
  expect(notice).toStartWith('This will probably not fit into your week: 78 % is used')
  expect(notice).toContain(estimateTexts.askFirst)
  expect(linesOf(full, 'toldEnd')).toEqual([])
  expect(await full.notice()).toBeNull()
})

test('a told time goes at once where a build nobody measured comes in, and with readers nobody measured where it holds them no more', async () => {
  const said = { parts: 2 }
  const landed = { landed: '0a1b2c3' }
  const read = measured('S1-REVIEW-CODE', 'review-code', 20)
  const reading = agent('S2', 'review-code', { ...running, name: 'S2-REVIEW-CODE', dispatchedAt: at(-5) })
  // The coordinator built two parts itself, so no agent has built one, and a third is planned.
  const grown = shop({ plan: { items: [item('S1', landed), item('S2', landed), item('S3')] }, helpers: [read.helper, reading], lines: [read.line] })
  tells(grown, { ...said, end: at(60) })
  expect(await grown.notice()).toBe(estimateTexts.nameEnd(`The time I said (around 13:00) no longer holds, since the plan has grown: ${estimateTexts.notMeasured(['build'], true)}`))
  expect(await grown.notice()).toBeNull()

  // At `quick` a time was told by the builders alone, and the level then calls for readers, whom nobody has measured.
  const building = agent('S2', 'build', { ...running, name: 'S2-BUILD', dispatchedAt: at(-5) })
  const raised = (end: number) => {
    const one = shop({ plan: { items: [item('S1', landed), item('S2')] }, helpers: [built.helper, building], lines: [built.line] })
    tells(one, { ...said, end: at(end) })
    return one
  }
  // A reader takes 20 like the builder, a repair 10 and the second look 10: 15 and 40 for S2, and 40 for the whole. One part
  // is done, so what a time waits for is that somebody reads one.
  const planned = 'The plan calls for 6 agents on 2 parts so far, and repairs usually add more. A time can come once the first part has been read.'
  expect(await raised(30).notice()).toBe(estimateTexts.nameEnd(`The time I said (around 12:30) no longer holds: I cannot give a new one yet. ${planned}`))
  // One that lies behind these 95 minutes still can hold, and is told again against twice of them.
  const later = await raised(120).estimate()
  expect(later).toStartWith('Later than I said (around 14:00): As a rough guess, this is done today around 15:00')
  expect(later).toContain('Not measured yet and counted like similar agents, so only roughly: 3 agents that read the code and 1 agent that uses the result.')
  expect(await raised(180).notice()).toBe('The end last told stands: around 15:00.')
  const byHand = shop({ plan: { items: [item('S1', landed), item('S2')] } })
  expect((await byHand.estimate()).split('\n\n')[0]).toBe(`There is no measured figure yet of when this is done. ${planned}`)
})

test('while a finding is open the end counts its repair, though everyone has read, and one that the person lets stand holds nothing', async () => {
  const read = measured('S1-REVIEW-PROOF', 'review-proof', 10)
  const own = { id: 'L-1', at: at(-5), event: 'open', kind: 'finding', text: 'It loses a sale.', holder: 'coordinator' }
  const finding = { ...own, from: 'S1-REVIEW-PROOF 1 F1' }
  const of = (entry: JsonObject | null) => {
    const one = shop({ plan: { items: [item('S1')] }, helpers: [built.helper, read.helper], lines: [before, built.line, read.line] })
    if (entry !== null) one.files.set(`${data}/shop/ledger/0001.jsonl`, `${JSON.stringify(entry)}\n`)
    return one
  }
  // Half of a build of 20 and half of a reading of 10.
  const answer = await of(finding).estimate()
  expect(answer).toStartWith('As a rough guess, this is done today around 12:30, in about 30 minutes; it can take between 15 minutes and 1 hour.')
  expect(answer).toEndWith('\n\nNo further agent is planned, but what was found is still to be mended and looked at again.')
  // Nor does what `end` leaves for later: a lesson and a fault of orchestra's own, a saving, and a point on the requirements.
  const others = [
    { ...finding, holder: 'person', ruling: 1 },
    { ...own, class: 'minor', text: 'The bill was forgotten twice.' },
    { ...finding, class: 'minor', text: "To report: orchestra's own line at a turn's end is wrong." },
    { ...finding, class: 'optional', from: 'shop-2-SAVINGS-READ-PLAN 1 F1' },
    { ...finding, class: 'important', from: 'shop-2-REQUIREMENTS-READ-PLAN 1 F1' },
  ]
  for (const entry of [null, ...others]) expect([entry, await of(entry).estimate()]).toEqual([entry, estimateTexts.nothingLeft])
  // What is important is mended whoever opened it, and so is what somebody gave to a part.
  for (const entry of [{ ...own, class: 'important' }, { ...own, class: 'minor', item: 'S1' }]) expect([entry, await of(entry).estimate()]).toEqual([entry, answer])
})

test('once the work has ended it says when, and that no conversation works here only where none did', async () => {
  const one = shop(planted)
  const path = `${data}/shop/work.json`
  one.files.set(path, JSON.stringify({ ...(JSON.parse(one.files.get(path) ?? '') as Work), end: { at: at(-60), how: 'done' } }))
  expect(await one.type()).toEqual({ exitCode: 1, text: statusTexts.workEnded('shop', at(-60)) })
  one.files.delete(held)
  expect(await one.type()).toEqual({ exitCode: 1, text: statusTexts.noWork })
})

test('typed beside the conversation at work it says the same, and that it asked for no look, and writes nothing', async () => {
  const own = shop(planted)
  const other = shop({ ...planted, holder: 'other' })
  const files = new Map(other.files)
  await answerCall(other.$, makeRegistry(other.$), callOf('status', 'person'), run)
  const answer = await other.type()
  expect(answer).toEqual({ exitCode: 0, text: [(await own.type())?.text, estimateTexts.notFromHere].join('\n\n') })
  expect(answer?.text).toContain(ends(33 + 45 + 55))
  expect(new Map(other.files)).toEqual(files)
})

// Drawn states. What must be true in each is reckoned here once more, by hand and more simply.

/** Even numbers from 0 to 1 out of a fixed seed, so that every run draws the same states. */
function drawer(seed: number) {
  let state = seed
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
  const upTo = (most: number): number => Math.floor(next() * (most + 1))
  const oneOf = <T>(...some: readonly T[]): T => some[upTo(some.length - 1)] as T
  return { upTo, oneOf, is: (chance: number): boolean => next() < chance }
}

/** One state of a session, with what is true in it: how many minutes are counted, and who is still to come or at work. */
function drawState({ upTo, oneOf, is }: ReturnType<typeof drawer>) {
  const takes = { build: oneOf(20, 60, 100, 200), 'review-code': oneOf(10, 20), research: 10, fix: oneOf(12, 40) }
  type Kind = keyof typeof takes
  interface Step {
    readonly job: Kind
    readonly since: number
    readonly isAgain: boolean
  }
  const comes = (job: Kind): Step => ({ job, since: 0, isAgain: false })
  const isLater = is(0.6)
  // The coordinator built what has landed itself, so that nobody has measured a build.
  const isByHand = !isLater && is(0.4)
  // Each part has landed, so that repairs and the readers of the whole are left.
  const isNearEnd = is(0.2)
  const isRead = is(0.6)
  const helpers: Helper[] = []
  const lines: LogLine[] = []
  const known = new Set<string>()
  /** Each agent at work, by its job, with the minutes of its present round so far and whether that is a later one. */
  const working: Step[] = []
  const reports = (on: string, job: Kind, given: Partial<Helper> = {}): void => {
    const name = `${on}-${job.toUpperCase()}`
    helpers.push(agent(on, job, { name, dispatchedAt: at(-400), ...given }))
    lines.push(line('reported', { at: at(-400 + takes[job]), agent: name, round: 1 }, given.session))
    known.add(job)
  }
  const works = (on: string, job: Kind): Step => {
    const since = is(0.3) ? takes[job] + upTo(9) : upTo(takes[job])
    const name = `${on}-${job.toUpperCase()}`
    const isAgain = is(0.2)
    helpers.push(agent(on, job, { ...running, name, dispatchedAt: at(isAgain ? -200 : -since), ...(isAgain ? { rounds: 2 } : {}) }))
    if (isAgain) lines.push(line('messaged', { at: at(-since), agent: name, round: 2 }))
    const step = { job, since, isAgain }
    working.push(step)
    return step
  }
  if (isLater) {
    const minutes = oneOf(0, 20, 60, 200, 200)
    lines.push(...week, line('counted', { at: at(-401), minutes, agents: 2, parts: 9 }, 'shop-1'))
    for (const job of ['build', 'review-code', 'research', 'fix'] as const) if (job === 'research' || is(0.85)) reports('S9', job, { ...old, dispatchedAt: at(-400) })
    if (is(0.5)) helpers.splice(helpers.findIndex(({ job }) => job === 'research'), 1)
  }

  // After one agent alone a session says nothing of the next one.
  const hasFactor = isLater && helpers.length > 1
  let hasFailed = false
  const toCome: Kind[] = []
  const chains: (readonly Step[])[] = []
  const count = 1 + upTo(6)
  const items = Array.from({ length: count }, (_none, index): PlannedItem => {
    const id = `S${String(index + 1)}`
    if (is(0.1)) return item(id, { dropped: 'Nobody needs it.' })
    if (is(0.1)) {
      if (is(0.3)) works(id, 'research')
      else toCome.push('research')
      return item(id, { paths: [] })
    }
    const state = isNearEnd ? 'landed' : isByHand
      ? oneOf('open', 'at work', 'by hand')
      : oneOf('open', 'open', 'at work', 'at work', 'failed', 'built', 'read', 'landed', 'landed', 'by hand')
    const chain: Step[] = []
    if (state === 'at work') chain.push(works(id, 'build'))
    if (state === 'open' || state === 'failed') {
      chain.push(comes('build'))
      toCome.push('build')
    }
    if (state === 'failed') {
      hasFailed = true
      helpers.push(agent(id, 'build', { name: `${id}-BUILD`, state: 'failed', report: null, dispatchedAt: at(-200) }))
    }
    if (state === 'built' || state === 'read' || state === 'landed') reports(id, 'build')
    const isDone = state === 'landed' || (state === 'by hand' && is(0.7))
    if (isRead && isDone) reports(id, 'review-code')
    if (isRead && !isDone) {
      const isReading = state === 'read'
      chain.push(isReading ? works(id, 'review-code') : comes('review-code'))
      if (!isReading) toCome.push('review-code')
    }
    chains.push(chain)
    return item(id, state === 'landed' || state === 'by hand' ? { landed: '0a1b2c3' } : {})
  })
  const parts = items.filter(({ dropped }) => dropped === undefined)
  let whole: Step | null = null
  if (isRead && parts.filter(({ paths }) => paths.length > 0).length > 1) {
    const isOver = toCome.length === 0 && working.length === 0
    if (isOver && is(0.6)) whole = works('W', 'review-code')
    else if (isOver && is(0.5)) reports('W', 'review-code')
    else {
      toCome.push('review-code')
      whole = comes('review-code')
    }
  }
  let fix: Step | null = null
  if (is(isNearEnd ? 0.5 : 0.25)) fix = works('F1', 'fix')
  else if (is(0.1)) {
    hasFailed = true
    helpers.push(agent('F1', 'fix', { name: 'F1-FIX', state: 'failed', report: null, dispatchedAt: at(-100) }))
  }

  const mean = [...known].reduce((sum, job) => sum + takes[job as Kind], 0) / Math.max(1, known.size)
  /** What a job takes: as measured, a repair half of a build, and what nobody measured as long as the others do. */
  const timeOf = (job: Kind): number => (known.has(job) ? takes[job] : job === 'build' ? 0 : job === 'fix' ? (known.has('build') ? takes.build : mean) / 2 : mean)
  // A later round takes half of a first one.
  const leftOf = (step: Step | null): number => (step === null ? 0 : Math.max(0, timeOf(step.job) / (step.isAgain ? 2 : 1) - step.since))
  const [repair, look] = [timeOf('fix'), timeOf('review-code') / 2]
  /** What follows the reading of a part: nothing behind a second look, and no repair behind one. */
  const behind = (chain: readonly Step[]): number => {
    const reader = chain.find(({ job }) => job === 'review-code')
    return reader === undefined || reader.isAgain ? 0 : look + (chain.some(({ job, isAgain }) => job === 'build' && isAgain) ? 0 : repair)
  }
  const longest = Math.max(0, ...chains.map((chain) => chain.reduce((sum, step) => sum + leftOf(step), 0) + behind(chain)))
  // A repair that went out behind the reader of the whole is that of what this one found.
  const wasRead = helpers.some(({ name }) => name === 'W-REVIEW-CODE')
  const isMended = fix !== null && wasRead && (whole === null || whole.isAgain || fix.since < whole.since)
  const isLooked = isMended || (whole !== null && !whole.isAgain)
  const last = isLooked ? look + (isMended ? 0 : repair) : 0
  const counted = Math.max(longest + leftOf(whole), fix === null ? 0 : leftOf(fix) + (isRead && !isLooked ? look : 0)) + last

  /** An end that is likely to have been told: to the half hour, or to five minutes where it is near. */
  const nearby = (): number => {
    const minutes = counted * oneOf(0.8, 1, 1.5, 2, 3, 4, 5, 8)
    const step = minutes < 50 ? 5 : 30
    return step * Math.round(minutes / step + oneOf(-1, 0, 1))
  }
  /** The end the log holds as the first one told, with the parts there were. */
  const told = is(0.4) ? { minutes: nearby(), parts: Math.max(1, parts.length + upTo(6) - 3) } : null
  if (told !== null) {
    lines.push(line('counted', { at: at(-290), minutes: 30, agents: 3, parts: Math.max(1, told.parts + upTo(6) - 3) }))
    lines.push(line('toldEnd', { at: at(-280), end: toldAt(now + told.minutes * 60_000, told.minutes + 280), parts: told.parts, as: [] }))
  }
  const said = is(0.5) ? { end: at(nearby()), parts: Math.max(1, parts.length - upTo(1)), isLeast: is(0.1), hasPause: false, at: '' } : null
  // Told in this week or in the one before, which was over at least four days ago.
  if (said !== null) Object.assign(said, { hasPause: said.parts % 2 === 0, at: at(counted % 3 < 1 ? -9 * 1440 : -30) })
  const isStopped = is(0.1)
  const percent = oneOf(5, 40, 77, 78, 79, 79, 79, 85)
  const resetIn = oneOf(2 * 60, 5 * 60, 20 * 60, 64 * 60)
  const given: Given = {
    ...{ plan: { items }, helpers, lines, percent, resetsAt: at(resetIn), goesOn: is(0.5) },
    change: { way: isRead ? 'simple' : 'quick', stoppedAt: isStopped ? at(-5) : null },
  }
  return { given, said, told, counted, known, toCome, working, hasFailed, hasFactor, isHeld: isStopped || percent > 80, resetIn, all: parts.length }
}

const days = ['Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']
/** How many minutes from now the first such moment of a text lies, as `tomorrow around 08:00`, or `null`. It was told at `from`. */
function momentIn(text: string, from = now): number | null {
  const [, day = 'today', hours, minutes] = /(?:(yesterday|today|tomorrow|[A-Z]\w+day|\d{4}-\d\d-\d\d) )?around (\d\d):(\d\d)/.exec(text) ?? []
  if (hours === undefined) return null
  const near = ['yesterday', 'today', 'tomorrow'].indexOf(day)
  const apart = near === -1 ? -2 : near - 1 + Math.floor((from - now) / 86_400_000 + 0.5)
  const ahead = days.includes(day) ? days.indexOf(day) : apart === -2 ? Math.round((new Date(`${day}T12:00:00`).getTime() - now) / 86_400_000) : apart
  return ahead * 1440 + (Number(hours) - 12) * 60 + Number(minutes)
}
/** The figures of `in about ...; it can take between ... and ...`, in minutes. */
function spansIn(text: string): { readonly about: number; readonly range: readonly [number, number] | null } | null {
  const inMinutes = (figure: string, unit: string): number => Number(figure) * (unit.startsWith('hour') ? 60 : 1)
  const about = / in about ([\d.]+) (minutes|hours?)/.exec(text)
  if (about === null) return null
  const range = /between ([\d.]+)(?: (minutes|hours?))? and ([\d.]+) (minutes|hours?)/.exec(text)
  const [, from = '', unit, to = '', last = ''] = range ?? []
  return { about: inMinutes(about[1] ?? '', about[2] ?? ''), range: range === null ? null : [inMinutes(from, unit ?? last), inMinutes(to, last)] }
}
/** The end a text names, as `today around 14:30` or `any moment now`, and what stands in front of it. */
const endOf = (text: string): string | null => /(?:probably be|this is) done (?:before your week runs full after all: )?(any moment now|in about \d+ minutes|.*? around \d\d:\d\d)/.exec(text)?.[1] ?? null
/** The same of any answer, also of the line that says that the end last told stands, which leaves the day out where it is today. */
const namedIn = (text: string): string | null => (endOf(text) ?? /^The end last told stands: (.*?)(?:, without the pause.*)?\.$/.exec(text)?.[1])?.replace(/^today /, '') ?? null
const namesPause = (text: string): boolean => /without the pause at (?:your|the) weekly stop/i.test(text)
const moveIn = (text: string): string => /(?:Later|Earlier) than I said \(.*?\)|The time I said \(.*?\) no longer holds/.exec(text)?.[0] ?? ''

/** What is untrue in the answers of one state. */
async function untruths(state: ReturnType<typeof drawState>): Promise<readonly string[]> {
  const { given, said, told, counted, known, toCome, working, hasFailed, hasFactor, isHeld, resetIn, all } = state
  const engine = shop(given)
  // Each of the two keeps what it tells, so whichever comes first is asked in a folder of its own.
  const other = shop(given)
  const third = shop(given)
  for (const one of [engine, other, third]) if (said !== null) tells(one, { at: said.at, end: said.end, parts: said.parts, as: [...(said.isLeast ? ['least'] : []), ...(said.hasPause ? ['paused'] : [])] })
  const status = async ({ $ }: typeof engine = engine): Promise<string> => {
    const lines = (await answerCall($, makeRegistry($), callOf('status', 'coordinator'), run)).text.split('\n\n')[0]?.split('\n') ?? []
    return lines.filter((one) => /done|are left/.test(one)).join('\n')
  }
  const before = await status(other)
  const notice = (await third.notice()) ?? ''
  const text = await engine.estimate('person')
  const kept = linesOf(engine, 'toldEnd').at(-1)
  const after = await status()
  const again = await engine.estimate()
  const end = endOf(text)
  const clock = end === null ? null : momentIn(end)
  const spans = spansIn(text)
  const builds = [...toCome, ...working.map(({ job }) => job)].includes('build')
  const move = moveIn(text)
  // The log holds it to the half hour, since it was told hours before.
  const heard = said === null ? (told === null ? null : toldAt(now + told.minutes * 60_000, told.minutes + 280)) : said.isLeast ? null : said.end
  const hadPause = said !== null && !said.isLeast && said.parts % 2 === 0
  const isLastWeeks = hadPause && counted % 3 < 1
  const checks: readonly (readonly [string, boolean])[] = [
    ['a notice names another end', end !== null && namedIn(notice) !== null && namedIn(notice) !== namedIn(text)],
    ['two places differ on the pause', end !== null && [before, after, again, ...(namedIn(notice) === null ? [] : [notice])].some((one) => namesPause(one) !== namesPause(text))],
    ['late or freed behind a pause that has been', isLastWeeks && /than I said|after all/.test(`${before}${text}${after}${again}${notice}`)],
    ['status names another end', endOf(before) !== end || endOf(after) !== end],
    ['the next answer names another end', endOf(again) !== end || JSON.stringify(linesOf(engine, 'toldEnd').at(-1)) !== JSON.stringify(kept)],
    ['status tells the move otherwise', end !== null && moveIn(before) !== move],
    ['a move is told twice', moveIn(after) !== '' || moveIn(again) !== '' || `${after}${again}`.includes('after all')],
    ['a pause goes that nobody told, or that may still come', text.includes('after all') && (said?.end === undefined || said.parts % 2 !== 0 || /at your weekly stop|not fit/.test(text))],
    ['status hides that it is a rough guess', end !== null && /a rough guess/i.test(text) !== /a rough guess/i.test(before)],
    ['a time that rests on similar agents and is not called rough', end !== null && text.includes('counted like similar agents') && !/a rough guess/i.test(text)],
    ['an end without the time of a build', end !== null && builds && !known.has('build')],
    ['no end though the builds are measured', end === null && hasFactor && all > 0 && !isHeld && counted >= 1 && (!builds || known.has('build'))],
    ['an end before what is counted', clock !== null && clock < (counted < 50 ? 5 * Math.round(counted / 5) : counted < 57.5 ? 45 : 30 * Math.round(counted / 30))],
    ['any moment now too early', end === 'any moment now' && (toCome.length > 0 || counted >= 1)],
    ['any moment now later than said', end === 'any moment now' && move.startsWith('Later')],
    ['a pause that ends before the end', `${before}${again}`.includes('not before') && clock !== null && resetIn <= clock],
    // One told with a pause is behind it in a new week.
    ['another end without a word', clock !== null && move === '' && heard !== null && at(clock) !== heard && !isLastWeeks],
    ['a move to where it was', clock !== null && move !== '' && (move.startsWith('Later') ? clock <= (momentIn(move) ?? 0) : clock >= (momentIn(move) ?? 0))],
    ['two times that do not agree', clock !== null && spans !== null && Math.abs(spans.about - clock) > (spans.about < 57.5 ? 5 : spans.about < 600 ? 30 : 45)],
    ['a time outside its range', (spans?.range ?? null) !== null && spans !== null && (spans.about < (spans.range?.[0] ?? 0) || spans.about > (spans.range?.[1] ?? 0))],
    ['nobody left though one is', /have reported|are left\./.test(`${before}${text}`) && (toCome.length > 0 || working.length > 0)],
    ['all have reported though one failed', hasFailed && /have reported/.test(`${before}${text}`)],
  ]
  return checks.flatMap(([what, isSo]) => (isSo ? [what] : []))
}

// Several short tests, since one long one would not say at which state it failed.
for (const [seed, from] of [2, 3, 5, 7, 11, 13, 17, 19].flatMap((one) => [[one, 0], [one, 8]] as const)) {
  test(`whatever the state, no answer says what is not so, and status and estimate name one end: seed ${String(seed)}, from state ${String(from)}`, { timeoutMs: loadLimit }, async () => {
    const draw = drawer(seed)
    const found: string[] = []
    for (let number = 0; number < from + 8; number += 1) {
      const state = drawState(draw)
      if (number < from) continue
      for (const what of await untruths(state)) found.push(`${what}: state ${String(number)}`)
    }
    expect(found).toEqual([])
  })
}

// One work that goes on step by step, in two conversations that hold its folder in turn. Kept beside it is what the person
// has heard, since each new end has to be told against that.

type Conversation = typeof me | 'other'
/** Where an end is named: the two commands somebody types, the two calls Claude makes, and what an agent's end adds. */
const places = ['typed estimate', 'typed status', 'estimate', 'status', 'notice'] as const
type Place = (typeof places)[number]

/** How far a part is. One that the coordinator built itself is `built` with nobody measured. */
interface Part {
  readonly id: string
  state: 'open' | 'building' | 'built' | 'reading' | 'read' | 'dropped'
  /** When its agent went out. */
  since: number
  isLanded: boolean
}

/** What is untrue in the answers of one work, over its steps. `hasWeek` is whether the account has a week that fills and begins anew. */
async function walk(seed: number, steps: number, hasWeek = false): Promise<readonly string[]> {
  const { upTo, oneOf, is } = drawer(seed)
  // The session before took 40 minutes where it had counted 20. A first session has none before it.
  const isLater = is(0.4)
  const olds = !isLater ? [] : [measured('OLD-1', 'build', 40, old), measured('OLD-2', is(0.5) ? 'review-code' : 'exercise', 20, old)]
  const known = new Map<string, number>(olds.map(({ helper }, index) => [helper.job ?? '', index === 0 ? 40 : 20]))
  const one = shop({
    helpers: olds.map(({ helper }) => helper),
    lines: [
      ...(isLater ? [line('counted', { at: at(-301), minutes: 20, agents: 2, parts: 9 }, 'shop-1'), ...olds.map((past) => past.line)] : []),
      // Three points for each agent.
      ...(hasWeek ? [['start', 10, 0], ['end', 22, 4]] : []).map(([when = '', percent = 0, agents = 0]) => line('usage', { when, percent, agents, resetsAt: monday, stop: 80, at: at(-600) }, 'shop-1')),
    ],
  })
  // Drawn by itself, so that a seed gives the same work with a week and without.
  const chance = drawer(seed + 100_000)
  const usedUp = { percent: 40 + chance.upTo(38), stop: 80, resetIn: 60 + chance.upTo(900), newSince: -1 }
  const states = { [me]: one.state, other: new Map<string, unknown>() }
  const others = {
    get: ({ key }: { key: string }) => Promise.resolve({ value: states.other.get(key), version: 0 }),
    set: ({ key }: { key: string }, value: unknown) => Promise.resolve({ isSet: states.other.set(key, value).size > 0, version: 1 }),
  }
  const engines = { [me]: one.$, other: { ...one.$, state: others, session: { ...one.$.session, id: () => Promise.resolve('other') } } as unknown as EngineInterface }

  let minute = 0
  // The functions below change both, so neither type may narrow to what it begins with.
  let holder = me as Conversation
  /** Whether the end told last was taken back, whoever told it. */
  let isGone = false as boolean
  let way: 'quick' | 'simple' = oneOf('quick', 'simple')
  let isStopped = false as boolean
  const parts: Part[] = []
  const add = (state: Part['state'], isLanded = false): void => {
    parts.push({ id: `S${String(parts.length + 1)}`, state, since: minute, isLanded })
  }
  // What the coordinator builds itself has landed, and nobody has measured it.
  const isByHand = is(0.3)
  for (let left = upTo(2); left >= 0; left -= 1) add(isByHand ? 'built' : 'open', isByHand)
  // Who reads the whole work, once every part is read.
  const whole: Part = { id: 'W', state: 'built', since: 0, isLanded: false }
  const took: Record<'build' | 'review-code', number[]> = { build: [], 'review-code': [] }

  const folder = `${data}/shop`
  const record = JSON.parse(one.files.get(`${folder}/work.json`) ?? '') as Work
  const goesOut = (part: Part, job: 'build' | 'review-code'): void => {
    part.state = job === 'build' ? 'building' : 'reading'
    part.since = minute
    writeAgent(part, job, running)
  }
  const writeAgent = ({ id, since }: Part, job: string, given: Partial<Helper>): void => {
    const name = `${id}-${job.toUpperCase()}`
    one.files.set(`${folder}/agents/${name}.json`, JSON.stringify(agent(id, job, { name, dispatchedAt: at(since), ...given })))
  }
  const reports = (part: Part): void => {
    const job = part.state === 'building' ? 'build' : 'review-code'
    writeAgent(part, job, {})
    const path = `${folder}/log/0001.jsonl`
    const own = line('reported', { at: at(minute), agent: `${part.id}-${job.toUpperCase()}`, round: 1 })
    one.files.set(path, `${one.files.get(path) ?? ''}${JSON.stringify(own)}\n`)
    took[job].push(minute - part.since)
    known.set(job, took[job].reduce((sum, its) => sum + its, 0) / took[job].length)
    part.state = job === 'build' ? 'built' : 'read'
    if (is(0.7)) part.isLanded = true
    usedUp.percent = Math.min(99, usedUp.percent + 1 + chance.upTo(4))
  }
  /** The week goes on: it may begin anew, and the person may let the work run on from the stop. */
  const fills = (): void => {
    if (minute >= usedUp.resetIn) Object.assign(usedUp, { percent: 1 + chance.upTo(78), resetIn: usedUp.resetIn + 7 * 1440, newSince: minute })
    if (usedUp.percent >= usedUp.stop && chance.is(0.4)) usedUp.stop = 100
    Object.assign(one.seen, { percent: usedUp.percent, resetsAt: at(usedUp.resetIn) })
    one.files.set(rulingsPath, stopAt(usedUp.stop))
  }
  /** Whether the pause the person heard of has been: in a new week, or past the stop Claude was told of where another counts. */
  const hasBeen = (): boolean => {
    if (heard === null || !namesPause(heard.text)) return false
    const lines = (one.files.get(`${folder}/log/0001.jsonl`) ?? '').split('\n').filter((text) => text.includes('"weekFull"'))
    const full = lines.map((text) => JSON.parse(text) as { readonly stop: number }).at(-1)
    if (usedUp.newSince > heard.at) return true
    return full === undefined ? usedUp.stop === 100 && (heard.clock ?? heard.at + 5) < minute : usedUp.percent >= full.stop && usedUp.stop !== full.stop
  }
  const standing = (): readonly Part[] => parts.filter(({ state }) => state !== 'dropped')
  const write = (): void => {
    const items = parts.map(({ id, state, isLanded }) => item(id, state === 'dropped' ? { dropped: 'Nobody needs it.' } : isLanded ? { landed: '0a1b2c3' } : {}))
    one.files.set(`${folder}/plan.json`, JSON.stringify({ format: 1, sessions: [], items }))
    const sessions = record.sessions.map((session) => (session.name === 'shop-2' ? { ...session, way, stoppedAt: isStopped ? at(minute) : null } : session))
    one.files.set(`${folder}/work.json`, JSON.stringify({ ...record, sessions }))
    one.files.set(held, JSON.stringify({ conversation: holder, title: null, work: 'shop' }))
  }
  const passes = async (minutes: number): Promise<void> => {
    await one.$.clock.sleep(minutes * 60_000)
    minute += minutes
  }
  /** One thing that happens to the work, where it can. */
  const happens = async (): Promise<void> => {
    const atWork = [...parts, whole].filter(({ state }) => state === 'building' || state === 'reading')
    const event = oneOf('report', 'report', 'report', 'go out', 'go out', 'add', 'add', 'by hand', 'drop', 'drop', 'raise', 'raise', 'stop', 'hand over', 'nothing', 'nothing')
    const some = atWork.at(upTo(Math.max(0, atWork.length - 1)))
    if (event === 'report' && some !== undefined && minute > some.since && minute - some.since < 300) reports(some)
    if (event === 'go out') {
      const ready = parts.filter(({ state }) => state === 'open' || (way === 'simple' && state === 'built'))
      for (const part of ready.slice(0, oneOf(1, 1, ready.length))) goesOut(part, part.state === 'open' ? 'build' : 'review-code')
      if (ready.length === 0 && way === 'simple' && whole.state === 'built' && standing().length > 1 && atWork.length === 0) goesOut(whole, 'review-code')
    }
    if (event === 'add' && parts.length < 7) add('open')
    if (event === 'by hand' && parts.length < 7) add('built', true)
    if (event === 'drop') for (const part of parts.slice(1).filter(({ state }) => state === 'open' || state === 'built').slice(0, 1)) part.state = 'dropped'
    if (event === 'raise') way = 'simple'
    if (event === 'stop' || isStopped) isStopped = !isStopped
    if (event === 'hand over') {
      // Somebody has to type for it, so it takes its time.
      await passes(1)
      holder = holder === me ? 'other' : me
      // A conversation that was cleared, or a new one in its place, has kept nothing.
      if (is(0.4)) states[holder].clear()
    }
  }
  /** The minutes counted by hand, with a repair and a second look behind each reading, and whether anybody is left at all. */
  const count = () => {
    const build = known.get('build') ?? 0
    const mean = [...known.values()].reduce((sum, its) => sum + its, 0) / Math.max(1, known.size)
    const read = known.get('review-code') ?? mean
    const behind = (known.has('build') ? build : mean) / 2 + read / 2
    const left = ({ state, since }: Part): number => {
      const reading = way === 'simple' ? read + behind : 0
      const rest = (whole: number): number => Math.max(0, whole - (minute - since))
      return { open: build + reading, building: rest(build) + reading, built: reading, reading: rest(read) + behind, read: 0, dropped: 0 }[state]
    }
    const own = standing()
    const isReadWhole = whole.state === 'reading' || (way === 'simple' && own.length > 1)
    const isLeft = own.some(({ state }) => state !== 'read' && !(state === 'built' && way === 'quick')) || (isReadWhole && whole.state !== 'read')
    const isUnbuilt = own.some(({ state }) => (state === 'open' || state === 'building') && !known.has('build'))
    return { minutes: Math.max(0, ...own.map(left)) + (isReadWhole ? left(whole) : 0), isLeft, isUnbuilt }
  }

  const ask = async (place: Place, by: Conversation): Promise<string> => {
    const $ = engines[by]
    const scope = await makeScope($, run)
    if (place === 'notice') return (await estimateAtEnd($, scope)) ?? ''
    const caller = place.startsWith('typed') ? 'person' : 'coordinator'
    if (place.endsWith('status')) return (await endInOneLine($, { ...scope, caller } as Call)) ?? ''
    return (await answerCall($, makeRegistry($), callOf('estimate', caller), run)).text
  }
  /** What a place would say now, with nothing kept of it. */
  const tryAt = async (place: Place, by: Conversation): Promise<string> => {
    const maps = [one.files, states[me], states.other] as readonly Map<string, unknown>[]
    const before = maps.map((map) => new Map(map))
    const text = await ask(place, by)
    maps.forEach((map, index) => {
      map.clear()
      for (const [key, value] of before[index] ?? []) map.set(key, value)
    })
    return text
  }

  // Often one more part is built and read already, so that the first end told is one to hold to.
  if (is(0.6)) {
    add('open')
    for (const job of ['build', 'review-code'] as const) {
      const part = parts.at(-1)
      if (part === undefined || (job === 'review-code' && way === 'quick')) continue
      goesOut(part, job)
      part.since = -upTo(90) - 10
      reports(part)
    }
  }

  const found: string[] = []
  /** The end the person heard last: its moment in minutes, `null` where it was so near that none was named. */
  let heard: { readonly clock: number | null; readonly text: string; readonly at: number } | null = null
  let first: number | null | undefined
  /**
   * Whether the person has heard that nobody is planned any more, from either conversation. It is new again once the plan has
   * grown or an end was told, and not known where a part was given up besides.
   */
  let left: 'new' | 'said' | 'unknown' = 'new'
  for (let step = 0; step < steps; step += 1) {
    // Often up to the end told last, less than an hour before it or just behind it.
    const toHeard = heard?.clock == null ? 0 : Math.min(600, heard.clock - minute)
    await passes(Math.max(0, oneOf(0, 1, 7, 13, 22, 41, 68, toHeard - 40, toHeard - 40, toHeard - 10, toHeard + 1)))
    const before = { parts: parts.length, dropped: parts.length - standing().length, way }
    await happens()
    if (left === 'said' && (parts.length > before.parts || way !== before.way)) left = 'new'
    if (parts.length - standing().length > before.dropped) left = 'unknown'
    write()
    if (hasWeek) fills()
    // Told as later and by no moment, it stands no more once the pause has been.
    if (hasBeen()) isGone = true
    const { minutes, isLeft, isUnbuilt } = count()
    const place = oneOf(...places)
    const reference = await tryAt('typed estimate', holder)
    const [end, move] = [endOf(reference), moveIn(reference)]
    const isHeld = isStopped || reference.startsWith('There is no end to tell now')
    /** What is told of the week beside an end that stands, which no other law here is about. */
    const isOfWeek = (text: string): boolean => /will probably not fit|after all/.test(text)
    const isTelling = move !== '' || (end !== null && (heard === null || isGone))
    // One whose moment has just passed is due any time, which is news a few minutes later alone. One told as "in about 5
    // minutes" names no moment.
    const isDueNow = end === 'any moment now' && heard !== null && endOf(heard.text) !== end
    const isLate = isDueNow && heard !== null && !isGone && (heard.clock ?? heard.at + 8) <= minute - 3
    const say = (what: string, text: string): void => {
      const stand = [...parts, whole].map(({ id, state, since, isLanded }) => `${id} ${state}${isLanded ? '!' : ''} ${String(since - minute)}`).join(', ')
      found.push(`${what}: seed ${String(seed)}, step ${String(step)}, ${at(minute)} counted ${String(minutes)} ${JSON.stringify([...known])} ${JSON.stringify(took)} ${way} heard ${String(heard?.clock)} (${stand}) ${text.slice(-400)}`)
    }

    for (const [other, by] of [[oneOf(...places), holder], [oneOf(...places.slice(0, 2)), holder === me ? 'other' : me]] as const) {
      const text = await tryAt(other, by)
      if (end !== null && namedIn(text) !== null && namesPause(text) !== namesPause(reference)) say(`${other} says otherwise of the pause`, text)
      if (/after all/.test(text) && (heard === null || !namesPause(heard.text) || isGone)) say('a pause goes that nobody waits for', text)
      if (other === 'notice' && !isLeft && left !== 'unknown' && text.includes(estimateTexts.nothingLeft) !== (left === 'new')) say(`that nobody is left, ${left === 'new' ? 'not said' : 'said twice'}`, text)
      if (other === 'notice' && isLate && endOf(text) !== end) say('no word that it takes longer', text)
      if (other === 'notice' && isDueNow) continue
      if (other === 'notice' && !isTelling) {
        if (isOfWeek(text)) continue
        if (endOf(text) !== null || moveIn(text) !== '') say('a notice of nothing new', text)
        // It names the end that the person heard last, and none where none stands.
        const stands = /^The end last told stands: (.*)\.$/.exec(text)?.[1] ?? null
        if ((stands !== null) !== (end !== null && heard !== null && !isGone)) say('a notice that hides the end last told, or makes one up', text)
        if (stands !== null && namedIn(text) !== namedIn(reference)) say('a notice with another end than was last told', text)
      } else if (endOf(text) !== end || moveIn(text) !== move) say(`${other} names another end than ${reference.split('.')[0] ?? ''}`, text)
    }

    const clock = end === null ? null : momentIn(end, now + minute * 60_000)
    const from = move === '' ? null : momentIn(move, now + minute * 60_000)
    if (heard !== null && !isGone && !isHeld && isLeft) {
      const isEarly = heard.clock !== null && heard.clock > minute + minutes + 15 && !isUnbuilt
      if (move.endsWith('no longer holds') && isEarly) say('taken back before it was due', reference)
      if (move === '' && end === null) say('no word on the time told', reference)
      if (move === '' && clock !== null && heard.clock !== null && clock !== heard.clock) say('another end without a word', reference)
      if (from !== null && heard.clock !== null && from !== heard.clock) say('against another end than the person heard', reference)
      if (move.startsWith('Later') && heard.clock !== null && heard.clock > minute + minutes - 2.5 && minute + 2 * minutes < heard.clock + 12) say('later for no reason', reference)
      if (move.startsWith('Earlier') && !isLater && way === 'simple' && !known.has('review-code')) say('earlier before anybody has read', reference)
    }
    if ((heard === null || isGone) && move !== '') say('a move from an end that nobody told', reference)
    if (clock !== null && clock < minute + minutes - (minutes < 57.5 ? 3 : 15)) say('an end before what is counted', reference)

    const text = await ask(place, holder)
    // What Claude reads in `status` reaches the person where it is told to pass it on. What it asks `estimate` it says.
    const isHeard = place !== 'status' || text.startsWith(estimateTexts.nameEnd('').slice(0, -1))
    if (isHeard && endOf(text) !== null) {
      heard = { clock, text, at: minute }
      isGone = false
      if (first === undefined) first = clock
    }
    if (isHeard && text.includes('no longer holds')) isGone = true
    if (isHeard && text.includes(estimateTexts.nothingLeft)) left = 'said'
    else if (isHeard && endOf(text) !== null) left = 'new'
    if (isTelling || isDueNow) {
      for (const again of [oneOf(...places), 'notice'] as const) {
        const text = await tryAt(again, holder)
        // What was typed or read in `status` alone Claude has not heard of the week.
        if (isOfWeek(text) && !['estimate', 'notice'].includes(place)) continue
        if (moveIn(text) !== '' || (again === 'notice' && endOf(text) !== null)) say(`told twice, by ${place} and ${again}`, text)
      }
    }
  }
  const told = saidIn(linesOf(one), 'shop-2').find(({ isLeast }) => !isLeast)?.end
  if (first != null && told !== at(first)) found.push(`the ending names another first end: seed ${String(seed)}, ${String(told)}`)
  return found
}

// The first are any. Each of the others was found among thousands to pass a state in which an end was once told wrongly: one
// that Claude alone had read (9), another conversation's (12), a raised level (20, 42), a last agent that takes long (43), a
// part nobody can time (319), a half hour told more finely from close by (1263), nothing left that was counted (3728), and
// a last agent that takes long behind an end asked for a minute before it (2764), and nobody left at two ends in turn (19).
// Each is a test of its own, since a test has five seconds.
for (const seed of [0, 1, 5, 9, 12, 19, 20, 42, 43, 319, 1263, 3728, 2764]) {
  test(`however a work goes on, the person hears each new end once and from everywhere the same: work ${String(seed)}`, async () => {
    expect(await walk(seed, 12)).toEqual([])
  })
}

// The same where the week fills, runs up to the stop and begins anew. Each of these was found among thousands as well: two
// conversations that did not say the same of a pause (1286, 1967), and a told end that went without a word (1178, 1346).
for (const seed of [1, 1178, 1286, 2, 1346, 1967]) {
  test(`however the week goes on beside it, every place says the same of the pause: work ${String(seed)}`, async () => {
    expect(await walk(seed, 12, true)).toEqual([])
  })
}
