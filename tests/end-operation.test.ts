// The operation `end`: which trees go, what is given up and what stays, and in which order the session comes to its end.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { end } from '../mod/ops/end.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { endReason, endTexts } from '../mod/text/end.ts'
import { branchTexts } from '../mod/text/merged-branch.ts'
import { headTexts } from '../mod/text/simple.ts'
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
/** An agent of a work that went by a plan before orchestra was updated. */
const writer = 'S1-BUILD'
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
const setUp = `${cache}/scratch/agent-a7/set-up.json`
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
    /** The order of the agent, with the paths it names to change. */
    order(job: 'check' | 'build', paths: readonly string[] = [], agent = name) {
      const header = [headTexts.agent(agent), headTexts.job(job), headTexts.item('S1', 'The till')].join('\n')
      const list = paths.map((path) => `- \`${path}\``).join('\n')
      const named = paths.length === 0 ? '' : `\n\n## ${briefTexts.paths}\n\n${list}`
      files.set(`${folder}/briefs/${agent}.md`, `${header}${named}\n`)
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
    discarded: () =>
      (files.get(log) ?? '')
        .split('\n')
        .filter((line) => line.includes('"discarded"'))
        .map((line) => JSON.parse(line) as JsonObject),
    endOf: () => (JSON.parse(files.get(work) ?? '') as Work).sessions.at(-1)?.end,
    call: (): Promise<Answer> => answerCall(engine, { operations: [end(engine)] }, callOf('end', 'coordinator', {}), { ...run }),
  }
}
type Shop = ReturnType<typeof shop>

/** The agent CHECK has ended and has a copy, which it was to leave as it was. */
const withAgent = (one: Shop): void => {
  one.makeTree()
  one.record('a7', name, { job: 'check' })
  one.order('check')
}

/** The same of a writer, whose copy stays once it holds work. */
const withWriter = (one: Shop): void => {
  one.makeTree()
  one.record('a7', writer)
  one.order('build', ['src/till.ts'], writer)
}

test('a tree that holds nothing goes with its branch, what whoever checked left is given up, and all else stays and is named', async () => {
  const leftBySetUp = (one: Shop): void => {
    one.write('.env', 'KEY=1\n')
    one.files.set(setUp, JSON.stringify({ files: [{ path: '.env', isNew: true, size: 6, mtimeMs: 0 }] }))
  }
  interface Left {
    readonly hasTree: boolean
    readonly hasBranch: boolean
    /** How many lines the log then holds on work that was given up. */
    readonly discards?: number
    /** What the answer names. Without it the answer says of no agent. */
    readonly says?: string
  }
  const gone: Left = { hasTree: false, hasBranch: false }
  const stands: Left = { hasTree: true, hasBranch: true }
  const cases: readonly (readonly [string, (one: Shop) => unknown, Left])[] = [
    // Of an agent that a record names
    [
      'nothing in it',
      (one) => {
        withAgent(one)
      },
      gone,
    ],
    [
      'nothing in it, in a session without a branch',
      (one) => {
        withAgent(one)
        const { sessions, ...rest } = JSON.parse(one.files.get(work) ?? '') as Work
        const cut = sessions.map((its) => ({ ...its, branch: null, base: null }))
        one.files.set(work, JSON.stringify({ ...rest, sessions: cut }))
      },
      gone,
    ],
    [
      'an agent of an earlier session',
      (one) => {
        one.makeTree()
        one.record('a7', name, { session: 'shop-0' })
      },
      gone,
    ],
    [
      'a file the set-up left',
      (one) => {
        withAgent(one)
        leftBySetUp(one)
      },
      gone,
    ],

    [
      'a writer of a work with a plan left a commit, and the work of another agent was given up',
      (one) => {
        withWriter(one)
        one.commit()
        const kept = [{ branch: 'shop-1', tip: one.git.commitOf('shop-1') }]
        one.append('discarded', { agent: 'S2-BUILD', branches: kept, reason: 'Another way.' })
      },
      { ...stands, discards: 1, says: writer },
    ],
    [
      'its tree was deleted by hand, and its branch holds a commit',
      (one) => {
        withWriter(one)
        one.commit()
        one.does('/shop', 'worktree', 'remove', tree)
      },
      { hasTree: false, hasBranch: true, says: writer },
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
      'the same of an agent that was stopped',
      (one) => {
        one.makeTree()
        one.record('a7', name, { state: 'stopped' })
        one.files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n.env\n')
        one.write('.env')
        one.git.held.add(`${tree}/.env`)
        // Git takes it off its list and stops at the held file, before it comes to ".git".
        expect(one.git.run('/shop', ['worktree', 'remove', tree]).exitCode).not.toBe(0)
        expect(one.files.has(`${tree}/.git`)).toBe(true)
      },
      { hasTree: true, hasBranch: false, says: 'Git no longer knows it' },
    ],
    [
      'an agent was stopped, and a removal cut short took the ".git" of its tree',
      (one) => {
        one.makeTree()
        one.record('a7', name, { state: 'stopped' })
        one.files.delete(`${tree}/.git`)
      },
      { ...stands, says: 'no longer a copy of the project' },
    ],
    [
      'an agent filed its report and then ended with an error',
      (one) => {
        one.makeTree()
        one.record('a7', name, { state: 'failed', report: 'reports/CHECK.1.md' })
      },
      gone,
    ],

    // Of whoever checked
    [
      'nothing in it, and a program holds a file of its tree',
      (one) => {
        withAgent(one)
        one.git.held.add(`${tree}/a.txt`)
      },
      // Git's own words.
      { hasTree: true, hasBranch: false, says: 'failed to delete' },
    ],
    [
      'it left a file',
      (one) => {
        withAgent(one)
        one.write('found.txt')
      },
      { hasTree: false, hasBranch: true, discards: 1, says: branch },
    ],
    [
      'it left a file, and a program holds another of its tree',
      (one) => {
        withAgent(one)
        one.write('found.txt')
        one.git.held.add(`${tree}/a.txt`)
      },
      { hasTree: true, hasBranch: true, discards: 1, says: 'failed to delete' },
    ],
    [
      'a key that does not sign keeps Git from that commit',
      (one) => {
        withAgent(one)
        one.write('found.txt')
        expect(one.git.run('/shop', ['config', 'commit.gpgsign', 'true']).exitCode).toBe(0)
      },
      { ...stands, says: '> error: gpg failed to sign the data' },
    ],
    [
      'it left a file, and its order is gone',
      (one) => {
        withAgent(one)
        one.write('found.txt')
        one.files.delete(`${folder}/briefs/${name}.md`)
      },
      { ...stands, says: name },
    ],

    // Of work that was given up before
    [
      'given up, and its tree stayed',
      (one) => {
        withAgent(one)
        one.append('discarded', { agent: name, branches: [{ branch, tip: one.commit() }], reason: 'Another way.' })
      },
      { hasTree: false, hasBranch: true, discards: 1 },
    ],
    [
      'given up, and a commit came since',
      (one) => {
        withWriter(one)
        one.append('discarded', { agent: writer, branches: [{ branch, tip: one.commit() }], reason: 'Another way.' })
        one.commit('more.ts')
      },
      { ...stands, discards: 1, says: writer },
    ],

    // Of an agent that the log alone names
    [
      'killed during its set-up',
      (one) => {
        one.makeTree()
        one.note()
      },
      gone,
    ],
    [
      'an agent of another plugin has ended',
      (one) => {
        one.makeTree()
        one.note()
        one.listed.push({ id: 'a7', status: 'completed', type: 'Explore' })
      },
      gone,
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
    [
      'it holds a file',
      (one) => {
        one.makeTree()
        one.note()
        one.write('found.txt')
      },
      { ...stands, says: tree },
    ],
  ]
  for (const [state, prepare, { hasTree, hasBranch, discards = 0, says }] of cases) {
    const one = shop()
    prepare(one)
    const { text, exitCode } = await one.call()
    const found = [one.standsAt(tree), one.git.commitOf(branch) !== null, one.discarded().length]
    expect([state, ...found]).toEqual([state, hasTree, hasBranch, discards])
    expect([state, exitCode, typeof one.endOf()]).toEqual([state, 0, 'string'])
    expect([state, one.standsAt('/shop/a.txt')]).toEqual([state, true])
    if (says === undefined) expect([state, text]).toEqual([state, expect.stringMatching(ended)])
    else {
      expect([state, text]).toEqual([state, expect.stringContaining(says)])
      // What stays is named once, with what can be done about it.
      const named = text.split('\n\n').filter((one) => /tell Claude to (?:remove|delete) it|stands as it is/.test(one))
      if (hasTree && says !== log) expect([state, named.length]).toEqual([state, 1])
    }
  }
})

test('what whoever checked left stands on its branch, with the end of the session as the reason, and the next tree still goes', async () => {
  const one = shop()
  withAgent(one)
  one.write('found.txt')
  one.makeTree('a8')
  one.record('a8', 'CHECK-2')
  expect((await one.call()).text).toContain(endTexts.changedNothing(name))
  expect(one.discarded()).toMatchObject([
    { agent: name, branches: [{ branch, tip: one.git.commitOf(branch) }], reason: endReason('shop-1') },
  ])
  expect(one.does('/shop', 'diff', '--name-only', 'shop-1', branch)).toBe('found.txt')
  expect(one.standsAt(treeOf('a8'))).toBe(false)
})

test('what the person said to keep, or what an agent left that did not end by itself, stays at every later end and is named', async () => {
  const noted = Date.parse(recorded.createdAt)
  const kept = new Date(noted + 60_000).toISOString()
  /** The work was given up at this moment, and its copy was still there. */
  const giveUpAt = (one: Shop, at: string): void => {
    one.append('discarded', { at, agent: name, branches: [{ branch, tip: one.commit() }], reason: 'Another way.' })
  }
  // Whether the copy stands, and what the answer says of the agent. The branch stands each time.
  const inCopy = [true, endTexts.kept(name, branch, tree)] as const
  const asks = [true, tree] as const
  type Case = readonly [string, Partial<Helper>, (one: Shop) => void, readonly [boolean, string | null]]
  const cases: readonly Case[] = [
    ['a file', { keptAt: kept }, (one) => one.write('found.txt'), inCopy],
    // It may hold files that Git ignores.
    ['nothing', { keptAt: kept }, () => undefined, inCopy],
    ['given up, and then kept', { keptAt: kept }, (one) => {
      giveUpAt(one, recorded.createdAt)
    }, inCopy],
    ['the same, once the copy is gone', { keptAt: kept }, (one) => {
      giveUpAt(one, recorded.createdAt)
      one.does('/shop', 'worktree', 'remove', tree)
    }, [false, endTexts.kept(name, branch, null)]],
    ['kept, and then given up', { keptAt: recorded.createdAt }, (one) => {
      giveUpAt(one, kept)
    }, [false, null]],
    ['stopped, with nothing that Git names', { state: 'stopped' }, () => undefined, [true, endTexts.stopped(name, tree)]],
    ['the same, where Git does not list the copies', { state: 'stopped' }, (one) => {
      one.beside.call = (args) => {
        if (args.includes('worktree') && args.includes('list')) throw new Error('planted')
      }
    }, [true, endTexts.stopped(name, tree)]],
    ['ended with an error, with nothing that Git names', { state: 'failed' }, () => undefined, [true, endTexts.stopped(name, tree)]],
    ['not seen to end, as after a kill', { state: 'running' }, (one) => one.write('found.txt'), asks],
    ['ended with an error', { state: 'failed' }, (one) => one.write('found.txt'), asks],
  ]
  for (const [state, change, prepare, [hasCopy, says]] of cases) {
    const one = shop()
    withAgent(one)
    one.record('a7', name, { job: 'check', ...change })
    prepare(one)
    const before = one.discarded().length
    const { text, exitCode } = await one.call()
    expect([state, exitCode, one.standsAt(tree), one.git.commitOf(branch) !== null]).toEqual([state, 0, hasCopy, true])
    expect([state, one.discarded().length, text.split(name).length - 1]).toEqual([state, before, says === null ? 0 : 1])
    if (says !== null) expect([state, text]).toEqual([state, expect.stringContaining(says)])
  }
  // Claude Code clears such a copy away later, with the files in it that Git ignores.
  expect(endTexts.stopped(name, tree)).toEndWith(
    `stays at ${tree}. Claude Code may delete it after some weeks. Tell Claude to keep it if you want it for longer, or ` +
      'to remove it if you do not need it.',
  )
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
  for (const [command, says] of [
    // The sweep asks for the remote, and what whoever checked left is staged before it is kept.
    ['remote', 'The work shop has ended.'],
    ['add', tree],
  ] as const) {
    const one = shop({ isBranchOurs: true })
    withAgent(one)
    if (command === 'add') one.write('found.txt')
    one.beside.call = (args) => {
      if (args.includes(command)) throw new Error('planted')
    }
    const { text, exitCode } = await one.call()
    expect([exitCode, text.includes('The work shop has ended.'), faultsIn(one).length]).toEqual([0, true, 1])
    expect(text).toContain(says)
    expect(typeof one.endOf()).toBe('string')
  }
})
