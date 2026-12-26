// The end of a work of several sessions: who is due to read the whole of it, what their orders hold, and what the person
// reads of all they asked for.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { readFacts } from '../mod/core/order.ts'
import type { Helper, Plan, PlannedRequirement, Ruling, Session, Work } from '../mod/core/records.ts'
import type { EndFacts, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { countLastReaders, describeFigures, describeWishes, finalParts } from '../mod/ops/end-final.ts'
import { reviewParts } from '../mod/ops/end-review.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { finalTexts as texts } from '../mod/text/final.ts'
import { planShowTexts } from '../mod/text/plan-show.ts'
import { questionTexts, reviewAnswers } from '../mod/text/review-orders.ts'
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
  ...{ id, title: `Part ${id}`, paths, requirements, premises: [], face: false },
})
const lastRun = { ...item('S9', [], []), title: 'The proofs once more', stage: 'final' } as const
const ruling = (number: number, session: string, more: Partial<Ruling> = {}): Ruling => ({
  ...{ number, at: before, session, question: null, options: [], recommended: null, answer: `Answer ${String(number)}` },
  ...{ reach: 'question', source: 'chat', withdraws: null, sets: null, note: null, replaces: null },
  ...more,
})
const amendment = { at: before, changes: [], reason: 'Too much.', evidence: 'Seen.', decidedBy: 'coordinator', ruling: null, specificationLines: [], costOfReversal: 'None.' }
const linesOf = (lines: readonly object[]): string => lines.map((one) => `${JSON.stringify(one)}\n`).join('')

/**
 * The work `shop`. Its first session built S1 and S2, and the second S3, which changes the file of S1 too, unless `ways`
 * names fewer.
 */
function project({ ways = ['thorough', 'simple'], level, isPlanned = false, hasGit = true, plan = {}, files: more = {} }: Given = {}) {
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
  const found = ['fixed', 'not a defect'].flatMap((how, index) => {
    const about = { id: `L-${String(index + 1)}`, at: before }
    const opened = { ...about, event: 'open', kind: 'finding', text: 'It adds up wrong.', holder: 'coordinator', from: 'S1-BUILD 1 F1' }
    return [opened, { ...about, event: 'close', how, evidence: 'npm test: 0' }]
  })
  const shop = project({
    files: {
      [`${folder}/ledger/0001.jsonl`]: linesOf(found),
      [`${folder}/rulings.jsonl`]: linesOf(rulings),
      [`${folder}/amendments.jsonl`]: linesOf([{ ...amendment, id: 'AM-1' }]),
      [`${folder}/request.md`]: '1. Sell tea.\n',
    },
  })
  const final = { stage: 'final' }
  // A change of this very work that nobody recorded.
  shop.files.set('/shop/src/notes.ts', 'notes\n')
  shop.git('add', '--', 'src/notes.ts')
  shop.git('commit', '-m', 'By hand')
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
  const about = { item: 'S10', job: 'review-intent', stage: { stage: 'final', number: 1 }, base: shop.began[0], commit: tip }
  // Only S1 lost a file to the second session, and each reads all that both made.
  expect(readers.map(shop.factsOf)).toMatchObject([
    { ...about, checklists: ['conformance'], requirements: ['REQ-1'] },
    { ...about, checklists: ['essential', 'practice'], requirements: [] },
  ])
  const place = '/home/ada/.cache/orchestra/shop/shop-2/review/final-1'
  expect([shop.stage()?.base, shop.made.run(`${place}/tree`, ['rev-parse', 'HEAD']).stdout.trim()]).toEqual([shop.began[0], tip])
  expect(shop.files.get(`${place}/change.diff`)).toContain('src/S2.ts')
  const elsewhere = 'what plainly belongs to other work you do not report as needless: `src/notes.ts`, `src/other.ts`.'
  const beside = [elsewhere, `What studies of this work found, on which it was built: ${folder}/reports/S2-RESEARCH.1.md.`]
  for (const name of readers) {
    for (const said of ['Sell tea.', 'Answer 1', 'Answer 2', 'Answer 3', 'Too much.', ...beside]) expect([name, shop.textOf(name).includes(said)]).toEqual([name, true])
  }
  expect((await shop.call('plan-show', {})).text).toContain(planShowTexts.noGaps)
  // What was mended is no longer in what they read, and they would file again what is no defect.
  const toldOf = (name: string): readonly string[] => shop.files.get(`${place}/so-far-${name}.md`)?.match(/^- L-\d/gm) ?? []
  expect(readers.map(toldOf)).toEqual([['- L-2'], ['- L-2']])

  shop.report(one, { commit: tip, unread: [{ what: 'ruling 1', left: 'All of it.' }, { what: 'ruling 2', left: 'All of it.' }] })
  expect(await shop.bar()).toContain(two)
  shop.report(two, { commit: tip, unread: [] })
  expect(await shop.bar()).toBe(null)
  expect((await shop.call('review', final)).exitCode).toBe(0)
  const [, , third = ''] = shop.stage()?.readers ?? []
  expect(shop.stage()?.further).toEqual([{ name: third, of: one }])
  expect(shop.factsOf(third)).toMatchObject({ ...about, checklists: ['conformance'], requirements: [] })
  // What is left to it closes the note, or the files beside it would read as part of the list.
  const order = shop.textOf(third).replaceAll(/\n +/g, '\n')
  expect(order).toContain('it alone is yours. Beside each stands what is left of it.\nruling 1: All of it.\nruling 2: All of it.')
  expect(order.split('it alone is yours')[0]).toContain(elsewhere)
  shop.report(third, { commit: tip, unread: [] })
  // The copy this one reads was made before, so what was mended since can stand in it.
  expect(toldOf(third)).toEqual(['- L-1', '- L-2'])
  // The third read nothing but these two rulings.
  expect(await countLastReaders(shop.$, await shop.facts())).toBe(2)
  expect((await shop.call('review', final)).text).toContain(reviewAnswers.nothingLeft('final-1'))
})

test('whoever reads what a reader of the whole left is asked for each requirement of an item among it', async () => {
  const shop = project({})
  const final = { stage: 'final' }
  await shop.call('brief', { item: 'S9', job: 'proof' })
  shop.report('S9-PROOF', {}, { type: 'orchestra:runner' })
  expect((await shop.call('review', final)).exitCode).toBe(0)
  const [one = '', two = ''] = shop.stage()?.readers ?? []
  expect(shop.factsOf(one).requirements).toEqual(['REQ-1'])
  const commit = shop.git('rev-parse', 'HEAD')
  shop.report(one, { commit, unread: [{ what: 'S1', left: 'All of it.' }] })
  shop.report(two, { commit, unread: [] })
  expect((await shop.call('review', final)).exitCode).toBe(0)
  const third = shop.stage()?.readers[2] ?? ''
  expect(shop.factsOf(third).requirements).toEqual(['REQ-1'])
  expect(shop.textOf(third)).toContain(questionTexts.statements)
})

test('the last reading is due by the level of any session, but where the person set the last one lower', async () => {
  const unproven = { requirements: [wants('REQ-1', 'shop-1', { kind: 'driven' })] }
  const cases: readonly (readonly [string, Given, string | null])[] = [
    ['orchestra chose the last level', {}, null],
    ['the person set the last level', { ways: ['thorough', 'quick'], level: 'simple' }, texts.lowered],
    [
      'the person set it for this session alone',
      { ways: ['thorough', 'quick'], files: { [`${folder}/rulings.jsonl`]: linesOf([ruling(1, 'shop-2', { reach: 'session', sets: { thoroughness: 'simple' } })]) } },
      texts.lowered,
    ],
    ['orchestra chose quick', { ways: ['thorough', 'quick'] }, null],
    ['all at simple', { ways: ['simple', 'simple'] }, texts.noneThorough],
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
  const files = { '/shop/.gitignore': 'notes/\n', '/shop/notes/1.md': 'one\n', '/shop/notes/2.docx': 'two\n' }
  const shop = project({ hasGit: false, plan, files })
  for (const [index, name] of ['S1-RESEARCH', 'S2-RESEARCH'].entries()) {
    const number = String(index + 1)
    shop.report(name, { summary: `It stands in \`notes/${number}.${index === 0 ? 'md' : 'docx'}\`.` }, { job: 'research', item: `S${number}`, session: `shop-${number}` })
    shop.files.set(`${folder}/reports/${name}.1.md`, 'Done.\n')
  }
  const answer = await shop.call('review', { stage: 'final' })
  // No reader of this stage can open the letter, so whoever orders them has to.
  expect([answer.exitCode, answer.text.includes(reviewAnswers.unopened(['notes/2.docx'], shop.stage()?.readers ?? [], []))]).toEqual([0, true])
  const copies = [...shop.files.keys()].flatMap((path) => /\/review\/final-1\/tree\/(notes\/.*)$/.exec(path)?.[1] ?? [])
  expect([shop.stage()?.commit, copies.sort()]).toEqual([null, ['notes/1.md', 'notes/2.docx']])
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
    ],
    items: ['1', '2', '4', '5'].map((number) => ({ ...item(`S${number}`, [`REQ-${number}`]), landed: 'x' })),
  }
  const files = {
    [`${folder}/rulings.jsonl`]: linesOf([ruling(1, 'shop-2', { at: later })]),
    [`${folder}/amendments.jsonl`]: linesOf([{ ...amendment, id: 'AM-1', at: later }]),
    [`${folder}/request.md`]: '1. Let people "order" bread.\n2. Mail them.\n3. We bake daily.\n\n## 2026-03-01\n\n4. Maybe a points card.\n5. Only until six.\n',
  }
  for (const ways of [['thorough', 'simple'], ['simple', 'simple']] as const) {
    const shop = project({ ways, plan, files })
    expect(await describeWishes(shop.$, await shop.facts())).toBe(
      [
        '## Everything you asked for\n',
        '1. "Let people "order" bread.": settled.',
        '2. "Mail them.": built, but nobody could show yet that it works.',
        '3. "Maybe a points card.": left out, as you decided on 12 March.',
        `4. "Only until six.": settled (It is grey); left out: Too much (It is told why).`,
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
  const alone = project({ ways: ['simple'], isPlanned: true, plan, files })
  expect(await describeWishes(alone.$, await alone.facts())).toBe(null)
})

interface Ended {
  /** Whether its item names no file. */
  readonly isPathless?: boolean
  /** When its item landed, or `nobody knows` where the log has no line of it. */
  readonly landed?: string
  /** What an amendment changed of it on 1 February. */
  readonly changed?: 'its words' | 'its proof'
  /** The agent whose report on it was accepted on 2 January, or with `not accepted` one whose report was not. */
  readonly agent?: 'build' | 'research' | 'not accepted'
  /** The file its item names, written before the work began or in it. Git does not hold one that is `not added`. */
  readonly file?: 'old' | 'not added' | 'new'
  /** Whether the item names the folder of that file in its place. */
  readonly isFolder?: boolean
  /** Whether it is drafts in the work's own folder. */
  readonly isDrafts?: boolean
  /** Whether its last step is the person's to do. */
  readonly isForLook?: boolean
  /** What becomes of the finding that it is not met, which the last run of its proof opened. */
  readonly unmet?: 'open' | 'left as it is' | 'mended'
  readonly more?: Partial<PlannedRequirement>
}

test('each state a wish can end in has the one ending that the records bear out', async () => {
  const spring = '2026-03-01T12:00:00+00:00'
  const shown = 'built, but nobody could show yet that it works'
  const since = 'built, but changed in the plan since, and nobody could show yet that it does what was last agreed'
  const never = 'left out, since the work ended before it was built'
  const decided = 'left out, as you decided on 12 March'
  const evidence = [{ at: before, kind: 'command', what: 'npm test', result: '0', commit: null, landing: null }] as const
  const putOff = (holder: string, ruling: number | null = null) => ({ more: { carried: { holder, ruling } } })
  const inGit: readonly (readonly [string, Ended, string])[] = [
    ['taken out by the person, though it landed', { landed: before, more: { dropped: { ruling: 1 } } }, decided],
    ['taken out without a word of theirs', { more: { notBuilt: 'AM-1' } }, 'left out: Too much'],
    ['shown', { isPathless: true, more: { evidence } }, 'settled'],
    ['shown but for a look of the person', { isPathless: true, more: { evidence }, isForLook: true }, texts.forLook],
    ['shown, and not met at its last run', { isPathless: true, more: { evidence }, unmet: 'open' }, 'not met as planned, see below'],
    ['the same, and the person leaves it so', { isPathless: true, more: { evidence }, unmet: 'left as it is' }, 'not met as planned, see below'],
    ['the same, and it was mended', { isPathless: true, more: { evidence }, unmet: 'mended' }, 'settled'],
    ['landed, and not met at its last run', { landed: before, unmet: 'open' }, 'not met as planned, see below'],
    ['landed', { landed: before }, shown],
    ['landed, then its proof changed', { landed: before, changed: 'its proof' }, shown],
    ['landed behind the change of its words', { landed: spring, changed: 'its words' }, shown],
    ['landed, then put off to a session', { landed: before, ...putOff('shop-3', 1) }, shown],
    ['landed, then put off to the person', { landed: before, ...putOff('person') }, shown],
    ['landed, then its words changed', { landed: before, changed: 'its words' }, since],
    ['landed on a day nobody knows', { landed: 'nobody knows', changed: 'its words' }, since],
    ['nothing named, made by an agent', { isPathless: true, agent: 'build' }, shown],
    ['nothing named, studied', { isPathless: true, agent: 'research' }, 'looked into, but nobody has checked the answer yet'],
    ['made by an agent and never landed', { agent: 'build' }, never],
    ['drafts, which never land', { agent: 'build', isDrafts: true }, shown],
    ['made and never landed, then put off to a session', { agent: 'build', ...putOff('shop-3') }, never],
    ['put off by the person, to themselves', putOff('person', 1), decided],
    ['put off to the person', putOff('person'), 'left out here and passed on to you'],
    ['put off by the person, to a session', putOff('shop-3', 1), never],
    ['nothing at all', {}, never],
  ]
  const inNoGit: typeof inGit = [
    ['made by an agent', { agent: 'build' }, shown],
    ['made by an agent, then its words changed', { agent: 'build', changed: 'its words' }, since],
    ['made by an agent, then put off to a session', { agent: 'build', ...putOff('shop-3') }, shown],
    ['made by Claude itself', { file: 'new' }, shown],
    ['made by Claude itself in a folder', { file: 'new', isFolder: true }, shown],
    ['a file in its folder was there before', { file: 'old', isFolder: true }, never],
    ['the same, and Git does not hold it', { file: 'not added', isFolder: true }, never],
    ['studied, then made by Claude itself', { file: 'new', agent: 'research' }, shown],
    ['studied alone', { agent: 'research' }, never],
    ['an agent wrote it and was not accepted', { file: 'new', agent: 'not accepted' }, never],
    ['its file was there before', { file: 'old' }, never],
  ]
  for (const [hasGit, rows] of [[true, inGit], [false, inNoGit]] as const) {
    const all = rows.map(([name, given, ending], index) => ({ name, ...given, ending, number: String(index + 1), path: `${given.isDrafts === true ? `${folder}/design/` : 'src/'}${given.isFolder === true ? `folder-${String(index + 1)}/` : ''}made-${String(index + 1)}.ts` }))
    const changes = all.flatMap(({ number, changed }) => {
      const old = { statement: changed === 'its words' ? 'It was another.' : `REQ-${number} holds.`, proof: 'npm run old' }
      return changed === undefined ? [] : [{ requirement: `REQ-${number}`, planned: old, built: { statement: `REQ-${number} holds.`, proof: 'npm test' } }]
    })
    const shop = project({
      hasGit,
      plan: {
        requirements: all.map(({ number, more }) => wants(`REQ-${number}`, more?.carried?.holder === 'shop-3' ? 'shop-3' : 'shop-2', { source: `sentence ${number}`, ...more })),
        items: all.map(({ number, path, isPathless, isFolder, landed }) => ({
          ...item(`S${number}`, [`REQ-${number}`], isPathless === true ? [] : [isFolder === true ? path.replace(/\/[^/]*$/, '') : path]),
          ...(landed === undefined ? {} : { landed: `commit-${number}` }),
        })),
        sessions: [{ number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }],
      },
      files: {
        ...Object.fromEntries(all.filter(({ file }) => file === 'old').map(({ path }) => [`/shop/${path}`, 'old\n'])),
        [`${folder}/ledger/0001.jsonl`]: linesOf(
          all.flatMap<object>(({ number, unmet, isForLook }) => {
            const [id, requirement] = [`L-${number}`, `REQ-${number}`]
            if (isForLook === true) return [{ id, at: before, event: 'open', kind: 'step', text: 'Open it.', holder: 'person', requirement }]
            const opened = { id, at: before, event: 'open', kind: 'finding', class: 'important', text: 'It is rounded.', holder: 'coordinator', from: `R1 1 ${requirement}`, requirement }
            const then = { 'left as it is': [{ event: 'change', holder: 'person', ruling: 1 }], mended: [{ event: 'close', how: 'fixed', evidence: 'npm test: 0' }], open: [] }
            return unmet === undefined ? [] : [opened, ...then[unmet].map((one) => ({ id, at: before, ...one }))]
          }),
        ),
        [`${folder}/rulings.jsonl`]: linesOf([ruling(1, 'shop-2', { at: later })]),
        [`${folder}/amendments.jsonl`]: linesOf([{ ...amendment, id: 'AM-1' }, { ...amendment, id: 'AM-2', at: '2026-02-01T12:00:00+00:00', changes }]),
        [`${folder}/request.md`]: all.map(({ number, name }) => `${number}. ${name}\n`).join(''),
      },
    })
    for (const { number, path, landed, agent, file } of all) {
      if (landed !== undefined && landed !== 'nobody knows') shop.note('landed', 'shop-2', { at: landed, agent: null, commit: `commit-${number}`, item: `S${number}`, paths: [path], steps: [] })
      if (file === 'new') await shop.$.fs.write(`/shop/${path}`, 'new\n')
      if (file === 'not added') shop.files.set(`/shop/${path}`, 'old\n')
      if (agent === undefined) continue
      const job = agent === 'research' ? 'research' : 'build'
      const name = `S${number}-${job.toUpperCase()}`
      shop.report(name, {}, { job, item: `S${number}`, type: job === 'build' ? 'orchestra:writer' : 'orchestra:runner' })
      if (agent === 'not accepted') shop.note('judged', 'shop-2', { agent: name, round: 1, verdict: 'sent-back', reason: 'It breaks.' })
    }
    const text = await describeWishes(shop.$, await shop.facts())
    expect(text?.split('\n').slice(2, -2)).toEqual(all.map(({ number, name, ending }) => `${number}. "${name}": ${ending}.`))
  }
})

test('a file that kept an older date counts as made once a reading of the whole that was given it is over', async () => {
  for (const [paths, verdict, ending] of [
    [['docs/tea'], 'accepted', texts.unshown],
    [['docs/tea/tea.png'], 'accepted', texts.unshown],
    [['docs/tea'], 'sent-back', texts.unbuilt],
  ] as const) {
    const plan = { requirements: [wants('REQ-1', 'shop-2')], items: [item('S1', ['REQ-1'], [...paths])] }
    const shop = project({ ways: ['simple', 'simple'], hasGit: false, plan, files: { [`${folder}/request.md`]: '1. Show the tea.\n' } })
    // Nothing in its date says whether it was copied in or stood there before.
    shop.files.set('/shop/docs/tea/tea.png', 'Tea.\n')
    const said = async (): Promise<string | undefined> => (await describeWishes(shop.$, await shop.facts()))?.split('\n')[2]
    expect([paths, await said()]).toEqual([paths, `1. "Show the tea.": ${texts.unbuilt}.`])
    expect((await shop.call('review', { stage: 'whole' })).exitCode).toBe(0)
    const [reader = ''] = shop.stage()?.readers ?? []
    shop.report(reader)
    shop.note('judged', 'shop-2', { agent: reader, round: 1, verdict, reason: null })
    expect([paths, verdict, await said()]).toEqual([paths, verdict, `1. "Show the tea.": ${ending}.`])
    // Read before the session began that was to make it, it stood there already.
    const work = JSON.parse(shop.files.get(`${folder}/work.json`) ?? '') as Work
    const [first, last] = work.sessions
    shop.files.set(`${folder}/work.json`, JSON.stringify({ ...work, sessions: [{ ...first, stages: last?.stages }, { ...last, stages: [] }] }))
    expect([paths, verdict, await said()]).toEqual([paths, verdict, `1. "Show the tea.": ${texts.unbuilt}.`])
  }
})

test('where only readings and small things hold the end, the refusal names the way out of a person who has had enough, and the message what nobody read', async () => {
  const small = { id: 'L-1', at: later, event: 'open', kind: 'finding', class: 'minor', text: 'A late fee stands behind the total', holder: 'coordinator', from: 'S3-BUILD 1 F1', item: 'S3' }
  const [requirements, landed] = [[wants('REQ-3', 'shop-2')], { landed: '0a1b2c3' }]
  const [done, open] = [{ ...item('S3', ['REQ-3']), ...landed }, item('S3', ['REQ-3'])]
  const shopOf = (last: object, entry: object = small, sessions: readonly object[] = [], beside: readonly object[] = []) => {
    const shop = project({ plan: { requirements, items: [last, ...beside], sessions } as Partial<Plan>, files: { [`${folder}/ledger/0001.jsonl`]: linesOf([entry]) } })
    const path = `${folder}/plan.json`
    shop.files.set(path, (shop.files.get(path) ?? '').replace(landed.landed, shop.git('rev-parse', 'HEAD')))
    return shop
  }
  /** What each of the two bars says, the one on this session's readings and the one on the last of the whole work. */
  const saidIn = async (shop: ReturnType<typeof project>): Promise<readonly (string | null | undefined)[]> => {
    const [reading] = reviewParts(shop.$)
    return [reading?.kind === 'bar' ? await reading.ask(await shop.facts()) : undefined, await shop.bar()]
  }
  const waiting = { number: 3, name: 'shop-3', state: 'planned', specification: null, preconditions: [] }
  for (const [name, shop, names] of [
    ['all is built', shopOf(done), [true, true]],
    ['a part is still to be built', shopOf(open), [false, false]],
    ['beside it are drafts, which never land', shopOf(done, small, [], [item('S4', [], [`${folder}/design/look`])]), [true, true]],
    // Then the whole work is read later.
    ['a session is still to come', shopOf(done, small, [waiting]), [false, null]],
    // The bar on the whole work looks at its reading alone, and is asked once the first one lets the session end.
    ['something important is open', shopOf(done, { ...small, class: 'important' }), [false, true]],
  ] as const) {
    const said = await saidIn(shop)
    expect([name, said.map((text) => text?.endsWith(` ${coveredTexts.enough}`) ?? null)]).toEqual([name, names])
  }

  const shop = shopOf(done)
  shop.report('S3-BUILD', {}, { type: 'orchestra:writer', job: 'build', item: 'S3' })
  const { exitCode, text } = await shop.call('end', { endsWork: 'It is good enough for me now, please finish.' })
  expect(exitCode).toBe(0)
  const unread = text.split(`## ${coveredTexts.heading}\n\n`)[1]?.split('\n\n')[0]?.split('\n')
  expect(unread).toEqual([coveredTexts.notRead('Part S3'), coveredTexts.notReadAtLast].map((line) => `- ${line}`))
  expect(text).toContain('- A late fee stands behind the total. ')
})

test('the figures of a session are its share of the week and the first time named for its end, and what has no source is not measured', async () => {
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
    "While this session ran, about 6 % of the week's Claude allowance was used, by this session and by everything else you used Claude for meanwhile.",
  )
  // Claude Code gives whole percentages, so 40 and 41 can lie almost two apart.
  expect([0, 1, 2].map((points) => /ran, (.*) of the week/.exec(texts.share(points))?.[1])).toEqual(['less than 1 %', 'less than 2 %', 'about 2 %'])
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
    shop.files.set(path, (shop.files.get(path) ?? '').replace('"end":null,"way":"simple"', `"end":"${end}","way":"simple"`))
    const text = await describeFigures($, facts)
    expect([name, text]).toEqual([name, `## Figures\n\n${share} The first time named for its end was Tuesday at ${clock('2026-03-10T17:00:00+00:00')}; it ended on Tuesday at ${clock(end)}.`])
  }
  // A weekday alone could be that of the week before.
  expect(texts.end('2026-03-10T16:40:00+00:00', '2026-03-18T17:25:00+00:00', false)).toBe(
    `The first time named for its end was Tuesday, 10 March, at ${clock('2026-03-10T16:40:00+00:00')}; it ended on Wednesday, 18 March, at ${clock('2026-03-18T17:25:00+00:00')}.`,
  )
  // One that was told with a pause ahead was no forecast of the end behind that pause.
  const paused = project()
  paused.note('toldEnd', 'shop-2', { ...told[1], as: ['paused'] })
  expect(await describeFigures(paused.$, await paused.facts())).toContain(' The first time named for its end, without the pause at your weekly stop, was Tuesday at ')
  // As due any moment, or in about 5 minutes, it had no time of the clock, so the first that had one is compared.
  const near = project()
  near.note('toldEnd', 'shop-2', { at: '2026-03-10T14:00:00+00:00', end: '2026-03-10T14:00:00+00:00', as: ['anyMoment'] })
  near.note('toldEnd', 'shop-2', { at: '2026-03-10T14:10:00+00:00', end: '2026-03-10T14:15:00+00:00', as: [] })
  near.note(...['toldEnd', 'shop-2', told[1]] as const)
  expect(await describeFigures(near.$, await near.facts())).toContain(` was Tuesday at ${clock('2026-03-10T17:00:00+00:00')};`)
  // Nobody reads a reply before the last where a script started the work, so no time was named to anybody.
  const script = project()
  script.note('toldEnd', 'shop-2', told[1])
  script.state.set('startOrigin', 'sdk')
  expect(await describeFigures(script.$, await script.facts())).toBe(`## Figures\n\n${unknown}`)
  const untold = project()
  expect(await describeFigures(untold.$, await untold.facts())).toBe(`## Figures\n\n${unknown}`)
})

test('an end whose share of the week was not read stays without one, however often it is called again', async () => {
  const shop = project({ ways: ['simple'] })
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
