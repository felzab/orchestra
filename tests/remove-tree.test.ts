// The one way a tree is removed: what keeps it, what goes with it, and that nothing behind a link is touched.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { AgentTree } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { removeTree } from '../mod/io/remove-tree.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { treeSetupTexts } from '../mod/text/tree-setup.ts'
import { agentFiles, cutAt, data, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

type Reason = Parameters<typeof removeTree>[3]

/** On Windows, where Claude Code gives the tree's path in another spelling than git. */
const main = 'C:/Läden & mehr'
const inTree = `${main}/.claude/worktrees/agent-a7`
const branch = 'worktree-agent-a7'
const tree: AgentTree = { agentId: 'a7', path: inTree.replaceAll('/', '\\'), branch, commit: null }
const record = `${data}/shop/agents/S1-BUILD.json`
const index = `${data}/started/a7.json`
const tracked = ['a.txt', 'lost.txt', 'staged [1].txt']

type Project = Awaited<ReturnType<typeof projectOf>>

/** The tree of an agent that has ended, in a project whose session `shop-1` is checked out. */
async function projectOf() {
  const files = { ...worked(me, cutAt('0a1b2c3')).files, ...agentFiles('a7', 'S1-BUILD', { state: 'reported' }) }
  const caller = makeCaller({ files, links: {}, platform: 'windows', env: { USERPROFILE: '/home/ada' } })
  const git = makeGit(caller.files, caller.links)
  const at =
    (folder: string) =>
    (...args: readonly string[]): void => {
      const { exitCode, stderr } = git.run(folder, args)
      if (exitCode !== 0) throw new Error(stderr)
    }
  for (const name of tracked) caller.files.set(`${main}/${name}`, 'old\n')
  caller.files.set(`${main}/.gitignore`, 'ignored/\n')
  caller.files.set('C:/mine/keep.txt', 'mine\n')
  caller.links.set(`${main}/kept-link`, 'C:/mine')
  at(main)('init', '-b', 'shop-1')
  caller.files.set(`${main}/.git/info/exclude`, '.claude/worktrees/\n')
  at(main)('add', '-A')
  at(main)('commit', '-m', 'first')
  at(main)('worktree', 'add', '-b', branch, inTree)

  const { $: engine } = withGit(caller, git)
  const agents: { id: string; status: string }[] = []
  const calls: {
    readonly line: string
    readonly folder: string
    readonly removed: number
    readonly isLong: boolean
  }[] = []
  /** Answers a call in the place of git, or does something beside it and gives nothing. */
  const beside: { ask: (line: string, folder: string) => string | undefined } = { ask: () => undefined }
  const runGit = async (args: readonly string[], init: { readonly cwd: string }) => {
    const isLong = args[2] === 'core.longpaths=true'
    const line = args.slice(isLong ? 3 : 1).join(' ')
    calls.push({ line, folder: init.cwd, removed: caller.steps.length, isLong })
    const stdout = beside.ask(line, init.cwd)
    return stdout === undefined ? engine.process.run([...args], init) : { exitCode: 0, stdout, stderr: '' }
  }
  // The made-up git deletes files alone, and a folder whose last link the program took would stand here for ever.
  const exists = (path: string) =>
    Promise.resolve([...caller.files.keys(), ...caller.links.keys()].some((one) => `${one}/`.startsWith(`${path}/`)))
  const $ = {
    ...engine,
    fs: { ...engine.fs, exists },
    process: { run: runGit },
    agent: { list: () => Promise.resolve(agents) },
  } as unknown as EngineInterface
  const scope = await makeScope(engine, run)
  return {
    ...caller,
    $,
    scope: { ...scope, place: { ...scope.place, workspace: main } },
    git,
    agents,
    calls,
    beside,
    inMain: at(main),
    inTree: at(inTree),
    write: (name: string, text = 'new\n') => caller.files.set(`${inTree}/${name}`, text),
    /** Commits one more change on the branch of the tree, or on none. */
    commit() {
      caller.files.set(`${inTree}/a.txt`, 'work\n')
      at(inTree)('commit', '-am', 'work')
    },
    /** Writes down what stands in the tree now as left by the set-up, a link and a deleted file with 0. */
    async setUp(paths: Readonly<Record<string, boolean>>) {
      const list = await Promise.all(
        Object.entries(paths).map(async ([path, isNew]) => {
          const isFile = caller.files.has(`${inTree}/${path}`)
          const { size, mtimeMs } = isFile ? await $.fs.stat(`${inTree}/${path}`) : { size: 0, mtimeMs: 0 }
          return { path, isNew, size, mtimeMs }
        }),
      )
      const folder = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7'
      caller.files.set(`${folder}/set-up.json`, JSON.stringify({ files: list }))
    },
    /** A submodule that is checked out in the tree and in the main checkout. */
    submodule(name: string, state: 'clean' | 'changed' | 'moved') {
      caller.files.set(`${main}/.gitmodules`, '[submodule]\n')
      at(main)('add', '-A')
      at(main)('commit', '-m', 'library')
      at(inTree)('merge', '--no-ff', '--no-edit', 'shop-1')
      at(main)('merge', '--no-ff', '--no-edit', branch)
      caller.files.set(`${main}/lib/.git`, 'gitdir: elsewhere\n')
      for (const one of ['lib', name]) caller.files.set(`${inTree}/${one}/.git`, 'gitdir: elsewhere\n')
      git.submodules.set(`${inTree}/lib`, 'clean')
      git.submodules.set(`${inTree}/${name}`, state)
    },
    remove: (reason: Reason, change: Partial<AgentTree> = {}) =>
      removeTree($, { ...scope, place: { ...scope.place, workspace: main } }, { ...tree, ...change }, reason),
    /** What stands in the tree's folder, and whether git still has the tree and its branch. */
    stands: () => ({
      below: [...caller.files, ...caller.links].filter(([path]) => path.startsWith(`${inTree}/`)),
      isListed: git.checkouts().some(({ path }) => path === inTree),
      hasBranch: git.commitOf(branch) !== null,
    }),
  }
}

/** Leaves the session as one of research, which cuts no branch. */
const forgetBranch = ({ files }: Project): void => {
  files.set(`${data}/shop/work.json`, worked(me).files?.[`${data}/shop/work.json`] ?? '')
}

/** Has the made-up git answer for the two repositories of a submodule, which it does not hold. */
const holdCommits = (one: Project, own: string, isInMain: boolean): void => {
  one.beside.ask = (line, folder) => {
    if (line.startsWith('rev-list') && folder === `${inTree}/lib`) return own
    if (line.startsWith('cat-file') && folder === `${main}/lib`)
      return own.replaceAll('\n', isInMain ? ' commit 200\n' : ' missing\n')
    // It lists no file of a submodule, so what git adds by this option is nothing here.
    return line.includes('--recurse-submodules') ? '' : undefined
  }
}

test('a tree without work of its own goes, and its branch where the session has all of it', async () => {
  const leaveSetUp = async (one: Project): Promise<void> => {
    one.write('made/new.txt')
    one.write('a.txt', 'set up\n')
    one.write('staged [1].txt', 'set up\n')
    one.inTree('add', '-A')
    one.git.run(inTree, ['reset'])
    one.write('made/staged.txt')
    one.git.run(inTree, ['--literal-pathspecs', 'add', '--', 'staged [1].txt', 'made/staged.txt'])
    one.files.delete(`${inTree}/lost.txt`)
    await one.setUp({
      'made/new.txt': true,
      'made/staged.txt': true,
      'a.txt': false,
      'lost.txt': false,
      'staged [1].txt': false,
    })
  }
  for (const [name, reason, arrange, hasBranch] of [
    ['nothing in it', 'unused', () => undefined, false],
    ['what the set-up left', 'unused', leaveSetUp, false],
    // As a removal that was cut short leaves it.
    ['a file is only missing after its landing', 'landed', (one) => one.files.delete(`${inTree}/a.txt`), false],
    ['a session that records no branch', 'unused', forgetBranch, false],
    [
      'a session whose branch was merged and went',
      'unused',
      (one) => {
        one.inMain('switch', '-c', 'main')
        one.inMain('branch', '-D', 'shop-1')
      },
      false,
    ],
    [
      'a project whose git folder lies elsewhere, as that of a submodule',
      'unused',
      (one) => {
        one.beside.ask = (line, folder) =>
          line.startsWith('worktree list')
            ? one.git.run(folder, line.split(' ')).stdout.replace(main, 'C:/outer/.git/modules/shop')
            : undefined
      },
      false,
    ],
    [
      'locked by an agent that was killed',
      'landed',
      (one) => {
        one.inMain('worktree', 'lock', '--reason', 'claude agent agent-a7 (pid 19520)', inTree)
      },
      false,
    ],
    ['the list of agents still names it', 'landed', (one) => one.agents.push({ id: 'a7', status: 'completed' }), false],
    [
      'discarded with a commit',
      'discarded',
      (one) => {
        one.commit()
      },
      true,
    ],
    [
      'on no branch, and another branch holds its commit',
      'discarded',
      (one) => {
        one.inTree('switch', '--detach', 'HEAD')
        one.commit()
        one.inTree('switch', '-c', 'other')
        one.inTree('switch', '--detach', 'HEAD')
      },
      false,
    ],
    [
      'on the commit its order told it to read, which no branch holds',
      'unused',
      (one) => {
        one.inMain('switch', '--detach', 'HEAD')
        one.inMain('commit', '--allow-empty', '-m', 'read')
        const read = one.git.run(main, ['rev-parse', 'HEAD']).stdout.trim()
        one.inMain('switch', 'shop-1')
        one.inTree('switch', '--detach', read)
        const order = [briefTexts.agent('S1-BUILD'), briefTexts.job('review-intent'), briefTexts.reads(read)]
        one.files.set(`${data}/shop/briefs/S1-BUILD.md`, `${order.join('\n')}\n`)
      },
      false,
    ],
    [
      'its folder is gone, and git still lists it',
      'landed',
      (one) => {
        for (const path of [...one.files.keys(), ...one.links.keys()]) {
          if (path.startsWith(`${inTree}/`) && !one.links.delete(path)) one.files.delete(path)
        }
      },
      false,
    ],
    ['an agent that no record names', 'unused', (one) => one.files.delete(index), false],
    [
      'the tree is gone and its branch is not',
      'landed',
      (one) => {
        one.inMain('worktree', 'remove', inTree)
      },
      false,
    ],
    [
      'both are gone',
      'landed',
      (one) => {
        one.inMain('worktree', 'remove', inTree)
        one.inMain('branch', '-D', branch)
      },
      false,
    ],
  ] as readonly (readonly [string, Reason, (one: Project) => unknown, boolean])[]) {
    const one = await projectOf()
    await arrange(one)
    expect([name, await one.remove(reason), one.stands()]).toEqual([
      name,
      { kind: 'removed' },
      { below: [], isListed: false, hasBranch },
    ])
    expect([...one.files].filter(([path]) => path === `${main}/a.txt`)).toEqual([[`${main}/a.txt`, 'old\n']])
  }
})

test('a tree that holds something, or whose agent may run, stays with all in it and is named', async () => {
  const start = (status: string) => (one: Project) => {
    // A message starts the agent while git is still asked.
    one.beside.ask = (line) => {
      if (line.startsWith('status')) one.agents.push({ id: 'a7', status })
      return undefined
    }
  }
  for (const [name, reason, arrange, says, change] of [
    ['a new file', 'discarded', (one) => one.write('b.txt'), 'b.txt'],
    [
      'many',
      'landed',
      (one) => {
        for (let n = 0; n < 12; n += 1) one.write(`n${String(n)}.txt`)
      },
      'and 2 more',
    ],
    ['a changed file', 'landed', (one) => one.write('a.txt'), 'a.txt'],
    [
      'a staged file that is missing',
      'landed',
      (one) => {
        one.write('a.txt')
        one.inTree('add', '-A')
        one.files.delete(`${inTree}/a.txt`)
      },
      'a.txt',
    ],
    [
      "one of the set-up's that the agent changed",
      'landed',
      async (one) => {
        one.write('b.txt')
        await one.setUp({ 'b.txt': true })
        one.write('b.txt', 'longer\n')
      },
      'b.txt',
    ],
    [
      'a commit that did not land',
      'landed',
      (one) => {
        one.commit()
      },
      `the last commit of its Git branch ${branch}`,
    ],
    [
      'the same at the end',
      'unused',
      (one) => {
        one.commit()
      },
      `the last commit of its Git branch ${branch}`,
    ],
    [
      'a commit that no branch holds',
      'discarded',
      (one) => {
        one.inTree('switch', '--detach', 'HEAD')
        one.commit()
      },
      'which no branch holds',
    ],
    [
      'a commit on a branch the agent made',
      'landed',
      (one) => {
        one.inTree('switch', '-c', 'other')
        one.commit()
      },
      'It stands on the Git branch other',
    ],
    ['its agent runs', 'landed', start('running'), 'Its agent runs'],
    ['its agent waits for its own work', 'discarded', start('waiting'), 'Its agent runs'],
    [
      'an agent that no record names runs',
      'unused',
      (one) => {
        one.files.delete(index)
        start('running')(one)
      },
      'Its agent runs',
    ],
    ['a damaged record', 'landed', (one) => one.files.set(record, '{'), record],
    ['no .git of its own', 'landed', (one) => one.files.delete(`${inTree}/.git`), treeSetupTexts.noCheckout(inTree)],
    [
      'a changed submodule',
      'landed',
      (one) => {
        one.submodule('lib', 'changed')
      },
      'lib',
    ],
    [
      'another commit in one',
      'landed',
      (one) => {
        one.submodule('lib', 'moved')
      },
      'lib',
    ],
    [
      'a change one level further down',
      'landed',
      (one) => {
        one.submodule('lib/deep', 'changed')
      },
      'lib',
    ],
    [
      "a submodule's commit that the tree records and no other copy holds",
      'landed',
      (one) => {
        one.submodule('lib', 'clean')
        holdCommits(one, 'c1\nc2\n', false)
      },
      'The Git submodule lib',
    ],
    [
      'a session without a branch, and none checked out',
      'unused',
      (one) => {
        forgetBranch(one)
        one.inMain('switch', '--detach', 'HEAD')
      },
      `the last commit of its Git branch ${branch}`,
    ],
    [
      'a lock of the person',
      'landed',
      (one) => {
        one.inMain('worktree', 'lock', '--reason', 'my notes', inTree)
      },
      'for this reason: my notes',
    ],
    ...(['landed', 'unused'] as const).map(
      (reason) =>
        [
          `the lock of a kept copy, as ${reason}`,
          reason,
          (one: Project) => {
            one.inMain('worktree', 'lock', '--reason', 'you told orchestra to keep it', inTree)
          },
          'for this reason: you told orchestra to keep it',
        ] as const,
    ),
    [
      'the copy is gone, and its branch holds work',
      'unused',
      (one) => {
        one.commit()
        one.links.delete(`${inTree}/ignored/link`)
        one.inMain('worktree', 'remove', inTree)
      },
      `The agent's Git branch ${branch} stays`,
    ],
    ['a folder elsewhere', 'landed', () => undefined, `lies at ${inTree}`, { path: 'C:/mine' }],
    [
      "the person's branch",
      'landed',
      (one) => {
        one.inMain('switch', '-c', 'mine')
        one.inMain('switch', 'shop-1')
        one.inMain('worktree', 'remove', inTree)
      },
      `on the Git branch ${branch}`,
      { branch: 'mine' },
    ],
    [
      'a link leads there',
      'landed',
      (one) => {
        const path = `${main}/.claude/worktrees/agent-a7`
        one.inMain('worktree', 'remove', inTree)
        one.links.set(path, 'C:/mine')
      },
      `lies at ${inTree}`,
    ],
  ] as readonly (readonly [string, Reason, (one: Project) => unknown, string, Partial<AgentTree>?])[]) {
    const one = await projectOf()
    one.links.set(`${inTree}/ignored/link`, 'C:/mine')
    await arrange(one)
    const before = one.stands()
    const removed = await one.remove(reason, change)
    expect([name, removed, one.stands(), one.steps]).toMatchObject([name, { kind: 'kept', isBegun: false }, before, []])
    expect(removed.kind === 'kept' ? removed.why : '').toContain(says)
    expect(one.files.get('C:/mine/keep.txt')).toEqual('mine\n')
  }
})

test('files that are only missing keep an unused tree, which counts as begun, since a removal cut short leaves it so', async () => {
  const one = await projectOf()
  one.files.delete(`${inTree}/a.txt`)
  const before = one.stands()
  const removed = await one.remove('unused')
  expect([removed, one.stands(), one.steps]).toMatchObject([{ kind: 'kept', isBegun: true }, before, []])
  expect(removed.kind === 'kept' ? removed.why : '').toContain('a.txt')
})

test('an agent that a message starts while its tree is walked through keeps the tree', async () => {
  const one = await projectOf()
  one.links.set(`${inTree}/ignored/link`, 'C:/mine')
  one.beside.ask = (line) => {
    if (line.includes('ls-files')) one.agents.push({ id: 'a7', status: 'running' })
    return undefined
  }
  const removed = await one.remove('discarded')
  expect(removed.kind === 'kept' ? removed.why : '').toContain('Its agent runs')
  expect(one.stands()).toMatchObject({ isListed: true, hasBranch: true })
})

test('each link git does not track goes as a link before git is called, and one that stays keeps git away', async () => {
  const leaveLinks = async () => {
    const one = await projectOf()
    one.links.set(`${inTree}/ignored/deep/link`, 'C:/mine')
    one.links.set(`${inTree}/ignored/nowhere`, null)
    // Git on Windows names the files behind a link it does not ignore, so the set-up's list holds one of the person's.
    one.links.set(`${inTree}/data`, 'C:/mine')
    await one.setUp({ 'data/keep.txt': true, data: true })
    return one
  }
  const one = await leaveLinks()
  expect([await one.remove('landed'), one.stands().below]).toEqual([{ kind: 'removed' }, []])
  expect([...one.steps].sort()).toEqual(
    ['data', 'ignored/deep/link', 'ignored/nowhere'].map((path) => `remove ${inTree}/${path}`),
  )
  const last = one.calls.find(({ line }) => line.includes('worktree remove'))
  // From outside the tree, and on Windows past a path of more than 260 signs, at which git else stops half way.
  expect(last).toEqual({ line: `worktree remove ${inTree}`, folder: main, removed: 3, isLong: true })
  expect(one.files.get('C:/mine/keep.txt')).toEqual('mine\n')

  // The link cannot go, or a folder that git may reach is not there for Claude Code.
  for (const [call, name, code, says] of [
    ['remove', 'deep/link', 'EPERM', 'EPERM'],
    ['list', 'ignored/deep', 'ENOENT', `The folder ${inTree}/ignored/deep in it could not be looked through`],
  ] as const) {
    const other = await leaveLinks()
    const { fs: disk } = other.$
    const fail = (path: string): Promise<unknown> =>
      path.endsWith(name) ? Promise.reject(new Error(`${path} failed: ${code}`)) : disk[call](path)
    Object.assign(other.$, { fs: { ...disk, [call]: fail } })
    const stayed = await other.remove('landed')
    expect(stayed).toMatchObject({ kind: 'kept', isBegun: true })
    expect(other.calls.some(({ line }) => line.includes('worktree remove'))).toBe(false)
    expect(stayed.kind === 'kept' ? stayed.why : '').toContain(says)
  }
})

test("the tree of a stage goes with all in it, but not what a link leads to, and stays where somebody locked it", async () => {
  const stageTree = 'C:/cache/Läden 1/review/whole-1/tree'
  const stageOf = async () => {
    const one = await projectOf()
    one.inMain('worktree', 'add', '--detach', stageTree)
    one.files.set(`${stageTree}/a.txt`, 'mine\n')
    one.files.set(`${stageTree}/node_modules/new.txt`, 'new\n')
    one.links.set(`${stageTree}/node_modules/link`, 'C:/mine')
    const below = () => [...one.files.keys(), ...one.links.keys()].filter((path) => path.startsWith(`${stageTree}/`))
    const isListed = () => one.git.checkouts().some(({ path }) => path === stageTree)
    const go = () => removeTree(one.$, one.scope, { path: stageTree }, 'read')
    return { ...one, below, isListed, go }
  }
  const one = await stageOf()
  expect([await one.go(), one.below(), one.isListed()]).toEqual([{ kind: 'removed' }, [], false])
  // One that the project tracks goes first as well, since a junction may stand in its place.
  expect(one.steps).toEqual(['kept-link', 'node_modules/link'].map((name) => `remove ${stageTree}/${name}`))
  expect(one.calls.find(({ line }) => line.includes('worktree remove'))?.removed).toBe(2)
  expect(one.files.get('C:/mine/keep.txt')).toBe('mine\n')
  expect(await one.go()).toEqual({ kind: 'removed' })
  // Git refuses what a removal that was cut short has left.
  const cut = await stageOf()
  cut.files.delete(`${stageTree}/.git`)
  expect([await cut.go(), cut.below(), cut.isListed()]).toEqual([{ kind: 'removed' }, [], false])
  expect(cut.files.get('C:/mine/keep.txt')).toBe('mine\n')

  for (const [says, isOffList, arrange] of [
    ['my notes', false, (other) => { other.inMain('worktree', 'lock', '--reason', 'my notes', stageTree); }],
    // Whose folder that is by now, nobody can tell.
    [
      'Git does not know the folder',
      true,
      (other) => {
        other.inMain('worktree', 'remove', '--force', stageTree)
        other.files.set(`${stageTree}/own.txt`, 'own\n')
      },
    ],
  ] as readonly (readonly [string, boolean, (other: Awaited<ReturnType<typeof stageOf>>) => unknown])[]) {
    const other = await stageOf()
    await arrange(other)
    const before = other.below()
    const stayed = await other.go()
    expect([stayed, other.below()]).toMatchObject([{ kind: 'kept', isOffList }, before])
    expect(stayed.kind === 'kept' ? stayed.why : '').toContain(says)
  }
})

test('a tree with submodules goes by force once another copy holds each commit of theirs', async () => {
  for (const [own, isInMain] of [
    // On a branch of its remote.
    ['', false],
    ['c1\nc2\n', true],
  ] as const) {
    const one = await projectOf()
    one.submodule('lib', 'clean')
    holdCommits(one, own, isInMain)
    expect([await one.remove('landed'), one.stands()]).toEqual([
      { kind: 'removed' },
      { below: [], isListed: false, hasBranch: false },
    ])
  }
  // By force git looks at nothing itself, so a file that comes while the links are looked for has to be seen.
  const one = await projectOf()
  one.submodule('lib', 'clean')
  holdCommits(one, '', false)
  const { ask } = one.beside
  one.beside.ask = (line, folder) => {
    if (line.includes('ls-files')) one.write('late.txt')
    return ask(line, folder)
  }
  one.links.set(`${inTree}/ignored/link`, 'C:/mine')
  const stayed = await one.remove('landed')
  expect(stayed.kind === 'kept' ? stayed.why : '').toContain('late.txt')
  expect(one.files.has(`${inTree}/late.txt`)).toEqual(true)
})

test('what stays once git has begun is named: a folder for the person to delete, a branch with the reason', async () => {
  const one = await projectOf()
  const folder = `The folder ${inTree} of an agent's copy of the project is still there`
  one.write('ignored/open.txt')
  one.git.held.add(`${inTree}/ignored/open.txt`)
  const whys: string[] = []
  // The second call meets a folder git no longer lists, and deletes nothing in it.
  for (let time = 0; time < 2; time += 1) {
    const removed = await one.remove('landed')
    expect(removed).toMatchObject({ kind: 'kept', isBegun: true })
    whys.push(removed.kind === 'kept' ? removed.why : '')
    const { isListed, hasBranch } = one.stands()
    expect([isListed, hasBranch, one.files.has(`${inTree}/ignored/open.txt`)]).toEqual([false, false, true])
  }
  expect(whys.map((why) => why.startsWith(folder))).toEqual([true, true])
  expect(whys.map((why) => why.includes('failed to delete'))).toEqual([true, false])

  const aside = 'C:/aside'
  for (const [says, detach] of [
    ['cannot delete branch', false],
    ['a commit came to it', true],
  ] as const) {
    const other = await projectOf()
    other.beside.ask = (line) => {
      // While git removes the tree, somebody checks its branch out elsewhere and commits there.
      if (!line.startsWith('rev-parse') || other.stands().isListed) return undefined
      if (other.files.has(`${aside}/a.txt`)) return undefined
      other.git.run(main, ['worktree', 'add', aside, branch])
      if (!detach) return undefined
      other.files.set(`${aside}/a.txt`, 'more\n')
      other.git.run(aside, ['commit', '-am', 'more'])
      other.git.run(aside, ['switch', '--detach', 'HEAD'])
      return undefined
    }
    const removed = await other.remove('landed')
    expect(removed.kind === 'kept' ? removed.why : '').toContain(says)
    expect(other.stands()).toEqual({ below: [], isListed: false, hasBranch: true })
  }
})
