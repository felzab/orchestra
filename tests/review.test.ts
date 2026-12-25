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
import { describeUnread, reviewParts } from '../mod/ops/end-review.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { estimateTexts } from '../mod/text/estimate.ts'
import { frozenTexts } from '../mod/text/frozen-copy.ts'
import { fixMessageTexts } from '../mod/text/review-message.ts'
import { questionTexts, readerTexts, reviewAnswers as texts } from '../mod/text/review-orders.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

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
  const fields = { item: 'S1', span: { range: 'a..b' }, part: { range: 'a..b', paths: ['a'] }, flow: 'Buy', fix: 'S1-FIX', end: true }
  type Field = keyof typeof fields
  const inputOf = (...given: readonly Field[]) =>
    Object.fromEntries(given.map((one) => [one === 'part' ? 'span' : one, fields[one]]))
  const pairs: readonly (readonly Field[])[] = [
    ...[[], ['item'], ['span'], ['part'], ['flow'], ['fix'], ['end']] as const,
    ...[['item', 'span'], ['item', 'fix'], ['item', 'end'], ['span', 'fix'], ['span', 'end'], ['fix', 'end']] as const,
    ...[['item', 'flow'], ['item', 'flow', 'fix'], ['item', 'flow', 'end']] as const,
  ]
  const allowed = (stage: string): string[] =>
    pairs.filter((given) => review?.findMisfit?.({ stage, ...inputOf(...given) }) === null).map((given) => given.join(' '))
  expect(Object.fromEntries(['slice', 'whole', 'exercise', 'final'].map((stage) => [stage, allowed(stage)]))).toEqual({
    slice: ['item', 'span', 'part', 'fix', 'end', 'item fix', 'item end'],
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
      ...{ way: 'normal', remote: 'https://git.example/shop', items: [{ paths: Object.keys(changes) }, {}] },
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

test("the coordinator's own change goes to a reader once it was used as it is meant and wrongly", async () => {
  const code = { 'src/1.ts': 'one\n' }
  const letter = { 'docs/1.docx': 'one\n', 'docs/1.md': 'one\n' }
  const missing = (count: number) => (landed: string) => texts.unused('S1', landed, count)
  for (const [name, way, changes, agent, uses, says] of [
    ['never used', 'normal', code, null, [], missing(0)],
    // Each stands on both requirements of the item.
    ['used once', 'normal', code, null, ['shop buy tea'], missing(1)],
    ['used twice', 'normal', code, null, both, null],
    ['quick', 'quick', code, null, [], () => texts.atQuick],
    ['texts alone', 'normal', { 'docs/1.md': 'one\n' }, null, [], null],
    ['a letter nobody looked at', 'normal', letter, null, [], (landed: string) => texts.unused('S1', landed, 0, true)],
    ['a letter looked at once', 'normal', letter, null, ['its two pages, in a PDF'], null],
    ["an agent's", 'normal', code, 'S1-BUILD', [], null],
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
  expect([answer.exitCode, isTold]).toEqual([0, [true, true, false, false]])
  expect(answer.text).toContain(texts.unopened(['docs/3.xlsx'], [intent, code], [words, proof]))

  // Once one of them has reported, whoever reads the rest gets that report, and nobody has to be told any more.
  for (const name of [code, words, proof]) shop.send(name)
  shop.send(intent, { unread: [{ what: 'S3, REQ-3', left: 'docs/3.xlsx' }] })
  // The report on the code is accepted too, and its reader could not open the workbook either.
  for (const agent of [code, words]) shop.note('judged', { agent, round: 1, verdict: 'accepted', reason: null })
  const further = await shop.review({ stage: 'whole' })
  const more = shop.stages().at(-1)?.readers.at(-1) ?? ''
  expect(shop.factsOf(more).requirements).toEqual(['REQ-3'])
  expect(shop.textOf(more)).toContain(`\`docs/3.xlsx\`: \`${folder}/reports/${words}.1.md\``)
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
  const shop = project({ way: 'normal', files })
  shop.builds('S1', { 'src/1.ts': 'one\n' }, built)
  await shop.review({ stage: 'slice', item: 'S1' })
  const text = shop.textOf('S1-REVIEW-CODE')
  for (const part of [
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
  expect(shop.orders().map(([, one]) => [one.checklists, one.reads])).toEqual([[['contract', 'data', 'logic', 'security'], ['src/2.ts']]])
  expect(shop.textOf('S2-REVIEW-CODE')).toContain(readerTexts.items(['S2 "slice-2"']))
  const cut = (...paths: readonly string[]) => shop.review({ stage: 'slice', span: { range, paths, face: true, flows: ['Buy'] } })
  expect(shop.textOf('S2-REVIEW-CODE')).not.toContain(readerTexts.forEach)
  shop.send('S2-REVIEW-CODE')
  expect((await cut('src/2.ts')).text).toContain(texts.readBefore(['S2-REVIEW-CODE']))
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
  const heir = { job: 'review-code', item: 'S1', tree: null, branch: null, succeeds: 'S1-REVIEW-CODE' }
  shop.send('S1-REVIEW-CODE', null)
  shop.running.pop()
  shop.agent('heir', 'S1-REVIEW-CODE-2', heir)
  expect((await shop.review({ stage: 'whole', span: { range } })).exitCode).toBe(0)
  const [[first, intent] = ['', null]] = shop.orders()
  expect([shop.orders().length, intent?.reads]).toEqual([4, ['docs/3.md', 'src/1.ts', 'src/2.ts']])
  const pages = ['S1-REVIEW-CODE-2', 'S2-REVIEW-CODE'].map((name) => `${folder}/reports/${name}.1.md`)
  expect(shop.textOf(first)).toContain(readerTexts.readings(pages))
  expect((await shop.review({ stage: 'exercise', span: { range } })).exitCode).toBe(0)
  // What a person sees is tried out by its look and by keyboard.
  expect(shop.orders().map(([, one]) => [one.job, one.checklists])).toEqual([['exercise', ['accessibility', 'visual']]])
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

/** A review of the branch `feature`, whose two files, or these of them, were read in a part each, and nobody has read the whole. */
async function readInParts(way: Given['way'], parts: readonly string[] = ['src/1.ts', 'src/2.ts']) {
  const shop = project({ kind: 'review', items: [], way })
  shop.git('/shop', 'worktree', 'add', '-b', 'feature', featureAt)
  const old = shop.commit(featureAt, { 'src/1.ts': 'a\n', 'src/2.ts': 'b\n' })
  // The session began on the change, so its own branch holds the old commit for good.
  shop.git('/shop', 'merge', '--ff-only', 'feature')
  const work = (): Work => JSON.parse(shop.files.get(`${folder}/work.json`) ?? '') as Work
  shop.write('work.json', { ...work(), sessions: work().sessions.map((one) => ({ ...one, beganAt: old })) })
  /** Each reader of the newest stage reports, and the stage is closed. */
  const report = async (more: object = {}, verdict = 'accepted'): Promise<Awaited<ReturnType<typeof shop.review>>> => {
    const stage = shop.stages().at(-1)?.stage ?? ''
    for (const [reader] of shop.orders()) {
      shop.send(reader, more)
      shop.note('judged', { agent: reader, round: 1, verdict, reason: null })
    }
    return shop.review({ stage, end: true })
  }
  const read = async (range: string, path: string): Promise<void> => {
    await shop.review({ stage: 'slice', span: { range, paths: [path] } })
    await report()
  }
  for (const path of parts) await read('main..feature', path)
  shop.made.clock.now += 60_000
  const factsOf = async (): Promise<EndFacts> =>
    ({ call: await makeScope(shop.$, run), folder, work: work(), session: work().sessions[0], plan: shop.plan() }) as unknown as EndFacts
  /** The end of each range whose whole is asked for before the session ends. */
  const asked = async (): Promise<readonly string[]> => {
    const [part] = reviewParts(shop.$)
    const why = (part?.kind === 'bar' ? await part.ask(await factsOf()) : null) ?? ''
    return [...why.matchAll(/the stage `whole` and "span" as {"range":"\w+\.\.(\w+)"}/g)].map(([, end = '']) => end)
  }
  return { shop, old, work, report, read, factsOf, asked }
}

/** The branch goes with its reflog, and its worktree stays on the commit. */
function loseBranch({ git, made }: ReturnType<typeof project>): void {
  const tip = made.commitOf('feature') ?? ''
  git(featureAt, 'switch', '--detach', tip)
  git('/shop', 'update-ref', '-d', 'refs/heads/feature', tip)
}

test('what a review was told of the newer state of a change holds once Git no longer shows it', async () => {
  type Shop = ReturnType<typeof project>
  const holdBeside = (shop: Shop, old: string): void => {
    shop.git('/shop', 'worktree', 'add', '-b', 'beside', '/shop/.claude/worktrees/beside', old)
  }
  const setBack = (shop: Shop, old: string): void => {
    shop.git(featureAt, 'reset', '--merge', old)
  }
  const left = { unread: [{ what: 'src/3.ts', left: 'all of it' }] }
  /** What the readers of the whole report, `null` where nobody goes out, how Git loses the trace, and whose whole is asked for then. */
  const cases: readonly (readonly [string, Given['way'], object | null, (shop: Shop, old: string) => void, readonly ('new' | 'old')[]])[] = [
    ['nobody read its whole, and the branch went', 'normal', null, loseBranch, ['new', 'old']],
    ['its whole was read, and the branch went', 'normal', {}, loseBranch, []],
    ['its whole was read, and another branch holds the old state', 'normal', {}, holdBeside, []],
    ['its whole was read, and the branch was set back', 'normal', {}, setBack, ['old']],
    ['its reader left something, and the branch went', 'thorough', left, loseBranch, ['new']],
  ]
  for (const [name, way, given, loses, ends] of cases) {
    const { shop, old, report, asked } = await readInParts(way)
    shop.git(featureAt, 'reset', '--merge', 'main')
    shop.commit(featureAt, { 'src/1.ts': 'a\n', 'src/2.ts': 'b\n', 'src/3.ts': 'c\n' })
    shop.git(featureAt, 'commit', '--amend', '-C', old)
    const commits = { new: (shop.made.commitOf('feature') ?? '').slice(0, 12), old: old.slice(0, 12) }
    expect([name, (await shop.review({ stage: 'whole', span: { range: 'main..feature' } })).exitCode]).toEqual([name, 0])
    loses(shop, old)
    const { text } = given === null ? await shop.review({ stage: 'whole', end: true }) : await report(given)
    if (given !== left) {
      expect([name, await asked()]).toEqual([name, ends.map((one) => commits[one])])
      continue
    }
    // What was left goes to one more reader, by the call that the answer names.
    const span = JSON.parse(/"span" as (\{.*?\})/.exec(text)?.[1] ?? '{}') as JsonObject
    expect(span.range).toBe(`${shop.made.commitOf('main')?.slice(0, 12) ?? ''}..${commits.new}`)
    expect((await shop.review({ stage: 'whole', span })).exitCode).toBe(0)
    expect(shop.stages().at(-1)?.further?.length).toBe(4)
  }
})

test('the order of the whole links the states of a change where it names one part, and where every part was read anew', async () => {
  // One part, beside a file that nobody was given.
  const alone = await readInParts('normal', ['src/1.ts'])
  // Whoever read the whole of the old state was sent back, and both parts change.
  const anew = await readInParts('normal')
  const whole = { stage: 'whole', span: { range: 'main..feature' } }
  await anew.shop.review(whole)
  await anew.report({}, 'sent-back')
  for (const [{ shop, report, read, asked }, changes] of [
    [alone, { 'src/2.ts': 'c\n' }],
    [anew, { 'src/1.ts': 'c\n', 'src/2.ts': 'c\n' }],
  ] as const) {
    for (const [path, text] of Object.entries(changes)) shop.files.set(`${featureAt}/${path}`, text)
    shop.git(featureAt, 'add', '--', ...Object.keys(changes))
    shop.git(featureAt, 'commit', '--amend', '--no-edit')
    if (shop === anew.shop) for (const path of Object.keys(changes)) await read('main..feature', path)
    expect((await shop.review(whole)).exitCode).toBe(0)
    loseBranch(shop)
    await report()
    expect(await asked()).toEqual([])
  }
})

test('a change that its author rewrote keeps what was read of it, and what may be another change is asked for by itself', async () => {
  type Shop = ReturnType<typeof project>
  const [at, there] = [featureAt, '/shop/.claude/worktrees/there']
  const later = { 'src/2.ts': 'c\n' }
  const amend = (shop: Shop, folderOf = at): void => {
    shop.files.set(`${folderOf}/src/2.ts`, later['src/2.ts'])
    shop.git(folderOf, 'add', '--', 'src/2.ts')
    shop.git(folderOf, 'commit', '--amend', '--no-edit')
  }
  const push = (shop: Shop): void => {
    shop.git('/shop', 'remote', 'add', 'origin', 'https://example.com/shop.git')
    shop.git('/shop', 'push', 'origin', 'feature')
  }
  const { movedOn, noParts } = texts
  const again = movedOn('S2', ['src/2.ts'])
  /** How the change goes on, on which branch it then stands, what a call for its whole says, what the parts read are after it, and whose whole is asked for. */
  const cases: readonly (readonly [string, (shop: Shop, old: string) => void, string, string | null, readonly string[], readonly ('new' | 'old')[]])[] = [
    ['amended before its push', (shop) => { amend(shop) }, 'feature', again, ['S1', 'S2', 'S2'], ['new']],
    ['amended behind its push', (shop) => { push(shop); amend(shop) }, 'feature', again, ['S1', 'S2', 'S2'], ['new']],
    [
      'amended, and a file of it left out',
      (shop, old) => {
        shop.git(at, 'reset', '--merge', 'main')
        shop.commit(at, { ...later, 'src/3.ts': 'd\n' })
        shop.git(at, 'commit', '--amend', '-C', old)
      },
      'feature',
      again,
      ['S1', 'S2', 'S2'],
      ['new'],
    ],
    [
      'pushed anew by somebody else, and fetched',
      (shop, old) => {
        push(shop)
        shop.git('/shop', 'worktree', 'add', '--detach', there, old)
        amend(shop, there)
        shop.made.moveOnRemote('origin', 'feature', shop.made.run(there, ['rev-parse', 'HEAD']).stdout.trim())
        shop.git('/shop', 'fetch', 'origin', '+refs/heads/feature:refs/remotes/origin/feature')
      },
      'origin/feature',
      again,
      ['S1', 'S2', 'S2'],
      ['new'],
    ],
    [
      'rebased onto a newer start',
      (shop, old) => {
        shop.git('/shop', 'worktree', 'add', there, 'main')
        shop.commit(there, { 'src/else.ts': 'x\n' })
        shop.git(at, 'reset', '--merge', 'main')
        shop.git(at, 'cherry-pick', old)
      },
      'feature',
      null,
      ['S1', 'S2'],
      ['new'],
    ],
    [
      'a second change, where the first lost its branch',
      (shop) => {
        loseBranch(shop)
        shop.git(at, 'switch', '-c', 'other', 'main')
        shop.commit(at, { ...later, 'src/3.ts': 'd\n' })
      },
      'other',
      noParts,
      ['S1', 'S2', 'S3'],
      ['new', 'old'],
    ],
    [
      'a second change on the same branch',
      (shop) => {
        shop.git(at, 'reset', '--merge', 'main')
        shop.commit(at, { ...later, 'src/3.ts': 'd\n' })
      },
      'feature',
      noParts,
      ['S1', 'S2', 'S3'],
      ['new', 'old'],
    ],
    [
      'amended on a branch of its own, and the first stands still',
      (shop) => { shop.git(at, 'switch', '-c', 'other'); amend(shop) },
      'other',
      noParts,
      ['S1', 'S2', 'S3'],
      ['new', 'old'],
    ],
    [
      // As in a fresh clone, on a second computer or once its entries have run out.
      'amended, where Git has no reflog of it',
      (shop) => { amend(shop); loseBranch(shop); shop.git(at, 'switch', '-c', 'feature') },
      'feature',
      noParts,
      ['S1', 'S2', 'S3'],
      ['new', 'old'],
    ],
  ]
  for (const [name, goesOn, branch, refusal, items, asked] of cases) {
    const { shop, old, work, read, factsOf, asked: ask } = await readInParts('normal')
    goesOn(shop, old)
    const range = `main..${branch}`
    const whole = await shop.review({ stage: 'whole', span: { range } })
    expect([name, whole.exitCode, whole.text.includes(refusal ?? '')]).toEqual([name, refusal === null ? 0 : 1, true])
    if (refusal === null) await shop.review({ stage: 'whole', end: true })
    else await read(range, 'src/2.ts')
    expect([name, shop.stages().flatMap(({ stage, item }) => (stage === 'slice' ? [item] : []))]).toEqual([name, items])
    const ends = { new: shop.made.commitOf(branch) ?? '', old }
    expect([name, await ask()]).toEqual([name, asked.map((one) => ends[one].slice(0, 12))])
    const lines = (await describeUnread(shop.$, await factsOf()))?.split('\n').filter((line) => line.startsWith('- '))
    expect([name, lines]).toEqual([name, asked.map(() => `- ${coveredTexts.wholeNotRead}`)])
    if (name !== cases.at(-1)?.[0]) continue
    // Where Git has not even the old commit any more, nothing says that it was read: the question breaks, and the person is told.
    const gone = work().sessions.map(({ stages = [], ...one }) => ({ ...one, stages: stages.map((read) => (read.commit === old ? { ...read, commit: 'f'.repeat(40) } : read)) }))
    shop.write('work.json', { ...work(), sessions: gone })
    await expect(describeUnread(shop.$, await factsOf())).rejects.toThrow('f'.repeat(40))
  }
})

test('an item whose reader was sent back is read anew once its stage is closed', async () => {
  const shop = project({ way: 'normal' })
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
      { way: 'normal', items: two },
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
      { way: 'normal', items: two },
      (shop) => {
        landAll(shop, 1, 2)
        shop.isRead('S1')
        return Promise.resolve(whole)
      },
      readerTexts.unreadItems(['S2']),
      ['review-code'],
    ],
    [
      'a study stands beside what was built',
      { way: 'normal', items: [{}, {}, { paths: [] }] },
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
  const other = project({ way: 'normal', items: [{}, {}] })
  landAll(other, 1, 2)
  await other.review({ stage: 'whole' })
  other.level('quick')
  expect((await other.review({ stage: 'whole', end: true })).text).toContain(frozenTexts.nobodyWent('whole-1'))
  expect([other.briefs(), other.stages()[0]?.endedAt !== undefined]).toEqual([[], true])
})

test('at each level a stage has the readers it calls for, and says why where it has none', async () => {
  const long = (lines: number): string => 'x\n'.repeat(lines)
  const stored = { '/shop/.claude/orchestra/checklists/data.md': '---\napplies: ["src/2.ts"]\n---\n' }
  type Shop = ReturnType<typeof project>
  const reviews = (shop: Shop, lines: number, paths: readonly string[] | null) => {
    shop.git('/shop', 'switch', '-c', 'feature')
    shop.commit('/shop', { 'src/1.ts': long(lines), 'src/2.ts': '' })
    return { stage: 'slice', span: { range: 'shop-1..feature', ...(paths === null ? {} : { paths }) } }
  }
  const slice = { stage: 'slice', item: 'S1' }
  const two = [{}, {}]
  for (const [name, given, arrange, says, exitCode = 0] of [
    ['quick', { way: 'quick' }, () => slice, texts.atQuick],
    ['one item, normal', { way: 'normal' }, (shop) => (landAll(shop, 1), shop.isRead('S1'), { stage: 'whole' }), texts.oneRead],
    [
      'one item beside the settings of the project',
      {},
      (shop) => (landAll(shop, 1), shop.isRead('S1'), shop.commit('/shop', { [config.slice('/shop/'.length)]: '{}' }), { stage: 'whole' }),
      texts.oneRead,
    ],
    ['one item, thorough', {}, (shop) => (shop.builds('S1', { 'src/1.ts': '' }, built), slice), ['review-code', 'review-proof']],
    ['its use', {}, (shop) => (landAll(shop, 1), { stage: 'exercise' }), texts.oneUsed('S1')],
    [
      'new work on an item that landed once, with the words of who wrote the new',
      { way: 'normal', items: two },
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
      'one that landed with a reader whom no stage names, as an earlier orchestra had it, with the words of its writer',
      { way: 'normal', items: two },
      (shop) => {
        landAll(shop, 1)
        shop.agent('w9', 'S9-BUILD', { tree: null, branch: null }, built)
        shop.agent('r1', 'S1-REVIEW-CODE', { job: 'review-code', tree: null, branch: null })
        return slice
      },
      readerTexts.riskiest('"src/1.ts:1"'),
    ],
    ['two items, normal', { way: 'normal', items: two }, (shop) => (landAll(shop, 1, 2), { stage: 'whole' }), ['review-code']],
    [
      'the use of one item, which holds no checklist',
      { items: [{ tier: 'high' }, {}] },
      (shop) => (shop.builds('S1', { 'src/1.ts': '' }, built), { stage: 'exercise', item: 'S1' }),
      ['exercise'],
    ],
    ['their use', { way: 'normal', items: two }, (shop) => (landAll(shop, 1, 2), { stage: 'exercise' }), texts.noExercise],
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
      'code and a text beside two items, normal',
      { way: 'normal', items: two },
      (shop) => (landAll(shop, 1, 2), shop.commit('/shop', { 'src/beside.ts': '', 'docs/beside.md': '' }), { stage: 'whole' }),
      readerTexts.forFiles(['logic', 'words']),
    ],
    [
      'a range read as one, which the plan had cut in two',
      { kind: 'review', items: [{}, { paths: ['src/untouched.ts'] }] },
      async (shop) => {
        await shop.review(reviews(shop, 150, null))
        for (const agent of ['S3-REVIEW-CODE', 'S3-REVIEW-PROOF']) {
          shop.send(agent)
          shop.note('judged', { agent, round: 1, verdict: 'accepted', reason: null })
        }
        return { stage: 'whole', span: { range: 'shop-1..feature' } }
      },
      texts.oneRead,
    ],
    [
      'a branch merged by hand, whose file an item holds already',
      { way: 'normal' },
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
    ['every file of the range by its name', { kind: 'review', items: [] }, (shop) => reviews(shop, 150, ['src/1.ts', 'src/2.ts']), ['review-code', 'review-proof']],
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
    ['a small range', { kind: 'review', way: 'normal', items: [] }, (shop) => reviews(shop, 150, null), ['review-code']],
  ] as readonly (readonly [string, Given, (shop: Shop) => JsonObject | Promise<JsonObject>, string | readonly string[], number?])[]) {
    const shop = project(given)
    const answer = await shop.review(await arrange(shop))
    const said = [answer.text, ...shop.orders().map(([order]) => shop.textOf(order))]
    const found = typeof says === 'string' ? said.some((one) => one.includes(says)) && says : shop.orders().map(([, { job }]) => job)
    expect([name, answer.exitCode, found]).toEqual([name, exitCode, says])
  }
})

test('a result in no commit is read from copies, by who fits its files, and the order names what nobody finds', async () => {
  const tree = '/home/ada/.cache/orchestra/shop/shop-1/review/whole-1/tree'
  for (const [name, way, file, jobs] of [
    ['one reader', 'normal', 'docs/tea.md', ['review-proof']],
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

test('a call that breaks off leaves no open stage without orders, and the same call then goes through', async () => {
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
    const shop = project({ way: 'normal', items: [{ paths: [path], face }, {}], files: { [brand]: headerOf('face', 'exercise') } })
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
  const readers = [nameOf('review-code'), nameOf('review-proof')] as const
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
