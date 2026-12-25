// The end of a work of several sessions: who is due to read the whole of it, what their orders hold, and what the person
// reads of all they asked for.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { readFacts } from '../mod/core/order.ts'
import type { Helper, Plan, PlannedRequirement, Ruling, Session, Work } from '../mod/core/records.ts'
import type { EndFacts, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { describeFigures, describeWishes, finalParts } from '../mod/ops/end-final.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { finalTexts as texts } from '../mod/text/final.ts'
import { planShowTexts } from '../mod/text/plan-show.ts'
import { reviewAnswers } from '../mod/text/review-orders.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

const folder = `${data}/shop`
const before = '2026-01-02T03:04:05+00:00'
const later = '2026-03-12T12:00:00+00:00'

interface Given {
  /** The levels of the sessions, the last of which is open. */
  readonly ways?: readonly Session['way'][]
  /** What the person set as the level themselves. */
  readonly level?: string
  /** Whether a session that only planned stands before the others. */
  readonly isPlanned?: boolean
  readonly hasGit?: boolean
  readonly plan?: Partial<Plan>
  readonly files?: Readonly<Record<string, string>>
}

const wants = (id: string, session: string, more: Partial<PlannedRequirement> = {}): PlannedRequirement => ({
  ...{ id, statement: `${id} holds.`, source: 'sentence 1', proof: `npm test ${id}`, kind: 'command', session },
  ...more,
})
const item = (id: string, requirements: readonly string[] = [], paths = [`src/${id}.ts`]) => ({
  ...{ id, title: `Part ${id}`, paths, requirements, premises: [] },
})
const lastRun = { ...item('S9', [], []), title: 'The proofs once more', stage: 'final' } as const
const ruling = (number: number, session: string, more: Partial<Ruling> = {}): Ruling => ({
  ...{ number, at: before, session, question: null, options: [], recommended: null, answer: `Answer ${String(number)}` },
  ...{ reach: 'question', source: 'chat', withdraws: null, sets: null, note: null, replaces: null },
  ...more,
})
const linesOf = (lines: readonly object[]): string => lines.map((one) => `${JSON.stringify(one)}\n`).join('')

/**
 * The work `shop`. Its first session built S1 and S2, and the second S3, which changes the file of S1 too, unless `ways`
 * names fewer.
 */
function project({ ways = ['thorough', 'normal'], level, isPlanned = false, hasGit = true, plan = {}, files: more = {} }: Given = {}) {
  const lists = ['conformance', 'essential', 'practice'].map((name) => [
    `/plugin/checklists/${name}.md`,
    '---\napplies: always\nperspective: [intent]\n---\n\n1. Is it so?\n',
  ])
  const engine = inProject(
    makeCaller({
      now: Date.parse(later),
      files: {
        ...worked(me).files,
        ...(Object.fromEntries(lists) as Record<string, string>),
        '/shop/.gitignore': '.claude/\n',
        ...(level === undefined ? {} : { [`${data}/my-settings.json`]: JSON.stringify({ thoroughness: level }) }),
        ...more,
      },
    }),
  )
  const { files, made } = engine
  const git = (...args: readonly string[]): string => {
    const { exitCode, stdout, stderr } = made.run('/shop', args)
    if (exitCode !== 0) throw new Error(stderr)
    return stdout.trim()
  }
  const write = (path: string, value: object): void => void files.set(`${folder}/${path}`, JSON.stringify(value))
  const log: object[] = []
  const note = (kind: string, session: string, line: object): void => {
    log.push({ at: before, kind, session, conversation: me, ...line })
    files.set(`${folder}/log/0001.jsonl`, linesOf(log))
  }
  const land = (id: string, session: string, paths: readonly string[]): void => {
    for (const path of paths) files.set(`/shop/${path}`, `${id}\n`)
    git('add', '--', ...paths)
    git('commit', '-m', `${id} lands`)
    note('landed', session, { agent: `${id}-BUILD`, commit: git('rev-parse', 'HEAD'), item: id, paths, steps: [] })
  }

  const [first] = recorded.sessions
  const began: string[] = []
  const sessions = ways.map((way, index) => {
    const name = `shop-${String(index + 1)}`
    // Another work is merged between the two.
    if (hasGit && index === 1) {
      files.set('/shop/src/other.ts', 'other\n')
      git('add', '--', 'src/other.ts')
      git('commit', '-m', 'Another work')
    }
    if (hasGit) git('switch', '-c', name)
    const beganAt = git('rev-parse', 'HEAD')
    began.push(beganAt)
    if (hasGit && index === 0) for (const id of ['S1', 'S2']) land(id, name, [`src/${id}.ts`])
    if (hasGit && index === 1) land('S3', name, ['src/S3.ts', 'src/S1.ts'])
    const cut = hasGit ? cutAt(beganAt, { branch: name }) : { branch: null }
    const isLast = index === ways.length - 1
    return { ...first, ...cut, number: index + 1, name, way, end: isLast ? null : before, conversations: isLast ? [{ id: me, title: null, since: before }] : [] }
  })
  const planning = { ...first, name: 'shop-plan', way: 'thorough', branch: null, end: before }
  write('work.json', { ...recorded, sessions: isPlanned ? [planning, ...sessions] : sessions })
  write('plan.json', {
    ...{ format: 1, sessions: [] },
    requirements: [wants('REQ-1', 'shop-1'), wants('REQ-2', 'shop-1', { kind: 'test' }), wants('REQ-3', 'shop-2', { kind: 'driven' })],
    items: [item('S1', ['REQ-1']), item('S2', ['REQ-2']), item('S3', ['REQ-3'], ['src/S3.ts', 'src/S1.ts']), lastRun],
    ...plan,
  })

  const copy = (from: string, to: string): Promise<void> => Promise.resolve(void files.set(to, files.get(from) ?? ''))
  const over = { plugin: { root: '/plugin' }, agent: { list: () => Promise.resolve([]) }, fs: { ...engine.$.fs, copy } }
  const $ = { ...engine.$, ...over } as unknown as EngineInterface
  const work = (): Work => JSON.parse(files.get(`${folder}/work.json`) ?? '') as Work
  const textOf = (name: string): string => files.get(`${folder}/briefs/${name}.md`) ?? ''
  const factsOf = (name: string) => {
    const facts = readFacts(textOf(name), name)
    if (facts === null) throw new Error(`no order ${name}`)
    return { ...facts, checklists: facts.checklists.map((path) => path.replace(/^.*\/|\.md$/g, '')) }
  }
  const facts = async (more: Partial<EndFacts> = {}): Promise<EndFacts> => {
    const session = work().sessions.at(-1)
    if (session === undefined) throw new Error('the work has no session')
    const call = { ...callOf('end', 'coordinator'), ...(await makeScope($, run)), notes: [] } as unknown as EndFacts['call']
    const plan = JSON.parse(files.get(`${folder}/plan.json`) ?? '') as Plan
    return { call, folder, work: work(), session, plan, next: null, lines: log as EndFacts['lines'], endsWork: null, isAgain: false, ...more }
  }
  return {
    ...{ ...engine, $, git, note, began, textOf, factsOf, facts },
    call: (operation: string, input: JsonObject) => answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run),
    briefs: (): string[] => [...files.keys()].flatMap((path) => /\/briefs\/(.*)\.md$/.exec(path)?.[1] ?? []).sort(),
    stage: () => work().sessions.at(-1)?.stages?.at(-1),
    /** The agent of this order goes out and reports, and its report is accepted. */
    report: (name: string, more: object = {}, about: Partial<Helper> = {}): void => {
      const order = readFacts(textOf(name), name)
      const own = { type: 'orchestra:reviewer', job: order?.job, item: order?.item, session: `shop-${String(ways.length)}`, state: 'reported', report: `${folder}/reports/${name}.1.md`, tree: null, branch: null, ...about }
      for (const [path, text] of Object.entries(agentFiles(name.toLowerCase(), name, own as object))) files.set(path, text)
      const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
      write(`reports/${name}.1.json`, { name, round: 1, at: before, status: 'done', summary: 'Done.', ...lists, ...more })
      note('judged', own.session, { agent: name, round: 1, verdict: 'accepted', reason: null })
    },
    /** What the bar at the end says, or `null`. */
    bar: async (more: Partial<EndFacts> = {}): Promise<string | null> => {
      const [bar] = finalParts($)
      return bar?.kind === 'bar' ? bar.ask(await facts(more)) : null
    },
  }
}

test('the whole is read by two behind a last run of the earlier proofs, and by one more for just what one of them left', async () => {
  const rulings = [ruling(1, 'shop-1'), ruling(2, 'shop-1', { reach: 'session' }), ruling(3, 'shop-2')]
  const amendment = { id: 'AM-1', at: before, changes: [], reason: 'It was too much.', evidence: 'Seen.', decidedBy: 'coordinator' }
  const shop = project({
    files: {
      [`${folder}/rulings.jsonl`]: linesOf(rulings),
      [`${folder}/amendments.jsonl`]: linesOf([{ ...amendment, ruling: null, specificationLines: [], costOfReversal: 'None.' }]),
      [`${folder}/request.md`]: '1. Sell tea.\n',
    },
  })
  const final = { stage: 'final' }
  shop.report('S2-RESEARCH', {}, { job: 'research', item: 'S2', session: 'shop-1' })
  // The item for the last run holds no requirement and is no fault of the plan.
  expect((await shop.call('plan-show', {})).text).not.toContain('S9')
  expect(await shop.bar()).toContain(texts.unread)
  const early = await shop.call('review', final)
  expect([early.exitCode, early.text.includes(texts.proofsFirst(2))]).toEqual([1, true])
  expect(shop.briefs()).toEqual([])

  expect((await shop.call('brief', { item: 'S9', job: 'proof' })).exitCode).toBe(0)
  expect((await shop.call('review', final)).exitCode).toBe(1)
  shop.report('S9-PROOF', {}, { type: 'orchestra:runner' })
  // Called twice before anybody went out, it leaves the orders of the second call, on an item of its own.
  expect((await shop.call('review', final)).exitCode).toBe(0)
  const answer = await shop.call('review', final)
  expect([answer.exitCode, shop.briefs().length]).toEqual([0, 3])
  const readers = shop.stage()?.readers ?? []
  const [one = '', two = ''] = readers
  const tip = shop.git('rev-parse', 'HEAD')
  const about = { item: 'S10', job: 'review-intent', stage: { stage: 'final', number: 1 }, commit: tip }
  // Only S1 lost a file to the second session, and each reads all that both made.
  expect(readers.map(shop.factsOf)).toMatchObject([
    { ...about, checklists: ['conformance'], requirements: ['REQ-1'] },
    { ...about, checklists: ['essential', 'practice'], requirements: [] },
  ])
  const place = '/home/ada/.cache/orchestra/shop/shop-2/review/final-1'
  expect([shop.stage()?.base, shop.made.run(`${place}/tree`, ['rev-parse', 'HEAD']).stdout.trim()]).toEqual([shop.began[0], tip])
  expect(shop.files.get(`${place}/change.diff`)).toContain('src/S2.ts')
  const beside = ['may come from other work: `src/other.ts`.', `What studies of this work found, on which it was built: ${folder}/reports/S2-RESEARCH.1.md.`]
  for (const name of readers) {
    for (const said of ['Sell tea.', 'Answer 1', 'Answer 2', 'Answer 3', 'It was too much.', ...beside]) expect([name, shop.textOf(name).includes(said)]).toEqual([name, true])
  }
  expect((await shop.call('plan-show', {})).text).toContain(planShowTexts.noGaps)

  shop.report(one, { commit: tip, unread: [{ what: 'ruling 1', left: 'All of it.' }, { what: 'ruling 2', left: 'All of it.' }] })
  expect(await shop.bar()).toContain(two)
  shop.report(two, { commit: tip, unread: [] })
  expect(await shop.bar()).toBe(null)
  expect((await shop.call('review', final)).exitCode).toBe(0)
  const [, , third = ''] = shop.stage()?.readers ?? []
  expect(shop.stage()?.further).toEqual([{ name: third, of: one }])
  expect(shop.factsOf(third)).toMatchObject({ ...about, checklists: ['conformance'], requirements: [] })
  for (const what of ['ruling 1', 'ruling 2']) expect(shop.textOf(third)).toContain(`${what}: All of it.`)
  shop.report(third, { commit: tip, unread: [] })
  expect((await shop.call('review', final)).text).toContain(reviewAnswers.nothingLeft('final-1'))
})

test('the last reading is due by the level of any session, but where the person set the last one lower', async () => {
  const unproven = { requirements: [wants('REQ-1', 'shop-1', { kind: 'driven' })] }
  const cases: readonly (readonly [string, Given, string | null])[] = [
    ['orchestra chose the last level', {}, null],
    ['the person set the last level', { ways: ['thorough', 'quick'], level: 'quick' }, texts.lowered],
    ['orchestra chose quick', { ways: ['thorough', 'quick'] }, null],
    ['all at normal', { ways: ['normal', 'normal'] }, texts.noneThorough],
    ['one session', { ways: ['thorough'] }, texts.oneSession],
    ['one session behind its plan', { ways: ['thorough'], isPlanned: true }, texts.oneSession],
    ['another is to come', { plan: { sessions: [{ number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }] } }, texts.notLast],
  ]
  for (const [name, given, why] of cases) {
    // No earlier proof is a command, so the orders come at once.
    const shop = project({ ...given, plan: { ...unproven, ...given.plan } })
    const { exitCode, text } = await shop.call('review', { stage: 'final' })
    expect([name, exitCode, shop.briefs().length, why === null || text === why]).toEqual([name, 0, why === null ? 2 : 0, true])
    expect([name, (await shop.bar()) === null]).toEqual([name, why !== null])

  }
  // The end of a session with another behind it asks for nothing.
  const next = { number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] } as const
  expect(await project().bar({ next })).toBe(null)
})

test('a work in no commit is read as copies of what each of its sessions gave', async () => {
  // Each file is named by the report of its session alone, and Git holds neither.
  const plan = { requirements: [], items: [item('S1', [], []), item('S2', [], [])] }
  const files = { '/shop/.gitignore': 'notes/\n', '/shop/notes/1.md': 'one\n', '/shop/notes/2.md': 'two\n' }
  const shop = project({ hasGit: false, plan, files })
  for (const [index, name] of ['S1-RESEARCH', 'S2-RESEARCH'].entries()) {
    const number = String(index + 1)
    shop.report(name, { summary: `It stands in \`notes/${number}.md\`.` }, { job: 'research', item: `S${number}`, session: `shop-${number}` })
    shop.files.set(`${folder}/reports/${name}.1.md`, 'Done.\n')
  }
  expect((await shop.call('review', { stage: 'final' })).exitCode).toBe(0)
  const copies = [...shop.files.keys()].flatMap((path) => /\/review\/final-1\/tree\/(notes\/.*)$/.exec(path)?.[1] ?? [])
  expect([shop.stage()?.commit, copies.sort()]).toEqual([null, ['notes/1.md', 'notes/2.md']])
})

test('the end of a work of several sessions names each thing asked for with what came of it, at every level', async () => {
  const statement = (text: string, source: string, more: object) => ({ statement: text, source, ...more })
  const proven = { evidence: [{ at: before, kind: 'command', what: 'npm test', result: '0', commit: null, landing: 'x' }] }
  const plan = {
    context: [3],
    requirements: [
      wants('REQ-1', 'shop-1', statement('Bread is ordered.', 'sentence 1', proven)),
      wants('REQ-2', 'shop-2', statement('A mail goes out.', 'sentence 2', {})),
      wants('REQ-3', 'shop-2', statement('Points are kept.', 'sentence 4', { dropped: { ruling: 1 } })),
      wants('REQ-4', 'shop-2', statement('It is grey.', 'sentence 5, ruling 1', proven)),
      wants('REQ-5', 'shop-2', statement('It is told why.', 'sentence 5', { notBuilt: 'AM-1' })),
      // Put off to a session that never came, reworded behind its landing, and a study, which never lands.
      wants('REQ-6', 'shop-3', statement('It is quick.', 'sentence 6', { carried: { holder: 'shop-3', ruling: 1 } })),
      wants('REQ-7', 'shop-2', statement('It is red.', 'sentence 7', {})),
      wants('REQ-8', 'shop-1', statement('It says which.', 'sentence 8', {})),
    ],
    items: [...['1', '2', '4', '5', '7'].map((number) => ({ ...item(`S${number}`, [`REQ-${number}`]), landed: 'x' })), item('S8', ['REQ-8'], [])],
    sessions: [{ number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }],
  } as const
  const amendment = { at: later, changes: [], reason: 'Too much.', evidence: 'Seen.', decidedBy: 'coordinator', ruling: null, specificationLines: [], costOfReversal: 'None.' }
  const words = (text: string) => ({ statement: text, proof: 'npm test REQ-7' })
  const files = {
    [`${folder}/rulings.jsonl`]: linesOf([ruling(1, 'shop-2', { at: later })]),
    [`${folder}/amendments.jsonl`]: linesOf([
      { ...amendment, id: 'AM-1' },
      { ...amendment, id: 'AM-2', changes: [{ requirement: 'REQ-7', planned: words('It is blue.'), built: words('It is red.') }] },
    ]),
    [`${folder}/request.md`]:
      '1. Let people "order" bread.\n2. Mail them.\n3. We bake daily.\n\n## 2026-03-01\n\n4. Maybe a points card.\n5. Only until six.\n6. Be quick.\n7. Make it red.\n8. Which flour?\n',
  }
  for (const ways of [['thorough', 'normal'], ['normal', 'normal']] as const) {
    const shop = project({ ways, plan, files })
    shop.report('S8-RESEARCH', {}, { job: 'research', item: 'S8', session: 'shop-1' })
    expect(await describeWishes(shop.$, await shop.facts())).toBe(
      [
        '## Everything you asked for\n',
        '1. "Let people "order" bread.": done.',
        '2. "Mail them.": built, but nobody could show yet that it works.',
        '4. "Maybe a points card.": left out, as you decided on 12 March.',
        `5. "Only until six.": done (It is grey); left out: Too much (It is told why).`,
        '6. "Be quick.": left out, since the work ended before it was built.',
        '7. "Make it red.": built, but nobody could show yet that it works.',
        '8. "Which flour?": built, but nobody could show yet that it works.',
        `\n${texts.sayWhere}`,
      ].join('\n'),
    )
  }
  const next = { number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] } as const
  const going = project({ plan, files })
  expect(await describeWishes(going.$, await going.facts({ next }))).toBe(null)
  // Only Claude is told to say where each thing is.
  const typed = await going.facts()
  expect(await describeWishes(going.$, { ...typed, call: { ...typed.call, caller: 'person' } })).not.toContain(texts.sayWhere)
  const alone = project({ ways: ['normal'], isPlanned: true, plan, files })
  expect(await describeWishes(alone.$, await alone.facts())).toBe(null)
})

test('the figures of a session are its share of the week and its first forecast, and what has no source is not measured', async () => {
  const reset = '2026-03-15T12:00:00+00:00'
  const usage = (when: string, percent: number, resetsAt = reset) => ['usage', { when, percent, resetsAt, agents: 0, stop: 80 }] as const
  // It was told as around 17:00.
  const told = ['toldEnd', { at: '2026-03-10T15:00:00+00:00', end: '2026-03-10T16:47:00+00:00' }] as const
  const unknown = texts.share(null)
  const cases: readonly (readonly [string, readonly (readonly [string, object])[], number | null, string])[] = [
    // 46 less 40, as Claude Code gives the week now, which is noted behind this part alone.
    ['at the end', [usage('start', 40)], 46, texts.share(6)],
    ['once more, after more was used', [usage('start', 40), usage('end', 46)], 60, texts.share(6)],
    ['nothing was used', [usage('start', 40)], 40, texts.share(0)],
    ['the week began anew', [usage('start', 40, '2026-03-08T12:00:00+00:00')], 46, unknown],
    ['no start was read', [], 46, unknown],
    ['no end was read', [usage('start', 40)], null, unknown],
  ]
  expect(texts.share(6)).toBe(
    "While this session ran, 6 % of the week's Claude allowance was used, by this session and by everything else you used Claude for meanwhile.",
  )
  const clock = (at: string) => new Date(at).toString().slice(16, 21)
  for (const [name, lines, percent, share] of cases) {
    const shop = project()
    for (const [kind, line] of [...lines, told, ['toldEnd', { end: '2026-03-11T16:40:00+00:00' }] as const]) shop.note(kind, 'shop-2', line)
    const rateLimits = percent === null ? [] : [{ kind: 'seven_day', percentUsed: percent, resetsAt: reset }]
    const $ = { ...shop.$, session: { ...shop.$.session, usage: () => Promise.resolve({ rateLimits }) } } as unknown as EngineInterface
    // The facts are those from before the end stood in the record.
    const facts = await shop.facts()
    const path = `${folder}/work.json`
    const end = '2026-03-10T17:25:00+00:00'
    shop.files.set(path, (shop.files.get(path) ?? '').replace('"end":null,"way":"normal"', `"end":"${end}","way":"normal"`))
    const text = await describeFigures($, facts)
    expect([name, text]).toEqual([name, `## Figures\n\n${share} The first forecast of its end was Tuesday at ${clock('2026-03-10T17:00:00+00:00')}; it ended on Tuesday at ${clock(end)}.`])
  }
  // A weekday alone could be that of the week before.
  expect(texts.end('2026-03-10T16:40:00+00:00', '2026-03-18T17:25:00+00:00')).toBe(
    `The first forecast of its end was Tuesday, 10 March, at ${clock('2026-03-10T16:40:00+00:00')}; it ended on Wednesday, 18 March, at ${clock('2026-03-18T17:25:00+00:00')}.`,
  )
  const untold = project()
  expect(await describeFigures(untold.$, await untold.facts())).toContain('The first forecast of its end against its real end: not measured.')
})

test('an end whose share of the week was not read stays without one, however often it is called again', async () => {
  const shop = project({ ways: ['normal'] })
  const resetsAt = '2026-03-15T12:00:00+00:00'
  shop.note('usage', 'shop-1', { when: 'start', percent: 40, resetsAt, agents: 0, stop: 80 })
  const week = { percent: null as number | null }
  const usage = () => Promise.resolve({ rateLimits: week.percent === null ? [] : [{ kind: 'seven_day', percentUsed: week.percent, resetsAt }] })
  const $ = { ...shop.$, session: { ...shop.$.session, usage } } as unknown as EngineInterface
  const end = (input: JsonObject = {}) => answerCall($, makeRegistry($), callOf('end', 'coordinator', input), run)
  const first = await end({ endsWork: 'Stop here.' })
  expect([first.exitCode, first.text]).toEqual([0, expect.stringContaining(texts.share(null))])
  // The week has gone on, and the third call would read what the second one noted.
  for (const percent of [60, 70]) {
    week.percent = percent
    expect((await end()).text).toContain(texts.share(null))
  }
})
