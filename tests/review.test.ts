// The orders `review` writes at each stage: who gets one, what stands in it, and when none is written.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { readFacts } from '../mod/core/order.ts'
import { keyOf } from '../mod/core/paths.ts'
import type { Plan, PlannedItem, PlannedRequirement, SessionStage, Work } from '../mod/core/records.ts'
import { timeAt } from '../mod/core/time.ts'
import type { EndFacts, JsonObject } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall } from '../mod/ops/do.ts'
import { reviewParts } from '../mod/ops/end-review.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { frozenTexts } from '../mod/text/frozen-copy.ts'
import { fixMessageTexts } from '../mod/text/review-message.ts'
import { meetingTexts, partTexts, pieceTexts, questionTexts, readerTexts, reviewAnswers as texts, soFarTexts } from '../mod/text/review-orders.ts'
import { checkOrderTexts } from '../mod/text/simple.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import { loadLimit } from './engine.ts'

const folder = `${data}/shop`
const gate = 'npm test'
const config = '/shop/.claude/orchestra/config.json'
const code = '["**", "!**/*.md"]'
/** The headers of the checklists as the plugin ships them. */
const headers: Readonly<Record<string, readonly [string, string]>> = {
  logic: [code, 'code'],
  contract: [code, 'code'],
  data: ['always', 'code'],
  security: [code, 'code'],
  words: ['always', 'words'],
  conformance: ['always', 'intent'],
  essential: ['always', 'intent'],
  practice: ['always', 'intent'],
  tests: [code, 'proof'],
  operations: [code, 'proof'],
  accessibility: ['declared', 'proof, exercise'],
  sources: ['research', 'proof'],
  cost: ['declared', 'proof'],
  visual: ['face', 'exercise'],
}
const headerOf = (applies: string, perspective: string): string =>
  `---\napplies: ${applies}\nperspective: [${perspective}]\n---\n\n1. Is it so?\n`

interface Given {
  readonly kind?: Work['kind']
  readonly way?: Work['sessions'][0]['way']
  readonly remote?: string
  readonly items?: readonly Partial<PlannedItem>[]
  readonly files?: Readonly<Record<string, string>>
}

const lineOf = (id: string): PlannedRequirement => ({
  ...{ id, statement: `The shop does ${id}, "whole" · once.`, source: 'sentence 1', proof: `by test, ${id} is done`, kind: 'test' },
})

/** A project on the branch of its session, whose plan holds these items, S1 with REQ-1 on src/1.ts and so on. */
function project({ kind = 'build', way = 'thorough', remote, items = [{}], files: more = {} }: Given = {}) {
  const lists = Object.entries(headers).map(([name, header]) => [`/plugin/checklists/${name}.md`, headerOf(...header)])
  const base = { '/shop/.gitignore': '.claude/worktrees/\n', ...(Object.fromEntries(lists) as Record<string, string>), ...more }
  const engine = inProject(makeCaller({ files: { ...worked(me).files, ...base } }))
  const { files, made } = engine
  const git = (at: string, ...args: readonly string[]): void => {
    const { exitCode, stderr } = made.run(at, args)
    if (exitCode !== 0) throw new Error(stderr)
  }
  const commit = (at: string, changes: Readonly<Record<string, string>>, message = 'more'): string => {
    for (const [path, text] of Object.entries(changes)) files.set(`${at}/${path}`, text)
    git(at, 'add', '--', ...Object.keys(changes))
    git(at, 'commit', '-m', message)
    return made.run(at, ['rev-parse', 'HEAD']).stdout.trim()
  }
  git('/shop', 'switch', '-c', 'shop-1')
  const write = (path: string, value: object): void => void files.set(`${folder}/${path}`, JSON.stringify(value))
  const work = (): Work => JSON.parse(files.get(`${folder}/work.json`) ?? '') as Work
  const plan = (): Plan => JSON.parse(files.get(`${folder}/plan.json`) ?? '') as Plan
  const session = { ...work().sessions[0], ...cutAt(made.commitOf('HEAD') ?? '', { way }) }
  write('work.json', { ...work(), kind, remote: remote ?? null, sessions: [session] })
  const planned = items.map((item, index) => {
    const number = String(index + 1)
    return { id: `S${number}`, title: 'A part', paths: [`src/${number}.ts`], requirements: [`REQ-${number}`], premises: [], ...item }
  })
  const ids = planned.flatMap(({ requirements }) => requirements)
  write('plan.json', { format: 1, sessions: [], requirements: ids.map(lineOf), items: planned })
  const change = (id: string, given: Partial<PlannedItem>): void => {
    const old = plan()
    write('plan.json', { ...old, items: old.items?.map((one) => (one.id === id ? { ...one, ...given } : one)) })
  }

  const log: object[] = []
  const at = recorded.createdAt
  const note = (lineKind: string, line: object): void => {
    log.push({ at, kind: lineKind, session: 'shop-1', conversation: me, ...line })
    files.set(`${folder}/log/0001.jsonl`, log.map((one) => `${JSON.stringify(one)}\n`).join(''))
  }
  /** What an agent built, or with `null` the coordinator itself, as `land` leaves it. */
  const land = (item: string, changes: Readonly<Record<string, string>>, agent: string | null = 'S9-BUILD'): string => {
    const landed = commit('/shop', changes, `${item} lands`)
    note('landed', { agent, commit: landed, item, paths: Object.keys(changes), steps: [] })
    change(item, { landed })
    return landed
  }
  /** Uses of an item since it landed, each kept on every requirement it has. */
  const use = (id: string, ...uses: readonly string[]): void => {
    const old = plan()
    const item = old.items?.find((one) => one.id === id)
    const evidence = uses.map((what) => ({ at, kind: 'driven', what, result: '0', commit: null, landing: item?.landed ?? null }))
    const requirements = old.requirements?.map((one) => (item?.requirements.includes(one.id) === true ? { ...one, evidence } : one))
    write('plan.json', { ...old, requirements })
  }
  /** A reader of this item by itself has reported. */
  const isRead = (item: string, commit = made.commitOf('HEAD'), kindOf = 'slice'): void => {
    const name = `${item}-REVIEW-CODE`
    const stage = { stage: kindOf, number: Number(item.slice(1)), item, commit, base: commit, tree: null, readers: [name], endedAt: at }
    write('work.json', { ...work(), sessions: work().sessions.map((one) => ({ ...one, stages: [...(one.stages ?? []), stage] })) })
    agent(`r${item.slice(1)}`, name, { job: 'review-code', item, tree: null, branch: null }, { commit })
    note('judged', { agent: name, round: 1, verdict: 'accepted', reason: null })
    files.set(`${folder}/briefs/${name}.md`, `Agent: ${name}\nJob: review-code\nItem: ${item}\n\n`)
  }
  /** The person sets another level in the middle. */
  const level = (to: Given['way']): void => {
    write('work.json', { ...work(), sessions: work().sessions.map((one) => ({ ...one, way: to })) })
  }
  const gated = (exitCode: number): void => {
    const ran = { command: gate, exitCode, seconds: 1, output: '/out.txt' }
    note('gateRan', { commit: made.commitOf('HEAD'), commands: [ran] })
  }
  const running: { id: string; status: AgentStatus; type: string }[] = []
  const empty = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const report = (name: string, more: object = {}): void => {
    write(`reports/${name}.1.json`, { name, round: 1, at, status: 'done', summary: 'Done.', ...empty, ...more })
  }
  /** An agent that has gone out, and with `given` has reported. */
  const agent = (id: string, name: string, about: object, given: object | null = {}): void => {
    const state = given === null ? { state: 'running' } : { state: 'reported', report: `${folder}/reports/${name}.1.md` }
    for (const [path, text] of Object.entries(agentFiles(id, name, { ...state, ...about } as object))) files.set(path, text)
    if (given !== null) report(name, given)
    else running.push({ id, status: 'running', type: 'orchestra:reviewer' })
  }
  /** The reader or the user of this order goes out, and with `given` reports. */
  const send = (name: string, given: object | null = {}): void => {
    const facts = readFacts(files.get(`${folder}/briefs/${name}.md`) ?? '', name)
    agent(name.toLowerCase(), name, { type: 'orchestra:reviewer', job: facts?.job, item: facts?.item, tree: null, branch: null }, given)
  }
  /** A writer's work on its own branch, which nobody has landed. */
  const builds = (item: string, changes: Readonly<Record<string, string>>, given: object | null = {}): string => {
    const id = `w${item.slice(1)}`
    const tree = `/shop/.claude/worktrees/agent-${id}`
    git('/shop', 'worktree', 'add', '-b', `worktree-agent-${id}`, tree)
    const tip = commit(tree, changes, `${item} is built`)
    agent(id, `${item}-BUILD`, { item }, given)
    return tip
  }

  const copy = (from: string, to: string): Promise<void> => Promise.resolve(void files.set(to, files.get(from) ?? ''))
  const over = {
    ...{ plugin: { root: '/plugin' }, agent: { list: () => Promise.resolve(running) } },
    fs: { ...engine.$.fs, copy },
  }
  const $ = { ...engine.$, ...over } as unknown as EngineInterface
  const review = (input: JsonObject, by = $) => answerCall(by, makeRegistry(by), callOf('review', 'coordinator', input), run)
  const briefs = (): string[] =>
    [...files.keys()].flatMap((path) => /\/briefs\/(.*)\.md$/.exec(path)?.[1] ?? []).sort()
  const textOf = (name: string): string => files.get(`${folder}/briefs/${name}.md`) ?? ''
  const factsOf = (name: string) => {
    const facts = readFacts(textOf(name), name)
    if (facts === null) throw new Error(`no order ${name}`)
    return { ...facts, checklists: facts.checklists.map((path) => path.replace(/^.*\/|\.md$/g, '')) }
  }
  const stages = (): readonly SessionStage[] => work().sessions[0]?.stages ?? []
  return {
    ...{ ...engine, $, git, commit, write, plan, change, note, land, use, level, isRead, gated, report, agent, send, builds, running },
    ...{ review, briefs, textOf, factsOf, stages },
    /** The order of each reader of the newest stage, by its name. */
    orders: () => (stages().at(-1)?.readers ?? []).filter((name) => textOf(name) !== '').map((name) => [name, factsOf(name)] as const),
  }
}

/** The use of a change as it is meant, and a wrong one. */
const both = ['shop buy tea', 'shop buy']
const green = [{ check: gate, exitCode: 0 }]
const built = { checks: green, riskiestLine: 'src/1.ts:1', notTested: ['## Paths', 'the "till"'] }

test('each field goes with the stages it means something for, and beside no other that contradicts it', () => {
  const review = makeRegistry(makeCaller().$).operations.find(({ name }) => name === 'review')
  const fields = { item: 'S1', span: { range: 'a..b' }, part: { range: 'a..b', paths: ['a'] }, harm: 'a wrong sum', flow: 'Buy', fix: 'S1-FIX', end: true }
  type Field = keyof typeof fields
  const inputOf = (...given: readonly Field[]) =>
    Object.fromEntries(given.map((one) => [one === 'part' ? 'span' : one, fields[one]]))
  const pairs: readonly (readonly Field[])[] = [
    ...[[], ['item'], ['span'], ['part'], ['flow'], ['fix'], ['end']] as const,
    ...[['item', 'span'], ['item', 'fix'], ['item', 'end'], ['span', 'fix'], ['span', 'end'], ['fix', 'end']] as const,
    ...[['item', 'flow'], ['item', 'flow', 'fix'], ['item', 'flow', 'end']] as const,
    ...[['item', 'harm'], ['span', 'harm'], ['item', 'harm', 'fix'], ['item', 'harm', 'end']] as const,
  ]
  const allowed = (stage: string): string[] =>
    pairs.filter((given) => review?.findMisfit?.({ stage, ...inputOf(...given) }) === null).map((given) => given.join(' '))
  expect(Object.fromEntries(['slice', 'whole', 'exercise', 'final'].map((stage) => [stage, allowed(stage)]))).toEqual({
    slice: ['item', 'span', 'part', 'fix', 'end', 'item fix', 'item end', 'item harm', 'span harm'],
    whole: ['', 'span', 'fix', 'end'],
    exercise: ['', 'item', 'span', 'fix', 'end', 'item fix', 'item end', 'item flow'],
    final: ['', 'fix', 'end'],
  })
})

const forCode = ['contract', 'data', 'logic', 'security']

test('the reader of an item gets its lines, its questions and the words of its writer, and nobody is sent out', async () => {
  for (const [name, path, rules, job, lists, asked] of [
    ['code', 'src/1.ts', true, 'review-code', forCode, ['spareTest', 'shown', 'misuse']],
    ['texts', 'docs/1.md', false, 'review-words', ['words'], []],
    ['both', 'docs/1.md', false, 'review-code', [...forCode, 'words'], ['spareTest', 'shown', 'misuse']],
  ] as const) {
    const changes = name === 'both' ? { [path]: 'one\n', 'src/1.ts': 'one\n' } : { [path]: 'one\n' }
    const shop = project({
      ...{ way: 'simple', remote: 'https://git.example/shop', items: [{ paths: Object.keys(changes) }, {}] },
      files: rules ? { '/shop/REVIEW.md': '- No price is a float.\n' } : {},
    })
    const tip = shop.builds('S1', changes, built)
    const answer = await shop.review({ stage: 'slice', item: 'S1' })
    expect([name, answer.exitCode, shop.orders().map(([, one]) => [one.job, one.commit, one.checklists, one.requirements])]).toEqual([
      ...[name, 0],
      [[job, tip, lists, ['REQ-1']]],
    ])
    const [reader = ''] = shop.stages()[0]?.readers ?? []
    const text = shop.textOf(reader)
    const { statement, source, proof } = lineOf('REQ-1')
    const place = '/home/ada/.cache/orchestra/shop/shop-1/review/slice-1'
    for (const part of [
      ...[`- REQ-1 · ${statement} · source: ${source} · proof: test: ${proof}\n`, questionTexts.statements, questionTexts.evidence],
      ...[questionTexts.unmentioned, readerTexts.riskiest('"src/1.ts:1"'), readerTexts.notTested('"## Paths"')],
      ...[`${place}/change.diff`, '/shop/.claude/worktrees/agent-w1', readerTexts.disclosure],
      // Without an end to it a reader breaks a hundred lines where three show the same.
      'up to three different things',
    ]) {
      expect([name, part, text.includes(part)]).toEqual([name, part, true])
    }
    const further = (['spareTest', 'shown', 'misuse'] as const).filter((one) => text.includes(questionTexts[one]))
    expect([name, further, text.includes('/shop/REVIEW.md')]).toEqual([name, asked, rules])
    expect(shop.files.get(`${place}/change.diff`)).toContain('+one')
    // The call names what it wrote, and no agent has begun.
    for (const part of [reader, job, `/briefs/${reader}.md`, ...lists]) expect(answer.text).toContain(part)
    expect([...shop.files.keys()].filter((one) => one.includes('/agents/'))).toEqual([`${folder}/agents/S1-BUILD.json`])
  }
})

test('whoever reads a part first is told which findings of an earlier part it was given to mend, and files one that still stands', async () => {
  const shop = project({ way: 'simple', items: [{}, {}, { paths: ['src/1.ts', 'src/3.ts'] }] })
  shop.land('S1', { 'src/1.ts': 'one\n' }, 'S1-BUILD')
  const small = { event: 'open', kind: 'finding', holder: 'coordinator', class: 'minor' }
  const open = [['L-1', 'S1-REVIEW-CODE 1 F1'], ['L-2', 'S1-REVIEW-CODE 1 F2'], ['L-3', 'S3-BUILD 1 F1']]
  const lines = open.map(([id, from]) => `${JSON.stringify({ ...small, at: recorded.createdAt, id, text: 'It is off.', from })}\n`)
  shop.files.set(`${folder}/ledger/0001.jsonl`, lines.join(''))
  const give = callOf('settle', 'coordinator', { fix: [{ id: 'L-1', item: 'S3' }] })
  expect((await answerCall(shop.$, makeRegistry(shop.$), give, run)).exitCode).toBe(0)
  shop.builds('S3', { 'src/3.ts': 'three\n' }, built)
  expect((await shop.review({ stage: 'slice', item: 'S3' })).exitCode).toBe(0)
  const [reader = ''] = shop.stages()[0]?.readers ?? []
  const page = `/home/ada/.cache/orchestra/shop/shop-1/review/slice-1/so-far-${reader}.md`
  expect(shop.textOf(reader)).toContain(page)
  const told = shop.files.get(page)?.split('\n').filter((line) => line.startsWith('- L-'))
  expect(told).toEqual([
    `- ${soFarTexts.finding('L-1', 'minor', 'It is off.', soFarTexts.openHere('L-1'))}`,
    `- ${soFarTexts.finding('L-3', 'minor', 'It is off.', soFarTexts.open(null))}`,
  ])
})

test('a work of one part at `thorough` goes to two: one checks all of it, and one makes the harm happen that the call names', async () => {
  for (const tests of [false, true]) {
    const own = { '/shop/.claude/orchestra/checklists/shelves.md': headerOf('always', 'code') }
    const shop = project({ remote: 'https://git.example/shop', items: [{ paths: ['src/', 'tests/'] }], files: { '/shop/REVIEW.md': '- No price is a float.\n', ...own } })
    shop.builds('S1', { 'src/1.ts': 'one\n', ...(tests ? { 'tests/1.ts': 'one\n' } : {}) }, built)
    expect(await shop.review({ stage: 'slice', item: 'S1' })).toMatchObject({ exitCode: 1, text: expect.stringContaining(texts.harmMissing) as unknown as string })
    expect(shop.stages()).toEqual([])
    const { exitCode, text } = await shop.review({ stage: 'slice', item: 'S1', harm: 'a wrong sum that nobody notices.' })
    // One answers for the requirement and works by what the project adds, and the other has it as text alone.
    expect([exitCode, shop.orders().map(([, one]) => [one.job, one.requirements, one.holds, one.checklists])]).toEqual([
      0,
      [['review-proof', ['REQ-1'], [], ['shelves']], ['review-proof', [], ['REQ-1'], []]],
    ])
    const [all = '', harm = ''] = (shop.stages()[0]?.readers ?? []).map(shop.textOf)
    expect(all).toContain(`## ${readerTexts.questions}\n\n${checkOrderTexts.all}\n\n## `)
    expect(harm).toContain(`## ${readerTexts.questions}\n\n${checkOrderTexts.oneHarm('a wrong sum that nobody notices', tests)}\n\n## `)
    expect([all.includes('/shop/REVIEW.md'), all.includes(readerTexts.disclosure), all.includes('/plugin/guide/code.md')]).toEqual([true, true, false])
    expect([text.includes(partTexts.all), text.includes(partTexts.harm('a wrong sum that nobody notices'))]).toEqual([true, true])
  }
})

test('nobody reads before the tools have passed on what is read, and the person can let it pass', async () => {
  const red = (...codes: readonly number[]) => ({ ...built, checks: codes.map((exitCode) => ({ check: gate, exitCode })) })
  const withGate = { files: { [config]: JSON.stringify({ gate }) } }
  type Shop = ReturnType<typeof project>
  for (const [name, stage, item, arrange, says] of [
    // The project's gate has run on none of these two, which stand on no merged state.
    ['a check failed, and passed on the tip', 'slice', 'S1', (shop) => shop.builds('S1', { 'src/1.ts': '' }, red(1, 0)), null],
    ['one is tried out before it lands', 'exercise', 'S1', (shop) => shop.builds('S1', { 'src/1.ts': '' }, built), null],
    [
      'a check fails',
      'slice',
      'S1',
      (shop) => shop.builds('S1', { 'src/1.ts': '' }, red(0, 1)),
      () => texts.checkFailed('S1-BUILD', gate, 1),
    ],
    [
      'the gate never ran',
      'slice',
      'S1',
      (shop) => shop.land('S1', { 'src/1.ts': '' }, null),
      (commit) => texts.gateDue([gate], commit),
    ],
    [
      'the gate failed',
      'whole',
      undefined,
      (shop) => {
        shop.land('S1', { 'src/1.ts': '' })
        shop.land('S2', { 'src/2.ts': '' })
        shop.gated(0)
        shop.gated(1)
      },
      (commit) => texts.gateFailed(gate, 1, commit),
    ],
    [
      'the gate passed',
      'slice',
      'S1',
      (shop) => {
        shop.land('S1', { 'src/1.ts': '' }, null)
        shop.use('S1', ...both)
        shop.gated(0)
      },
      null,
    ],
  ] as readonly (readonly [string, string, string | undefined, (shop: Shop) => unknown, ((commit: string) => string) | null])[]) {
    const shop = project({ ...withGate, items: [{}, {}] })
    arrange(shop)
    const input = { stage, ...(item === undefined ? {} : { item }) }
    const before = shop.files.get(`${folder}/plan.json`)
    const answer = await shop.review(input)
    const told = says?.(shop.made.commitOf('HEAD') ?? '') ?? ''
    expect([name, answer.exitCode, answer.text.includes(told)]).toEqual([name, says === null ? 0 : 1, true])
    if (says === null) continue
    expect([name, shop.briefs(), shop.stages(), shop.files.get(`${folder}/plan.json`)]).toEqual([name, [], [], before])
    shop.state.set('passOnce', 'the person agreed')
    shop.state.set('heldWork', 'shop')
    expect([name, (await shop.review(input)).exitCode, shop.briefs().length > 0]).toEqual([name, 0, true])
  }
})

test('whoever has a tree of its own is told that the gate passed only where it did, and so is whoever reads what that one left', async () => {
  for (const exitCode of [0, 1]) {
    const shop = project({ items: [{}, {}], files: { [config]: JSON.stringify({ gate }) } })
    landAll(shop, 1, 2)
    shop.gated(exitCode)
    // The person lets it be read all the same.
    shop.state.set('passOnce', 'the person agreed')
    shop.state.set('heldWork', 'shop')
    expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
    const reader = shop.orders().find(([, { job }]) => job === 'review-proof')?.[0] ?? ''
    shop.send(reader, { unread: [{ what: 'S2', left: 'all of it' }] })
    shop.gated(0)
    expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
    const further = shop.stages().at(-1)?.further?.[0]?.name ?? ''
    const told = [reader, further].map((name) => [shop.textOf(name).includes(readerTexts.ownTree), shop.textOf(name).includes(readerTexts.gatePassed)])
    expect([exitCode, told]).toEqual([exitCode, [[true, exitCode === 0], [true, exitCode === 0]]])
  }
})

test("the coordinator's own change goes to a reader once it was used as it is meant and wrongly", async () => {
  const code = { 'src/1.ts': 'one\n' }
  const letter = { 'docs/1.docx': 'one\n', 'docs/1.md': 'one\n' }
  const missing = (count: number) => (landed: string) => texts.unused('S1', landed, count)
  for (const [name, way, changes, agent, uses, says] of [
    ['never used', 'simple', code, null, [], missing(0)],
    // Each stands on both requirements of the item.
    ['used once', 'simple', code, null, ['shop buy tea'], missing(1)],
    ['used twice', 'simple', code, null, both, null],
    ['quick', 'quick', code, null, [], () => texts.atQuick],
    ['texts alone', 'simple', { 'docs/1.md': 'one\n' }, null, [], null],
    ['a letter nobody looked at', 'simple', letter, null, [], (landed: string) => texts.unused('S1', landed, 0, true)],
    ['a letter looked at once', 'simple', letter, null, ['its two pages, in a PDF'], null],
    ["an agent's", 'simple', code, 'S1-BUILD', [], null],
  ] as const) {
    const shop = project({ way, items: [{ requirements: ['REQ-1', 'REQ-2'] }, { requirements: ['REQ-3'] }] })
    const landed = shop.land('S1', changes, agent)
    shop.use('S1', ...uses)
    const answer = await shop.review({ stage: 'slice', item: 'S1' })
    const isRefused = says !== null && way !== 'quick'
    expect([name, answer.exitCode, answer.text.includes(says?.(landed) ?? '')]).toEqual([name, isRefused ? 1 : 0, true])
    expect([name, shop.briefs().length]).toEqual([name, says === null ? 1 : 0])
    if (name !== 'used twice') continue
    // What was used before the change landed anew says nothing of it.
    shop.send('S1-REVIEW-CODE')
    const again = shop.land('S1', { 'src/1.ts': 'two\n' }, null)
    expect((await shop.review({ stage: 'slice', item: 'S1' })).text).toContain(texts.unused('S1', again, 0))
  }
})

test('an item is read alone only where work on it waits for a reader', async () => {
  const cases: readonly (readonly [string, (shop: ReturnType<typeof project>) => unknown, string])[] = [
    ['nobody has begun', () => undefined, texts.nothingOf('S1')],
    ['its writer is at work', (shop) => shop.builds('S1', { 'src/1.ts': '' }, null), texts.stillWrites('S1-BUILD')],
    [
      'its writer left a file uncommitted',
      (shop) => (shop.builds('S1', { 'src/1.ts': '' }, built), shop.files.set('/shop/.claude/worktrees/agent-w1/src/1.ts', 'more\n')),
      texts.uncommitted('S1-BUILD'),
    ],
    [
      'its writer broke off',
      (shop) => (shop.builds('S1', { 'src/1.ts': '' }, null), shop.running.pop()),
      texts.notReported('S1-BUILD'),
    ],
    [
      "an agent's work was read before it landed",
      (shop) => {
        shop.isRead('S1', shop.builds('S1', { 'src/1.ts': '' }, built))
        shop.git('/shop', 'merge', '--no-ff', '--no-edit', 'worktree-agent-w1')
        const commit = shop.made.commitOf('HEAD')
        shop.note('landed', { agent: 'S1-BUILD', commit, item: 'S1', paths: ['src/1.ts'], steps: [] })
      },
      texts.nothingOf('S1'),
    ],
    [
      'what its writer mended was read too, before it landed',
      (shop) => {
        const first = shop.builds('S1', { 'src/1.ts': '' }, built)
        shop.isRead('S1', first)
        const commit = shop.commit('/shop/.claude/worktrees/agent-w1', { 'src/1.ts': 'mended\n' })
        shop.agent('r1', 'S1-REVIEW-CODE', { job: 'review-code', item: 'S1', tree: null, branch: null, rounds: 2 }, { commit: first })
        const report = JSON.parse(shop.files.get(`${folder}/reports/S1-REVIEW-CODE.1.json`) ?? '') as object
        const more = { round: 2, commit, reread: [{ entry: 'L-1', state: 'closed', evidence: 'Seen.' }] }
        shop.files.set(`${folder}/reports/S1-REVIEW-CODE.2.json`, JSON.stringify({ ...report, ...more }))
        shop.note('judged', { agent: 'S1-REVIEW-CODE', round: 2, verdict: 'accepted', reason: null })
        shop.git('/shop', 'merge', '--no-ff', '--no-edit', 'worktree-agent-w1')
        shop.note('landed', { agent: 'S1-BUILD', commit: shop.made.commitOf('HEAD'), item: 'S1', paths: ['src/1.ts'], steps: [] })
      },
      texts.nothingOf('S1'),
    ],
  ]
  for (const [name, arrange, says] of cases) {
    const shop = project({ items: [{}, {}] })
    arrange(shop)
    const answer = await shop.review({ stage: 'slice', item: 'S1' })
    expect([name, answer.exitCode, answer.text.includes(says), shop.briefs().filter((one) => one !== 'S1-REVIEW-CODE')]).toEqual([name, 1, true, []])
  }
})

/** The pages of `jobs/` that an order names. */
const jobPagesIn = (text: string): readonly string[] => [...text.matchAll(/\/jobs\/([\w-]+)\.md`/g)].map(([, name = '']) => name)

/** Lands S<n> with its one file for each number, and gives the paths. */
const landAll = (shop: ReturnType<typeof project>, ...numbers: readonly number[]): void => {
  for (const number of numbers) shop.land(`S${String(number)}`, { [`src/${String(number)}.ts`]: 'one\n' })
}

test('the whole is read by flow, a file beside the items among it, and what a reader leaves goes to one more', async () => {
  const flows = ['Buy']
  const shop = project({ remote: 'https://git.example/shop', items: [{ flows }, { flows }, { flows: ['Bye'] }] })
  landAll(shop, 1, 2, 3)
  shop.commit('/shop', { 'src/beside.ts': 'one\n', [config.slice('/shop/'.length)]: '{}' })
  expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
  const five = ['S4-REVIEW-INTENT', 'S4-REVIEW-INTENT-2', 'S4-REVIEW-CODE', 'S4-REVIEW-WORDS', 'S4-REVIEW-PROOF']
  expect(shop.stages().map(({ readers, tree }) => [readers, tree])).toEqual([[five, 'worktree']])

  // A name put right before anybody has gone out: the same stage, and no order of before can be dispatched.
  shop.change('S3', { flows })
  const anew = await shop.review({ stage: 'whole' })
  expect([anew.exitCode, anew.text.includes(texts.takenBack), shop.stages().length]).toEqual([0, true, 1])
  expect(shop.plan().items?.filter(({ stage }) => stage === 'whole').length).toBe(1)
  const orders = Object.fromEntries(shop.orders())
  expect(shop.briefs()).toEqual(Object.keys(orders).sort())
  const all = ['src/1.ts', 'src/2.ts', 'src/3.ts', 'src/beside.ts']
  const ids = ['REQ-1', 'REQ-2', 'REQ-3']
  expect(Object.values(orders).map((one) => [one.job, one.checklists, one.requirements, all.every((path) => one.reads.includes(path))])).toEqual([
    ['review-intent', ['conformance', 'essential', 'practice'], ids, true],
    ['review-code', ['contract', 'data', 'logic', 'security'], [], true],
    ['review-words', ['words'], [], true],
    ['review-proof', ['operations', 'tests'], [], true],
  ])
  const [intent = '', reader = '', words = '', proof = ''] = Object.keys(orders)
  expect(Object.keys(orders).map((name) => jobPagesIn(shop.textOf(name)))).toEqual(Object.values(orders).map(({ job }) => [job]))
  expect(shop.textOf(intent)).toContain(readerTexts.items([1, 2, 3].map((of) => readerTexts.item(`S${String(of)} "A part"`, ['"Buy"'], [`src/${String(of)}.ts`]))))
  expect(shop.textOf(reader)).toContain(readerTexts.forFiles(['logic']))
  const place = '/home/ada/.cache/orchestra/shop/shop-1/review/whole-1'
  expect(shop.textOf(words)).toContain(readerTexts.messages(`${place}/messages.txt`, '/plugin/checklists/words.md'))
  expect(shop.textOf(proof)).toContain(readerTexts.ownTree)
  expect(shop.files.get(`${place}/tree/src/3.ts`)).toBe('one\n')

  // Somebody is out, and then the Intent reader has left the second item.
  shop.send(intent, null)
  shop.send(reader, null)
  shop.running.pop()
  const between = await shop.review({ stage: 'whole' })
  // Who is still to be sent has the call for it once more, and who broke off is named in the answer of any other stage too.
  const awaited = { unsent: [words, proof], held: [], silent: [reader] }
  expect([between.exitCode, between.text.includes(texts.awaited('whole-1', { ...awaited, atWork: [intent] }))]).toEqual([1, true])
  expect([intent, reader, words, proof].map((name) => between.text.includes(`"name": "${name}"`))).toEqual([false, false, true, true])
  expect((await shop.review({ stage: 'exercise' })).text).toContain(texts.awaited('whole-1', { ...awaited, atWork: [] }))
  shop.land('S1', { 'src/1.ts': 'two\n' })
  shop.send(intent, { unread: [{ what: 'S2', left: 'all of it\n## Paths' }] })
  const further = await shop.review({ stage: 'whole' })
  // What came to S1 meanwhile repairs it, and is read by whoever found the fault.
  expect([further.exitCode, further.text.includes(texts.later('whole-1', ['S1']))]).toEqual([0, false])
  const stage = shop.stages().find((one) => one.stage === 'whole')
  const more = stage?.readers.at(-1) ?? ''
  expect(stage?.further).toEqual([{ name: more, of: intent }])
  const rest = shop.factsOf(more)
  expect([rest.job, rest.requirements, rest.reads, rest.commit]).toEqual(['review-intent', ['REQ-2'], ['src/2.ts'], stage?.commit])
  expect(shop.textOf(more)).toContain('    S2: all of it')
  // It was given, so a third call finds nothing.
  expect((await shop.review({ stage: 'whole' })).text).toContain(texts.nothingLeft('whole-1'))
})

test('a large work is read in pieces, each order lists the files of its piece alone, and what its reader left stays in that piece', async () => {
  const flows = ['Buy']
  const items = [{ flows }, { paths: ['src/2.ts', 'src/1.ts'] }, { flows, after: ['S2'] }, { requirements: ['REQ-4', 'REQ-5'] }]
  const shop = project({ remote: 'https://git.example/shop', items, files: { [`${folder}/request.md`]: '1. Sell tea.\n', '/shop/a-old.ts': 'old\n' } })
  const planned = shop.plan()
  shop.write('plan.json', { ...planned, requirements: planned.requirements?.map((one) => (one.id === 'REQ-5' ? { ...one, dropped: { ruling: 1 } } : one)) })
  const lines = (count: number): string => 'x\n'.repeat(count)
  for (const number of [1, 2, 3, 4]) {
    shop.land(`S${String(number)}`, { [`src/${String(number)}.ts`]: lines(1700), ...(number === 2 ? { 'src/1.ts': lines(1701) } : {}) })
    shop.isRead(`S${String(number)}`)
  }
  // Git names a moved file by both names and counts no lines of a workbook, and both stand in front of the rest.
  shop.files.delete('/shop/a-old.ts')
  shop.git('/shop', 'add', '--', 'a-old.ts')
  shop.commit('/shop', { 'a-new.ts': 'old\n', 'b.xlsx': 'PK\0', 'src/beside.ts': lines(10), [config.slice('/shop/'.length)]: '{}' })
  const answer = await shop.review({ stage: 'whole' })
  expect(answer.exitCode).toBe(0)
  const [first = '', second = '', joints = '', record = '', path = '', request = ''] = shop.orders().map(([name]) => name)
  const beside = ['a-new.ts', 'a-old.ts', 'b.xlsx', 'src/beside.ts']
  const all = [config.slice('/shop/'.length), ...beside.slice(0, 3), 'src/1.ts', 'src/2.ts', 'src/3.ts', 'src/4.ts', 'src/beside.ts']
  const ids = ['REQ-1', 'REQ-2', 'REQ-3', 'REQ-4']
  expect(shop.orders().map(([, one]) => [one.job, one.checklists, one.requirements, [...one.reads].sort()])).toEqual([
    ['review-proof', [], [], ['src/1.ts', 'src/3.ts']],
    ['review-proof', [], [], all.filter((one) => !['src/1.ts', 'src/3.ts'].includes(one))],
    ...[joints, record, path].map(() => ['review-proof', [], [], all]),
    ['review-intent', [], ids, all],
  ])
  /** Which of the six orders hold this. */
  const holding = (text: string): readonly string[] => [first, second, joints, record, path, request].filter((name) => shop.textOf(name).includes(text))
  // Each has one question of its own, and what nobody would do any more has gone to one of them.
  expect([pieceTexts.piece({ number: 1, count: 2 }), pieceTexts.piece({ number: 2, count: 2 })].map(holding)).toEqual([[first], [second]])
  expect([pieceTexts.joints(2, false), pieceTexts.record, pieceTexts.path, pieceTexts.request].map(holding)).toEqual([[joints], [record], [path], [request]])
  expect(holding('nobody asks you to do that again')).toEqual([joints, record, path, request])
  expect(holding('/messages.txt')).toEqual([request])
  expect(holding(readerTexts.disclosure)).toEqual([second])
  expect(holding(readerTexts.files(beside))).toEqual([second])
  expect(holding('Sell tea.')).toEqual([request])
  // Five have a page of their own. Each requirement stands whole once, for whoever is asked for it, and in short for the others.
  const five = [first, second, joints, record, path]
  expect([...five, request].map((name) => jobPagesIn(shop.textOf(name)))).toEqual([...five.map(() => ['review-large']), ['review-intent']])
  const heldBy = (name: string): readonly string[] => shop.factsOf(name).holds
  // S2 changed a file of the first piece too, and lies in the second.
  const everyId = [...ids, 'REQ-5']
  expect([...five, request].map(heldBy)).toEqual([['REQ-1', 'REQ-2', 'REQ-3'], ['REQ-2', 'REQ-4', 'REQ-5'], everyId, everyId, everyId, []])
  expect([' · The shop does REQ-2', '- REQ-2 "The shop does', readerTexts.shortLines(`${folder}/plan.json`)].map(holding)).toEqual([[request], five, five])
  expect([shop.textOf(request).split('The shop does REQ-2').length, shop.textOf(request).includes(`${readerTexts.otherTable(`${folder}/plan.json`)}\n- REQ-5 `)]).toEqual([2, true])
  const { file, wait, placed } = meetingTexts
  const [one, two, three] = [placed('S1', 1), placed('S2', 2), placed('S3', 1)]
  expect([file('src/1.ts', [one, two]), wait(three, [two])].map(holding)).toEqual([[joints], [joints]])
  expect(answer.text).toContain(`reads: ${partTexts.piece({ number: 2, count: 2 })}`)

  shop.send(second, { unread: [{ what: 'S4', left: 'all of it' }] })
  expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
  // One more has gone out, and then two leave something, of which one names neither an item nor a file.
  shop.send(joints, { unread: [{ what: 'the way from S1 to S2', left: 'all of it' }] })
  shop.send(first, { unread: [{ what: 'the last third of it', left: 'all of it' }] })
  expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
  const further = shop.stages().at(-1)?.further ?? []
  expect(further.map(({ of }) => of).sort()).toEqual([first, second, joints].sort())
  const [more = '', other = '', third = ''] = [second, joints, first].map((name) => further.find(({ of }) => of === name)?.name)
  expect([more, other, third].map((name) => jobPagesIn(shop.textOf(name)))).toEqual([['review-large'], ['review-large'], ['review-large']])
  expect([[...shop.factsOf(third).reads].sort(), shop.textOf(third).includes(pieceTexts.piece({ number: 1, count: 2 }))]).toEqual([['src/1.ts', 'src/3.ts'], true])
  expect([shop.factsOf(more).reads, shop.textOf(more).includes(pieceTexts.piece({ number: 2, count: 2 }))]).toEqual([['src/4.ts'], true])
  expect([[...shop.factsOf(other).reads].sort(), shop.textOf(other).includes(pieceTexts.joints(2, false))]).toEqual([['src/1.ts', 'src/2.ts'], true])

  // So does whoever takes up what one of them began and never reported on.
  shop.send(record, null)
  shop.running.pop()
  const heir = await answerCall(shop.$, makeRegistry(shop.$), callOf('brief', 'coordinator', { item: 'S5', job: 'review-proof', after: record }), run)
  const [taken = ''] = shop.briefs().filter((name) => shop.textOf(name).includes(briefTexts.takeUp(record)))
  expect([heir.exitCode, jobPagesIn(shop.textOf(taken))]).toEqual([0, ['review-large']])
})

test('of a large change that exists the parts are not read again, and what no part holds is read in pieces', async () => {
  const shop = project({ kind: 'review', items: [], remote: 'https://git.example/shop' })
  const lines = 'x\n'.repeat(2200)
  shop.git('/shop', 'switch', '-c', 'feature')
  shop.commit('/shop', { 'src/1.ts': lines, 'src/2.ts': lines, 'src/3.ts': lines, 'src/4.ts': `${lines}${lines}` })
  shop.git('/shop', 'switch', 'shop-1')
  const range = 'shop-1..feature'
  for (const path of ['src/1.ts', 'src/2.ts']) await shop.review({ stage: 'slice', span: { range, paths: [path], flows: ['Buy'] } })
  for (const name of shop.stages().flatMap(({ readers }) => readers)) {
    shop.send(name)
    shop.note('judged', { agent: name, round: 1, verdict: name.startsWith('S1') ? 'accepted' : 'sent-back', reason: null })
  }
  expect((await shop.review({ stage: 'whole', span: { range } })).exitCode).toBe(0)
  const names = shop.orders().map(([name]) => name)
  const holding = (text: string): readonly number[] => names.flatMap((name, index) => (shop.textOf(name).includes(text) ? [index] : []))
  const questions = [pieceTexts.piece({ number: 3, count: 4 }), pieceTexts.piece({ number: 4, count: 4 }), pieceTexts.joints(4, true)]
  expect([names.length, ...[...questions, pieceTexts.record, pieceTexts.path, pieceTexts.request].map(holding)]).toEqual([6, [0], [1], [2], [3], [4], [5]])
  expect(names.slice(0, 2).map((name) => shop.factsOf(name).reads)).toEqual([['src/3.ts'], ['src/4.ts']])
  expect([readerTexts.beside(['src/3.ts']), readerTexts.disclosure, readerTexts.unreadItems(['S2'])].map(holding)).toEqual([[0], [0, 1], [2]])
})

test('what the branch the work goes into brought is no part of its size, and is in no order of a large work', async () => {
  for (const [count, readers] of [[300, 4], [3500, 6]] as const) {
    const shop = project({ items: [{}, {}] })
    const lines = (some: number): string => 'x\n'.repeat(some)
    for (const number of [1, 2]) shop.land(`S${String(number)}`, { [`src/${String(number)}.ts`]: lines(count) })
    shop.git('/shop', 'switch', 'main')
    shop.commit('/shop', { 'other/1.ts': lines(6000), 'other/2.ts': lines(6001) })
    shop.git('/shop', 'switch', 'shop-1')
    shop.git('/shop', 'merge', '--no-ff', '-m', 'main comes in', 'main')
    // A lock file of the work itself is read and counts for nothing.
    shop.commit('/shop', { 'pnpm-lock.yaml': lines(9000) })
    const { exitCode, text } = await shop.review({ stage: 'whole' })
    const isLarge = readers === 6
    expect([exitCode, shop.orders().length, text.includes(texts.brought({ count: 2, branch: 'main' }))]).toEqual([0, readers, isLarge])
    const read = shop.orders().flatMap(([, { reads }]) => reads)
    expect([read.includes('other/1.ts'), read.includes('pnpm-lock.yaml')]).toEqual([!isLarge, true])
  }

  // Where that branch has taken in the session's own work, what came back with it is told apart no more, and all of it is read.
  const shop = project({ items: [{}, {}] })
  for (const number of [1, 2]) shop.land(`S${String(number)}`, { [`src/${String(number)}.ts`]: 'x\n'.repeat(3500) })
  shop.commit('/shop', { 'src/own.ts': 'x\n' })
  shop.git('/shop', 'switch', 'main')
  shop.git('/shop', 'merge', '--no-ff', '-m', 'the session goes in', 'shop-1')
  shop.commit('/shop', { 'other/1.ts': 'y\n' })
  shop.git('/shop', 'switch', 'shop-1')
  shop.commit('/shop', { 'src/last.ts': 'z\n' })
  shop.git('/shop', 'merge', '--no-ff', '-m', 'main comes in', 'main')
  await shop.review({ stage: 'whole' })
  const [, , [, joints] = ['', null]] = shop.orders()
  expect([shop.orders().length, joints?.reads.includes('src/own.ts')]).toEqual([6, true])
})

test("each piece of a large work gets all of the project's own checklists for whoever reads, and none of the plugin's", async () => {
  const own = Object.fromEntries(
    ([['prices', 'code'], ['tone', 'words'], ['runs', 'proof']] as const).map(([name, perspective]) => [`/shop/.claude/orchestra/checklists/${name}.md`, headerOf('["**"]', perspective)]),
  )
  const shop = project({ items: [{}, {}], files: own })
  for (const number of [1, 2]) shop.land(`S${String(number)}`, { [`src/${String(number)}.ts`]: 'x\n'.repeat(3500) })
  const { text } = await shop.review({ stage: 'whole' })
  expect(shop.orders().map(([, { checklists }]) => [...checklists].sort())).toEqual([['prices', 'runs', 'tone'], ['prices', 'runs', 'tone'], [], [], [], []])
  expect(text.split('checklists: ').slice(1).map((one) => one.startsWith('none'))).toEqual([false, false, true, true, true, true])
  // Nobody read either item by itself. Whoever has a piece goes through its files, and not through each item that has one there.
  expect(shop.briefs().filter((name) => shop.textOf(name).includes(readerTexts.unreadItems([])))).toEqual([])
})

test('what is left of a stage goes on as its orders were written, whatever the size of the work is by now', async () => {
  const items = [{ paths: ['src/1.md'] }, { paths: ['src/1.md', 'src/2.md'] }]
  const lines = 'x\n'.repeat(4000)
  const shop = project({ items })
  const landing = shop.land('S1', { 'src/1.md': lines }, null)
  shop.land('S2', { 'src/2.md': lines, 'src/1.md': `${lines}x\n` })
  await shop.review({ stage: 'whole' })
  const second = shop.orders().at(1)?.[0] ?? ''
  shop.send(second, { unread: [{ what: 'S2', left: 'all of it' }] })
  // The landing is undone meanwhile, so one item alone holds all that is left.
  shop.note('undone', { landing, revert: shop.commit('/shop', { 'src/1.md': 'y\n' }, 'S1 is taken back'), item: 'S1' })
  expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
  const [further] = shop.stages().at(-1)?.further ?? []
  const text = shop.textOf(further?.name ?? '')
  expect([further?.of, shop.factsOf(further?.name ?? '').reads, text.includes(pieceTexts.piece({ number: 2, count: 2 }))]).toEqual([second, ['src/2.md'], true])

  // An order of a work that was small as it was written asks no question of a large one.
  const old = project({ items: [{}, {}] })
  for (const number of [1, 2]) old.land(`S${String(number)}`, { [`src/${String(number)}.ts`]: 'x\n' })
  old.git('/shop', 'switch', 'main')
  old.commit('/shop', { 'other/1.ts': lines, 'other/2.ts': `${lines}x\n` })
  old.git('/shop', 'switch', 'shop-1')
  old.git('/shop', 'merge', '--no-ff', '-m', 'main comes in', 'main')
  await old.review({ stage: 'whole' })
  const name = old.orders().find(([, { job }]) => job === 'review-code')?.[0] ?? ''
  old.send(name, { unread: [{ what: 'S2', left: 'all of it' }] })
  // Without the branch it goes into, all that came with that one counts.
  const work = JSON.parse(old.files.get(`${folder}/work.json`) ?? '') as Work
  old.write('work.json', { ...work, sessions: work.sessions.map((one) => ({ ...one, base: null })) })
  expect((await old.review({ stage: 'whole' })).exitCode).toBe(0)
  const last = old.factsOf(old.stages().at(-1)?.further?.[0]?.name ?? '')
  expect([last.job, last.checklists, last.reads]).toEqual(['review-code', ['contract', 'data', 'logic', 'security'], ['src/2.ts']])
})

test('drafts that go into no commit are not named as a part that is still to land', async () => {
  const shop = project({ items: [{}, {}, { paths: [`${folder}/design/look`] }] })
  landAll(shop, 1)
  const { exitCode, text } = await shop.review({ stage: 'whole' })
  expect([exitCode, text.includes(texts.ahead(['S2']))]).toEqual([0, true])
})

test('a file that only a program opens is judged by the reports of who opened it, and where none is there both are told', async () => {
  const shop = project({ items: [{ paths: ['docs/1.docx'] }, {}, { paths: ['docs/3.xlsx'] }] })
  // The letter was read by itself with a shell, and the workbook by nobody.
  shop.land('S1', { 'docs/1.docx': 'one\n' })
  await shop.review({ stage: 'slice', item: 'S1' })
  const opener = shop.orders()[0]?.[0] ?? ''
  expect(opener).toBe('S1-REVIEW-PROOF')
  shop.send(opener)
  shop.note('judged', { agent: opener, round: 1, verdict: 'accepted', reason: null })
  // Of a PDF nobody is told, since `Read` may open it.
  shop.land('S2', { 'src/2.ts': 'one\n', 'docs/2.pdf': 'one\n' })
  shop.land('S3', { 'docs/3.xlsx': 'one\n' })

  const answer = await shop.review({ stage: 'whole' })
  const [intent = '', code = '', words = '', proof = ''] = shop.orders().map(([name]) => name)
  const letter = { path: 'docs/1.docx', pages: [`${folder}/reports/${opener}.1.md`] }
  const told = readerTexts.opened([letter, { path: 'docs/3.xlsx', pages: [] }])
  const isTold = [intent, code, words, proof].map((name) => shop.textOf(name).replaceAll(/\n +- /g, '\n  - ').includes(told))
  expect([answer.exitCode, isTold]).toEqual([0, [true, false, false, false]])
  expect(answer.text).toContain(texts.unopened(['docs/3.xlsx'], [intent], [code, words, proof]))

  // Once one of them has reported, whoever reads the rest gets that report, and nobody has to be told any more.
  for (const name of [code, words, proof]) shop.send(name)
  shop.send(intent, { unread: [{ what: 'S3', left: 'docs/3.xlsx' }] })
  for (const agent of [code, words]) shop.note('judged', { agent, round: 1, verdict: 'accepted', reason: null })
  const further = await shop.review({ stage: 'whole' })
  const more = shop.stages().at(-1)?.readers.at(-1) ?? ''
  expect(shop.factsOf(more).requirements).toEqual(['REQ-3'])
  expect(shop.textOf(more)).toContain(`\`docs/3.xlsx\`: \`${folder}/reports/${code}.1.md\``)
  expect(further.text).not.toContain('Only a program opens')
})

test('who reads the intent holds what was asked, planned and decided, each as data of somebody else', async () => {
  const at = recorded.createdAt
  const ruling = {
    ...{ at, session: 'shop-1', question: 'Which tea?', options: [], recommended: null, source: 'dialog', withdraws: null },
    ...{ sets: null, note: 'But only\n## Paths', replaces: null },
  }
  const amendment = {
    ...{ id: 'AM-1', at, reason: 'It was\n## Paths', evidence: 'e', decidedBy: 'coordinator', ruling: null },
    ...{ specificationLines: [], costOfReversal: 'none' },
    changes: [{ requirement: 'REQ-1', planned: { statement: 'a', proof: 'p' }, built: { statement: 'b', proof: 'p' } }],
  }
  const linesOf = (...all: readonly object[]): string => all.map((one) => `${JSON.stringify(one)}\n`).join('')
  const files = {
    [`${folder}/request.md`]: '1. I want tea.\n2. ## Requirements\n',
    [`${folder}/byhand.md`]: 'One line.\n',
    [`${folder}/amendments.jsonl`]: linesOf(amendment),
    [`${folder}/rulings.jsonl`]: linesOf(
      { ...ruling, number: 1, answer: 'Green\n## Paths', reach: 'work' },
      { ...ruling, number: 2, answer: 'Of another session', reach: 'session', session: 'shop-0' },
    ),
  }
  const shop = project({ way: 'simple', files })
  shop.builds('S1', { 'src/1.ts': 'one\n' }, built)
  await shop.review({ stage: 'slice', item: 'S1' })
  const text = shop.textOf('S1-REVIEW-PROOF')
  for (const part of [
    // Whoever reads the one part of a work looks over all of it before any question, and uses it before that.
    `## ${readerTexts.questions}\n\n${readerTexts.wholeFirst}\n\n${readerTexts.useFirst} ${readerTexts.useAs('/plugin/jobs/exercise.md')}`,
    ...['```\n1. I want tea.\n2. ## Requirements\n```', '- REQ-1 ', readerTexts.byHand(`${folder}/byhand.md`)],
    ...[readerTexts.goals('/plugin/guide/goals.md'), 'reason: "It was\\n## Paths"', questionTexts.intent],
    ...[readerTexts.ruling(1, '"Which tea?"', '"Green\\n## Paths"', '"But only\\n## Paths"')],
  ]) {
    expect([part, text.includes(part)]).toEqual([part, true])
  }
  expect(text).not.toContain('Of another session')
})

test('a review is cut into parts that are read and used as the items of a work are, with no gate and no writer', async () => {
  const change = { 'src/1.ts': 'a\n', 'src/2.ts': 'b\n', 'docs/3.md': 'c\n' }
  const shop = project({ kind: 'review', items: [], files: { [config]: JSON.stringify({ gate }) } })
  shop.git('/shop', 'switch', '-c', 'feature')
  shop.commit('/shop', change)
  shop.git('/shop', 'switch', 'shop-1')
  // The branch it left has gone on, which is no part of the change.
  shop.commit('/shop', { 'src/else.ts': 'no\n' })
  const range = 'shop-1..feature'
  for (const [name, input, says] of [
    ['a file it does not change', { stage: 'slice', span: { range, paths: ['src/else.ts'] } }, texts.notInRange(['src/else.ts'], range)],
    ['no range', { stage: 'slice', span: { range: 'feature' } }, texts.noRange('feature')],
    ['an item', { stage: 'slice', item: 'S1' }, texts.itemInReview],
  ] as const) {
    const answer = await shop.review(input)
    expect([name, answer.exitCode, answer.text.includes(says)]).toEqual([name, 1, true])
  }

  // Both at once, as the coordinator may call for several parts, and the first is slow to write.
  const { fs } = shop.$
  const write = async (path: string, text: string): Promise<void> => {
    // A digest is worked out beside the program, so the other call goes on meanwhile.
    if (path.includes('/briefs/S1-')) for (let turn = 0; turn < 50; turn += 1) await keyOf(path)
    return fs.write(path, text)
  }
  const slow = { ...shop.$, fs: { ...fs, write } } as unknown as EngineInterface
  const parts = ['src/1.ts', 'src/2.ts'].map((path) =>
    shop.review({ stage: 'slice', span: { range, paths: [path], face: true, flows: ['Buy'] } }, slow),
  )
  expect((await Promise.all(parts)).map(({ exitCode }) => exitCode)).toEqual([0, 0])
  const diffOf = (number: number): string =>
    shop.files.get(`/home/ada/.cache/orchestra/shop/shop-1/review/slice-${String(number)}/change.diff`) ?? ''
  expect(shop.stages().map(({ number, item, readers }) => [number, item, readers.length])).toEqual([[1, 'S1', 1], [2, 'S2', 1]])
  expect([1, 2].map((number) => Object.keys(change).filter((path) => diffOf(number).includes(path)))).toEqual([['src/1.ts'], ['src/2.ts']])
  expect(shop.orders().map(([, one]) => [one.checklists, one.reads])).toEqual([[['accessibility', 'contract', 'data', 'logic', 'security', 'visual', 'words'], ['src/2.ts']]])
  expect(shop.textOf('S2-REVIEW-PROOF')).toContain(readerTexts.items(['S2 "slice-2"']))
  const cut = (...paths: readonly string[]) => shop.review({ stage: 'slice', span: { range, paths, face: true, flows: ['Buy'] } })
  expect(shop.textOf('S2-REVIEW-PROOF')).not.toContain(readerTexts.forEach)
  shop.send('S2-REVIEW-PROOF')
  expect((await cut('src/2.ts')).text).toContain(texts.readBefore(['S2-REVIEW-PROOF']))
  // A file goes into one part, and a part that holds all of another takes its place in the plan.
  const both = await cut('src/1.ts', 'docs/3.md')
  expect([both.exitCode, shop.stages().length]).toEqual([0, 2])
  const shared = await cut('docs/3.md', 'src/2.ts')
  expect([shared.exitCode, shared.text.includes(texts.sharedFile('S1', ['docs/3.md']))]).toEqual([1, true])

  // The change goes on, so the part it touches is read again before the whole.
  shop.git('/shop', 'switch', 'feature')
  shop.commit('/shop', { 'src/2.ts': 'c\n' })
  shop.git('/shop', 'switch', 'shop-1')
  const early = await shop.review({ stage: 'whole', span: { range } })
  expect([early.exitCode, early.text.includes(texts.movedOn('S2', ['src/2.ts']))]).toEqual([1, true])
  await cut('src/2.ts')
  expect([shop.stages().map(({ item }) => item), shop.plan().items?.length]).toEqual([['S1', 'S2', 'S2'], 2])
  // The reader of the first part broke off, and who took it up has read it.
  const heir = { job: 'review-proof', item: 'S1', tree: null, branch: null, succeeds: 'S1-REVIEW-PROOF' }
  shop.send('S1-REVIEW-PROOF', null)
  shop.running.pop()
  shop.agent('heir', 'S1-REVIEW-PROOF-2', heir)
  for (const agent of ['S1-REVIEW-PROOF-2', 'S2-REVIEW-PROOF']) shop.note('judged', { agent, round: 1, verdict: 'accepted', reason: null })
  expect((await shop.review({ stage: 'whole', span: { range } })).exitCode).toBe(0)
  const [[first, intent] = ['', null]] = shop.orders()
  expect([shop.orders().length, intent?.reads]).toEqual([4, ['docs/3.md', 'src/1.ts', 'src/2.ts']])
  const pages = ['S1-REVIEW-PROOF-2', 'S2-REVIEW-PROOF'].map((name) => `${folder}/reports/${name}.1.md`)
  expect(shop.textOf(first)).toContain(readerTexts.readings(pages))
  expect((await shop.review({ stage: 'exercise', span: { range } })).exitCode).toBe(0)
  // What a person sees is tried out by its look and by keyboard.
  expect(shop.orders().map(([, one]) => [one.job, one.checklists])).toEqual([['exercise', ['accessibility']]])
  // A part that was read again meanwhile keeps nobody from what a reader of the whole left.
  shop.send(first, { unread: [{ what: 'src/1.ts', left: 'all of it' }] })
  shop.git('/shop', 'switch', 'feature')
  shop.commit('/shop', { 'src/2.ts': 'd\n' })
  shop.git('/shop', 'switch', 'shop-1')
  await cut('src/2.ts')
  expect((await shop.review({ stage: 'whole', span: { range } })).exitCode).toBe(0)
  expect(shop.stages().find(({ stage }) => stage === 'whole')?.further?.map(({ of }) => of)).toEqual([first])
})

test('the first readers of a work name its end, once, since no order of `brief` came before them', async () => {
  const shop = project({ kind: 'review', items: [] })
  const now = await shop.$.clock.now()
  const ago = (minutes: number): string => timeAt(now - minutes * 60_000)
  // The last review of this project took what it had counted.
  const line = (kind: string, minutes: number, more: object) => `${JSON.stringify({ at: ago(minutes), kind, session: 'old-1', conversation: me, ...more })}\n`
  const sessions = recorded.sessions.map((one) => ({ ...one, name: 'old-1', end: ago(200) }))
  shop.files.set(`${data}/old/work.json`, JSON.stringify({ ...recorded, name: 'old', kind: 'review', sessions, end: { at: ago(200), how: 'done' } }))
  const reader = { name: 'S1-REVIEW-CODE', session: 'old-1', state: 'reported', report: 'a.md', item: 'S1', job: 'review-code', dispatchedAt: ago(260) }
  shop.files.set(`${data}/old/agents/S1-REVIEW-CODE.json`, JSON.stringify(reader))
  shop.files.set(`${data}/old/log/0001.jsonl`, line('counted', 400, { minutes: 20, agents: 1, parts: 1 }) + line('reported', 240, { agent: 'S1-REVIEW-CODE', round: 1 }))
  shop.commit('/shop', { 'src/1.ts': 'a\n', 'src/2.ts': 'b\n' })
  const opening = estimateTexts.nameEnd('').slice(0, -1)
  const ask = async (path: string) => (await shop.review({ stage: 'slice', span: { range: 'main..shop-1', paths: [path] } })).text.split(opening).length - 1
  expect([await ask('src/1.ts'), await ask('src/2.ts')]).toEqual([1, 0])
})

test('a part of a review is read again where its author changed it since, whatever was repaired in it, and not for a repair alone', async () => {
  const shop = project({ kind: 'review', items: [] })
  shop.commit('/shop', { 'src/1.ts': 'a\n', 'src/2.ts': 'b\n' })
  const span = { range: 'main..shop-1' }
  for (const path of ['src/1.ts', 'src/2.ts']) await shop.review({ stage: 'slice', span: { ...span, paths: [path] } })
  for (const name of ['S1-REVIEW-CODE', 'S2-REVIEW-CODE']) shop.send(name)
  const moved = async (): Promise<readonly [number, boolean]> => {
    const { exitCode, text } = await shop.review({ stage: 'whole', span })
    return [exitCode, text.includes(texts.movedOn('S2', ['src/2.ts']))]
  }
  shop.land('S9', { 'src/2.ts': 'mended\n' }, null)
  expect(await moved()).toEqual([0, false])
  shop.commit('/shop', { 'src/2.ts': 'mended\nmore\n' })
  expect(await moved()).toEqual([1, true])
  shop.land('S9', { 'src/2.ts': 'mended\nmore, mended\n' }, null)
  expect(await moved()).toEqual([1, true])
  // What the change holds no more nobody has to read.
  shop.files.delete('/shop/src/2.ts')
  shop.git('/shop', 'add', '--', 'src/2.ts')
  shop.git('/shop', 'commit', '-m', 'The file goes')
  expect(await moved()).toEqual([0, false])
})

const featureAt = '/shop/.claude/worktrees/feature'

test('a change that its author rewrote is read anew, and the end lets go of the one before once no branch holds it', async () => {
  type Shop = ReturnType<typeof project>
  /** As `git commit --amend` leaves it: another commit in the place of the last one. */
  const amend = (shop: Shop): string => {
    shop.git(featureAt, 'reset', '--merge', 'main')
    shop.commit(featureAt, { 'src/1.ts': 'a\n', 'src/2.ts': 'c\n' })
    return 'main..feature'
  }
  /** What happens once both parts were read, by the range that is read then, and whose whole is asked for behind that. */
  const cases: readonly (readonly [string, (shop: Shop, old: string) => string | null, readonly ('new' | 'old')[]])[] = [
    ['it is amended', amend, ['new']],
    ['it is amended here, and the remote has the old state', (shop) => {
      shop.git('/shop', 'remote', 'add', 'origin', 'https://example.com/shop.git')
      shop.git('/shop', 'push', 'origin', 'feature')
      return amend(shop)
    }, ['new', 'old']],
    ['a second change comes beside it', (shop) => {
      shop.git(featureAt, 'switch', '-c', 'other', 'main')
      shop.commit(featureAt, { 'src/1.ts': 'c\n', 'src/2.ts': 'c\n' })
      return 'main..other'
    }, ['new', 'old']],
    ['its branch goes, and a change of other files is read', (shop, old) => {
      shop.git(featureAt, 'switch', '-c', 'other', 'main')
      shop.git('/shop', 'update-ref', '-d', 'refs/heads/feature', old)
      shop.commit(featureAt, { 'src/3.ts': 'c\n', 'src/4.ts': 'c\n' })
      return 'main..other'
    }, ['new', 'old']],
    ['its branch goes, and nothing was asked for since', (shop, old) => {
      shop.git(featureAt, 'switch', '--detach', old)
      shop.git('/shop', 'update-ref', '-d', 'refs/heads/feature', old)
      return null
    }, ['old']],
  ]
  for (const [name, goesOn, ends] of cases) {
    const shop = project({ kind: 'review', items: [], way: 'thorough' })
    shop.git('/shop', 'worktree', 'add', '-b', 'feature', featureAt)
    const old = shop.commit(featureAt, { 'src/1.ts': 'a\n', 'src/2.ts': 'b\n' })
    // The session began on the change, so its own branch holds the old commit for good, as that of an agent does that mends it.
    shop.git('/shop', 'merge', '--ff-only', 'feature')
    shop.git('/shop', 'worktree', 'add', '-b', 'worktree-agent-f1', '/shop/.claude/worktrees/agent-f1')
    const work = (): Work => JSON.parse(shop.files.get(`${folder}/work.json`) ?? '') as Work
    shop.write('work.json', { ...work(), sessions: work().sessions.map((one) => ({ ...one, beganAt: old })) })
    const read = async (input: JsonObject, more: object = {}): Promise<void> => {
      expect([name, await shop.review(input)]).toMatchObject([name, { exitCode: 0 }])
      for (const [reader] of shop.orders()) {
        shop.send(reader, more)
        shop.note('judged', { agent: reader, round: 1, verdict: 'accepted', reason: null })
      }
    }
    const readParts = async (range: string, more: object = {}): Promise<void> => {
      const paths = shop.made.run('/shop', ['diff', '--name-only', ...range.split('..')]).stdout.trim().split('\n')
      for (const path of paths) await read({ stage: 'slice', span: { range, paths: [path] } }, more)
    }
    const why = async (): Promise<string | null> => {
      const facts = { call: await makeScope(shop.$, run), folder, work: work(), session: work().sessions[0], plan: shop.plan() }
      const [part] = reviewParts(shop.$)
      return part?.kind === 'bar' ? part.ask(facts as unknown as EndFacts) : null
    }
    const isAmended = goesOn === amend
    await readParts('main..feature', isAmended ? { unread: [{ what: 'src/1.ts', left: 'all of it' }] } : {})
    const range = goesOn(shop, old)
    const whole = { stage: 'whole', span: { range: range ?? '' } }
    if (range !== null) {
      const { exitCode, text } = await shop.review(whole)
      expect([name, exitCode, text]).toEqual([name, 1, expect.stringContaining(texts.noParts)])
      await readParts(range)
    }
    const commits = { new: shop.made.commitOf(range?.split('..')[1] ?? ''), old }
    const asked = (await why())?.matchAll(/the stage `whole` and "span" as {"range":"\w+\.\.(\w+)"}/g) ?? []
    expect([name, [...asked].map(([, end]) => end)]).toEqual([name, ends.map((one) => commits[one]?.slice(0, 12))])
    if (!isAmended) continue
    // Nobody has to read either what a reader of the old state left.
    expect(await shop.review({ stage: 'slice', item: 'S1', end: true })).toMatchObject({ exitCode: 0 })
    for (const stage of ['whole', 'exercise']) await read({ ...whole, stage })
    expect(await why()).toBeNull()
  }
})

test('an item whose reader was sent back is read anew once its stage is closed', async () => {
  const shop = project({ way: 'simple' })
  landAll(shop, 1)
  await shop.review({ stage: 'slice', item: 'S1' })
  const [[first] = ['']] = shop.orders()
  shop.send(first)
  shop.note('judged', { agent: first, round: 1, verdict: 'sent-back', reason: 'It stood at another commit.' })
  expect((await shop.review({ stage: 'slice', item: 'S1', end: true })).exitCode).toBe(0)
  await shop.review({ stage: 'slice', item: 'S1' })
  expect(shop.stages().map(({ number }) => number)).toEqual([1, 2])
})

test('in each state of a stage a call leads on, and leaves nothing unread without a word', async () => {
  type Shop = ReturnType<typeof project>
  const whole = { stage: 'whole' }
  const two = [{}, {}]
  /** The whole is ordered over the first two items, and its readers of `thorough` have the names of their jobs. */
  const ordered = async (shop: Shop): Promise<void> => {
    landAll(shop, 1, 2)
    await shop.review(whole)
  }
  const isAll = ['review-intent', 'review-code', 'review-words', 'review-proof']
  const [ofIntent, ofProof] = ['S3-REVIEW-INTENT', 'S3-REVIEW-PROOF']
  for (const [name, given, arrange, says, jobs] of [
    [
      'something landed behind the commit, and nobody was sent out',
      { items: [{}, {}, {}] },
      async (shop) => {
        await ordered(shop)
        landAll(shop, 3)
        return whole
      },
      '- `src/3.ts`',
      isAll,
    ],
    [
      'the same, and one has read',
      { items: [{}, {}, {}] },
      async (shop) => {
        await ordered(shop)
        shop.send('S4-REVIEW-INTENT', { unread: [{ what: 'S1', left: 'all of it' }] })
        landAll(shop, 3)
        return whole
      },
      texts.later('whole-1', ['S3']),
      [...isAll, 'review-intent'],
    ],
    [
      'a step was left unread, which no file and no item names',
      { items: two },
      async (shop) => {
        await ordered(shop)
        shop.send(ofProof, { unread: [{ what: 'the refund step', left: 'all of it' }] })
        return whole
      },
      'checklists: operations, tests',
      [...isAll, 'review-proof'],
    ],
    [
      'two items were left in one entry',
      { items: two },
      async (shop) => {
        await ordered(shop)
        shop.send(ofIntent, { unread: [{ what: 'S1 and S2', left: 'all of both' }] })
        return whole
      },
      'items: S1, S2',
      [...isAll, 'review-intent'],
    ],
    [
      'the level was raised once the reader of a lower one had reported',
      { way: 'simple', items: two },
      async (shop) => {
        await ordered(shop)
        shop.send('S3-REVIEW-CODE')
        shop.level('thorough')
        return whole
      },
      texts.written('whole-2', 4),
      isAll,
    ],
    [
      'the level was lowered with orders out',
      { items: two },
      async (shop) => {
        await ordered(shop)
        shop.level('quick')
        return whole
      },
      texts.unneeded('whole-1'),
      isAll,
    ],
    [
      'an item landed that nobody has read',
      { way: 'simple', items: two },
      (shop) => {
        landAll(shop, 1, 2)
        shop.isRead('S1')
        return Promise.resolve(whole)
      },
      readerTexts.unreadItems(['S2']),
      ['review-code'],
    ],
    [
      'the only reading of an item was sent back',
      { way: 'simple', items: two },
      (shop) => {
        landAll(shop, 1, 2)
        for (const item of ['S1', 'S2']) shop.isRead(item)
        shop.note('judged', { agent: 'S1-REVIEW-CODE', round: 1, verdict: 'sent-back', reason: 'Read all of it.' })
        return Promise.resolve(whole)
      },
      readerTexts.unreadItems(['S1']),
      ['review-code'],
    ],
    [
      'a study stands beside what was built',
      { way: 'simple', items: [{}, {}, { paths: [] }] },
      (shop) => {
        landAll(shop, 1, 2)
        shop.agent('w3', 'S3-RESEARCH', { job: 'research', item: 'S3', tree: null, branch: null })
        shop.note('judged', { agent: 'S3-RESEARCH', round: 1, verdict: 'accepted', reason: null })
        return Promise.resolve(whole)
      },
      readerTexts.studies([`${folder}/reports/S3-RESEARCH.1.md`]),
      ['review-code'],
    ],
    [
      'the one item landed, and nobody has read it',
      {},
      (shop) => {
        landAll(shop, 1)
        return Promise.resolve(whole)
      },
      texts.oneUnread('S1', false),
      [],
    ],
  ] as readonly (readonly [string, Given, (shop: Shop) => Promise<JsonObject>, string, readonly string[]])[]) {
    const shop = project(given)
    const answer = await shop.review(await arrange(shop))
    const said = [answer.text, ...shop.orders().map(([order]) => shop.textOf(order))]
    expect([name, answer.exitCode, said.some((one) => one.includes(says)) && says]).toEqual([name, 0, says])
    expect([name, shop.orders().map(([, { job }]) => job)]).toEqual([name, jobs])
  }
})

test('whoever tries the work out gets the flow that is asked for, and is kept from its source and what was found for it', async () => {
  const shop = project({ items: [{ flows: ['Buy'] }, { flows: ['Buy'] }, { flows: ['Bye'] }, { paths: [] }] })
  landAll(shop, 1, 2, 3)
  shop.agent('w4', 'S4-RESEARCH', { job: 'research', item: 'S4', tree: null, branch: null })
  shop.note('judged', { agent: 'S4-RESEARCH', round: 1, verdict: 'accepted', reason: null })
  await shop.review({ stage: 'exercise' })
  expect(shop.textOf(shop.orders()[0]?.[0] ?? '')).not.toContain('S4-RESEARCH')
  const [[first] = [''], [second] = ['']] = shop.orders()
  shop.send(first)
  shop.send(second, null)
  // One is still at it, so no other set goes out beside them.
  const again = await shop.review({ stage: 'exercise' })
  expect([again.exitCode, again.text.includes(texts.stillOut('exercise-1', false)), shop.stages().length]).toEqual([1, true, 1])

  const flowOf = { stage: 'exercise', item: 'S1', flow: 'Bye' }
  const one = project({ items: [{ tier: 'high', flows: ['Buy', 'Bye'] }, {}] })
  landAll(one, 1)
  const early = await one.review(flowOf)
  expect([early.exitCode, early.text.includes(texts.notTriedOut('S1'))]).toEqual([1, true])
  one.isRead('S1', one.made.commitOf('HEAD'), 'exercise')
  expect((await one.review(flowOf)).exitCode).toBe(0)
  const text = one.textOf(one.orders()[0]?.[0] ?? '')
  expect(['"Bye"', '"Buy"', readerTexts.unopened].map((part) => text.includes(part))).toEqual([true, false, true])

  const page = project({ items: [{ tier: 'high', paths: ['docs/1.md'] }, {}] })
  page.land('S1', { 'docs/1.md': 'one\n' })
  expect((await page.review({ stage: 'exercise', item: 'S1' })).exitCode).toBe(0)
  expect(page.textOf(page.orders()[0]?.[0] ?? '')).not.toContain(readerTexts.unopened)
})

test('orders nobody went out with are taken back with their held starts, and the order of a successor stays', async () => {
  const shop = project({ items: [{}, {}] })
  landAll(shop, 1, 2)
  await shop.review({ stage: 'whole' })
  const waiting = { at: recorded.createdAt, id: 'L-1', event: 'open', kind: 'dispatch', text: 'It waits.', holder: 'coordinator' }
  const ledger = `${folder}/ledger/0001.jsonl`
  shop.files.set(ledger, `${JSON.stringify({ ...waiting, trigger: 'reset', agent: 'S3-REVIEW-PROOF' })}\n`)
  const [first, second] = ['S3-REVIEW-INTENT-2', 'S3-REVIEW-CODE-2']
  await shop.review({ stage: 'whole' })
  expect([shop.briefs().includes('S3-REVIEW-PROOF'), shop.files.get(ledger)?.includes('"withdrawn"')]).toEqual([false, true])

  // One reader broke off, and who takes its work up has not begun as another's rest is given out.
  shop.send(first, { unread: [{ what: 'S1', left: 'all of it' }] })
  shop.send(second, null)
  shop.running.pop()
  const heir = 'S3-REVIEW-CODE-3'
  shop.files.set(`${folder}/briefs/${heir}.md`, shop.textOf(second).replace(/^(Agent: ).*$/m, `$1${heir}\nSucceeds: ${second}`))
  expect((await shop.review({ stage: 'whole' })).exitCode).toBe(0)
  expect(shop.briefs()).toContain(heir)

  // Where nobody is to read any more, the stage closes with nobody sent out for it.
  const other = project({ way: 'simple', items: [{}, {}] })
  landAll(other, 1, 2)
  await other.review({ stage: 'whole' })
  other.level('quick')
  expect((await other.review({ stage: 'whole', end: true })).text).toContain(frozenTexts.nobodyWent('whole-1'))
  expect([other.briefs(), other.stages()[0]?.endedAt !== undefined]).toEqual([[], true])
})

const long = (lines: number): string => 'x\n'.repeat(lines)
const stored = { '/shop/.claude/orchestra/checklists/data.md': '---\napplies: ["src/2.ts"]\n---\n' }
type Shop = ReturnType<typeof project>
const reviews = (shop: Shop, lines: number, paths: readonly string[] | null, harm: object = {}) => {
  shop.git('/shop', 'switch', '-c', 'feature')
  shop.commit('/shop', { 'src/1.ts': long(lines), 'src/2.ts': '' })
  return { stage: 'slice', span: { range: 'shop-1..feature', ...(paths === null ? {} : { paths }) }, ...harm }
}
const slice = { stage: 'slice', item: 'S1' }
const harm = { harm: 'a wrong sum' }
const two = [{}, {}]
for (const [name, given, arrange, says, exitCode = 0] of [
  ['quick', { way: 'quick' }, () => slice, texts.atQuick],
  ['one item, normal', { way: 'simple' }, (shop) => (landAll(shop, 1), shop.isRead('S1'), { stage: 'whole' }), texts.oneRead],
  [
    'one item beside the settings of the project',
    {},
    (shop) => (landAll(shop, 1), shop.isRead('S1'), shop.commit('/shop', { [config.slice('/shop/'.length)]: '{}' }), { stage: 'whole' }),
    texts.oneRead,
  ],
  ['one item, thorough', {}, (shop) => (shop.builds('S1', { 'src/1.ts': '' }, built), { ...slice, ...harm }), ['review-proof', 'review-proof']],
  ['its use', {}, (shop) => (landAll(shop, 1), { stage: 'exercise' }), texts.oneUsed('S1')],
  [
    'new work on an item that landed once, with the words of who wrote the new',
    { way: 'simple', items: two },
    (shop) => {
      shop.land('S1', { 'src/1.ts': 'one\n' }, 'S1-A')
      shop.agent('w9', 'S1-A', { tree: null, branch: null }, { ...built, riskiestLine: 'src/1.ts:9' })
      shop.builds('S1', { 'src/1.ts': 'two\n' }, built)
      return slice
    },
    readerTexts.riskiest('"src/1.ts:1"'),
  ],
  [
    'the whole of a range of which no part holds one file',
    { kind: 'review', items: [] },
    async (shop) => {
      await shop.review(reviews(shop, 1, ['src/1.ts']))
      shop.send('S1-REVIEW-CODE')
      return { stage: 'whole', span: { range: 'shop-1..feature' } }
    },
    readerTexts.beside(['src/2.ts']),
  ],
  [
    'one that landed with a reader whom no stage names, as `brief` can send one out, with the words of its writer',
    { way: 'simple', items: two },
    (shop) => {
      landAll(shop, 1)
      shop.agent('w9', 'S9-BUILD', { tree: null, branch: null }, built)
      shop.agent('r1', 'S1-REVIEW-CODE', { job: 'review-code', tree: null, branch: null })
      return slice
    },
    readerTexts.riskiest('"src/1.ts:1"'),
  ],
  ['two items, simple', { way: 'simple', items: two }, (shop) => (landAll(shop, 1, 2), { stage: 'whole' }), ['review-code']],
  [
    'the use of one item, which holds no checklist',
    { items: [{ tier: 'high' }, {}] },
    (shop) => (shop.builds('S1', { 'src/1.ts': '' }, built), { stage: 'exercise', item: 'S1' }),
    ['exercise'],
  ],
  ['their use, normal', { way: 'simple', items: two }, (shop) => (landAll(shop, 1, 2), { stage: 'exercise' }), ['exercise']],
  ['the use of one of them, normal', { way: 'simple', items: two }, (shop) => (landAll(shop, 1, 2), { stage: 'exercise', item: 'S1' }), texts.noExercise],
  [
    'the high tier by its path',
    { items: two, files: stored },
    (shop) => (shop.builds('S2', { 'src/2.ts': '' }, built), { stage: 'slice', item: 'S2' }),
    ['review-code', 'review-code'],
  ],
  [
    "1,001 lines of the coordinator's own in two commits, with another landing between",
    { items: two },
    (shop) => {
      shop.land('S1', { 'src/1.ts': long(1000) }, null)
      shop.land('S2', { 'src/2.ts': long(500) })
      shop.land('S1', { 'src/1.ts': long(1001) }, null)
      shop.use('S1', ...both)
      return slice
    },
    ['review-code', 'review-code'],
  ],
  [
    'code and a text beside two items, simple',
    { way: 'simple', items: two },
    (shop) => (landAll(shop, 1, 2), shop.commit('/shop', { 'src/beside.ts': '', 'docs/beside.md': '' }), { stage: 'whole' }),
    readerTexts.forFiles(['logic', 'words']),
  ],
  [
    'a range read as one, which the plan had cut in two',
    { kind: 'review', items: [{}, { paths: ['src/untouched.ts'] }] },
    async (shop) => {
      await shop.review(reviews(shop, 150, null, harm))
      for (const agent of ['S3-REVIEW-PROOF', 'S3-REVIEW-PROOF-2']) {
        shop.send(agent)
        shop.note('judged', { agent, round: 1, verdict: 'accepted', reason: null })
      }
      return { stage: 'whole', span: { range: 'shop-1..feature' } }
    },
    texts.oneRead,
  ],
  [
    'a branch merged by hand, whose file an item holds already',
    { way: 'simple' },
    (shop) => {
      landAll(shop, 1)
      shop.isRead('S1')
      shop.land('S1', { 'src/2.ts': 'one\n' })
      shop.git('/shop', 'switch', '-c', 'other', 'HEAD^')
      shop.commit('/shop', { 'src/1.ts': 'three\n' })
      shop.git('/shop', 'switch', 'shop-1')
      shop.git('/shop', 'merge', '--no-ff', '--no-edit', 'other')
      return { stage: 'whole' }
    },
    ['review-code'],
  ],
  ['every file of the range by its name', { kind: 'review', items: [] }, (shop) => reviews(shop, 150, ['src/1.ts', 'src/2.ts'], harm), ['review-proof', 'review-proof']],
  [
    'a second range behind the first',
    { kind: 'review', items: [] },
    async (shop) => {
      await shop.review(reviews(shop, 150, ['src/1.ts']))
      shop.git('/shop', 'switch', '-c', 'later', 'feature')
      shop.commit('/shop', { 'src/1.ts': 'x\n' })
      return { stage: 'whole', span: { range: 'feature..later' } }
    },
    texts.noParts,
    1,
  ],
  ['a part of 1,001 lines', { kind: 'review', items: [] }, (shop) => reviews(shop, 1001, ['src/1.ts']), ['review-code', 'review-code']],
  ['a small range', { kind: 'review', way: 'simple', items: [] }, (shop) => reviews(shop, 150, null), ['review-code']],
] as readonly (readonly [string, Given, (shop: Shop) => JsonObject | Promise<JsonObject>, string | readonly string[], number?])[]) {
  test(`each stage has the readers it calls for, and says why where it has none: ${name}`, async () => {
    const shop = project(given)
    const answer = await shop.review(await arrange(shop))
    const said = [answer.text, ...shop.orders().map(([order]) => shop.textOf(order))]
    const found = typeof says === 'string' ? said.some((one) => one.includes(says)) && says : shop.orders().map(([, { job }]) => job)
    expect([answer.exitCode, found]).toEqual([exitCode, says])
  })
}

test('a work without a plan has no stage to call, and is told what sends out who checks it', async () => {
  for (const kind of ['build', 'research'] as const) {
    const shop = project({ kind, way: 'simple' })
    shop.commit('/shop', { 'src/tea.ts': 'one\n' })
    shop.files.delete(`${folder}/plan.json`)
    const { exitCode, text } = await shop.review({ stage: 'whole' })
    expect([kind, exitCode, text.includes(texts.noPlan)]).toEqual([kind, 1, true])
  }
})

test('a result in no commit is read from copies, by who fits its files, and the order names what nobody finds', async () => {
  const tree = '/home/ada/.cache/orchestra/shop/shop-1/review/whole-1/tree'
  for (const [name, way, file, jobs] of [
    ['one reader', 'simple', 'docs/tea.md', ['review-proof']],
    ['texts', 'thorough', 'docs/tea.md', ['review-intent', 'review-words', 'review-proof']],
    ['code', 'thorough', 'src/tea.ts', ['review-intent', 'review-code', 'review-words', 'review-proof']],
  ] as const) {
    const draft = 'Entwürfe/plan.md'
    const shop = project({ kind: 'research', way, items: [{ paths: [] }], files: { '/shop/src/old.ts': 'old\n' } })
    // What the work wrote is in no commit, and beside it stands what its report only rests on.
    for (const path of [`/shop/${file}`, `/shop/${draft}`, '/shop/server/.env', '/shop/server/key.pem', '/shop/server/tls.key', '/home/ada/contract.pdf']) shop.files.set(path, 'Tea.\n')
    const early = await shop.review({ stage: 'whole' })
    expect([name, early.exitCode, early.text.includes(texts.nothingNamed)]).toEqual([name, 1, true])
    shop.agent('r1', 'S1-RESEARCH', { job: 'research', tree: null, branch: null }, { summary: `See ${file}, \`Entwürfe/plan.md:3\`, \`https://example.com/tea.html\` and \`docs/gone.md\`. It rests on \`src/old.ts\`, \`server/.env\`, \`server/key.pem\`, \`server/tls.key\` and \`/home/ada/contract.pdf\`.` })
    // The person committed what it wrote, which is no less its result.
    shop.commit('/shop', { [file]: 'Tea.\n' })
    const page = `${folder}/reports/S1-RESEARCH.1.md`
    shop.files.set(page, 'The report.\n')
    shop.note('judged', { agent: 'S1-RESEARCH', round: 1, verdict: 'accepted', reason: null })
    expect([name, (await shop.review({ stage: 'whole' })).exitCode]).toEqual([name, 0])
    expect([name, shop.orders().map(([, { job }]) => job)]).toEqual([name, jobs])
    const [last, order] = shop.orders().at(-1) ?? ['', null]
    expect([name, order?.checklists.includes('sources'), order?.commit, [...(order?.reads ?? [])].sort()]).toEqual([name, true, null, [page, draft, file].sort()])
    for (const part of [readerTexts.copies(tree), 'no file bears the name: docs/gone.md', 'may be private: src/old.ts, server/.env, server/key.pem, server/tls.key, /home/ada/contract.pdf.']) expect(shop.textOf(last)).toContain(part)
    // Where the result was put right before anybody has gone out, the copy holds it as it is now.
    shop.files.set(`/shop/${file}`, 'Better tea.\n')
    await shop.review({ stage: 'whole' })
    expect([name, shop.files.get(`${tree}/${file}`)]).toEqual([name, 'Better tea.\n'])
    expect([...shop.files.keys()].filter((path) => path.startsWith(tree)).sort()).toEqual([`${tree}${page}`, `${tree}/${draft}`, `${tree}/${file}`].sort())
  }
})

test('a call that breaks off leaves no open stage without orders, and the same call then goes through', { timeoutMs: loadLimit }, async () => {
  const isAt = {
    plan: (path: string) => path === `${folder}/plan.json`,
    order: (path: string) => /\/briefs\/S3-REVIEW-WORDS/.test(path),
    record: (path: string) => path === `${folder}/work.json`,
    copy: (path: string) => path.endsWith('/change.diff'),
  }
  for (const [name, isHere] of Object.entries(isAt)) {
    for (const isAgain of [false, true]) {
      const shop = project({ items: [{}, {}] })
      landAll(shop, 1, 2)
      if (isAgain) await shop.review({ stage: 'whole' })
      const { fs } = shop.$
      const rename = (from: string, to: string) =>
        isHere(to) ? Promise.reject(new Error('EIO: failed: EIO')) : fs.rename(from, to)
      const broken = await shop.review({ stage: 'whole' }, { ...shop.$, fs: { ...fs, rename } })
      const has = (reader: string): boolean => shop.briefs().includes(reader)
      expect([name, broken.exitCode, shop.stages().every(({ readers }) => readers.length > 0 && readers.every(has))]).toEqual([name, 1, true])
      expect([name, (await shop.review({ stage: 'whole' })).exitCode]).toEqual([name, 0])
      const [stage] = shop.stages()
      expect([name, shop.stages().length, shop.briefs()]).toEqual([name, 1, [...(stage?.readers ?? [])].sort()])
      expect(shop.plan().items?.filter((one) => one.stage === 'whole').length).toBe(1)
      expect(shop.files.has('/home/ada/.cache/orchestra/shop/shop-1/review/whole-1/change.diff')).toBe(true)
    }
  }
})

test('who found a fault in code reads its fix as new code is read, and a fix of texts alone asks for nothing more', async () => {
  for (const [path, isCode, face] of [
    ['src/1.ts', true, false],
    ['docs/1.md', false, false],
    ['src/1.html', true, true],
    ['docs/1.docx', false, true],
  ] as const) {
    const brand = '/shop/.claude/orchestra/checklists/brand.md'
    const shop = project({ way: 'simple', items: [{ paths: [path], face }, {}], files: { [brand]: headerOf('face', 'exercise') } })
    const read = shop.builds('S1', { [path]: 'one\n' }, built)
    await shop.review({ stage: 'slice', item: 'S1' })
    const [reader = ''] = shop.stages()[0]?.readers ?? []
    shop.send(reader)
    const finding = { id: 'L-1', event: 'open', at: recorded.createdAt, kind: 'finding', text: 'It is wrong.', holder: 'coordinator' }
    shop.files.set(`${folder}/ledger/0001.jsonl`, `${JSON.stringify({ ...finding, item: 'S1', from: `${reader} 1 F1` })}\n`)
    shop.commit('/shop/.claude/worktrees/agent-w1', { [path]: 'two\n' })
    const { exitCode } = await shop.review({ stage: 'slice', item: 'S1', fix: 'S1-BUILD' })
    const page = shop.files.get('/home/ada/.cache/orchestra/shop/shop-1/review/slice-1/fix-1.md') ?? ''
    const lists = ['logic', 'data'].map((name) => `/plugin/checklists/${name}.md`)
    const has = [...lists, questionTexts.shown, questionTexts.misuse].map((part) => page.includes(part))
    expect([path, exitCode, page !== '', has]).toEqual([path, 0, true, [isCode, isCode, isCode, isCode]])
    // Whoever judged the look of the first version judges it again.
    const lookLists = [...['visual', 'accessibility'].map((name) => `/plugin/checklists/${name}.md`), brand]
    const forLook = [...lookLists, fixMessageTexts.forLook].map((part) => page.includes(part))
    expect([path, forLook, page.includes('changes code')]).toEqual([path, [face, face, face, face], isCode])
    // Git shows nothing of what changed in a letter, so its reader gets the one it read before.
    const isShut = path === 'docs/1.docx'
    expect([path, page.includes('git show'), page.includes(fixMessageTexts.unseen([{ path, commit: read }]))]).toEqual([path, isShut, isShut])
  }
})

test('of a repaired file that only a program opens the coordinator hears which of its readers has none', async () => {
  const shop = project({ items: [{ paths: ['docs/1.xlsx'] }, {}] })
  shop.land('S1', { 'docs/1.xlsx': 'one\n' })
  shop.land('S2', { 'src/2.ts': 'one\n' })
  await shop.review({ stage: 'whole' })
  const names = shop.orders().map(([name]) => name)
  const nameOf = (job: string): string => names.find((name) => shop.factsOf(name).job === job) ?? ''
  const readers = [nameOf('review-intent'), nameOf('review-proof')] as const
  for (const name of names) shop.send(name)
  const finding = { event: 'open', at: recorded.createdAt, kind: 'finding', text: 'It is wrong.', holder: 'coordinator', item: 'S1' }
  const lines = readers.map((name, index) => JSON.stringify({ ...finding, id: `L-${String(index + 1)}`, from: `${name} 1 F1` }))
  shop.files.set(`${folder}/ledger/0001.jsonl`, `${lines.join('\n')}\n`)
  const first = shop.land('S1', { 'docs/1.xlsx': 'two\n' }, null)
  const fix = shop.land('S1', { 'docs/1.xlsx': 'three\n', 'src/1.ts': 'three\n' }, null)
  const { exitCode, text } = await shop.review({ stage: 'whole', fix })
  const told = readers.map((name) => [text.includes(`Send ${name} `), text.includes(fixMessageTexts.noShell(name, ['docs/1.xlsx']))])
  expect([exitCode, told]).toEqual([0, [[true, true], [true, false]]])
  // Of a repair in two commits the file before it is the one before the first.
  const page = shop.files.get('/home/ada/.cache/orchestra/shop/shop-1/review/whole-1/fix-1.md') ?? ''
  expect(page).toContain(fixMessageTexts.unseen([{ path: 'docs/1.xlsx', commit: `${first}^` }]))
})
