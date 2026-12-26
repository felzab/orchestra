// The work of agents that is neither landed nor discarded, and what `status` says of it.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { briefFile, reportPage } from '../mod/core/paths.ts'
import type { Helper, Work } from '../mod/core/records.ts'
import { makeScope } from '../mod/events/session.ts'
import { keepWork } from '../mod/io/keep-work.ts'
import { unlandedWork } from '../mod/io/unlanded.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { unlandedTexts } from '../mod/text/unlanded-section.ts'
import { agentFiles, callOf, data, held, makeCaller, me, recorded, run, withGit } from './caller.ts'
import { makeGit } from './git.ts'

const treeOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
const branchOf = (id: string): string => `worktree-agent-${id}`
const heardAt = '2026-01-02T03:00:00+00:00'

/** The work `shop` with a session that has ended and whose branch is gone, and one that is open on `shop-1`. */
function makeShop() {
  const [session] = recorded.sessions
  const sessions = [
    { ...session, name: 'shop-0', branch: 'shop-0', base: 'main', end: recorded.createdAt },
    { ...session, name: 'shop-1', branch: 'shop-1', base: 'main' },
  ]
  const engine = makeCaller({
    files: {
      [held]: JSON.stringify({ conversation: me, title: null, work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify({ ...recorded, sessions }),
    },
  })
  const made = makeGit(engine.files)
  const git = (folder: string, ...args: string[]): void => {
    const { exitCode, stderr } = made.run(folder, args)
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
  }
  const commit = (folder: string, name: string): string => {
    engine.files.set(`${folder}/${name}`, name)
    git(folder, 'add', name)
    git(folder, 'commit', '-m', name)
    return made.run(folder, ['rev-parse', 'HEAD']).stdout.trim()
  }
  git('/shop', 'init', '-b', 'main')
  engine.files.set('/shop/.git/info/exclude', '.claude/worktrees/\n')
  git('/shop', 'add', '-A')
  git('/shop', 'commit', '-m', 'first')
  git('/shop', 'switch', '-c', 'shop-1')
  const running: string[] = []
  const list = () => Promise.resolve(running.map((id) => ({ id, type: 'orchestra:writer', status: 'running' })))
  const { $ } = withGit(engine, made)
  return {
    ...engine,
    $: { ...$, agent: { list } } as unknown as EngineInterface,
    made,
    running,
    git,
    commit,
    /** An agent that has ended, named by its id, with its tree. */
    add: (id: string, change: Partial<Helper> = {}): void => {
      git('/shop', 'worktree', 'add', '-b', branchOf(id), treeOf(id), 'shop-1')
      const record = { state: 'ended', lastEventAt: heardAt, ...change } as const
      for (const [path, text] of Object.entries(agentFiles(id, id, record))) engine.files.set(path, text)
    },
    discard: (id: string): void => {
      const branches = [{ branch: branchOf(id), tip: made.commitOf(branchOf(id)) }]
      const line = { at: heardAt, kind: 'discarded', session: 'shop-1', conversation: me, agent: id, branches }
      const log = `${data}/shop/log/0001.jsonl`
      engine.files.set(log, `${engine.files.get(log) ?? ''}${JSON.stringify({ ...line, reason: 'no' })}\n`)
    },
  }
}

type Shop = ReturnType<typeof makeShop>

/** Changes a word of the agent's record. */
const rewrite = ({ files }: Shop, id: string, from: string, to: string): void => {
  const record = `${data}/shop/agents/${id}.json`
  files.set(record, (files.get(record) ?? '').replaceAll(from, to))
}
const ofEarlierSession = (shop: Shop, id: string): void => {
  rewrite(shop, id, '"session":"shop-1"', '"session":"shop-0"')
}

/** Brings the tree to a commit on no branch, which the agent's order has it read. */
const readsApart = (shop: Shop, id: string): void => {
  shop.git('/shop', 'worktree', 'add', '-b', `of-${id}`, `/mine-${id}`, 'main')
  const commit = shop.commit(`/mine-${id}`, 'theirs.ts')
  shop.git(treeOf(id), 'switch', '--detach', commit)
  shop.git('/shop', 'worktree', 'remove', `/mine-${id}`)
  shop.git('/shop', 'branch', '-D', `of-${id}`)
  const order = [briefTexts.agent(id), briefTexts.job('review-proof'), briefTexts.reads(commit)].join('\n')
  shop.files.set(briefFile(`${data}/shop`, id), `${order}\n`)
}

/** What becomes of the agent's tree and branch, and what is then listed of it. The agent bears the case's name. */
const cases: Readonly<Record<string, (shop: Shop, id: string) => object | null>> = {
  committed: (shop, id) => {
    ofEarlierSession(shop, id)
    return { commit: shop.commit(treeOf(id), 'a.ts') }
  },
  changed: ({ files }, id) => {
    files.set(`${treeOf(id)}/new.ts`, 'one')
    return { commit: null, at: heardAt, isUncommitted: true }
  },
  setUpAlone: ({ files }, id) => {
    files.set(`${treeOf(id)}/set-up.ts`, 'one')
    const left = { files: [{ path: 'set-up.ts', isNew: true, size: 3, mtimeMs: 0 }] }
    files.set(`/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-${id}/set-up.json`, JSON.stringify(left))
    return null
  },
  detached: ({ git, commit }, id) => {
    git(treeOf(id), 'switch', '--detach', 'main')
    git('/shop', 'branch', '-D', branchOf(id))
    return { commit: commit(treeOf(id), 'b.ts'), branch: null }
  },
  detachedAtBase: ({ git }, id) => {
    // The base has moved on since the session began.
    git(treeOf(id), 'switch', '--detach', 'main')
    return null
  },
  readsOnNoBranch: (shop, id) => {
    readsApart(shop, id)
    return null
  },
  readsAndCommits: (shop, id) => {
    readsApart(shop, id)
    return { commit: shop.commit(treeOf(id), 'o.ts') }
  },
  readsAndChanges: (shop, id) => {
    readsApart(shop, id)
    shop.files.set(`${treeOf(id)}/p.ts`, 'one')
    return { commit: null, at: heardAt, isUncommitted: true }
  },
  onBranchOfItsOwn: ({ git, commit }, id) => {
    git(treeOf(id), 'switch', '-c', 'mine')
    return { commit: commit(treeOf(id), 'c.ts') }
  },
  landedByLaterSession: (shop, id) => {
    shop.commit(treeOf(id), 'd.ts')
    shop.git('/shop/.claude/worktrees/session', 'merge', '--no-ff', '--no-edit', branchOf(id))
    ofEarlierSession(shop, id)
    return null
  },
  landedWithNewFile: ({ git, commit, files }, id) => {
    commit(treeOf(id), 'e.ts')
    git('/shop/.claude/worktrees/session', 'merge', '--no-ff', '--no-edit', branchOf(id))
    files.set(`${treeOf(id)}/of-hook.ts`, 'one')
    return { commit: null, at: heardAt, isUncommitted: true }
  },
  inTheCheckoutAlone: (shop, id) => {
    shop.commit(treeOf(id), 'f.ts')
    shop.git('/shop', 'merge', '--no-ff', '--no-edit', branchOf(id))
    ofEarlierSession(shop, id)
    return null
  },
  discarded: ({ commit, discard }, id) => {
    commit(treeOf(id), 'g.ts')
    discard(id)
    return null
  },
  discardedAndMoved: ({ commit, discard }, id) => {
    commit(treeOf(id), 'h.ts')
    discard(id)
    return { commit: commit(treeOf(id), 'i.ts') }
  },
  /** It took up the work of one that was then discarded, and has no commit of its own yet. */
  whereADiscardedOneEnds: ({ git, made }, id) => {
    git('/shop', 'worktree', 'remove', treeOf(id))
    git('/shop', 'branch', '-D', branchOf(id))
    git('/shop', 'worktree', 'add', '-b', branchOf(id), treeOf(id), branchOf('discarded'))
    return { commit: made.commitOf(branchOf('discarded')) }
  },
  atWork: ({ commit, running }, id) => {
    running.push(id)
    return { commit: commit(treeOf(id), 'j.ts'), isRunning: true }
  },
  branchAlone: ({ git, commit }, id) => {
    const tip = commit(treeOf(id), 'k.ts')
    git('/shop', 'worktree', 'remove', treeOf(id))
    return { commit: tip, tree: null }
  },
  neverMade: ({ git }, id) => {
    git('/shop', 'worktree', 'remove', treeOf(id))
    git('/shop', 'branch', '-D', branchOf(id))
    return null
  },
  withoutItsGit: ({ files }, id) => {
    files.set(`${treeOf(id)}/l.ts`, 'one')
    files.delete(`${treeOf(id)}/.git`)
    return null
  },
  /** Git says which tree is the agent's, also after the project was moved. */
  recordedElsewhere: (shop, id) => {
    shop.files.set(`${treeOf(id)}/m.ts`, 'one')
    shop.files.set('/mine/.git/HEAD', '')
    rewrite(shop, id, treeOf(id), '/mine')
    return { commit: null, at: heardAt, isUncommitted: true }
  },
  /** Git cannot read it, which hides neither it nor another. */
  damaged: () => ({ commit: null, at: heardAt, isUncommitted: true }),
  ofNoRecord: ({ files, commit }, id) => {
    commit(treeOf(id), 'n.ts')
    files.delete(`${data}/shop/agents/${id}.json`)
    return null
  },
}

test('each agent that left something neither landed nor discarded is listed with it, and no other', async () => {
  const shop = makeShop()
  // The session's branch is checked out beside, so that the checkout stands on the base, which has moved on.
  shop.git('/shop', 'switch', 'main')
  shop.git('/shop', 'worktree', 'add', '/shop/.claude/worktrees/session', 'shop-1')
  shop.commit('/shop', 'later.ts')
  const names = Object.keys(cases)
  for (const id of names) shop.add(id)
  const committedAt = '2026-01-04T05:06:07+01:00'
  shop.made.clock.now = Date.parse(committedAt)
  const expected = names.flatMap((id) => {
    const left = cases[id]?.(shop, id) ?? null
    const usual = { agent: id, isRunning: false, tree: treeOf(id), branch: branchOf(id), at: committedAt }
    return left === null ? [] : [{ ...usual, isUncommitted: false, ...left }]
  })
  const folders: (string | undefined)[] = []
  const { run: runGit } = shop.$.process
  const process = {
    run: (...[args, init]: Parameters<typeof runGit>) => {
      folders.push(init?.cwd)
      const corrupt = { exitCode: 128, stdout: '', stderr: 'fatal: index file corrupt' }
      return init?.cwd === treeOf('damaged') ? Promise.resolve(corrupt) : runGit(args, init)
    },
  }
  const $ = { ...shop.$, process } as unknown as EngineInterface
  const found = await unlandedWork($, await makeScope($, run), 'shop')
  const byName = (one: { agent: string }, other: { agent: string }): number => (one.agent < other.agent ? -1 : 1)
  expect([...found].sort(byName)).toEqual(expected.sort(byName))
  expect(folders).not.toContain('/mine')

  // Nor does such a tree get a branch as it is given up, which would hold what others did.
  const id = 'readsOnNoBranch'
  const tree = { agentId: id, path: treeOf(id), branch: branchOf(id), commit: null }
  const kept = await keepWork($, await makeScope($, run), tree, { name: id, folder: `${data}/shop` })
  expect([kept.kind, shop.made.checkouts().find(({ path }) => path === treeOf(id))?.branch]).toEqual(['goes', null])

  // Whoever asks would take an empty list for "nothing is left".
  const refused = { run: () => Promise.resolve({ exitCode: 128, stdout: '', stderr: 'fatal: dubious ownership' }) }
  const deaf = { ...shop.$, process: refused } as unknown as EngineInterface
  await expect(unlandedWork(deaf, await makeScope(deaf, run), 'shop')).rejects.toThrow('dubious ownership')
  const list = (path: string) =>
    path === `${data}/shop/agents` ? Promise.reject(new Error(`EACCES: ${path}: EACCES`)) : shop.$.fs.list(path)
  const barred = { ...shop.$, fs: { ...shop.$.fs, list } } as unknown as EngineInterface
  await expect(unlandedWork(barred, await makeScope(barred, run), 'shop')).rejects.toThrow('held')
})

test('status names what is left with its age, but for an agent at work, and says while nothing is deleted', async () => {
  const shop = makeShop()
  const ask = async (caller: 'coordinator' | 'person' = 'coordinator'): Promise<string> =>
    (await answerCall(shop.$, makeRegistry(shop.$), callOf('status', caller, caller === 'person' ? { full: true } : {}), run)).text
  shop.add('S1-BUILD')
  shop.add('S2-BUILD', { state: 'running' })
  shop.running.push('S2-BUILD')
  shop.commit(treeOf('S2-BUILD'), 'b.ts')
  const commit = shop.commit(treeOf('S1-BUILD'), 'a.ts')
  shop.files.set(`${treeOf('S1-BUILD')}/new.ts`, 'one')
  await shop.$.clock.sleep(3 * 24 * 60 * 60 * 1000)
  const block =
    `${unlandedTexts.heading('shop')}\n- S1-BUILD: its last Git commit is ${commit.slice(0, 7)}, made 3 days ago, ` +
    `and it also holds changes that are in no Git commit yet (${treeOf('S1-BUILD')})`
  expect((await ask()).split('\n\n')).toContain(block)
  // The person who typed it reads what the agent does, and neither the commit nor the folder.
  const plain = 'is in Git, the last commit made 3 days ago, but for changes that are in no Git commit yet'
  expect((await ask('person')).split('\n\n')).toContain(`${unlandedTexts.heading('shop')}\n- The work of an agent that builds ${plain}`)

  // Of another conversation's agents this process has no list, and its record says that the second one runs.
  shop.running.length = 0
  shop.files.set(held, JSON.stringify({ conversation: 'other', title: null, work: 'shop' }))
  expect((await ask()).split('\n\n')).toContain(block)

  const settings = `${data}/my-settings.json`
  for (const [text, isHeld] of [
    ['{"keepWorkingFilesDays": 3', true],
    ['{"keepWorkingFilesDays": -1}', true],
    ['{"usageStopPercent": -1}', false],
  ] as const) {
    shop.files.set(settings, text)
    expect([text, (await ask()).includes(unlandedTexts.held)]).toEqual([text, isHeld])
  }
  // It keeps back the files of this work alone, so the sentence would not be true.
  shop.files.set(`${data}/shop/rulings.jsonl`, '{"number": 1,\n')
  expect(await ask()).not.toContain(unlandedTexts.held)

  // An abandoned work leaves it behind too.
  const path = `${data}/shop/work.json`
  const end = { at: heardAt, how: 'stopped' }
  const work = JSON.parse(shop.files.get(path) ?? '') as object
  shop.files.set(path, JSON.stringify({ ...work, end }))
  expect((await ask()).split('\n\n')).toContain(block)
  // A linked worktree is a folder of its own, whose repository has the same trees.
  shop.files.set(path, JSON.stringify({ ...work, end, workspace: treeOf('S1-BUILD') }))
  expect(await ask()).not.toContain('S1-BUILD')
})

test('status says that Claude merges what an agent of the open session has reported, and asks about what nobody goes on with', async () => {
  const shop = makeShop()
  const reported = (id: string, change: Partial<Helper> = {}): void => {
    shop.add(id, { state: 'reported', report: reportPage(`${data}/shop`, id, 1), job: 'fix', ...change })
    shop.commit(treeOf(id), `${id}.ts`)
  }
  reported('S1-FIX')
  // Its second round broke off, so the report of the first says nothing of what lies there now.
  reported('S2-FIX', { state: 'failed', rounds: 2 })
  reported('S3-FIX', { keptAt: heardAt })
  reported('S4-FIX', { session: 'shop-0' })
  reported('S5-PROOF', { type: 'orchestra:runner', job: 'proof' })
  shop.add('S6-FIX', { state: 'stopped' })
  shop.commit(treeOf('S6-FIX'), 'g.ts')
  // The end of the work clears what this one left, so nobody has to decide on it before.
  reported('CHECK', { type: 'orchestra:runner', job: 'check' })
  const listed = async (): Promise<readonly (readonly [string, readonly string[]])[]> => {
    const blocks = (await answerCall(shop.$, makeRegistry(shop.$), callOf('status', 'coordinator'), run)).text.split('\n\n')
    const lines = blocks.find((block) => block.includes('S1-FIX: its last Git commit'))?.split('\n') ?? []
    const headings = [unlandedTexts.heading('shop'), unlandedTexts.goneOnWith('shop')]
    const at = lines.flatMap((line, index) => (headings.includes(line) ? [index] : []))
    return at.map((from, index) => [lines[from] ?? '', lines.slice(from + 1, at[index + 1]).map((line) => line.slice(2).split(':')[0] ?? '')])
  }
  expect(await listed()).toEqual([
    [unlandedTexts.heading('shop'), ['S2-FIX', 'S3-FIX', 'S4-FIX', 'S5-PROOF', 'S6-FIX']],
    [unlandedTexts.goneOnWith('shop'), ['S1-FIX']],
  ])
  // Once the session has ended, nobody goes on with it.
  const path = `${data}/shop/work.json`
  const work = JSON.parse(shop.files.get(path) ?? '') as Work
  shop.files.set(path, JSON.stringify({ ...work, sessions: work.sessions.map((one) => ({ ...one, end: heardAt })) }))
  const over = await listed()
  expect([over.map(([heading]) => heading), over[0]?.[1].includes('CHECK')]).toEqual([[unlandedTexts.heading('shop')], true])
})
