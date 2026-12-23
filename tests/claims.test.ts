// Which writer holds a path: its first change claims it, another writer's is refused, and the claim ends or changes hands.
// Each write goes through the handler of Claude Code's tools, in a made-up repository in which both writers have a tree.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper } from '../mod/core/records.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { makeScope } from '../mod/events/session.ts'
import { endClaims, takeClaims } from '../mod/io/claims.ts'
import { readOpen } from '../mod/io/ledger.ts'
import { agentFiles, data, faultsIn, held, logged, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import type { Given } from './engine.ts'
import { makeGit } from './git.ts'

const shop = `${data}/shop`
const treeOf = (agentId: string): string => `/shop/.claude/worktrees/agent-${agentId}`
const first = `${treeOf('a1')}/src/a.ts`
const second = `${treeOf('a2')}/src/a.ts`

/** What is set about an agent beside its record: whether it runs, and what is changed in its entry of `started/`. */
interface Agent {
  readonly record?: Partial<Helper>
  readonly runs?: boolean
  readonly type?: string
}

/** `S1-BUILD` (a1) and `S2-BUILD` (a2) in `/shop`, each running in a tree of its own unless it is said, and their git. */
function shopOf({ a1 = {}, a2 = {}, given = {} }: { a1?: Agent; a2?: Agent; given?: Given } = {}) {
  const agents = [
    { id: 'a1', name: 'S1-BUILD', ...a1 },
    { id: 'a2', name: 'S2-BUILD', ...a2 },
  ]
  const files = agents.flatMap(({ id, name, record, type = 'orchestra:writer' }) =>
    Object.entries(agentFiles(id, name, record)).map(([path, text]) => [
      path,
      path.includes('/started/') ? JSON.stringify({ ...(JSON.parse(text) as object), type }) : text,
    ]),
  )
  const work = worked(me)
  const engine = makeCaller({
    ...given,
    files: { ...work.files, ...(Object.fromEntries(files) as Record<string, string>), ...given.files },
  })
  const git = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
    ...agents.map(({ id }) => ['worktree', 'add', '-b', `worktree-agent-${id}`, treeOf(id)]),
  ]) {
    expect([args, git.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  const list = () =>
    Promise.resolve(
      agents.map(({ id, type = 'orchestra:writer', runs = true }) => ({
        id,
        type,
        status: runs ? 'running' : 'completed',
      })),
    )
  const { $, ...rest } = withGit(engine, git)
  return {
    ...rest,
    git,
    $: { ...$, plugin: { root: '/plugins/orchestra' }, agent: { list } } as unknown as EngineInterface,
  }
}
type Shop = ReturnType<typeof shopOf>

/** What the write comes to: the refusal, or `goes on`. */
async function write(shop: Shop, agentId: string, path: string, tool = 'Write'): Promise<string> {
  // A relative path counts from the agent's own folder.
  const session = { ...shop.$.session, cwd: () => Promise.resolve(treeOf(agentId)) }
  const $ = { ...shop.$, session }
  const field = tool === 'NotebookEdit' ? 'notebook_path' : 'file_path'
  const e = { tool, tool_use_id: 'u1', agentId, [field]: path } as unknown as ToolCallInput
  const { deny } = await answerFileCall($, e, { ...run, goOn: () => Promise.resolve({ result: 'done' }) })
  return deny ?? 'goes on'
}

/** Each open claim of a work, as its path and its holder. */
async function claimsIn({ $ }: Shop, work = 'shop'): Promise<string[]> {
  const { items } = await readOpen($, await makeScope($, run), work)
  return items.filter(({ kind }) => kind === 'claim').map(({ text, holder }) => `${text} ${holder}`)
}

const refusalOf = (path: string, holder: string): unknown =>
  expect.stringContaining(`The agent "${holder}" holds \`${path}\` until its work lands or is discarded`)

test('a writer claims a path once, however it is spelled and by whichever tool, and a new one as it is named', async () => {
  const shop = shopOf({ given: { links: { [`${treeOf('a1')}/lib`]: `${treeOf('a1')}/src` } } })
  // A link leads to a folder that is there.
  shop.files.set(`${treeOf('a1')}/src/b.ts`, '')
  for (const [tool, path] of [
    ['Write', first],
    ['Edit', first],
    ['NotebookEdit', first],
    ['Edit', 'src/a.ts'],
    ['Edit', `${treeOf('a1')}/src/../src/a.ts`],
    ['Edit', `${treeOf('a1')}/lib/a.ts`],
  ] as const) {
    expect([path, await write(shop, 'a1', path, tool)]).toEqual([path, 'goes on'])
    expect(await claimsIn(shop)).toEqual(['src/a.ts S1-BUILD'])
  }
  expect(await write(shop, 'a1', `${treeOf('a1')}/neu/Büro [1].ts`)).toBe('goes on')
  expect(await claimsIn(shop)).toEqual(['src/a.ts S1-BUILD', 'neu/Büro [1].ts S1-BUILD'])
})

test("a second writer's change of a held path is refused with the holder's name, and the ledger stays as it was", async () => {
  for (const [what, path, a1, a2] of [
    ['a holder that runs', 'src/a.ts', {}, {}],
    ['a picture', 'art/logo.png', {}, {}],
    ['a successor that holds what the second writer once held', 'src/a.ts', { record: { succeeds: 'S2-BUILD' } }, {}],
    ['an earlier agent that was started again', 'src/a.ts', {}, { record: { succeeds: 'S1-BUILD' } }],
  ] as const) {
    const shop = shopOf({ a1, a2 })
    expect(await write(shop, 'a1', `${treeOf('a1')}/${path}`)).toBe('goes on')
    const answer = await write(shop, 'a2', `${treeOf('a2')}/${path}`)
    expect([what, answer]).toEqual([what, refusalOf(path, 'S1-BUILD')])
    expect([what, await claimsIn(shop)]).toEqual([what, [`${path} S1-BUILD`]])
  }

  // Whether the holder is done is not known, so it counts as at work.
  const shut = shopOf({ a1: { runs: false } })
  await write(shut, 'a1', first)
  shut.files.set(`${shop}/agents/S1-BUILD.json`, '{"name":')
  expect(await write(shut, 'a2', second)).toEqual(refusalOf('src/a.ts', 'S1-BUILD'))
})

test('of two first changes of one path at once one claims it, and the other is refused', async () => {
  const shop = shopOf()
  // Each look at the ledger takes a while, so that without a queue the second begins before the first has claimed. A hash
  // is worked out beside the program, as a file is read, where a settled promise would let nobody else go on.
  const list = async (path: string) => {
    for (let step = 0; path.endsWith('/ledger') && step < 20; step += 1) await keyOf(path)
    return shop.$.fs.list(path)
  }
  const slow = { ...shop, $: { ...shop.$, fs: { ...shop.$.fs, list } } as unknown as EngineInterface }
  const answers = await Promise.all([write(slow, 'a1', first), write(slow, 'a2', second)])
  // Whichever came first holds it.
  const [holder = ''] = (await claimsIn(shop)).map((claim) => claim.replace('src/a.ts ', ''))
  expect(await claimsIn(shop)).toEqual([`src/a.ts ${holder}`])
  expect(answers).toContain('goes on')
  expect(answers).toContainEqual(refusalOf('src/a.ts', holder))
})

test("a runner's change, one of an agent without an order and one outside the tree go on and claim nothing", async () => {
  for (const [what, a2, path] of [
    ['a runner', { type: 'orchestra:runner' }, second],
    ['no order', {}, second],
    ['its scratch folder', {}, '/home/ada/.cache/orchestra/shop/shop-1/scratch/S2-BUILD/src/a.ts'],
  ] as const) {
    const shop = shopOf({ a2 })
    await write(shop, 'a1', first)
    if (what === 'no order') shop.files.delete(`${data}/started/a2.json`)
    expect([what, await write(shop, 'a2', path)]).toEqual([what, 'goes on'])
    expect([what, await claimsIn(shop)]).toEqual([what, ['src/a.ts S1-BUILD']])
  }
})

test('a claim that outlived a holder with neither tree nor branch gives way to the next writer', async () => {
  const shop = shopOf({ a1: { runs: false, record: { state: 'reported' } } })
  await write(shop, 'a1', first)
  for (const args of [
    ['worktree', 'remove', '--force', treeOf('a1')],
    ['branch', '-D', 'worktree-agent-a1'],
  ]) {
    expect([args, shop.git.run('/shop', args).exitCode]).toEqual([args, 0])
  }
  expect(await write(shop, 'a2', second)).toBe('goes on')
  expect(await claimsIn(shop)).toEqual(['src/a.ts S2-BUILD'])
})

test('while the session is unchecked a change of a held path goes on and is logged, and the first writer keeps it', async () => {
  const shop = shopOf()
  await write(shop, 'a1', first)
  // `override` passes a refusal of the coordinator's own call alone.
  shop.state.set('passOnce', 'the person agreed')
  expect(await write(shop, 'a2', second)).toEqual(refusalOf('src/a.ts', 'S1-BUILD'))
  shop.state.set('uncheckedSession', 'shop-1')
  shop.state.set('heldWork', 'shop')
  expect(await write(shop, 'a2', second)).toBe('goes on')
  expect(logged(shop).filter((kind) => kind === 'unchecked')).toHaveLength(1)
  expect(await claimsIn(shop)).toEqual(['src/a.ts S1-BUILD'])
})

test('where a line of the ledger cannot be read a change goes on unclaimed with one fault, and a held path stays refused', async () => {
  const shop = shopOf()
  await write(shop, 'a1', first)
  const path = `${data}/shop/ledger/0001.jsonl`
  const damaged = `${shop.files.get(path) ?? ''}{"id":\n`
  shop.files.set(path, damaged)
  expect(await write(shop, 'a2', `${treeOf('a2')}/src/b.ts`)).toBe('goes on')
  expect(faultsIn(shop)).toHaveLength(1)
  expect(await write(shop, 'a2', second)).toEqual(refusalOf('src/a.ts', 'S1-BUILD'))
  expect(shop.files.get(path)).toBe(damaged)
})

test("the claims of an agent stand in its own work's ledger, also once the conversation works on another", async () => {
  const other = { ...recorded, name: 'bakery', sessions: recorded.sessions }
  const theirs = {
    id: 'L-1',
    at: recorded.createdAt,
    event: 'open',
    kind: 'claim',
    text: 'src/a.ts',
    holder: 'S9-BUILD',
  }
  const line = `${JSON.stringify(theirs)}\n`
  const shop = shopOf({
    a1: { runs: false },
    a2: { record: { succeeds: 'S1-BUILD' } },
    given: {
      files: { [`${data}/bakery/work.json`]: JSON.stringify(other), [`${data}/bakery/ledger/0001.jsonl`]: line },
    },
  })
  await write(shop, 'a1', first)
  shop.files.set(held, JSON.stringify({ conversation: me, title: null, work: 'bakery' }))
  // The taking over at the start of S2-BUILD was cut short, so its first change makes up for it.
  expect(await write(shop, 'a2', second)).toBe('goes on')
  expect(await write(shop, 'a2', `${treeOf('a2')}/src/b.ts`)).toBe('goes on')
  expect(await claimsIn(shop)).toEqual(['src/a.ts S2-BUILD', 'src/b.ts S2-BUILD'])
  expect(shop.files.get(`${data}/bakery/ledger/0001.jsonl`)).toBe(line)
})

test("the claims of an agent end once its work landed or was discarded, or it ended with nothing, and no other's do", async () => {
  for (const [why, isGone] of [
    ['landed', false],
    ['discarded', false],
    ['ended', false],
    ['ended', true],
  ] as const) {
    const shop = shopOf()
    for (const name of ['a.ts', 'b.ts']) await write(shop, 'a1', `${treeOf('a1')}/src/${name}`)
    await write(shop, 'a2', `${treeOf('a2')}/src/c.ts`)
    if (isGone) {
      shop.git.run('/shop', ['worktree', 'remove', '--force', treeOf('a1')])
      shop.git.run('/shop', ['branch', '-D', 'worktree-agent-a1'])
    }
    const scope = await makeScope(shop.$, run)
    await endClaims(shop.$, scope, { work: 'shop', name: 'S1-BUILD', why })
    expect([why, await claimsIn(shop)]).toEqual([why, ['src/c.ts S2-BUILD']])
    const ledger = shop.files.get(`${data}/shop/ledger/0001.jsonl`)
    await endClaims(shop.$, scope, { work: 'shop', name: 'S1-BUILD', why })
    expect(shop.files.get(`${data}/shop/ledger/0001.jsonl`)).toBe(ledger)
    // The path is free again, for the same agent too.
    if (isGone) shop.git.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', treeOf('a1')])
    expect(await write(shop, 'a1', first)).toBe('goes on')
    expect(await claimsIn(shop)).toEqual(['src/c.ts S2-BUILD', 'src/a.ts S1-BUILD'])
  }
})

test("a successor takes over every claim of the agent it follows, those that one took over too, and no other's", async () => {
  const shop = shopOf({ a2: { record: { succeeds: 'S1-BUILD' } } })
  await write(shop, 'a1', first)
  await write(shop, 'a1', `${treeOf('a1')}/src/b.ts`)
  const scope = await makeScope(shop.$, run)
  const take = (name: string, succeeds: string, type = 'orchestra:writer') => {
    for (const [path, text] of Object.entries(agentFiles('a9', name, { succeeds, type }))) {
      if (!shop.files.has(path)) shop.files.set(path, text)
    }
    return takeClaims(shop.$, scope, { work: 'shop', name, succeeds })
  }
  // One that is no writer holds no path, so the writer keeps its own.
  await take('S1-PROOF', 'S1-BUILD', 'orchestra:runner')
  expect(await claimsIn(shop)).toEqual(['src/a.ts S1-BUILD', 'src/b.ts S1-BUILD'])
  await take('S2-BUILD', 'S1-BUILD')
  await write(shop, 'a2', `${treeOf('a2')}/src/c.ts`)
  const all = (holder: string): string[] => ['a', 'b', 'c'].map((name) => `src/${name}.ts ${holder}`)
  expect(await claimsIn(shop)).toEqual(all('S2-BUILD'))
  // A second successor of the first agent finds nothing left to take.
  await take('S3-BUILD', 'S1-BUILD')
  expect(await claimsIn(shop)).toEqual(all('S2-BUILD'))
  await take('S4-BUILD', 'S2-BUILD')
  expect(await claimsIn(shop)).toEqual(all('S4-BUILD'))
})

/** Leaves something in a writer's tree: a commit of its own, or a file in none. */
async function leaveIn(shop: Shop, agentId: string, isCommitted: boolean): Promise<void> {
  await shop.$.fs.write(`${treeOf(agentId)}/src/a.ts`, 'one\n')
  if (!isCommitted) return
  for (const args of [
    ['add', '-A'],
    ['commit', '-m', 'Till'],
  ]) {
    expect([args, shop.git.run(treeOf(agentId), args).exitCode]).toEqual([args, 0])
  }
}

test('an agent that ended with work that is not landed keeps its paths, and a second writer is refused them', async () => {
  for (const isCommitted of [true, false]) {
    const shop = shopOf({ a1: { runs: false, record: { state: 'ended' } } })
    await write(shop, 'a1', first)
    await write(shop, 'a1', `${treeOf('a1')}/src/b.ts`)
    await leaveIn(shop, 'a1', isCommitted)
    await endClaims(shop.$, await makeScope(shop.$, run), { work: 'shop', name: 'S1-BUILD', why: 'ended' })
    expect([isCommitted, await claimsIn(shop)]).toEqual([isCommitted, ['src/a.ts S1-BUILD', 'src/b.ts S1-BUILD']])
    expect(await write(shop, 'a2', second)).toEqual(refusalOf('src/a.ts', 'S1-BUILD'))
    // As its successor, whose taking over at the start was cut short, the second writer goes on.
    for (const [path, text] of Object.entries(agentFiles('a2', 'S2-BUILD', { succeeds: 'S1-BUILD' }))) {
      shop.files.set(path, text)
    }
    expect(await write(shop, 'a2', second)).toBe('goes on')
    expect([isCommitted, await claimsIn(shop)]).toEqual([isCommitted, ['src/a.ts S2-BUILD', 'src/b.ts S1-BUILD']])
  }
})

test('where git cannot say what an agent left, its claims stay and a second writer is refused', async () => {
  const shop = shopOf({ a1: { runs: false, record: { state: 'ended' } } })
  await write(shop, 'a1', first)
  await leaveIn(shop, 'a1', true)
  const process = { run: () => Promise.reject(new Error('$.process.run(git) failed to start: EACCES')) }
  const shut = { ...shop, $: { ...shop.$, process } as unknown as EngineInterface }
  const scope = await makeScope(shut.$, run)
  await endClaims(shut.$, scope, { work: 'shop', name: 'S1-BUILD', why: 'ended' }).catch(() => undefined)
  expect(await claimsIn(shut)).toEqual(['src/a.ts S1-BUILD'])
  expect(await write(shut, 'a2', second)).toEqual(refusalOf('src/a.ts', 'S1-BUILD'))
})

test("where a successor holds nothing in the end, the paths go back to the earlier agent's work, which still waits", async () => {
  for (const how of ['ended', 'discarded', 'it never reported'] as const) {
    const shop = shopOf({
      a1: { runs: false, record: { state: 'ended' } },
      a2: { runs: false, record: { state: 'stopped', succeeds: 'S1-BUILD' } },
    })
    await write(shop, 'a1', first)
    await leaveIn(shop, 'a1', true)
    const scope = await makeScope(shop.$, run)
    await takeClaims(shop.$, scope, { work: 'shop', name: 'S2-BUILD', succeeds: 'S1-BUILD' })
    if (how !== 'it never reported') await endClaims(shop.$, scope, { work: 'shop', name: 'S2-BUILD', why: how })
    for (const [path, text] of Object.entries(agentFiles('a3', 'S3-BUILD'))) shop.files.set(path, text)
    shop.git.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a3', treeOf('a3')])
    const answer = await write(shop, 'a3', `${treeOf('a3')}/src/a.ts`)
    expect([how, answer]).toEqual([how, refusalOf('src/a.ts', 'S1-BUILD')])
    expect([how, await claimsIn(shop)]).toEqual([how, ['src/a.ts S1-BUILD']])
  }
})

test('work the person keeps holds no path, that of an earlier agent and of its successor', async () => {
  const kept = { state: 'ended', keptAt: recorded.createdAt } as const
  const shop = shopOf({
    a1: { runs: false, record: kept },
    a2: { runs: false, record: { ...kept, succeeds: 'S1-BUILD' } },
  })
  await write(shop, 'a1', first)
  await leaveIn(shop, 'a1', true)
  const scope = await makeScope(shop.$, run)
  await takeClaims(shop.$, scope, { work: 'shop', name: 'S2-BUILD', succeeds: 'S1-BUILD' })
  await endClaims(shop.$, scope, { work: 'shop', name: 'S2-BUILD', why: 'kept' })
  expect(await claimsIn(shop)).toEqual([])
})
