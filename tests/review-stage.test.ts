// How a stage of the review is closed, what its session says while one is open, and how the reading of a fix is prepared.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper, LedgerLine, Plan, PlannedItem, SessionStage, Work } from '../mod/core/records.ts'
import { countRounds } from '../mod/core/covered.ts'
import { fixReadingOf } from '../mod/core/review-message.ts'
import type { EndFacts, EndPart, JsonObject, RefusalFacts } from '../mod/core/types.ts'
import { readStand } from '../mod/io/readings.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { reviewParts } from '../mod/ops/end-review.ts'
import { stageParts } from '../mod/ops/end-stages.ts'
import { fixRefusal } from '../mod/ops/fix-rounds.ts'
import { findUnreadItems, lookAhead } from '../mod/ops/landing-reading.ts'
import { review } from '../mod/ops/review.ts'
import { readerParts } from '../mod/ops/review-parts.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { coveredTexts } from '../mod/text/covered.ts'
import { frozenTexts as texts } from '../mod/text/frozen-copy.ts'
import { fixMessageTexts } from '../mod/text/review-message.ts'
import { questionTexts, readerTexts, soFarTexts } from '../mod/text/review-orders.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'
import { planned, reviewed, type Reviewed } from './reviewed.ts'

const shopFolder = `${data}/shop`
const folderOf = (name: string): string => `/home/ada/.cache/orchestra/shop/shop-1/review/${name}`
const tree = `${folderOf('whole-1')}/tree`
const writersTree = '/shop/.claude/worktrees/agent-w1'

interface Given {
  readonly way?: Work['sessions'][0]['way']
  readonly stages?: readonly Partial<SessionStage>[]
  readonly ledger?: readonly Partial<LedgerLine>[]
}

/**
 * A project with its session `shop-1`, in which the readers R1 and R2 have a tree of the stage `whole` that both reported on.
 * The writer S1-FIX has a tree of its own, whose branch left the session's at the commit that was read.
 */
function project({ way = 'thorough', stages = [{}], ledger = [] }: Given = {}) {
  const engine = inProject(makeCaller({ files: { ...worked(me).files, '/shop/till.txt': 'one\ntwo\nthree\nfour\nfive\n' } }))
  const { files, made } = engine
  const git = (at: string, ...args: readonly string[]): void => {
    const { exitCode, stderr } = made.run(at, args)
    if (exitCode !== 0) throw new Error(stderr)
  }
  const commit = (at: string, path: string, text: string): string => {
    files.set(`${at}/${path}`, text)
    git(at, 'add', '--', path)
    git(at, 'commit', '-m', `${path} at ${at}`)
    return made.run(at, ['rev-parse', 'HEAD']).stdout.trim()
  }
  files.set('/shop/.git/info/exclude', '.claude/\n')
  git('/shop', 'switch', '-c', 'shop-1')
  const read = made.commitOf('HEAD') ?? ''
  git('/shop', 'worktree', 'add', '--detach', tree, 'HEAD')
  git('/shop', 'worktree', 'add', '-b', 'worktree-agent-w1', writersTree)
  const write = (path: string, value: object): void => void files.set(`${shopFolder}/${path}`, JSON.stringify(value))
  const work = JSON.parse(files.get(`${shopFolder}/work.json`) ?? '') as Work
  const session = {
    ...work.sessions[0],
    ...cutAt(read, { way }),
    stages: stages.map((one) => ({
      ...{ stage: 'whole', number: 1, item: 'S9', commit: read, base: read, tree: 'worktree', readers: ['R1', 'R2'] },
      ...one,
    })),
  }
  write('work.json', { ...work, sessions: [session] })
  write('plan.json', { format: 1, sessions: [] })
  const agent = (id: string, name: string, change: Partial<Helper> = {}): void => {
    for (const [path, text] of Object.entries(agentFiles(id, name, { state: 'reported', ...change }))) files.set(path, text)
  }
  const log: object[] = []
  const at = recorded.createdAt
  const note = (kind: string, line: object): void => {
    log.push({ at, kind, session: 'shop-1', conversation: me, ...line })
    files.set(`${shopFolder}/log/0001.jsonl`, log.map((one) => `${JSON.stringify(one)}\n`).join(''))
  }
  const lists = { done: [], requirements: [], findings: [], questions: [], notVerified: [], wrongInBrief: [], besides: [] }
  const report = (name: string, more: object = {}, round = 1): void => {
    write(`reports/${name}.${String(round)}.json`, { name, round, at, status: 'done', summary: 'Read.', ...lists, ...more })
  }
  const judge = (agentName: string, round = 1): void => {
    note('judged', { agent: agentName, round, verdict: 'accepted', reason: null })
  }
  const reader = (id: string, name: string, more: object = {}): void => {
    agent(id, name, { type: 'orchestra:reviewer', job: 'review-intent', item: 'S9', tree: null, branch: null })
    report(name, more)
    judge(name)
  }
  reader('r1', 'R1')
  reader('r2', 'R2')
  agent('w1', 'S1-FIX', { item: 'S1' })
  if (ledger.length > 0) files.set(`${shopFolder}/ledger/0001.jsonl`, ledger.map((one) => `${JSON.stringify({ at, ...one })}\n`).join(''))
  const running: { id: string; status: AgentStatus; type: string }[] = []
  const $ = { ...engine.$, plugin: { root: '/plugin' }, agent: { list: () => Promise.resolve(running) } } as unknown as EngineInterface
  return {
    ...engine,
    ...{ $, git, commit, read, write, agent, reader, report, judge, note, running },
    review: (input: JsonObject) =>
      answerCall($, { operations: [review($, { parts: readerParts($), rules: [] })] }, callOf('review', 'coordinator', input), run),
    /** `end` with its bar, and what stays in place of the handback. */
    end: (input: JsonObject = {}) => {
      const left: EndPart = {
        kind: 'section',
        name: 'what is left',
        text: ({ stays = [] }) => Promise.resolve(stays.map(({ text }) => text).join('\n')),
      }
      return answerCall($, { operations: [end($, [...stageParts($), left])] }, callOf('end', 'coordinator', input), run)
    },
    stages: () => (JSON.parse(files.get(`${shopFolder}/work.json`) ?? '') as Work).sessions[0]?.stages ?? [],
    hasTree: () => made.checkouts().some(({ path }) => path === tree),
  }
}
type Project = ReturnType<typeof project>

const closing = { stage: 'whole', end: true } as const

test('a part of a review that is read anew keeps its requirements, and takes those of a part it replaces', async () => {
  const shop = project({ stages: [] })
  shop.write('work.json', { ...(JSON.parse(shop.files.get(`${shopFolder}/work.json`) ?? '') as Work), kind: 'review' })
  for (const path of ['1.txt', '2.txt']) shop.commit('/shop', path, 'one\n')
  const read = async (...paths: readonly string[]): Promise<readonly PlannedItem[]> => {
    const { text, exitCode } = await shop.review({ stage: 'slice', span: { range: 'main..shop-1', paths }, harm: 'a wrong sum' })
    if (exitCode !== 0) throw new Error(text)
    return (JSON.parse(shop.files.get(`${shopFolder}/plan.json`) ?? '') as Plan).items ?? []
  }
  await read('1.txt')
  const items = (await read('2.txt')).map((one, index) => ({ ...one, requirements: [`REQ-${String(index + 1)}`] }))
  shop.write('plan.json', { format: 1, sessions: [], items })
  shop.commit('/shop', '1.txt', 'two\n')
  const kept = (all: readonly PlannedItem[]) => all.map(({ id, requirements, dropped }) => [id, requirements, dropped !== undefined])
  expect(kept(await read('1.txt'))).toEqual([['S1', ['REQ-1'], false], ['S2', ['REQ-2'], false]])
  // What the reader of a part found is told to whoever reads both, though the part is given up.
  shop.agent('x1', 'S1-REVIEW-CODE', { item: 'S1', tree: null, branch: null })
  shop.files.set(`${shopFolder}/ledger/0001.jsonl`, `${JSON.stringify({ at: recorded.createdAt, ...finding('L-1', 'S1-REVIEW-CODE') })}\n`)
  const isTold = (): boolean => {
    const stage = shop.stages().at(-1)
    const page = `${folderOf(`slice-${String(stage?.number)}`)}/so-far-${String(stage?.readers.at(-1))}.md`
    return shop.files.get(page)?.includes('- L-1: ') === true
  }
  // One that holds the files of both takes the place of one of them, and nothing stays on the one given up.
  expect(kept(await read('1.txt', '2.txt')).sort((one, other) => Number(one[2]) - Number(other[2]))).toEqual([
    [expect.any(String), ['REQ-1', 'REQ-2'], false],
    [expect.any(String), [], true],
  ])
  expect(isTold()).toBe(true)
  // The same call again writes the order anew, once the plan holds the one part alone.
  await read('1.txt', '2.txt')
  expect(isTold()).toBe(true)
})

test('a stage closes once each reader was judged and what one left was given to another, and says who holds it open', async () => {
  const unread = [{ what: 'S4', left: 'all of it' }]
  const leaves = (shop: Project): void => { shop.report('R1', { unread }); }
  const further = [{ readers: ['R1', 'R2', 'R3'], further: [{ name: 'R3', of: 'R1' }] }]
  for (const [name, given, arrange, says] of [
    ['each was judged', {}, () => undefined, null],
    [
      'one report was not judged',
      {},
      (shop) => {
        shop.report('R2', {}, 2)
        shop.agent('r2', 'R2', { rounds: 2 })
      },
      texts.notJudged(['R2']),
    ],
    [
      'one reads again',
      {},
      (shop) => shop.running.push({ id: 'r2', status: 'running', type: 'orchestra:reviewer' }),
      texts.notReported(['R2']),
    ],
    ['one has not begun', { stages: [{ readers: ['R1', 'R3'] }] }, () => undefined, texts.notReported(['R3'])],
    [
      'one was stopped, and who took its work up has not begun',
      {},
      (shop) => shop.files.set(`${shopFolder}/briefs/R4.md`, 'Agent: R4\nSucceeds: R2\n'),
      texts.notReported(['R4']),
    ],
    ['what one left was given to nobody', {}, leaves, texts.notRead('whole', [{ of: 'R1', what: 'S4' }], '')],
    ['the same at "simple"', { way: 'simple' }, leaves, null],
    [
      'whoever was to read it anew broke off, and their stage was closed',
      { stages: [{}, { number: 2, readers: ['R3'], tree: null, endedAt: recorded.createdAt }] },
      (shop) => {
        leaves(shop)
        shop.agent('r3', 'R3', { state: 'stopped' })
      },
      texts.notRead('whole', [{ of: 'R1', what: 'S4' }], ''),
    ],
    [
      'it was given to one who was not judged',
      { stages: further },
      (shop) => {
        leaves(shop)
        shop.agent('r3', 'R3')
        shop.report('R3', { unread })
      },
      texts.notJudged(['R3']),
    ],
    [
      'what that one leaves too',
      { stages: further },
      (shop) => {
        leaves(shop)
        shop.reader('r3', 'R3', { unread })
      },
      null,
    ],
  ] as readonly (readonly [string, Given, (shop: Project) => unknown, string | null])[]) {
    const shop = project(given)
    await arrange(shop)
    const text = says === null ? texts.closed('whole-1', tree) : texts.staysOpen('whole-1', [says])
    expect([name, await shop.review(closing)]).toEqual([name, { text, exitCode: says === null ? 0 : 1 }])
    const isOpen = says !== null
    expect([name, shop.hasTree(), shop.stages()[0]?.endedAt === undefined]).toEqual([name, isOpen, isOpen])
  }
})

test('of several stages each that can be closed is, one that git keeps stays, and a second call finds none', async () => {
  const shop = project({
    stages: [{}, { number: 2, tree: null }, { number: 3, readers: ['R1', 'R9'], tree: 'copy' }, { stage: 'slice', tree: null }],
  })
  shop.git('/shop', 'worktree', 'lock', '--reason', 'my notes', tree)
  const first = await shop.review(closing)
  expect(first.exitCode).toBe(1)
  for (const part of ['my notes', texts.closed('whole-2', null), texts.notReported(['R9'])]) expect(first.text).toContain(part)
  shop.git('/shop', 'worktree', 'unlock', tree)
  const other = { stage: 'slice', item: 'S10', end: true } as const
  expect(await shop.review(other)).toEqual({ text: texts.noneOpen('slice', 'S10'), exitCode: 0 })
  expect((await shop.review(closing)).text).toContain(texts.closed('whole-1', tree))
  expect(shop.stages().map(({ endedAt }) => endedAt === undefined)).toEqual([false, false, true, true])

  // What another program holds is left in the folder, and git has no such tree any more, so nothing waits for it.
  const held = project()
  held.files.set(`${tree}/open.txt`, '')
  held.made.held.add(`${tree}/open.txt`)
  const { $ } = held
  const { fs } = $
  const remove = (path: string) => (path.endsWith('open.txt') ? Promise.reject(new Error('EBUSY: failed: EBUSY')) : fs.remove(path))
  Object.assign($, { fs: { ...fs, remove } })
  const closed = await held.review(closing)
  expect([closed.exitCode, held.hasTree(), held.stages()[0]?.endedAt === undefined]).toEqual([0, false, false])
  expect(closed.text).toContain(`Something is still left in the folder ${tree}`)
})

test('a session does not end while a stage is open, and names it, but the tree goes where the person ends the work', async () => {
  const shop = project()
  const open = await shop.end()
  expect(open).toEqual({ text: texts.sessionStaysOpen('shop-1', ['whole-1']), exitCode: 1 })
  await shop.review(closing)
  expect((await shop.end()).exitCode).toBe(0)

  for (const isLocked of [false, true]) {
    const stopped = project({ stages: [{}, { number: 2, tree: 'copy' }] })
    if (isLocked) stopped.git('/shop', 'worktree', 'lock', '--reason', 'my notes', tree)
    const answer = await stopped.end({ endsWork: 'We stop here.' })
    expect([answer.exitCode, stopped.hasTree(), answer.text.includes('my notes')]).toEqual([0, isLocked, isLocked])
  }
})

// The reading of a fix

const finding = (id: string, from: string, change: object = {}) =>
  ({ id, event: 'open', kind: 'finding', text: 'It adds up wrong.', holder: 'coordinator', from: `${from} 1 F1`, ...change }) as Partial<LedgerLine>
const ofFix = [finding('L-1', 'R1', { item: 'S1' }), finding('L-2', 'R2', { item: 'S2' }), finding('L-3', 'S1-BUILD', { item: 'S1' })]
const landing = 'one\ntwo\nthree\nfour\nLANDED\n'
const reading = { stage: 'whole', fix: 'S1-FIX' } as const

test('the finder is asked to read what the fix changed since it last read there, and nothing of a landing beside it', async () => {
  const shop = project({ ledger: ofFix })
  // One landed before the branch of the fix was cut, and one after it.
  shop.commit('/shop', 'other.txt', 'landed\n')
  shop.git(writersTree, 'merge', '--ff-only', 'shop-1')
  shop.commit('/shop', 'till.txt', landing)
  const first = shop.commit(writersTree, 'till.txt', 'ONE\ntwo\nthree\nfour\nfive\n')
  const answer = await shop.review(reading)
  const diff = (number: number): string => `${folderOf('whole-1')}/fix-${String(number)}.diff`
  expect(answer.text).toStartWith('Send R1 this message as it stands')
  // The coordinator types the message, so what the reader is asked stands in a page of its own.
  const page = `${folderOf('whole-1')}/fix-1.md`
  const message = answer.text.slice(answer.text.indexOf('\n\n') + 2).split('\n')
  expect([message.length, message[0]]).toEqual([7, fixMessageTexts.readFirst(page)])
  expect(shop.files.get(page)).toContain(fixMessageTexts.asks)
  // It names the ledger's ids, and the reader's own report numbered its findings otherwise.
  expect(shop.files.get(page)).toContain(`\n- ${fixMessageTexts.finding('L-1', null, 'It adds up wrong.')}\n`)
  expect(shop.files.get(page)).not.toContain('L-2')
  // What the writer met on the item has no reader of its own, so this one is asked about it too.
  expect([answer.exitCode, fixReadingOf(answer.text)]).toEqual([0, { commit: first, tree: writersTree, diff: diff(1), entries: ['L-1', 'L-3'] }])
  expect(shop.files.get(diff(1))).toBe('diff --git a/till.txt b/till.txt\n-one\n+ONE\n')

  // It has read that one. The session's branch comes in, and then a second fix.
  shop.report('R1', { commit: first }, 2)
  shop.agent('r1', 'R1', { rounds: 2 })
  expect(await shop.review(reading)).toEqual({ text: `R1: ${texts.nothingNew('S1-FIX')}`, exitCode: 1 })
  shop.git(writersTree, 'merge', '--no-ff', '--no-edit', 'shop-1')
  expect((await shop.review(reading)).exitCode).toBe(1)
  // It called one finding closed, and what comes after that has a reader all the same.
  const ledger = `${shopFolder}/ledger/0001.jsonl`
  const close = { at: recorded.createdAt, id: 'L-1', event: 'close', how: 'fixed', evidence: first }
  shop.files.set(ledger, `${shop.files.get(ledger) ?? ''}${JSON.stringify(close)}\n`)
  const second = shop.commit(writersTree, 'till.txt', 'ONE\ntwo\nTHREE\nfour\nLANDED\n')
  const again = await shop.review(reading)
  expect(fixReadingOf(again.text)).toMatchObject({ commit: second, diff: diff(2), entries: ['L-1', 'L-3'] })
  expect(shop.files.get(diff(2))).toBe('diff --git a/till.txt b/till.txt\n-three\n+THREE\n')
  shop.report('R1', { commit: second }, 3)
  shop.agent('r1', 'R1', { rounds: 3 })
  expect((await shop.review(reading)).text).toBe(texts.noFindings('whole'))
  const third = shop.commit(writersTree, 'till.txt', 'ONE\nTWO\nTHREE\nfour\nLANDED\n')
  expect(fixReadingOf((await shop.review(reading)).text)).toMatchObject({ commit: third, entries: ['L-1', 'L-3'] })
  expect(shop.files.get(diff(3))).toBe('diff --git a/till.txt b/till.txt\n-two\n+TWO\n')
  expect([shop.stages()[0]?.fixes, shop.made.run(tree, ['rev-parse', 'HEAD']).stdout.trim()]).toEqual([3, shop.read])

  // It landed unread at its end, and its tree is gone. The merge stands for the commit that closed the finding.
  shop.git('/shop', 'merge', '--no-ff', '--no-edit', 'worktree-agent-w1')
  const merge = shop.made.commitOf('HEAD') ?? ''
  shop.note('landed', { agent: 'S1-FIX', commit: merge, item: 'S1', paths: ['till.txt'], steps: [] })
  expect(fixReadingOf((await shop.review({ ...reading, fix: merge })).text)).toMatchObject({ commit: merge, entries: ['L-1', 'L-3'] })
  shop.report('R1', { commit: third }, 4)
  shop.agent('r1', 'R1', { rounds: 4 })
  expect((await shop.review({ ...reading, fix: merge })).text).toBe(texts.noFindings('whole'))
})

test("a reader is asked about what the fix's item was given, and about what nobody was given only where that is nothing", async () => {
  const landed = async (ledger: NonNullable<Given['ledger']>, closed: Readonly<Record<string, string>> = {}) => {
    const shop = project({ ledger })
    const commit = shop.commit('/shop', 'till.txt', 'ONE\ntwo\nthree\nfour\nfive\n')
    const closes = Object.entries(closed).map(([id, how]) => ({ id, event: 'close', how, evidence: commit, at: recorded.createdAt }))
    if (closes.length > 0) shop.files.set(`${shopFolder}/ledger/0002.jsonl`, closes.map((one) => `${JSON.stringify(one)}\n`).join(''))
    shop.note('landed', { agent: null, commit, item: 'S1', paths: ['till.txt'], steps: [] })
    return (await shop.review({ ...reading, fix: commit })).text
  }
  // One of seven that one reader found, beside one of another reader's.
  const seven = [1, 2, 3, 4, 5, 6, 7].map((number) => finding(`L-${String(number)}`, 'R1', number === 7 ? { item: 'S1' } : {}))
  const own = await landed([...seven, finding('L-8', 'R2')])
  expect([fixReadingOf(own)?.entries, own.includes('Send R2')]).toEqual([['L-7'], false])
  const ofNobody = await landed([finding('L-1', 'R1'), finding('L-2', 'R1', { item: 'S2' })])
  expect(fixReadingOf(ofNobody)?.entries).toEqual(['L-1'])
  // What the person leaves as it is has no repair that could be read.
  const besideLeft = await landed([finding('L-1', 'R1', { holder: 'person', ruling: 1 }), finding('L-2', 'R1')])
  expect(fixReadingOf(besideLeft)?.entries).toEqual(['L-2'])
  // One that the coordinator closed as fixed by this commit is asked about beside what was given, and no other.
  const three = [finding('L-1', 'R1', { item: 'S1' }), ...['L-2', 'L-3', 'L-4'].map((id) => finding(id, 'R1'))]
  const byHand = await landed(three, { 'L-1': 'fixed', 'L-2': 'fixed', 'L-3': 'not a defect' })
  expect(fixReadingOf(byHand)?.entries).toEqual(['L-1', 'L-2'])

  // What readers of a real work were told was mended, with the findings nobody had given to its writer. The order of the
  // third writer names findings of an earlier reading.
  for (const [stage, given, others, isNamed] of [
    ['slice', ['L-45', 'L-46', 'L-55'], ['L-57'], false],
    ['exercise', ['L-33', 'L-42'], ['L-43'], false],
    ['exercise', ['L-113', 'L-114', 'L-117'], ['L-118', 'L-119', 'L-120'], true],
    ['slice', ['L-121'], ['L-124', 'L-126'], false],
  ] as const) {
    const opened = [...given, ...others].map((id) => finding(id, 'R1'))
    // The first of them was called open before, which took it off its item.
    const [first = ''] = given
    const changes = [...given.map((id) => ({ id, item: 'S1' })), { id: first, item: null }].map((one) => ({ ...one, event: 'change' as const }))
    const shop = project({ ledger: [...opened, ...changes] })
    const built = shop.commit(writersTree, 'till.txt', 'ONE\ntwo\nthree\nfour\nfive\n')
    const work = JSON.parse(shop.files.get(`${shopFolder}/work.json`) ?? '') as Work
    const stages = [{ stage, number: 1, item: 'S1', commit: built, base: shop.read, tree: null, readers: ['R1'] }]
    shop.write('work.json', { ...work, sessions: work.sessions.map((one) => ({ ...one, stages })) })
    shop.report('R1', { commit: built })
    shop.files.set(`${shopFolder}/briefs/R1.md`, 'Agent: R1\nJob: review-code\nItem: S1 · The till\n\n')
    const names = isNamed ? 'Findings: L-44\n' : ''
    shop.files.set(`${shopFolder}/briefs/S1-FIX.md`, `Agent: S1-FIX\nJob: build\nItem: S1 · The till\n${names}\n`)
    shop.commit(writersTree, 'till.txt', 'ONE\nTWO\nthree\nfour\nfive\n')
    const { text } = await shop.review({ stage, fix: 'S1-FIX' })
    expect([others, fixReadingOf(text)?.entries]).toEqual([others, given])
  }
})

test('what was found so far stands in short on a page, which leaves out what the other reader of the part found', async () => {
  const at = recorded.createdAt
  const ruling = { at, options: [], recommended: null, source: 'dialog', withdraws: null, sets: null, note: null, replaces: null }
  const rulings = [
    { ...ruling, number: 1, session: 'shop-1', question: 'Which tea?', answer: 'Green', reach: 'work' },
    { ...ruling, number: 2, session: 'shop-0', question: 'Which till?', answer: 'The old one', reach: 'session' },
  ]
  const ledger = [
    finding('L-1', 'R1', { item: 'S1', class: 'minor' }),
    finding('L-2', 'R2'),
    finding('L-3', 'S1-BUILD', { text: `It is slow.\n${'x'.repeat(300)}` }),
    finding('L-4', 'S1-BUILD'),
    { id: 'L-4', event: 'close', how: 'not a defect', evidence: 'The till is meant to do so' } as Partial<LedgerLine>,
    // Of another part.
    finding('L-5', 'R9'),
    finding('L-7', 'S1-BUILD', { holder: 'person', ruling: 1 }),
    finding('L-8', 'S1-BUILD', { holder: 'person' }),
    finding('L-9', 'S1-BUILD', { item: 'S1' }),
    finding('L-10', 'S1-BUILD'),
    { id: 'L-10', event: 'close', how: 'fixed', evidence: 'pnpm test: 0' } as Partial<LedgerLine>,
    finding('L-11', 'S1-BUILD', { holder: 'nobody', from: 'S1-BUILD 1 B1' }),
  ]
  const wrong = 'It adds up wrong.'
  const lines = {
    'L-1': soFarTexts.finding('L-1', 'minor', wrong, soFarTexts.asked),
    'L-2': soFarTexts.finding('L-2', null, wrong, soFarTexts.open(null)),
    'L-4': soFarTexts.finding('L-4', null, wrong, soFarTexts.closed('not a defect', 'The till is meant to do so')),
    'L-5': soFarTexts.finding('L-5', null, wrong, soFarTexts.open(null)),
    'L-7': soFarTexts.finding('L-7', null, wrong, soFarTexts.letStand(1)),
    'L-8': soFarTexts.finding('L-8', null, wrong, soFarTexts.withPerson),
    // It is the item's and no reader found it, so whoever reads the fix is asked about it.
    'L-9': soFarTexts.finding('L-9', null, wrong, soFarTexts.asked),
    // What was mended is told only where the tree the reader has still holds it.
    'L-10': soFarTexts.finding('L-10', null, wrong, soFarTexts.closed('fixed', 'pnpm test: 0')),
    'L-11': soFarTexts.finding('L-11', null, wrong, soFarTexts.outside),
  }
  for (const [stage, isAlone, shown, kind] of [
    ['slice', true, ['L-1', 'L-4', 'L-7', 'L-8', 'L-9', 'L-11'], 'build'],
    ['exercise', true, ['L-1', 'L-2', 'L-4', 'L-7', 'L-8', 'L-9', 'L-11'], 'build'],
    ['whole', false, ['L-1', 'L-2', 'L-4', 'L-5', 'L-7', 'L-8', 'L-9', 'L-11'], 'build'],
    // The commit of somebody else's change still holds what was mended here.
    ['whole', false, ['L-1', 'L-2', 'L-4', 'L-5', 'L-7', 'L-8', 'L-9', 'L-10', 'L-11'], 'review'],
  ] as const) {
    const shop = project({ ledger, stages: [{ stage, item: isAlone ? 'S1' : 'S9' }] })
    const items = ['S1', 'S9'].map((id) => ({ id, title: 'A part', paths: [], requirements: [], premises: [], ...(id === 'S9' ? { stage: 'whole' } : {}) }))
    shop.write('plan.json', { format: 1, sessions: [], items })
    shop.agent('b1', 'S1-BUILD', { item: 'S1' })
    shop.agent('r9', 'R9', { item: 'S2' })
    shop.write('work.json', { ...(JSON.parse(shop.files.get(`${shopFolder}/work.json`) ?? '') as Work), kind })
    if (isAlone) for (const [id, name] of [['r1', 'R1'], ['r2', 'R2']] as const) shop.agent(id, name, { item: 'S1', tree: null, branch: null })
    shop.files.set(`${shopFolder}/rulings.jsonl`, rulings.map((one) => `${JSON.stringify(one)}\n`).join(''))
    shop.commit(writersTree, 'till.txt', 'ONE\ntwo\nthree\nfour\nfive\n')
    const page = `${folderOf(`${stage}-1`)}/so-far-R1.md`
    await shop.review({ stage, fix: 'S1-FIX' })
    expect([stage, shop.files.get(`${folderOf(`${stage}-1`)}/fix-1.md`)?.includes(soFarTexts.named(page))]).toEqual([stage, true])
    const text = shop.files.get(page) ?? ''
    expect([stage, Object.entries(lines).flatMap(([id, line]) => (text.includes(`- ${line}\n`) ? [id] : []))]).toEqual([stage, shown])
    expect([stage, kind, text.includes(`\n${soFarTexts.cut(kind === 'build')}\n`)]).toEqual([stage, kind, true])
    // A long text is one line and is cut.
    expect([stage, /^- L-3: "It is slow\.\\nx{150,}… · open$/m.test(text)]).toEqual([stage, true])
    expect([text.includes(readerTexts.ruling(1, 'Which tea?', 'Green', null)), text.includes('Which till?')]).toEqual([true, false])

    // It is written anew with each such message.
    shop.files.set(`${shopFolder}/ledger/0002.jsonl`, `${JSON.stringify({ at, ...finding('L-6', 'S1-BUILD') })}\n`)
    shop.commit(writersTree, 'till.txt', 'ONE\nTWO\nthree\nfour\nfive\n')
    await shop.review({ stage, fix: 'S1-FIX' })
    expect([stage, shop.files.get(page)?.includes('- L-6: ')]).toEqual([stage, true])
  }
})

test('the order of a reader names what was found so far in its last block, and that of whoever tries the work out does not', async () => {
  const shop = project({ stages: [], ledger: [finding('L-1', 'S1-BUILD')] })
  const flow = 'wait for a boat, and get it'
  const items = ['S1', 'S2'].map((item) => {
    const paths = [`${item}.ts`]
    const landed = shop.commit('/shop', `${item}.ts`, 'one\n')
    shop.note('landed', { agent: null, commit: landed, item, paths, steps: [] })
    return { id: item, title: 'A part', paths, requirements: [], premises: [], flows: [flow], landed }
  })
  shop.write('plan.json', { format: 1, sessions: [], items })
  shop.agent('b1', 'S1-BUILD', { item: 'S1' })
  for (const stage of ['whole', 'exercise'] as const) {
    const { text, exitCode } = await shop.review({ stage })
    expect([stage, exitCode, text]).toEqual([stage, 0, expect.stringContaining(`${stage}-1`)])
    const own = shop.stages().find((one) => one.stage === stage)?.readers ?? []
    expect([stage, own.length > 0]).toEqual([stage, true])
    for (const name of own) {
      const page = `${folderOf(`${stage}-1`)}/so-far-${name}.md`
      const order = shop.files.get(`${shopFolder}/briefs/${name}.md`) ?? ''
      // The comma in its name parts nothing.
      expect([name, order.includes(`${readerTexts.flows([`"${flow}"`])}\n`)]).toEqual([name, true])
      const last = order.split('\n## ').at(-1) ?? ''
      const isTold = stage === 'whole'
      expect([name, last.includes(soFarTexts.named(page)), shop.files.has(page)]).toEqual([name, isTold, isTold])
    }
  }
})

test('where the tree of the readers is gone, the next fix has it made anew', async () => {
  const shop = project({ stages: [{ fixes: 1 }] })
  shop.git('/shop', 'worktree', 'remove', tree)
  const fix = shop.commit('/shop', 'till.txt', 'ONE\ntwo\nthree\nfour\nfive\n')
  shop.note('landed', { agent: null, commit: fix, item: 'S1', paths: ['till.txt'], steps: [] })
  shop.files.set(`${shopFolder}/ledger/0001.jsonl`, `${JSON.stringify({ at: recorded.createdAt, ...finding('L-1', 'R1', { item: 'S1' }) })}\n`)
  expect((await shop.review({ ...reading, fix })).exitCode).toBe(0)
  expect(shop.hasTree()).toBe(true)
})

test("for a fix of the coordinator's the readers' tree goes on to it, once each of them has reported", async () => {
  const shop = project({ stages: [{ endedAt: recorded.createdAt }] })
  shop.git('/shop', 'worktree', 'remove', tree)
  // One of the coordinator's was taken back again.
  const gone = shop.commit('/shop', 'gone.txt', 'gone\n')
  const revert = shop.commit('/shop', 'gone.txt', '')
  // Two commits of the coordinator's for one item, with somebody's landing between them.
  const first = shop.commit('/shop', 'till.txt', 'ONE\ntwo\nthree\nfour\nfive\n')
  const between = shop.commit('/shop', 'other.txt', 'landed\n')
  const last = shop.commit('/shop', 'till.txt', 'ONE\nTWO\nthree\nfour\nfive\n')
  for (const commit of [gone, first, last]) shop.note('landed', { agent: null, commit, item: 'S1', paths: ['till.txt'], steps: [] })
  shop.note('undone', { landing: gone, revert, item: 'S1' })
  // R1 was shown the landing between them for a finding of another item, and nothing of the first.
  const reads = (id: string, name: string, commit: string, round: number): void => {
    shop.report(name, { commit }, round)
    shop.agent(id, name, { tree: null, branch: null, rounds: round })
  }
  reads('r1', 'R1', between, 2)
  shop.agent('r9', 'R9', { item: 'S1', tree: null, branch: null })
  // The first of the two has closed the finding, and nobody was asked about the other yet.
  const lines = [
    finding('L-1', 'R1', { item: 'S1' }),
    finding('L-2', 'R2', { item: 'S1' }),
    { id: 'L-1', event: 'close', how: 'fixed', evidence: first.slice(0, 7) } as Partial<LedgerLine>,
    // The same matter as somebody else found it, closed by the same landing, and one of an earlier fix.
    finding('L-3', 'S1-BUILD', { item: 'S1' }),
    { id: 'L-3', event: 'close', how: 'fixed', evidence: first.slice(0, 7) } as Partial<LedgerLine>,
    // One that a reader of another stage is to answer for.
    finding('L-5', 'R9', { item: 'S1', stage: 'slice' }),
    { id: 'L-5', event: 'close', how: 'fixed', evidence: first.slice(0, 7) } as Partial<LedgerLine>,
    finding('L-4', 'S1-BUILD'),
    { id: 'L-4', event: 'close', how: 'fixed', evidence: 'by ' + between.slice(0, 7) } as Partial<LedgerLine>,
  ]
  shop.files.set(`${shopFolder}/ledger/0001.jsonl`, lines.map((one) => `${JSON.stringify({ at: recorded.createdAt, ...one })}\n`).join(''))

  shop.running.push({ id: 'r2', status: 'running', type: 'orchestra:reviewer' })
  expect(await shop.review({ ...reading, fix: last })).toEqual({ text: texts.stillRead('whole-1', ['R2'], []), exitCode: 1 })
  expect(shop.hasTree()).toBe(false)
  shop.running.length = 0

  const answer = await shop.review({ ...reading, fix: last })
  expect([answer.exitCode, shop.stages()[0]?.endedAt, shop.stages()[0]?.fixes]).toEqual([0, undefined, 2])
  for (const part of [texts.openAgain('whole-1'), 'Send R1', 'Findings: L-1', 'Send R2', 'Findings: L-2']) expect(answer.text).toContain(part)
  // The first of the two closed the finding, and whether it is mended is what R1 is asked.
  const page = shop.files.get(`${folderOf('whole-1')}/so-far-R1.md`) ?? ''
  const states = { 'L-1': soFarTexts.asked, 'L-2': soFarTexts.open('S1'), 'L-3': soFarTexts.asked, 'L-5': soFarTexts.byThisFix }
  for (const [id, state] of Object.entries(states)) expect(page).toContain(`- ${soFarTexts.finding(id, null, 'It adds up wrong.', state)}\n`)
  // What an earlier fix mended is not in their tree any more.
  expect(page).not.toContain('L-4')
  expect(shop.files.get(`${folderOf('whole-1')}/fix-1.md`)).toContain(`\n- ${fixMessageTexts.finding('L-1', null, 'It adds up wrong.')}\n`)
  const change = (commit: string, line: string): string => `commit ${commit}\ndiff --git a/till.txt b/till.txt\n-${line}\n+${line.toUpperCase()}\n`
  expect(shop.files.get(`${folderOf('whole-1')}/fix-1.diff`)).toBe(change(first, 'one') + change(last, 'two'))
  expect(shop.files.get(`${tree}/till.txt`)).toBe('ONE\nTWO\nthree\nfour\nfive\n')

  // Once both have read it R1 is not asked about a closed finding again, and for R2 there is nothing new.
  reads('r1', 'R1', last, 3)
  reads('r2', 'R2', last, 2)
  expect(await shop.review({ ...reading, fix: last })).toEqual({ text: `R2: ${texts.readBefore(last)}`, exitCode: 1 })

  // What a reader changed there by mistake does not keep the next fix out.
  shop.files.set(`${tree}/till.txt`, 'mine\n')
  const third = shop.commit('/shop', 'till.txt', 'ONE\nTWO\nTHREE\nfour\nfive\n')
  shop.note('landed', { agent: null, commit: third, item: 'S1', paths: ['till.txt'], steps: [] })
  // R2 still has an open finding, so R1 is left alone.
  expect((await shop.review({ ...reading, fix: third })).text).not.toContain('Send R1')
  expect(shop.files.get(`${tree}/till.txt`)).toBe('ONE\nTWO\nTHREE\nfour\nfive\n')

  // Until R2 has reported on that one, the tree moves on to no other fix, but where the message for it was never sent.
  const fourth = shop.commit('/shop', 'till.txt', 'ONE\nTWO\nTHREE\nFOUR\nfive\n')
  shop.note('landed', { agent: null, commit: fourth, item: 'S1', paths: ['till.txt'], steps: [] })
  const next = () => shop.review({ ...reading, fix: fourth })
  const early = await next()
  expect([early.exitCode, early.text.includes(texts.otherFix('whole-1', third, ['R2']))]).toEqual([1, true])
  expect((await shop.review({ ...reading, fix: third })).exitCode).toBe(0)
  const headOf = (): string => shop.made.run(tree, ['rev-parse', 'HEAD']).stdout.trim()
  expect(headOf()).toBe(third)
  shop.state.set('passOnce', 'it was never sent')
  shop.state.set('heldWork', 'shop')
  expect([(await next()).exitCode, headOf()]).toEqual([0, fourth])
  const fifth = shop.commit('/shop', 'till.txt', 'ONE\nTWO\nTHREE\nFOUR\nFIVE\n')
  reads('r2', 'R2', fourth, 3)
  // Of two that are prepared at once the first one goes.
  const sixth = shop.commit('/shop', 'other.txt', 'more\n')
  for (const commit of [fifth, sixth]) shop.note('landed', { agent: null, commit, item: 'S1', paths: ['till.txt'], steps: [] })
  const { process } = shop.$
  // A digest is worked out beside the program, so the other call goes on while git moves the tree.
  const moves: typeof process.run = async (command, options) => {
    if (options?.cwd === tree && !command.includes('rev-parse')) for (let turn = 0; turn < 50; turn += 1) await keyOf(tree)
    return process.run(command, options)
  }
  Object.assign(shop.$, { process: { ...process, run: moves } })
  const both = await Promise.all([fifth, sixth].map((fix) => shop.review({ ...reading, fix })))
  expect([both.map(({ exitCode }) => exitCode), headOf()]).toEqual([[0, 1], fifth])
})

test('whoever read an item answers by a message for what it was given since, and its landing takes that answer', async () => {
  const shop = `${data}/shop`
  const later = { statement: 'A boat comes back on the Thursday.', source: 'derived: nobody keeps one longer', proof: 'node --test ends with 0', kind: 'test' }
  for (const [name, isChanged, isLanded] of [['as it was read', false, false], ['changed since', true, false], ['landed', false, true]] as const) {
    const made = await reviewed({ plan: { items: [planned('S1', 'The till')] } })
    await made.read(['R1', 'R2'], await made.build('S1-BUILD'))
    // Of the two R2 answers for the requirements.
    const order = `${shop}/briefs/R2.md`
    made.files.set(order, `${made.files.get(order) ?? ''}## ${briefTexts.requirements}\n\n- ${briefTexts.requirement('REQ-9', 'It is a till.', 'sentence 1', 'x')}\n\n`)
    const land = () => made.call('land', { agent: 'S1-BUILD' })
    if (isLanded) expect((await land()).exitCode).toBe(0)
    expect((await made.call('plan', { items: [{ id: 'S1', requirements: [later] }] })).exitCode).toBe(0)
    if (isChanged) made.further('S1-BUILD', 'by Thursday')
    const missing = async () => {
      if (isLanded) return (await findUnreadItems(made.$, made.scope, await readStand(made.$, shop)))[0]?.gap ?? null
      return (await lookAhead(made.$, made.scope, shop, [{ item: 'S1', name: 'S1-BUILD' }], false)).landings?.get('S1')?.gap ?? null
    }
    const given = { kind: 'unread', item: 'S1', stage: 'slice', given: ['REQ-1'] }
    expect([name, await missing()]).toEqual([name, isChanged ? { kind: 'changed', item: 'S1' } : given])

    const tip = isLanded ? made.git('/shop', 'rev-parse', 'shop-1') : made.git(made.treeOf('S1-BUILD'), 'rev-parse', 'HEAD')
    const call = { stage: 'slice', fix: isLanded ? tip : 'S1-BUILD' }
    const { exitCode, text } = await made.call('review', call)
    const message = fixReadingOf(text)
    expect([name, exitCode, text.match(/^Send \S+/gm)]).toEqual([name, 0, ['Send R2']])
    expect(message).toMatchObject({ commit: tip, entries: [], requirements: ['REQ-1'] })
    const page = made.files.get(/`([^`]+fix-\d+\.md)`/.exec(text)?.[1] ?? '') ?? ''
    expect(page.startsWith(`${fixMessageTexts.asksGiven(!isChanged)}\n\n`)).toBe(true)
    expect(page).toContain(later.statement)
    // The lists for new code hold for what is new.
    expect(page.includes(questionTexts.shown)).toBe(isChanged)
    expect(made.files.get(message?.diff ?? '')).toContain(isChanged ? '+by Thursday' : '+S1-BUILD')

    await made.readAgain('R2', tip, [])
    const path = 'reports/R2.2.json'
    const report = JSON.parse(made.files.get(`${shop}/${path}`) ?? '') as object
    made.write(path, { ...report, requirements: [{ id: 'REQ-1', verdict: 'met', evidence: 'Line 1.' }] })
    expect([name, await missing()]).toEqual([name, null])
    // It was no round of repairs, and nobody is asked twice.
    const stand = await readStand(made.$, shop)
    expect([countRounds('S1', stand, 'part'), (await made.call('review', call)).text]).toEqual([0, texts.noFindings('slice')])
    if (!isLanded) expect((await land()).exitCode).toBe(0)
  }

  // Where that reader is gone, a new one reads all of the item, also behind a message that reached nobody.
  const made = await reviewed()
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.call('plan', { items: [{ id: 'S1', requirements: [later] }] })
  await made.call('review', { stage: 'slice', fix: 'S1-BUILD' })
  const reader = JSON.parse(made.files.get(`${shop}/agents/R1.json`) ?? '') as Helper
  made.write('agents/R1.json', { ...reader, report: 'reports/R1.1.json' })
  made.state.set('passOnce', 'Its checks passed.')
  const { exitCode, text } = await made.call('review', { stage: 'slice', item: 'S1' })
  const [, name = ''] = /"name": "([^"]+)"/.exec(text) ?? []
  expect([exitCode, made.files.get(`${shop}/briefs/${name}.md`)?.includes(later.statement)]).toEqual([0, true])
})

test('what somebody found who tried out another part stands in the one question on the part it lies in', async () => {
  const made = await reviewed({ answers: [coveredTexts.accept] })
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1')
  await made.read(['X2'], made.git('/shop', 'rev-parse', 'HEAD'), { stage: 'exercise', item: 'S2', job: 'exercise' })
  await made.find('L-2', 'X2', { stage: 'exercise' })
  // Each of the two finders read one of the two repairs.
  await made.readAgain('R1', made.further('S1-BUILD', 'once'), ['L-1'], 'open')
  await made.readAgain('X2', made.further('S1-BUILD', 'twice'), ['L-2'], 'open')
  const facts = { job: 'fix', item: planned('S1', 'The till'), folder: shopFolder, scope: made.scope, input: { job: 'fix', item: 'S1' } }
  const refuses = () => fixRefusal(made.$).ask(facts as unknown as RefusalFacts)
  const lines = ['L-1', 'L-2'].map((id) => coveredTexts.left(`The sum is off (${id})`, id))
  const question = { head: coveredTexts.asks('S1', 'The till', 2), lines, rest: null, unweighed: [] }
  expect(await refuses()).toBe(coveredTexts.toWord('S1', 'L-3', question))
  expect([await refuses(), await refuses()]).toEqual([coveredTexts.accepted('S1', 1), null])
  expect(made.asked).toEqual([[question.head, coveredTexts.still, ...lines, coveredTexts.means].join('\n')])
})

test('a file that cannot be read stops the call, and no tree goes or moves on', async () => {
  const [started, log, order] = [`${data}/started/r2.json`, `${shopFolder}/log/0001.jsonl`, `${shopFolder}/briefs/R4.md`]
  for (const [isEnd, path] of [
    // Who runs behind it may be the reader.
    [true, started],
    [false, started],
    // It may be for who took up the work of a reader and is at it.
    [true, order],
    // It may hold an earlier commit of the fix.
    [false, log],
  ] as const) {
    const shop = project({ ledger: ofFix })
    const fix = shop.commit('/shop', 'till.txt', 'ONE\n')
    if (path === order) shop.files.set(order, 'Agent: R4\nSucceeds: R2\n')
    if (path === started) shop.running.push({ id: 'r2', status: 'running', type: 'orchestra:reviewer' })
    const { fs } = shop.$
    const read = (one: string) => (one === path ? Promise.reject(new Error('EBUSY: failed: EBUSY')) : fs.read(one))
    Object.assign(shop.$, { fs: { ...fs, read } })
    const { text, exitCode } = await shop.review(isEnd ? closing : { ...reading, fix })
    expect([isEnd, exitCode === 0, text.includes(path)]).toEqual([isEnd, false, true])
    expect([shop.hasTree(), shop.made.run(tree, ['rev-parse', 'HEAD']).stdout.trim()]).toEqual([true, shop.read])
  }
})

test('a fix that nobody can read now is named with the reason, and nothing is prepared', async () => {
  const fixed = (shop: Project) => shop.commit(writersTree, 'till.txt', 'ONE\n')
  for (const [name, input, given, arrange, says] of [
    // Of two fixes sent within one round the reader would answer one.
    [
      'the finder still reads',
      reading,
      {},
      (shop) => {
        fixed(shop)
        shop.running.push({ id: 'r1', status: 'running', type: 'orchestra:reviewer' })
      },
      texts.finderReads(['R1'], []),
    ],
    [
      'the writer still works',
      reading,
      {},
      (shop) => shop.running.push({ id: 'w1', status: 'running', type: 'orchestra:writer' }),
      texts.runs('S1-FIX'),
    ],
    ['the fix has nothing in it', reading, {}, () => undefined, `R1: ${texts.nothingNew('S1-FIX')}`],
    ['its tree went', reading, {}, (shop) => { shop.git('/shop', 'worktree', 'remove', writersTree); }, texts.treeGone('S1-FIX')],
    ['nobody found it', reading, { ledger: ofFix.slice(1) }, fixed, texts.noFindings('whole')],
    ['neither an agent nor a commit', { ...reading, fix: 'S7-FIX' }, {}, () => undefined, texts.noFix('S7-FIX')],
    ['nothing was read at that stage', { ...reading, stage: 'final' }, {}, () => undefined, texts.noStage('final')],
    ['what was read is in no commit', reading, { stages: [{ commit: null, base: null, tree: 'copy' }] }, fixed, texts.noCommit],
  ] as readonly (readonly [string, JsonObject, Given, (shop: Project) => unknown, string])[]) {
    const shop = project({ ledger: ofFix, ...given })
    await arrange(shop)
    const before = [...shop.files.keys()]
    expect([name, await shop.review(input)]).toEqual([name, { text: says, exitCode: 1 }])
    expect([name, [...shop.files.keys()]]).toEqual([name, before])
  }
})

// A requirement that comes with a repair

/** What `end` still asks for of the readings, or `null`. */
async function owedAtEnd(made: Reviewed): Promise<string | null> {
  const [part] = reviewParts(made.$)
  const facts = { call: made.scope, folder: shopFolder, session: { name: 'shop-1', end: null } } as unknown as EndFacts
  return part?.kind === 'bar' ? part.ask(facts) : 'no bar'
}
const wish = { statement: 'A sum below nothing is refused.', source: 'derived: nobody owes less than nothing', proof: 'node --test ends with 0', kind: 'test' }
const oneItem = { plan: { items: [planned('S1', 'The till')] } }
const giveMore = async (made: Reviewed): Promise<void> => {
  expect(await made.call('plan', { items: [{ id: 'S1', requirements: [wish] }] })).toMatchObject({ exitCode: 0 })
}
/** The reader's last report with a verdict on the requirement, as `report` takes it where the message names it. */
const answer = (made: Reviewed, name: string): void => {
  const path = `reports/${name}.2.json`
  const report = JSON.parse(made.files.get(`${shopFolder}/${path}`) ?? '') as object
  made.write(path, { ...report, requirements: [{ id: 'REQ-1', verdict: 'met', evidence: 'Line 4.' }] })
}

test('a requirement that comes with a repair is read with that repair, and by a further reader only where nobody answered for it', async () => {
  const repaired = async () => {
    const made = await reviewed(oneItem)
    await made.read(['R1', 'R2'], await made.change('src/S1.ts'))
    await made.find('L-1', 'R1')
    await made.find('L-2', 'R2')
    await giveMore(made)
    // By the time of its commit a landing closes what was given before.
    await made.pass()
    made.made.clock.now = Date.parse(made.now())
    const older = await made.change('src/S1.ts', 'S1', 'mended\n')
    const repair = await made.change('src/S1.ts', 'S1', 'mended and refused\n')
    return { made, older, repair }
  }
  // The commit that meets it may be the later one.
  const { made: early, older } = await repaired()
  const before = fixReadingOf((await early.call('review', { stage: 'slice', item: 'S1', fix: older })).text)
  expect([before?.commit, before?.requirements]).toEqual([older, undefined])

  for (const [name, answers, isOwed] of [['nobody', [], true], ['the first', ['R1'], false], ['the second', ['R2'], false]] as const) {
    const { made, repair } = await repaired()
    const { text } = await made.call('review', { stage: 'slice', item: 'S1', fix: repair })
    const asked = text.split(/(?=^Send )/m).filter((part) => part.startsWith('Send ')).map((part) => fixReadingOf(part)?.requirements)
    expect([name, asked]).toEqual([name, [['REQ-1'], ['REQ-1']]])
    const pages = [...text.matchAll(/`([^`]+\.md)`/g)].map(([, path = '']) => made.files.get(path))
    for (const page of pages) expect(page).toContain(`\n- ${briefTexts.requirement('REQ-1', wish.statement, wish.source, `test: ${wish.proof}`)}\n`)
    await made.readAgain('R1', repair, ['L-1'])
    // Nobody further is asked for while a finder is still to read the repair, since that one can answer for both.
    const waits = coveredTexts.gap({ kind: 'changed', item: 'S1', ids: ['L-2'] }, { by: repair })
    expect([name, await owedAtEnd(made)]).toEqual([name, coveredTexts.stays('shop-1', [waits, coveredTexts.enough])])
    await made.readAgain('R2', repair, ['L-2'])
    for (const one of answers) answer(made, one)
    const given = coveredTexts.gap({ kind: 'unread', item: 'S1', stage: 'slice', given: ['REQ-1'] }, { by: repair })
    expect([name, await owedAtEnd(made)]).toEqual([name, isOwed ? coveredTexts.stays('shop-1', [given, coveredTexts.enough]) : null])
  }
})

test("a writer's repair that a requirement came with lands once its finder answered for both", async () => {
  const made = await reviewed(oneItem)
  await made.read(['R1'], await made.build('S1-BUILD'))
  await made.find('L-1', 'R1')
  await giveMore(made)
  const repair = made.further('S1-BUILD', 'mended')
  const { text } = await made.call('review', { stage: 'slice', item: 'S1', fix: 'S1-BUILD' })
  expect(fixReadingOf(text)).toMatchObject({ entries: ['L-1'], requirements: ['REQ-1'] })
  await made.readAgain('R1', repair, ['L-1'])
  expect((await made.call('land', { agent: 'S1-BUILD' })).exitCode).toBe(1)
  answer(made, 'R1')
  expect(await made.call('land', { agent: 'S1-BUILD' })).toMatchObject({ exitCode: 0 })
})
