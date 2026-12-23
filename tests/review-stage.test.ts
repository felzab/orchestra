// How a stage of the review is closed, and what its session says while one is open.
import type { AgentStatus, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, LedgerLine, SessionStage, Work } from '../mod/core/records.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { stageParts } from '../mod/ops/end-stages.ts'
import { review } from '../mod/ops/review.ts'
import { frozenTexts as texts } from '../mod/text/frozen-copy.ts'
import { agentFiles, callOf, cutAt, data, inProject, makeCaller, me, recorded, run, worked } from './caller.ts'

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
  const $ = { ...engine.$, agent: { list: () => Promise.resolve(running) } } as unknown as EngineInterface
  return {
    ...engine,
    ...{ $, git, commit, read, write, agent, reader, report, judge, note, running },
    review: (input: JsonObject) =>
      answerCall($, { operations: [review($, { parts: [], rules: [] })], holds: [] }, callOf('review', 'coordinator', input), run),
    end: () => answerCall($, { operations: [end($, stageParts($))], holds: [] }, callOf('end', 'coordinator'), run),
    stages: () => (JSON.parse(files.get(`${shopFolder}/work.json`) ?? '') as Work).sessions[0]?.stages ?? [],
    hasTree: () => made.checkouts().some(({ path }) => path === tree),
  }
}
type Project = ReturnType<typeof project>

const closing = { stage: 'whole', end: true } as const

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
    ['what one left was given to nobody', {}, leaves, texts.notRead('whole', [{ of: 'R1', what: 'S4' }])],
    ['the same at "normal"', { way: 'normal' }, leaves, null],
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
    stages: [{}, { number: 2, tree: null }, { number: 3, readers: ['R9'], tree: 'copy' }, { stage: 'slice', tree: null }],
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

test('a session does not end while a stage is open, and names it', async () => {
  const shop = project()
  const open = await shop.end()
  expect(open).toEqual({ text: texts.sessionStaysOpen('shop-1', ['whole-1']), exitCode: 1 })
  await shop.review(closing)
  expect((await shop.end()).exitCode).toBe(0)
})
