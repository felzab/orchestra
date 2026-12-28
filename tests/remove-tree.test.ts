// The one way a tree is removed: all in it goes, somebody's lock and a running agent keep it, and nothing behind a link is touched.
import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { AgentTree } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { removeTree } from '../mod/io/remove-tree.ts'
import { agentFiles, cutAt, makeCaller, me, run, withGit, worked } from './caller.ts'
import { makeGit } from './git.ts'

/** On Windows, where Claude Code gives the tree's path in another spelling than git. */
const main = 'C:/Läden & mehr'
const inTree = `${main}/.claude/worktrees/agent-a7`
const branch = 'worktree-agent-a7'
const tree: AgentTree = { agentId: 'a7', path: inTree.replaceAll('/', '\\'), branch, commit: null }

type Project = Awaited<ReturnType<typeof projectOf>>

/** The tree of an agent that has ended, in a project whose session `shop-1` is checked out. */
async function projectOf() {
  const files = { ...worked(me, cutAt('0a1b2c3')).files, ...agentFiles('a7', 'CHECK', { state: 'reported' }) }
  const caller = makeCaller({ files, links: {}, platform: 'windows', env: { USERPROFILE: '/home/ada' } })
  const git = makeGit(caller.files, caller.links)
  const at =
    (folder: string) =>
    (...args: readonly string[]): void => {
      const { exitCode, stderr } = git.run(folder, args)
      if (exitCode !== 0) throw new Error(stderr)
    }
  caller.files.set(`${main}/a.txt`, 'old\n')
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
    remove: () => removeTree($, { ...scope, place: { ...scope.place, workspace: main } }, tree),
    /** What stands in the tree's folder, and whether git still has the tree and its branch. */
    stands: () => ({
      below: [...caller.files, ...caller.links].filter(([path]) => path.startsWith(`${inTree}/`)),
      isListed: git.checkouts().some(({ path }) => path === inTree),
      hasBranch: git.commitOf(branch) !== null,
    }),
  }
}

const nothing = { below: [], isListed: false, hasBranch: false }

test('a tree goes with all that was left in it and with its branch, and no commit is made of it', async () => {
  for (const [name, arrange] of [
    ['nothing in it', () => undefined],
    [
      'new, changed, deleted and staged files',
      (one) => {
        one.write('found.txt')
        one.write('a.txt')
        one.inTree('add', '-A')
        one.files.delete(`${inTree}/a.txt`)
        one.write('made/more.txt')
      },
    ],
    ['a commit of its own', (one) => {
      one.commit()
    }],
    [
      'a commit on no branch',
      (one) => {
        one.inTree('switch', '--detach', 'HEAD')
        one.commit()
      },
    ],
    [
      'a repository of its own in it',
      (one) => {
        one.write('till/.git/HEAD', 'ref: refs/heads/main\n')
      },
    ],
    [
      'a project whose git folder lies elsewhere, as that of a submodule',
      (one) => {
        one.beside.ask = (line, folder) =>
          line.startsWith('worktree list')
            ? one.git.run(folder, line.split(' ')).stdout.replace(main, 'C:/outer/.git/modules/shop')
            : undefined
      },
    ],
    [
      'locked by an agent that was killed',
      (one) => {
        one.inMain('worktree', 'lock', '--reason', 'claude agent agent-a7 (pid 19520)', inTree)
      },
    ],
    ['the list of agents still names it', (one) => one.agents.push({ id: 'a7', status: 'completed' })],
    [
      'its folder is gone, and git still lists it',
      (one) => {
        for (const path of [...one.files.keys(), ...one.links.keys()]) {
          if (path.startsWith(`${inTree}/`) && !one.links.delete(path)) one.files.delete(path)
        }
      },
    ],
    [
      'the tree is gone and its branch is not',
      (one) => {
        one.commit()
        one.inMain('worktree', 'remove', inTree)
      },
    ],
    [
      'both are gone',
      (one) => {
        one.inMain('worktree', 'remove', inTree)
        one.inMain('branch', '-D', branch)
      },
    ],
  ] as readonly (readonly [string, (one: Project) => unknown])[]) {
    const one = await projectOf()
    arrange(one)
    one.calls.length = 0
    expect([name, await one.remove(), one.stands()]).toEqual([name, null, nothing])
    expect([name, one.calls.filter(({ line }) => /^(?:add|commit|switch)\b/.test(line))]).toEqual([name, []])
    expect([name, one.files.get(`${main}/a.txt`), one.git.commitOf('shop-1') === null]).toEqual([name, 'old\n', false])
  }
})

test('a tree that somebody locked, whose agent runs or that git does not list as its own stays with all in it and is named', async () => {
  const lock = (reason: string) => (one: Project) => {
    one.inMain('worktree', 'lock', '--reason', reason, inTree)
  }
  const start = (status: string) => (one: Project) => {
    // A message starts the agent while the folders are looked through.
    const { list } = one.$.fs
    Object.assign(one.$.fs, {
      list: (path: string) => {
        one.agents.push({ id: 'a7', status })
        return list(path)
      },
    })
  }
  for (const [name, arrange, says] of [
    ['a lock of the person', lock('my notes'), 'for this reason: my notes'],
    ['the lock of a copy that the person said to keep', lock('you told orchestra to keep it'), 'for this reason: you told orchestra to keep it'],
    ['its agent runs', start('running'), 'Its agent runs'],
    ['its agent waits for its own work', start('waiting'), 'Its agent runs'],
    [
      'a link stands in its place',
      (one) => {
        one.links.delete(`${inTree}/ignored/link`)
        one.files.delete(`${inTree}/found.txt`)
        one.inMain('worktree', 'remove', inTree)
        one.inMain('branch', '-D', branch)
        one.links.set(inTree, 'C:/mine')
      },
      `The folder ${inTree} of an agent's copy of the project is still there`,
    ],
  ] as readonly (readonly [string, (one: Project) => unknown, string])[]) {
    const one = await projectOf()
    one.write('found.txt')
    one.links.set(`${inTree}/ignored/link`, 'C:/mine')
    arrange(one)
    const before = one.stands()
    expect([name, await one.remove()]).toEqual([name, expect.stringContaining(says)])
    expect([name, one.stands(), one.steps]).toEqual([name, before, []])
    expect(one.files.get('C:/mine/keep.txt')).toEqual('mine\n')
  }
})

test('each link goes as a link before git is called, and one that stays keeps git away', async () => {
  const leaveLinks = async () => {
    const one = await projectOf()
    one.links.set(`${inTree}/ignored/deep/link`, 'C:/mine')
    one.links.set(`${inTree}/ignored/nowhere`, null)
    one.links.set(`${inTree}/data`, 'C:/mine')
    return one
  }
  const one = await leaveLinks()
  // As git checks it out: `kept-link` is tracked.
  one.links.set(`${inTree}/kept-link`, 'C:/mine')
  expect([await one.remove(), one.stands()]).toEqual([null, nothing])
  expect([...one.steps].sort()).toEqual(
    ['data', 'ignored/deep/link', 'ignored/nowhere', 'kept-link'].map((path) => `remove ${inTree}/${path}`),
  )
  const last = one.calls.find(({ line }) => line.includes('worktree remove'))
  // From outside the tree, and on Windows past a path of more than 260 signs, at which git else stops half way.
  expect(last).toEqual({ line: `worktree remove --force ${inTree}`, folder: main, removed: 4, isLong: true })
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
    expect(await other.remove()).toContain(says)
    expect(other.calls.some(({ line }) => line.includes('worktree remove'))).toBe(false)
    expect(other.stands()).toMatchObject({ isListed: true, hasBranch: true })
  }
})

test('what stays once git has begun is named: a folder for the person to delete, a branch with the reason', async () => {
  const one = await projectOf()
  const folder = `The folder ${inTree} of an agent's copy of the project is still there`
  one.write('ignored/open.txt')
  one.git.held.add(`${inTree}/ignored/open.txt`)
  const whys: string[] = []
  // The second call meets a folder git no longer lists, and deletes nothing in it.
  for (let time = 0; time < 2; time += 1) {
    whys.push((await one.remove()) ?? '')
    const { isListed, hasBranch } = one.stands()
    expect([isListed, hasBranch, one.files.has(`${inTree}/ignored/open.txt`)]).toEqual([false, false, true])
  }
  expect(whys.map((why) => why.startsWith(folder))).toEqual([true, true])
  expect(whys.map((why) => why.includes('failed to delete'))).toEqual([true, false])

  const other = await projectOf()
  other.beside.ask = (line) => {
    // While git removes the tree, somebody checks its branch out elsewhere.
    if (line.startsWith('rev-parse') && !other.stands().isListed) other.git.run(main, ['worktree', 'add', 'C:/aside', branch])
    return undefined
  }
  expect(await other.remove()).toContain('cannot delete branch')
  expect(other.stands()).toEqual({ ...nothing, hasBranch: true })
})
