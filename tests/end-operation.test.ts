// The operation `end`: which trees go and which stay, and in which order the session comes to its end.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { endTexts } from '../mod/text/end.ts'
import { branchTexts } from '../mod/text/merged-branch.ts'
import {
  agentFiles,
  callOf,
  cutAt,
  data,
  faultsIn,
  held,
  makeCaller,
  me,
  recorded,
  run,
  withGit,
  worked,
} from './caller.ts'
import { makeGit } from './git.ts'

const name = 'CHECK'
const treeOf = (agentId: string): string => `/shop/.claude/worktrees/agent-${agentId}`
const branchOf = (agentId: string): string => `worktree-agent-${agentId}`
const tree = treeOf('a7')
const branch = branchOf('a7')
const folder = `${data}/shop`
const log = `${folder}/log/0001.jsonl`
const work = `${folder}/work.json`
const record = `${folder}/agents/${name}.json`
const started = `${data}/started/a7.json`
const cache = '/home/ada/.cache/orchestra/shop/shop-1'
/** What it answers where no agent left anything. */
const ended = /^The work shop has ended\. It took [^.]*\. Nobody checked it\. Say so\.$/

/** A session in which this conversation works, entered already, so that a call writes nothing before its handler does. It asks for no check. */
const session = (change: Partial<Work['sessions'][0]> = {}) =>
  worked(me, { way: 'quick', conversations: [{ id: me, title: null, since: recorded.createdAt }], ...change })

/** A project with git, in whose open session agents have had trees of their own. */
function shop(change: Partial<Work['sessions'][0]> = {}) {
  // Its branch was there before, so that it stays out of what is said.
  const made = makeCaller(session(cutAt('0a1b2c3', { isBranchOurs: false, ...change })))
  const { files } = made
  const git = makeGit(files)
  const does = (at: string, ...args: readonly string[]): string => {
    const { exitCode, stdout } = git.run(at, args)
    expect([args, exitCode]).toEqual([args, 0])
    return stdout.trim()
  }
  does('/shop', 'init', '-b', 'main')
  files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
  does('/shop', 'add', '-A')
  does('/shop', 'commit', '-m', 'first')
  does('/shop', 'switch', '-c', 'shop-1')
  files.set(work, (files.get(work) ?? '').replace('0a1b2c3', git.commitOf('main') ?? ''))

  const { $ } = withGit(made, git)
  const listed: { id: string; status: string; type: string }[] = []
  /** What happens as git is called with this command, before git answers. */
  const beside: { call: (args: readonly string[]) => void } = { call: () => undefined }
  const process = {
    run: async (argv: readonly string[], init: ProcessRunInit) => {
      beside.call(argv)
      return $.process.run([...argv], init)
    },
  }
  const engine = {
    ...$,
    // The made-up disk keeps a folder whose last file git took.
    fs: { ...$.fs, exists: (path: string) => Promise.resolve(standsAt(path)) },
    process,
    plugin: { root: '/plugin' },
    // New versions come by themselves, so nothing is said of them.
    settings: { read: () => Promise.resolve({ orchestra: { autoUpdate: true } }) },
    agent: { list: () => Promise.resolve(listed) },
    session: { ...$.session, surfaces: () => Promise.resolve([]) },
  } as unknown as EngineInterface
  const standsAt = (path: string): boolean => [...files.keys()].some((one) => `${one}/`.startsWith(`${path}/`))
  const append = (kind: string, fields: JsonObject): void => {
    const line = { at: recorded.createdAt, kind, session: 'shop-1', conversation: me, ...fields }
    files.set(log, `${files.get(log) ?? ''}${JSON.stringify(line)}\n`)
  }
  return {
    ...made,
    git,
    does,
    listed,
    beside,
    append,
    /** The tree git makes for an agent, which nothing of orchestra's names yet. */
    makeTree: (agentId = 'a7') => does('/shop', 'worktree', 'add', '-b', branchOf(agentId), treeOf(agentId)),
    record(agentId: string, agent: string, helper: Partial<Helper> = {}) {
      const written = agentFiles(agentId, agent, { state: 'reported', ...helper })
      for (const [path, text] of Object.entries(written)) files.set(path, text)
    },
    /** The log's line on a tree that was about to be set up. */
    note: (fields: JsonObject = {}) => {
      append('treeMade', { agentId: 'a7', path: tree, branch, commit: git.commitOf('main'), isOurs: true, ...fields })
    },
    write: (path: string, text = 'new\n') => files.set(`${tree}/${path}`, text),
    commit(path = 'own.ts'): string {
      files.set(`${tree}/${path}`, 'new\n')
      does(tree, 'add', '-A')
      does(tree, 'commit', '-m', "The agent's own")
      return does(tree, 'rev-parse', 'HEAD')
    },
    standsAt,
    endOf: () => (JSON.parse(files.get(work) ?? '') as Work).sessions.at(-1)?.end,
    call: (): Promise<Answer> => answerCall(engine, { operations: [end(engine)] }, callOf('end', 'coordinator', {}), { ...run }),
  }
}
type Shop = ReturnType<typeof shop>

/** The agent CHECK has ended and has a copy, which it was to leave as it was. */
const withAgent = (one: Shop): void => {
  one.makeTree()
  one.record('a7', name)
}

/** The same of an agent that built, as an earlier version sent one out. */
const withWriter = (one: Shop): void => {
  one.makeTree()
  one.record('a7', 'S1-BUILD', { type: 'orchestra:writer', job: 'build', item: 'S1' })
}

test('the tree of an agent that checked goes with all it left there and its branch, however it ended, and no other goes', async () => {
  interface Left {
    readonly hasTree: boolean
    readonly hasBranch: boolean
    /** What the answer names. Without it the answer says of no agent. */
    readonly says?: string
  }
  const gone: Left = { hasTree: false, hasBranch: false }
  const stands: Left = { hasTree: true, hasBranch: true }
  /** Whoever checked, with a record that says so. */
  const checked = (change: Partial<Helper>) => (one: Shop): void => {
    one.makeTree()
    one.record('a7', name, change)
    one.write('found.txt')
    one.commit()
  }
  const cases: readonly (readonly [string, (one: Shop) => unknown, Left])[] = [
    ['nothing in it', withAgent, gone],
    [
      'a file, and a commit of its own',
      (one) => {
        withAgent(one)
        one.commit()
        one.write('found.txt')
      },
      gone,
    ],
    ['an agent of an earlier session', checked({ session: 'shop-0' }), gone],
    ['one that was stopped', checked({ state: 'stopped' }), gone],
    ['one that ended with an error', checked({ state: 'failed' }), gone],
    ['one that was not seen to end, as after a kill', checked({ state: 'running' }), gone],
    [
      'the person had an earlier version keep it',
      (one) => {
        checked({ keptAt: recorded.createdAt })(one)
        one.does('/shop', 'worktree', 'lock', '--reason', 'you told orchestra to keep it', tree)
      },
      { ...stands, says: 'for this reason: you told orchestra to keep it' },
    ],
    [
      'a folder is left that Git no longer knows',
      (one) => {
        one.record('a7', name)
        one.write('open.txt')
      },
      { hasTree: true, hasBranch: false, says: name },
    ],
    [
      'a program holds a file of its tree',
      (one) => {
        withAgent(one)
        one.git.held.add(`${tree}/a.txt`)
      },
      // Git's own words.
      { hasTree: true, hasBranch: false, says: 'failed to delete' },
    ],
    [
      'an agent that built, with a file in no commit',
      (one) => {
        withWriter(one)
        one.write('own.ts')
      },
      stands,
    ],
    [
      'an agent that built, with a commit',
      (one) => {
        withWriter(one)
        one.commit()
      },
      stands,
    ],

    // Of an agent that the log alone names
    [
      'orchestra made it for whoever',
      (one) => {
        one.makeTree()
        one.note()
      },
      { ...stands, says: endTexts.stays(null, endTexts.ofNobody(tree, branch)) },
    ],
    [
      'an agent of another plugin runs',
      (one) => {
        one.makeTree()
        one.note()
        one.listed.push({ id: 'a7', status: 'running', type: 'Explore' })
      },
      stands,
    ],
    [
      'Claude Code made it',
      (one) => {
        one.makeTree()
        one.note()
        one.note({ isOurs: false })
      },
      stands,
    ],
    [
      'the line on it is damaged',
      (one) => {
        one.makeTree()
        one.files.set(log, '{"kind":\n')
      },
      { ...stands, says: log },
    ],
  ]
  for (const [state, prepare, { hasTree, hasBranch, says }] of cases) {
    const one = shop()
    prepare(one)
    const before = [...one.files].filter(([path]) => path.startsWith(`${tree}/`))
    const { text, exitCode } = await one.call()
    expect([state, one.standsAt(tree), one.git.commitOf(branch) !== null]).toEqual([state, hasTree, hasBranch])
    if (hasBranch) expect([state, [...one.files].filter(([path]) => path.startsWith(`${tree}/`))]).toEqual([state, before])
    expect([state, exitCode, typeof one.endOf()]).toEqual([state, 0, 'string'])
    expect([state, one.standsAt('/shop/a.txt'), one.does('/shop', 'log', '-1', '--format=%s', 'shop-1')]).toEqual([state, true, 'first'])
    expect([state, text]).toEqual([state, says === undefined ? expect.stringMatching(ended) : expect.stringContaining(says)])
  }
})

test('agents whose tree and branch went long ago cost no look at the trees, of which each takes a second', async () => {
  const one = shop()
  one.record('a7', name)
  const calls: (readonly string[])[] = []
  one.beside.call = (args) => calls.push(args)
  expect(await one.call()).toEqual({ text: expect.stringMatching(ended), exitCode: 0 })
  expect(calls.filter((args) => args.includes('worktree'))).toEqual([])
})

test('while an agent runs, or may run, nothing goes and the session stays open', async () => {
  const cases: readonly (readonly [string, (one: Shop) => unknown])[] = [
    [name, ({ listed }) => listed.push({ id: 'a7', status: 'running', type: 'general-purpose' })],
    [name, ({ listed }) => listed.push({ id: 'a7', status: 'waiting', type: 'general-purpose' })],
    [record, ({ files }) => files.set(record, '{')],
    [
      started,
      ({ files, listed }) => {
        files.set(started, '{')
        listed.push({ id: 'a7', status: 'running', type: 'general-purpose' })
      },
    ],
  ]
  for (const [says, prepare] of cases) {
    const one = shop()
    withAgent(one)
    prepare(one)
    const before = [...one.files]
    const { text, exitCode } = await one.call()
    expect(text).toContain(says)
    expect([says, exitCode, [...one.files]]).toEqual([says, 1, before])
  }
})

test('the end is recorded in the work, then branch and working files go, and the chat keeps the tools', async () => {
  const one = shop({ isBranchOurs: true })
  one.files.set(`${data}/my-settings.json`, JSON.stringify({ keepWorkingFilesDays: 0 }))
  one.files.set(`${cache}/scratch/${name}/a.txt`, 'a')
  const { text, exitCode } = await one.call()
  expect([exitCode, text]).toEqual([0, expect.stringContaining(branchTexts.moved('shop-1', 'main', false))])
  expect(Date.parse(one.endOf() ?? '')).toBe(Date.UTC(2026, 0, 2, 3, 4, 5))
  // Both go only of a session whose end is recorded.
  expect(one.standsAt(cache)).toBe(false)
  expect([one.git.commitOf('shop-1'), one.git.checkouts()[0]?.branch]).toEqual([null, 'main'])
  // The person answers the closing message here.
  expect(one.state.get('offered')).toBe(true)
})

test('without a recorded end nothing behind it follows', async () => {
  const cases: readonly (readonly [string, (one: Shop) => unknown])[] = [
    [
      work,
      ({ holdFile }) => {
        holdFile(work, 'EBUSY', Infinity)
      },
    ],
    [
      'another conversation took this folder',
      ({ beside, files }) => {
        beside.call = (args) => {
          const taken = JSON.stringify({ conversation: 'another', title: null, work: 'shop' })
          if (args.includes('worktree') && args.includes('remove')) files.set(held, taken)
        }
      },
    ],
  ]
  for (const [says, prepare] of cases) {
    const one = shop({ isBranchOurs: true })
    withAgent(one)
    prepare(one)
    const { text, exitCode } = await one.call()
    expect(text).toContain(says)
    expect([says, exitCode, one.endOf(), one.git.commitOf('shop-1') === null]).toEqual([says, 1, null, false])
  }
})

test('an outcome given again names a copy that is left, also once the branch of the session is gone', async () => {
  const one = shop({ isBranchOurs: true })
  withAgent(one)
  one.git.held.add(`${tree}/a.txt`)
  for (const call of ['first', 'again']) {
    const { text, exitCode } = await one.call()
    expect([call, exitCode, one.git.commitOf('shop-1')]).toEqual([call, 0, null])
    expect([call, text]).toEqual([call, expect.stringContaining(`The folder ${tree} of an agent's copy`)])
  }
})

test('a step that breaks is one fault, what stays is named, and the session has ended', async () => {
  const one = shop({ isBranchOurs: true })
  withAgent(one)
  one.git.held.add(`${tree}/a.txt`)
  // The sweep asks for the remote.
  one.beside.call = (args) => {
    if (args.includes('remote')) throw new Error('planted')
  }
  const { text, exitCode } = await one.call()
  expect([exitCode, text.includes('The work shop has ended.'), faultsIn(one).length]).toEqual([0, true, 1])
  expect(text).toContain(tree)
  expect(typeof one.endOf()).toBe('string')
})
