// When the plan is read for savings, and what the reader's order holds.
import type { EngineInterface, TurnCompleteInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { toCome } from '../mod/core/forecast.ts'
import type { Helper, LogLine, Plan, PlannedItem, PlannedRequirement, Session, Work } from '../mod/core/records.ts'
import { type SavingsFacts, savingsDue, savingsTyped } from '../mod/core/savings.ts'
import { timeAt } from '../mod/core/time.ts'
import { answerCommand } from '../mod/events/command.ts'
import { makeScope } from '../mod/events/session.ts'
import { noteTurnEnd } from '../mod/events/turn-end.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { weekHold } from '../mod/ops/week-hold.ts'
import { opening } from '../mod/text/due.ts'
import { lookTexts, savingsOrder, savingsTexts } from '../mod/text/savings.ts'
import { callOf, data, makeCaller, me, recorded, run, worked } from './caller.ts'

const shop = `${data}/shop`
const checklistPath = '/plugin/checklists/estimate.md'
const start = Date.parse('2026-01-02T03:00:00+00:00')
const at = (minutes: number): string => timeAt(start + minutes * 60_000)
const asOf = (minutes: number): string => savingsOrder.forecastAsOf(at(minutes))

const [first] = recorded.sessions
if (first === undefined) throw new Error('no session')
const session: Session = { ...first, number: 2, name: 'shop-2', way: 'thorough', branch: 'shop-2' }
const work: Work = { ...recorded, sessions: [{ ...first, end: at(-60) }, session] }

const line = (kind: string, minutes: number, given: object): LogLine => ({
  ...{ at: at(minutes), kind, session: 'shop-2', conversation: me },
  ...given,
})
const agent = (name: string, job: string, given: Partial<Helper> = {}): Helper => ({
  ...{ name, session: 'shop-2', state: 'reported', report: 'a.md', job, item: name.split('-')[0] ?? '', dispatchedAt: at(0) },
  ...given,
})
const requirement = (number: number, given: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
  ...{ id: `REQ-${String(number)}`, statement: `It does ${String(number)}.`, source: 'sentence 1', proof: 'pnpm test', kind: 'test' },
  ...{ session: 'shop-2', ...given },
})
const part = (number: number, given: Partial<PlannedItem> = {}): PlannedItem => ({
  ...{ id: `S${String(number)}`, title: `Part ${String(number)}`, paths: [`src/${String(number)}.ts`], premises: [] },
  ...{ requirements: [`REQ-${String(number)}`], ...given },
})
const upTo = (count: number): readonly number[] => Array.from({ length: count }, (_, index) => index + 1)
const planOf = (count: number): Plan => ({
  ...{ format: 1, sessions: [] },
  ...{ requirements: upTo(count).map((number) => requirement(number)), items: upTo(count).map((number) => part(number)) },
})

const reader = 'shop-2-SAVINGS-READ-PLAN'
const writer = agent('S1-BUILD', 'build', { type: 'orchestra:writer', item: 'S9' })

interface Case {
  readonly parts?: number
  /** How many agents are planned in all, those that ran among them. */
  readonly agents?: number
  readonly way?: Session['way']
  readonly helpers?: readonly Helper[]
  /** The checklist of the reader's order. */
  readonly checklist?: string
  readonly log?: readonly LogLine[] | null
}
function factsOf({ parts = 4, agents, way = 'thorough', helpers = [], checklist = 'estimate', log = [] }: Case): SavingsFacts {
  const plan = planOf(parts)
  // A plan that is only written calls for one agent a part, which keeps the counts small.
  const planning: Work = { ...work, kind: 'plan' }
  const called = toCome({ kind: planning.kind, plan, session: { ...session, way }, helpers })?.length ?? 0
  const readers = helpers.filter(({ job }) => job === 'read-plan').length
  const others = agents === undefined ? 0 : agents - called - (helpers.length - readers)
  if (others < 0) throw new Error(`${String(called)} agents are called for already`)
  return {
    ...{ work: planning, session: { ...session, way }, plan, log, checklist: checklistPath },
    helpers: [...helpers, ...upTo(others).map((number) => agent(`S9-MEASURE-${String(number)}`, 'measure'))],
    orders: [{ name: reader, item: null, succeeds: null, job: 'read-plan' as const, paths: [], checklists: [`/plugin/checklists/${checklist}.md`] }],
  }
}

test('a reading is due before the first writer in a plan of four parts, at each growth by half and as typed, never beside another, and at simple as a look of its own', () => {
  const savings = (why: string, agents: number, minutes = 0) => line('savings', minutes, { why, agents })
  const read = agent(reader, 'read-plan', { dispatchedAt: at(1) })
  const report = (minutes: number) => line('reported', minutes, { agent: reader, round: 1 })
  const done = [savings('plan', 8), report(9)]
  const twice = [...done, savings('grown', 12, 20), report(29)]
  const running = [{ ...read, state: 'running' as const, report: null }]
  const dead = [{ ...read, state: 'stopped' as const, report: null }]
  // Nothing of a plan session ever lands, so an accepted report is all that tells a finished document.
  const written = upTo(3).map((number) => agent(`S${String(number)}-BUILD`, 'build', { type: 'orchestra:writer' }))
  const accepted = written.map(({ name }) => line('judged', 9, { agent: name, round: 1, verdict: 'accepted' }))
  const cases: readonly (readonly [string, Case, readonly [string, number?, boolean?] | null])[] = [
    ['four parts', { agents: 8 }, ['plan', 8]],
    ['three parts', { parts: 3 }, null],
    ['four at quick', { way: 'quick' }, null],
    ['a log that cannot be read', { log: null }, null],
    ['nobody went out yet', { agents: 9, log: [savings('plan', 8)] }, ['plan', 8, true]],
    ['8 to 10', { agents: 10, helpers: [read], log: done }, null],
    ['8 to 12', { agents: 12, helpers: [read], log: done }, ['grown', 12]],
    ['8 to 12 with three parts open', { parts: 3, agents: 12, helpers: [read], log: done }, null],
    ['8 to 12 while one reads', { agents: 12, helpers: running, log: [savings('plan', 8)] }, null],
    ['8 to 12 while another plan is read', { agents: 12, helpers: running, checklist: 'words', log: [savings('plan', 8)] }, ['plan', 8, true]],
    ['one that died has read nothing', { agents: 9, helpers: dead, log: [savings('plan', 8)] }, ['plan', 8, true]],
    ['the same with three parts open', { parts: 3, agents: 9, helpers: dead, log: [savings('plan', 8)] }, null],
    ['typed, and the same', { parts: 3, agents: 9, helpers: dead, log: [savings('typed', 8)] }, ['typed', 8, true]],
    ['three written documents and one open', { helpers: written, log: accepted }, ['firstWriter', 4]],
    ['12 to 17', { agents: 17, helpers: [read], log: twice }, null],
    ['12 to 18', { agents: 18, helpers: [read], log: twice }, ['grown', 18]],
    ['12 to 18 with three parts open', { parts: 3, agents: 18, helpers: [read], log: twice }, null],
    ['typed after a reading', { agents: 9, helpers: [read], log: [...done, savings('typed', 9, 20)] }, ['typed', 9, true]],
    ['three parts and a writer', { parts: 3, agents: 4, helpers: [writer] }, ['firstWriter', 4]],
    ['4 to 5 after the first writer', { agents: 5, helpers: [writer], log: [savings('firstWriter', 4)] }, null],
    ['4 to 6 after the first writer', { agents: 6, helpers: [writer], log: [savings('firstWriter', 4)] }, ['grown', 6]],
    ['the same with three parts', { parts: 3, agents: 6, helpers: [writer], log: [savings('firstWriter', 4)] }, null],
    ['8 to 10 after the first writer', { agents: 10, helpers: [writer], log: [savings('firstWriter', 8)] }, null],
    ['read in the session before', { agents: 8, log: done.map((one) => ({ ...one, session: 'shop-1' })) }, ['plan', 8]],
  ]
  for (const [name, given, expected] of cases) {
    const found = savingsDue(factsOf(given))
    const [why, agents, isNoted = false] = expected ?? []
    const sentence = why === 'firstWriter' ? null : why === 'typed' ? savingsTexts.dueTyped : savingsTexts.due
    const look = { key: `${String(why)} ${String(agents)}`, why, agents, isNoted, sentence }
    expect([name, found]).toEqual([name, expected === null ? null : look])
  }
  // At simple the coordinator looks itself, and what was noted keeps the key, so that a plan that grows names it no second time.
  const itself = { key: 'plan 4', why: 'plan', agents: 4, sentence: savingsTexts.lookYourself(checklistPath) }
  const simple: readonly (readonly [string, Case, object | null])[] = [
    ['four parts', {}, { ...itself, isNoted: false }],
    ['grown since', { parts: 9, log: [savings('plan', 4)] }, { ...itself, isNoted: true }],
    ['three parts', { parts: 3 }, null],
    ['a writer is out', { helpers: [writer] }, null],
  ]
  for (const [name, given, look] of simple) expect([name, savingsDue(factsOf({ ...given, way: 'simple' }))]).toEqual([name, look])
  // Who gives the call of an agent names no checklist, so at simple nobody goes out.
  expect(savingsDue({ ...factsOf({ way: 'simple' }), checklist: undefined })?.sentence).toBeNull()

  const typed = [{ agents: 9 }, { agents: 9, way: 'simple' as const }, { agents: 9, helpers: running }]
  expect(typed.map((given) => savingsTyped(factsOf(given)))).toEqual([
    { who: 'reader', noted: { why: 'typed', agents: 9 } },
    { who: 'coordinator', noted: { why: 'typed', agents: 9 } },
    { who: 'running' },
  ])
})

/** A folder whose second session this conversation works in, with this plan, these agents and this log. */
function shopOf({ plan = planOf(4), helpers = [], log = [], way = 'thorough', files = {}, holder = me, share }: {
  readonly plan?: Plan
  readonly helpers?: readonly Helper[]
  readonly log?: readonly LogLine[]
  readonly way?: Session['way']
  readonly files?: Readonly<Record<string, string>>
  readonly holder?: string
  /** Of the week, in percent. */
  readonly share?: number
} = {}) {
  const engine = makeCaller({
    now: start + 60 * 60_000,
    files: {
      ...worked(holder).files,
      [`${shop}/work.json`]: JSON.stringify({ ...work, sessions: [work.sessions[0], { ...session, way }] }),
      [`${shop}/plan.json`]: JSON.stringify(plan),
      ...(log.length === 0 ? {} : { [`${shop}/log/0001.jsonl`]: log.map((one) => `${JSON.stringify(one)}\n`).join('') }),
      ...Object.fromEntries(helpers.map((one) => [`${shop}/agents/${one.name}.json`, JSON.stringify(one)])),
      // The coordinator took the order back whose reader comes before every other, that of the requirements.
      [`${shop}/briefs/shop-2-REQUIREMENTS-READ-PLAN.md`]: 'Taken back.\n',
      '/plugin/checklists/estimate.md': '---\napplies: on-request\nperspective: [plan]\n---\n\n# estimate\n',
      ...files,
    },
  })
  engine.state.set('heldWork', 'shop')
  const submitted: string[] = []
  const week: object[] = []
  const use = (percentUsed: number) => week.splice(0, 1, { kind: 'seven_day', percentUsed, resetsAt: '2026-01-05T00:00:00.000Z' })
  if (share !== undefined) use(share)
  const $ = {
    ...engine.$,
    plugin: { root: '/plugin' },
    agent: { list: () => Promise.resolve([]) },
    session: { ...engine.$.session, usage: () => Promise.resolve({ rateLimits: week }) },
    prompt: { submit: ({ text }: { text: string }) => (submitted.push(text), Promise.resolve({ text })) },
  } as unknown as EngineInterface
  return {
    files: engine.files,
    submitted,
    /** Whether the week holds an agent of this name back once 95 % of it are used. */
    isHeld: async (name: string): Promise<boolean> => {
      use(95)
      const held = await weekHold($).ask(await makeScope($, run), name)
      return held !== null
    },
    wait: (minutes: number) => $.clock.sleep(minutes * 60_000),
    planShow: () => answerCall($, makeRegistry($), callOf('plan-show', 'coordinator'), run),
    /** What ends a turn that Claude answered, whose text goes in behind it. */
    endTurn: async () => {
      await noteTurnEnd($, { reason: 'answer' } as TurnCompleteInput, run)
      await $.clock.sleep(1)
    },
    /** What the command answers. What it submits goes in once its handler is over. */
    type: async (command: 'estimate' | 'status') => {
      const typed = { command: `orchestra:${command}`, args: '', origin: { kind: 'composer' } } as const
      const answer = await answerCommand($, { ...typed, presentation: { isFullscreen: false, columns: 80 } }, run)
      const early = submitted.length
      await $.clock.sleep(1)
      // What is noted once the text went in is awaited by nobody, and takes a few steps.
      for (let step = 0; step < 100; step++) await Promise.resolve()
      return { ...answer, early }
    },
    linesOf: (kind: string) => (engine.files.get(`${shop}/log/0001.jsonl`) ?? '').split('\n').filter((one) => one.includes(`"kind":"${kind}"`)),
  }
}

test('plan-show writes the order of the reader whole and gives its call until they are out, and the next order says what became of each proposal', async () => {
  // What was seen of a landing that was undone since shows nothing any more.
  const evidence = [{ at: at(1), kind: 'driven' as const, what: 'the till', result: 'it rang', commit: 'abc', landing: 'abc' }]
  const seen = evidence.map((one) => ({ ...one, landing: null }))
  const plan: Plan = {
    ...{ format: 1, sessions: [] },
    requirements: [
      ...upTo(5).map((number) => requirement(number, number === 3 ? { proof: 'a till is tried', kind: 'driven', evidence } : number === 5 ? { kind: 'driven', evidence: seen } : {})),
      requirement(6, { kind: 'driven', dropped: { ruling: 1 } }),
    ],
    items: [
      part(1, { landed: 'abc' }),
      part(2, { after: ['S1'], paths: ['src/2'], requirements: ['REQ-2', 'REQ-6'], face: true, tier: 'high', flows: ['pay', 'refund'] }),
      part(3, { after: ['S2'], paths: ['src/2/a.ts', 'src/3.ts'] }),
      part(4, { after: ['S2'] }),
      part(5, { after: ['S4'], paths: ['src'] }),
      part(6, { requirements: [] }),
    ],
  }
  const was = (name: string, minutes: number, use: number, given: Partial<Helper> = {}) => ({
    helper: agent(name, 'build', { use, ...given }),
    lines: [
      line('reported', minutes, { agent: name, round: 1, session: given.session ?? 'shop-2' }),
      line('landed', minutes, { ...{ agent: name, item: 'S1', commit: 'abc', paths: [], steps: [] }, session: given.session ?? 'shop-2' }),
    ],
  })
  const [now, before] = [was('S1-BUILD', 40, 3), was('S1-BUILD-0', 20, 2, { session: 'shop-1' })]
  // Of S4 the first agent reported and nothing is merged, so its minutes belong to no merged part.
  const other = agent('S4-BUILD', 'build', { use: 9 })
  // The work on S6 is accepted and not merged, so its reader is still to come.
  const accepted = agent('S6-BUILD', 'build', { type: 'orchestra:writer' })
  const helpers = [now.helper, before.helper, other, accepted, agent('S4-BUILD-2', 'build', { state: 'running', report: null })]
  const log = [
    ...[...before.lines, ...now.lines, line('reported', 40, { agent: other.name, round: 1 })],
    line('judged', 41, { agent: accepted.name, round: 1, verdict: 'accepted' }),
  ]
  const question = { at: at(5), event: 'open', kind: 'question', holder: 'person', id: 'L-9', text: 'Which till?' }
  const { files, planShow, linesOf, isHeld, wait } = shopOf({
    ...{ plan, helpers, share: 41 },
    log: [...log, line('toldEnd', 1, { end: at(612) }), line('toldEnd', 2, { end: '2026-01-02T15:00:00+00:00' })],
    files: { [`${shop}/ledger/0001.jsonl`]: `${JSON.stringify(question)}\n` },
  })

  const order = `${shop}/briefs/${reader}.md`
  const given = await planShow()
  expect(given.text).toContain(`\n\n${savingsTexts.goesOut}\n\n`)
  expect(given.text).toContain(`"name": "${reader}"`)
  // Passed over, or lost with a compaction, the call is given again whole, and its order holds the figures of now.
  expect(files.get(order)).toContain(asOf(60))
  await wait(35)
  const again = await planShow()
  expect(again.text).toContain(`\n\n${savingsTexts.waits}\n\n`)
  expect(again.text).toContain(`"name": "${reader}"`)
  expect([...files.keys()].filter((path) => path.includes('/briefs/shop-2-SAVINGS'))).toEqual([order])
  expect(linesOf('savings')).toHaveLength(1)
  // Only the reader at the session's end passes the week's stop.
  expect(await isHeld(reader)).toBe(true)
  const text = files.get(order) ?? ''
  expect(text).toContain('## Checklists\n\n- `/plugin/checklists/estimate.md`\n\n')
  expect(text.slice(text.indexOf('## The open parts'), text.indexOf('\n\n## How you work'))).toBe(`## The open parts of the plan

As they stood when this order was written. \`${shop}/plan.json\` holds the plan as it stands now, and counts where the two differ.

### S2 · Part 2

- The person sees it · High risk · Flows through it: pay, refund
- Writes \`src/2\`
- REQ-2 · It does 2. · source: sentence 1 · proof: test: pnpm test

### S3 · Part 3

- Writes \`src/2/a.ts\`, \`src/3.ts\`
- Waits for S2, and both write \`src/2/a.ts\`
- REQ-3 · It does 3. · source: sentence 1 · proof: driven: a till is tried

### S4 · Part 4

- An agent is at work on it
- Writes \`src/4.ts\`
- Waits for S2, with no shared file
- REQ-4 · It does 4. · source: sentence 1 · proof: test: pnpm test

### S5 · Part 5

- Writes \`src\`
- Waits for S4, and both write \`src/4.ts\`
- REQ-5 · It does 5. · source: sentence 1 · proof: driven: pnpm test

## Merged already

S1 Part 1

## Not to be built any more

${savingsOrder.doneAs}

S6 Part 6

## The forecast

${asOf(95)}

18 agents are still to go out. With those at work they take 520 minutes, where each goes out as soon as what it waits for is done. \
One round of repairs is in it. Further ones and the time between two agents are not.

- build: 3 to come, 40 minutes each. For each merged part it worked on 40 minutes, against 20 in the session before, and 1.5 times the usage it took there.
- exercise: 2 to come.
- review-proof: 3 to come.
- review-code: 6 to come.
- review-words: 1 to come.
- review-intent: 3 to come.

The end first told for this session: about ${at(600).slice(11, 16)} on ${at(600).slice(0, 10)}. The likely end now, a rough guess by the times of the agents so far: \
about ${at(1140).slice(11, 16)} on ${at(1140).slice(0, 10)}, with the jobs nobody has measured counted like similar ones. 41 % of the week is used, and from 80 % on no new agent starts. \
At most 64 agents run at once.

What waits for the person:
- Which till?

1 requirement has the proof \`driven\`, a run of the finished thing, and the forecast counts no agent of its own for it: REQ-3. \
Where in the plan does each such run have its place, and what waits for it?`)

  // What the first reader and the one of the session before proposed, each with another fate. A growth makes the next one due.
  const proposal = { at: at(50), event: 'open', kind: 'finding', class: 'optional', holder: 'coordinator' }
  const old = 'shop-1-SAVINGS-READ-PLAN'
  const ruling = {
    ...{ number: 1, at: at(51), session: 'shop-2', question: 'Leave it out?', options: [], recommended: null, answer: 'No, keep it.' },
    ...{ reach: 'question', source: 'dialog', withdraws: null, sets: null, note: null, replaces: null },
  }
  const ledger = [
    { ...proposal, id: 'L-1', text: 'S5 is read once.', from: `${reader} 1 F1` },
    { ...proposal, id: 'L-2', text: 'S4 goes out with S5.', from: `${reader} 1 F2` },
    { ...proposal, id: 'L-3', text: 'One page more.', from: `${reader} 1 F3`, holder: 'person' },
    { ...proposal, id: 'L-4', text: 'The till is off by one.', from: 'S1-BUILD 1 F1' },
    { ...proposal, id: 'L-5', text: 'The till has no source.', from: `${reader} 1 F4`, class: 'minor' },
    { ...proposal, id: 'L-6', text: 'A path is wrong.', from: `${reader} 1 B1`, class: undefined },
    { ...proposal, id: 'L-7', text: 'S2 is two parts.', from: `${reader} 1 F5`, item: 'S2' },
    { ...proposal, id: 'L-8', text: 'No drive on Linux.', from: `${reader} 1 F6` },
    { ...proposal, id: 'L-10', text: 'One reader less.', from: `${old} 1 F1` },
    { ...proposal, id: 'L-11', text: 'No tests.', from: `${reader} 1 F7` },
    { id: 'L-2', at: at(51), event: 'close', how: 'not a defect', evidence: 'applied' },
    { id: 'L-8', at: at(51), event: 'close', how: 'answered', evidence: 'ruling 1' },
    { id: 'L-11', at: at(51), event: 'close', how: 'ruled', evidence: 'ruling 1, so refused' },
    { id: 'L-10', at: at(51), event: 'close', how: 'not a defect', evidence: 'refused: it is a check, see ruling 1' },
  ]
  const next = shopOf({
    plan,
    helpers: [
      ...[now.helper, before.helper],
      agent(reader, 'read-plan', { dispatchedAt: at(1), item: 'shop-2-SAVINGS' }),
      agent(old, 'read-plan', { session: 'shop-1', item: 'shop-1-SAVINGS' }),
    ],
    log: [
      ...[...before.lines, ...now.lines],
      line('savings', 0, { why: 'plan', agents: 2 }),
      line('reported', 45, { agent: reader, round: 1 }),
    ],
    files: {
      [order]: text,
      [`${shop}/briefs/${old}.md`]: text.replaceAll('shop-2-SAVINGS', 'shop-1-SAVINGS'),
      [`${shop}/rulings.jsonl`]: `${JSON.stringify(ruling)}\n`,
      [`${shop}/ledger/0001.jsonl`]: ledger.map((one) => `${JSON.stringify(one)}\n`).join(''),
    },
  })
  const { text: second } = await next.planShow()
  expect(second).toContain(`\n\n${savingsTexts.unanswered(['L-1'])}\n\n${savingsTexts.goesOut}`)
  expect(second).toContain(`"name": "${reader}-2"`)
  expect(next.files.get(`${shop}/briefs/${reader}-2.md`)).toContain(
    '## What was proposed before\n\n' +
      ['S5 is read once. · not answered yet']
        .concat('S4 goes out with S5. · applied', 'One page more. · asked, and the person has not answered yet')
        .concat('S2 is two parts. · taken up by S2', 'No drive on Linux. · the person answered: "No, keep it."')
        .concat('One reader less. · refused: it is a check, see ruling 1')
        .concat('No tests. · closed as ruled: ruling 1, so refused · what the person said there: "No, keep it."')
        .map((one) => `- ${one}\n`)
        .join('') +
      '\n',
  )
})

test('the order compares what is alike, and one agent that waited, one figure or one broken line decides nothing', async () => {
  const merged = [1, 2, 3, 4]
  const plan = planOf(8)
  const items = (plan.items ?? []).map((one, index) => (index < merged.length ? { ...one, landed: 'abc' } : one))
  /** Four parts are merged. One of their agents waited a night, and of one no minutes are known. */
  const shopWith = (before: Partial<Helper>, given: Parameters<typeof shopOf>[0] = {}) => {
    const own = merged.map((number) => agent(`S${String(number)}-BUILD`, 'build', { use: 3 }))
    const old = agent('S1-BUILD-0', 'build', { session: 'shop-1', use: 2, ...before })
    const landed = (number: number, name: string) => line('landed', 60, { session: name, agent: null, item: `S${String(number)}`, commit: 'abc', paths: [], steps: [] })
    const log = [
      ...[40, 500, 30].map((minutes, index) => line('reported', minutes, { agent: `S${String(index + 1)}-BUILD`, round: 1 })),
      line('reported', 20, { agent: old.name, round: 1, session: 'shop-1' }),
      ...[...merged.map((number) => landed(number, 'shop-2')), landed(1, 'shop-1')],
      ...(given.log ?? []),
    ]
    return shopOf({ plan: { ...plan, items }, helpers: [...own, old], ...given, log })
  }
  const said = 'For each merged part it worked on 35 minutes'
  const usage = (when: string, percent: number, agents: number) =>
    line('usage', 0, { session: 'shop-1', when, percent, agents, resetsAt: '2026-01-01T00:00:00+00:00' })
  const cases: readonly (readonly [string, ReturnType<typeof shopWith>, string])[] = [
    ['agents alike', shopWith({}), `${said}, against 20 in the session before, and 1.5 times the usage it took there.\n`],
    ['no minutes before', shopWith({ dispatchedAt: at(-900) }), `${said}, and 1.5 times the usage it took in the session before.\n`],
    ['another model before', shopWith({ model: 'haiku' }), `${said}.\n`],
    ['past the stop, where nobody knows whether the rest fits', shopWith({}, { share: 81 }), '81 % of the week is used, and from 80 % on no new agent starts.'],
    [
      'past the stop, where the rest fits',
      shopWith({}, { share: 81, log: [usage('start', 10, 0), usage('end', 10.5, 100)] }),
      '81 % of the week is used. The stop at 80 % is reached, and what is left of this work may still go out.',
    ],
  ]
  for (const [name, { files, planShow }, says] of cases) {
    await planShow()
    expect([name, files.get(`${shop}/briefs/${reader}.md`)]).toEqual([name, expect.stringContaining(says)])
  }
  // A broken line stays, so the reading could never be given.
  const { files, planShow } = shopWith({})
  files.set(`${shop}/log/0001.jsonl`, `{\n${files.get(`${shop}/log/0001.jsonl`) ?? ''}`)
  const { text } = await planShow()
  expect(text).toContain(`${shop}/log/0001.jsonl, line 1,`)
  expect(text).toContain(`"name": "${reader}"`)
  // Whether anybody reads already is not known where a record cannot be read.
  files.set(`${shop}/agents/S9-BUILD.json`, '{')
  const shut = await planShow()
  expect(shut.text).toContain(`${shop}/agents/S9-BUILD.json`)
  expect(shut.text).not.toContain('"name"')
})

test('beside the end first told the order names the likely one now, and what that rests on', async () => {
  // The session before took twice the 100 minutes it had counted.
  const old = [-900, -800].map((minutes, index) => agent(`OLD-${String(index)}`, 'build', { session: 'shop-1', item: 'S9', dispatchedAt: at(minutes) }))
  const usage = (when: string, percent: number, agents: number) =>
    line('usage', -950, { session: 'shop-1', when, percent, agents, resetsAt: '2026-01-01T00:00:00+00:00' })
  const log = [
    line('counted', -910, { session: 'shop-1', minutes: 100, agents: 2, parts: 9 }),
    ...old.map(({ name }, index) => line('reported', -800 + 100 * index, { session: 'shop-1', agent: name, round: 1 })),
    // S1 was first sent out an hour ago and again a minute ago, so 49 of the 50 minutes of a second round are left, and
    // S2 waits for it. Whoever has not been measured takes the 100 of a build. So S1 takes 199, S2 300 and the whole 300.
    line('messaged', 59, { agent: 'S1-BUILD', round: 2 }),
    line('toldEnd', 1, { end: at(200) }),
  ]
  const plan = planOf(4)
  const items = (plan.items ?? []).map((one) => (one.id === 'S2' ? { ...one, after: ['S1'] } : one))
  const given = { plan: { ...plan, items }, helpers: [...old, agent('S1-BUILD', 'build', { state: 'running', report: null, rounds: 2 })] }
  const said = (minutes: number): string => `about ${at(minutes).slice(11, 16)} on ${at(minutes).slice(0, 10)}`
  // The person heard it to the half hour.
  const told = `The end first told for this session: ${said(210)}. `
  const likely = `The likely end now, with the usual repairs: ${said(1650)}, with the jobs nobody has measured counted like similar ones`
  const cases: readonly (readonly [string, Parameters<typeof shopOf>[0], string])[] = [
    ['open', { log }, `${told}${likely}. At most`],
    ['with a pause to come', { log: [usage('start', 10, 0), usage('end', 60, 100), ...log], share: 75 }, `${told}${likely} and without the pause at the weekly stop. 75 % of the week`],
    [
      'with a pause that was told, and that is likely to stay away',
      { log: [usage('start', 10, 0), usage('end', 60, 100), ...log.slice(0, -1), line('toldEnd', 1, { end: at(210), as: ['paused'] })], share: 70 },
      `The end first told for this session, without the pause at the weekly stop: ${said(210)}. ${likely} and without the pause at the weekly stop. 70 % of the week`,
    ],
    ['held by the week', { log, share: 81 }, `${told}81 % of the week`],
  ]
  for (const [name, more, says] of cases) {
    const { files, planShow } = shopOf({ ...given, ...more })
    await planShow()
    const order = files.get(`${shop}/briefs/${reader}.md`)
    expect([name, order]).toEqual([name, expect.stringContaining(says)])
    expect([name, order]).toEqual([name, expect.stringContaining('With those at work they take 799 minutes')])
  }

  // In a first session the time is a rough one, by an earlier work of the project or by the agents of this one.
  const [one] = work.sessions
  const past = (text: LogLine | Helper): string => JSON.stringify({ ...text, session: 'old-1' })
  const files = {
    [`${data}/old/work.json`]: JSON.stringify({ ...work, name: 'old', sessions: [{ ...one, name: 'old-1' }], end: { at: at(-600), how: 'done' } }),
    ...Object.fromEntries(old.map((builder) => [`${data}/old/agents/${builder.name}.json`, past(builder)])),
    [`${data}/old/log/0001.jsonl`]: log.slice(0, 3).map((entry) => `${past(entry)}\n`).join(''),
  }
  // A quarter of the parts has landed, before which no time is told by these alone.
  const begun = {
    plan: { ...planOf(8), items: (planOf(8).items ?? []).map((part, index) => (index < 2 ? { ...part, landed: 'abc' } : part)) },
    helpers: [agent('S1-BUILD', 'build'), agent('S1-REVIEW-CODE', 'review-code')],
    log: ['S1-BUILD', 'S1-REVIEW-CODE'].map((name) => line('reported', 20, { agent: name, round: 1 })),
  }
  for (const [who, state] of [['an earlier work of this project', { files }], ['the agents so far', begun]] as const) {
    const rough = shopOf(state)
    await rough.planShow()
    expect(rough.files.get(`${shop}/briefs/${reader}.md`)).toContain(`The likely end now, a rough guess by the times of ${who}: about `)
  }
})

test("the order says how long the project's own check took first and takes now, with the agents at work at both", async () => {
  const gate = (minutes: number, seconds: number, given: { readonly exitCode?: number; readonly command?: string } = {}, of = 'shop-2') =>
    line('gateRan', minutes, { session: of, commit: 'abc', commands: [{ command: 'pnpm run gate', exitCode: 0, seconds, output: 'a.txt', ...given }] })
  // S1 worked until minute 20 and again from 30 on, S4 until 15, S2 from 25 and S5 from 30 on. When S3 ended nobody knows.
  const helpers = [
    agent('S1-BUILD', 'build', { state: 'running', report: null, rounds: 2 }),
    agent('S2-BUILD', 'build', { state: 'running', report: null, dispatchedAt: at(25) }),
    agent('S3-BUILD', 'build', { state: 'stopped', report: null }),
    agent('S4-BUILD', 'build'),
    agent('S5-BUILD', 'build', { state: 'running', report: null, dispatchedAt: at(30) }),
  ]
  const rounds = [line('reported', 15, { agent: 'S4-BUILD', round: 1 }), line('reported', 20, { agent: 'S1-BUILD', round: 1 }), line('messaged', 30, { agent: 'S1-BUILD', round: 2 })]
  const opening = 'At most 64 agents run at once.'
  const cases: readonly (readonly [string, readonly LogLine[], string])[] = [
    [
      'two that passed',
      [gate(5, 50, {}, 'shop-1'), gate(6, 2, { command: 'pnpm run types' }), gate(8, 300, { exitCode: 1 }), gate(10, 61.4), gate(24, 70), gate(40, 180), gate(42, 3, { command: 'pnpm run types' }), gate(45, 400, { command: 'pnpm test' })],
      `${opening} The project's own check \`pnpm run gate\` took 61 seconds the first time it passed in this session, with 2 agents at work, and 180 seconds the last time, with 3 at work.\n`,
    ],
    ['one that passed', [gate(8, 300, { exitCode: 1 }), gate(10, 60)], `${opening}\n`],
  ]
  for (const [name, runs, says] of cases) {
    const { files, planShow } = shopOf({ helpers, log: [...rounds, ...runs] })
    await planShow()
    expect([name, files.get(`${shop}/briefs/${reader}.md`)]).toEqual([name, expect.stringContaining(says)])
  }
})

test('the typed estimate makes a reading due in the conversation that holds the folder, and says there that somebody looks', async () => {
  const read = agent(reader, 'read-plan', { state: 'running', report: null, item: 'shop-2-SAVINGS' })
  const order = `Agent: ${reader}\nJob: read-plan\nItem: shop-2-SAVINGS · The plan\n\n## Checklists\n\n- \`/plugin/checklists/estimate.md\`\n`
  const { begins, running, later } = lookTexts
  /** What Claude is told, with whether the log keeps that the person typed it, and what the person reads. */
  const cases: readonly (readonly [string, Parameters<typeof shopOf>[0], string | null, boolean, string | null])[] = [
    ['where nobody reads', { plan: planOf(3) }, savingsTexts.dueTyped, true, begins],
    ['where the week holds the reader', { plan: planOf(3), share: 95 }, null, true, later],
    ['in another conversation', { plan: planOf(3), holder: 'other' }, null, false, null],
    ['at simple', { plan: planOf(3), way: 'simple' }, savingsTexts.lookTyped(checklistPath), true, begins],
    ['with nothing left to build', { plan: { format: 1, sessions: [] } }, null, false, null],
    ['while one reads', { plan: planOf(3), helpers: [read], files: { [`${shop}/briefs/${reader}.md`]: order } }, savingsTexts.running, false, running],
  ]
  for (const [name, given, says, isNoted, look] of cases) {
    const { type, submitted, linesOf } = shopOf(given)
    const answer = await type('estimate')
    expect([name, answer]).toMatchObject([name, { exitCode: 0, early: 0 }])
    expect([name, Object.values(lookTexts).filter((one) => answer.text?.includes(one))]).toEqual([name, look === null ? [] : [look]])
    expect([name, submitted.length, submitted.every((one) => one.startsWith(`${opening} `) && one.endsWith(says ?? ''))]).toEqual([name, says === null ? 0 : 1, true])
    expect([name, linesOf('savings').map((one) => one.includes('"why":"typed"'))]).toEqual([name, isNoted ? [true] : []])
  }
  const asked = shopOf({ plan: planOf(3) })
  const { text } = await asked.type('status')
  expect([Object.values(lookTexts).filter((one) => text?.includes(one)), asked.submitted, asked.linesOf('savings')]).toEqual([[], [], []])
})

test('at simple the end of a turn names the checklist once, for Claude itself, and plan-show sends nobody out for it', async () => {
  const { endTurn, submitted, planShow, files } = shopOf({ way: 'simple' })
  const says = savingsTexts.lookYourself(checklistPath)
  await endTurn()
  await endTurn()
  expect(submitted.filter((one) => one.includes(says))).toHaveLength(1)
  expect((await planShow()).text).not.toContain('"name"')
  expect(files.has(`${shop}/briefs/${reader}.md`)).toBe(false)
  const quick = shopOf({ way: 'quick' })
  await quick.endTurn()
  expect(quick.submitted.join()).not.toContain(checklistPath)
})

test('whoever typed the estimate hears what came of it where plan-show sends the reader out, and at simple Claude looks once', async () => {
  // While the week holds every agent, nothing at a turn's end says it. The call is what is left to say it with.
  const typed = shopOf({ share: 95 })
  expect((await typed.type('estimate')).text).toContain(lookTexts.later)
  for (const heading of [savingsTexts.goesOut, savingsTexts.waits]) {
    const { text } = await typed.planShow()
    expect([text.includes(heading), text.endsWith(savingsTexts.typedForIt)]).toEqual([true, true])
  }
  const unasked = await shopOf().planShow()
  expect([unasked.text.includes(savingsTexts.goesOut), unasked.text.includes(savingsTexts.typedForIt)]).toEqual([true, false])

  const { type, endTurn, submitted } = shopOf({ way: 'simple' })
  await type('estimate')
  await endTurn()
  expect([savingsTexts.lookTyped(checklistPath), savingsTexts.lookYourself(checklistPath)].map((one) => submitted.filter((text) => text.includes(one)).length)).toEqual([1, 0])
})
