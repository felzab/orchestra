// The operation `end`: which trees go, what is given up and what stays, and in which order the session comes to its end.
import type { EngineInterface, ProcessRunInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Job } from '../mod/core/jobs.ts'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer, JsonObject } from '../mod/core/types.ts'
import { answerCall } from '../mod/ops/do.ts'
import { endParts } from '../mod/ops/end-parts.ts'
import { end } from '../mod/ops/end.ts'
import { fullParts } from '../mod/ops/handback.ts'
import { briefTexts } from '../mod/text/brief.ts'
import { endReason, endTexts } from '../mod/text/end.ts'
import { handbackSteps, handbackTexts } from '../mod/text/handback.ts'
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

const name = 'S1-BUILD'
const treeOf = (agentId: string): string => `/shop/.claude/worktrees/agent-${agentId}`
const branchOf = (agentId: string): string => `worktree-agent-${agentId}`
const tree = treeOf('a7')
const branch = branchOf('a7')
const folder = `${data}/shop`
const log = `${folder}/log/0001.jsonl`
const work = `${folder}/work.json`
const plan = `${folder}/plan.json`
const record = `${folder}/agents/${name}.json`
const started = `${data}/started/a7.json`
const cache = '/home/ada/.cache/orchestra/shop/shop-1'
const setUp = `${cache}/scratch/agent-a7/set-up.json`
const unplanned = JSON.stringify({ format: 1, sessions: [] })
const ended = endTexts.workEnded('shop')

/** `end` with what it asks about the agents that run, and of its full handback what is left. The rest has tests of its own. */
const alone = ($: EngineInterface) => {
  const parts = [...endParts($).filter(({ kind }) => kind === 'question'), ...fullParts($).filter(({ name: part }) => part === handbackSteps.left)]
  return { operations: [end($, parts)] }
}
/** What it answers. `said` stands in front of the handback, and `left` is all that is left. */
const answerOf = (said: readonly string[] = [], left: string = handbackTexts.nothingLeft): string =>
  [left === second ? endTexts.ended('shop-1') : ended, ...said, handbackTexts.part(handbackTexts.headings.left, [left])].join('\n\n')
/** The same where `shop-2` is planned next. */
const second = handbackTexts.nothingBeside

/** A session in which this conversation works, entered already, so that a call writes nothing before its handler does. */
const session = (change: Partial<Work['sessions'][0]> = {}) =>
  worked(me, { conversations: [{ id: me, title: null, since: recorded.createdAt }], ...change })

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
  // Agents of its own build a work that goes by a plan.
  files.set(plan, unplanned)
  does('/shop', 'add', '-A')
  does('/shop', 'commit', '-m', 'first')
  does('/shop', 'switch', '-c', 'shop-1')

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
    agent: { list: () => Promise.resolve(listed) },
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
    order(job: Job, paths: readonly string[], agent = name) {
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
    call: (): Promise<Answer> => answerCall(engine, alone(engine), callOf('end', 'coordinator', {}), { ...run }),
  }
}
type Shop = ReturnType<typeof shop>

/** The agent S1-BUILD has ended, a writer unless another job is given, and has a tree. */
const withAgent = (one: Shop, job: Job = 'build', paths: readonly string[] = ['src/till.ts']): void => {
  one.makeTree()
  one.record('a7', name)
  one.order(job, paths)
}

test('a tree that holds nothing goes with its branch, what a runner without a path left is given up, and all else stays and is named', async () => {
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
      'that file, changed by the writer',
      (one) => {
        withAgent(one)
        leftBySetUp(one)
        one.write('.env', 'KEY=1\nmore\n')
      },
      { ...stands, says: name },
    ],
    [
      'a commit of a writer without a path did not land, and the work of another agent was given up',
      (one) => {
        withAgent(one, 'build', [])
        one.commit()
        const kept = [{ branch: 'shop-1', tip: one.git.commitOf('shop-1') }]
        one.append('discarded', { agent: 'S2-BUILD', branches: kept, reason: 'Another way.' })
      },
      { ...stands, discards: 1, says: name },
    ],

    [
      'its tree was deleted by hand, and its branch holds a commit',
      (one) => {
        withAgent(one)
        one.commit()
        one.does('/shop', 'worktree', 'remove', tree)
      },
      { hasTree: false, hasBranch: true, says: name },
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
        one.record('a7', name, { state: 'failed', report: 'reports/S1-BUILD.1.md' })
      },
      gone,
    ],

    // Of a runner
    [
      'a runner left nothing',
      (one) => {
        withAgent(one, 'proof', [])
      },
      gone,
    ],
    [
      'a runner left nothing, and a program holds a file of its tree',
      (one) => {
        withAgent(one, 'proof', [])
        one.git.held.add(`${tree}/a.txt`)
      },
      // Git's own words.
      { hasTree: true, hasBranch: false, says: 'failed to delete' },
    ],
    [
      'a runner that was to change nothing left a file',
      (one) => {
        withAgent(one, 'proof', [])
        one.write('found.txt')
      },
      { hasTree: false, hasBranch: true, discards: 1, says: branch },
    ],
    [
      'that runner, and a program holds a file of its tree',
      (one) => {
        withAgent(one, 'proof', [])
        one.write('found.txt')
        one.git.held.add(`${tree}/a.txt`)
      },
      { hasTree: true, hasBranch: true, discards: 1, says: 'failed to delete' },
    ],
    [
      'a key that does not sign keeps Git from that commit',
      (one) => {
        withAgent(one, 'proof', [])
        one.write('found.txt')
        expect(one.git.run('/shop', ['config', 'commit.gpgsign', 'true']).exitCode).toBe(0)
      },
      { ...stands, says: '> error: gpg failed to sign the data' },
    ],
    [
      'a runner that was to change a path left a file',
      (one) => {
        withAgent(one, 'proof', ['src/till.ts'])
        one.write('found.txt')
      },
      { ...stands, says: name },
    ],
    [
      'the order of a runner is gone',
      (one) => {
        withAgent(one, 'proof', [])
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
        withAgent(one)
        one.append('discarded', { agent: name, branches: [{ branch, tip: one.commit() }], reason: 'Another way.' })
        one.commit('more.ts')
      },
      { ...stands, discards: 1, says: name },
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
    if (says === undefined) expect([state, text]).toEqual([state, answerOf()])
    else {
      expect([state, text]).toEqual([state, expect.stringContaining(says)])
      // What stays is named once, under what is left, with what can be done about it.
      if (hasTree && says !== log) {
        const [front, left = ''] = text.split(`## ${handbackTexts.headings.left}`)
        expect([state, front?.includes('stays')]).toEqual([state, false])
        expect([state, left.split('\n').filter((line) => line.startsWith('- ')).length]).toEqual([state, 1])
        expect([state, left]).toEqual([state, expect.stringMatching(/tell Claude to remove it|tell Claude to delete it|`\/orchestra:start` in this folder asks/)])
      }
    }
  }
})

test('what a runner left stands on its branch, with the end of the session as the reason, and the next tree still goes', async () => {
  const one = shop()
  withAgent(one, 'proof', [])
  one.write('found.txt')
  one.makeTree('a8')
  one.record('a8', 'S2-BUILD')
  expect((await one.call()).text).toContain(endTexts.changedNothing(name))
  expect(one.discarded()).toMatchObject([
    { agent: name, branches: [{ branch, tip: one.git.commitOf(branch) }], reason: endReason('shop-1') },
  ])
  expect(one.does('/shop', 'diff', '--name-only', 'shop-1', branch)).toBe('found.txt')
  expect(one.standsAt(treeOf('a8'))).toBe(false)
})

test('what the person said to keep of a runner, or what one left that did not end by itself, stays at every later end and is named', async () => {
  const noted = Date.parse(recorded.createdAt)
  const kept = new Date(noted + 60_000).toISOString()
  /** The work was given up at this moment, and its copy was still there. */
  const giveUpAt = (one: Shop, at: string): void => {
    one.append('discarded', { at, agent: name, branches: [{ branch, tip: one.commit() }], reason: 'Another way.' })
  }
  // Whether the copy stands, and what the answer says of the agent. The branch stands each time.
  const inCopy = [true, endTexts.kept(name, branch, tree)] as const
  const asks = [true, handbackTexts.stays(false)] as const
  type Case = readonly [string, Partial<Helper>, (one: Shop) => void, readonly [boolean, string | null]]
  const cases: readonly Case[] = [
    ['a file', { keptAt: kept }, (one) => one.write('found.txt'), [true, handbackTexts.stays(true)]],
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
    withAgent(one, 'proof', [])
    one.record('a7', name, change)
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
  expect(await one.call()).toEqual({ text: answerOf(), exitCode: 0 })
  // The one look is the handback's own.
  expect(calls.filter((args) => args.includes('worktree'))).toEqual([['git', 'worktree', 'list', '--porcelain']])
})

test('while an agent runs, or may run, nothing goes and the session stays open', async () => {
  const cases: readonly (readonly [string, (one: Shop) => unknown])[] = [
    [name, ({ listed }) => listed.push({ id: 'a7', status: 'running', type: 'orchestra:writer' })],
    [name, ({ listed }) => listed.push({ id: 'a7', status: 'waiting', type: 'orchestra:writer' })],
    [record, ({ files }) => files.set(record, '{')],
    [
      started,
      ({ files, listed }) => {
        files.set(started, '{')
        listed.push({ id: 'a7', status: 'running', type: 'orchestra:writer' })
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

const planned = (state: string, session = 'shop-1') => ({
  number: 1,
  name: session,
  state,
  specification: `specs/${session}.md`,
  preconditions: [],
})
const planFileOf = (...sessions: readonly object[]) => JSON.stringify({ format: 1, sessions, notes: 'mine' })

test('the end is recorded in the work and in its plan, then branch and working files go, and the chat keeps the tools', async () => {
  const one = shop({ isBranchOurs: true })
  one.files.set(plan, planFileOf(planned('running'), planned('planned', 'shop-2')))
  one.files.set(`${data}/my-settings.json`, JSON.stringify({ keepWorkingFilesDays: 0 }))
  one.files.set(`${cache}/scratch/${name}/a.txt`, 'a')
  const { text, exitCode } = await one.call()
  expect([exitCode, text]).toEqual([0, answerOf([branchTexts.moved('shop-1', 'main', false)], second)])
  expect(Date.parse(one.endOf() ?? '')).toBe(Date.UTC(2026, 0, 2, 3, 4, 5))
  expect(JSON.parse(one.files.get(plan) ?? '')).toEqual(
    JSON.parse(planFileOf(planned('ended'), planned('planned', 'shop-2'))),
  )
  // Both go only of a session whose end is recorded.
  expect(one.standsAt(cache)).toBe(false)
  expect([one.git.commitOf('shop-1'), one.git.checkouts()[0]?.branch]).toEqual([null, 'main'])
  // The person answers the handback here.
  expect(one.state.get('offered')).toBe(true)
})

test('a session that nobody planned leaves the plan as it is, and without Git it ends too', async () => {
  for (const text of [unplanned, planFileOf(planned('planned', 'shop-2'))]) {
    const { $, files } = makeCaller(session())
    files.set(plan, text)
    const engine = { ...$, agent: { list: () => Promise.resolve([]) } } as unknown as EngineInterface
    const answer = await answerCall(engine, alone(engine), callOf('end', 'coordinator', {}), run)
    expect([answer, files.get(plan)]).toEqual([{ text: answerOf([], text === unplanned ? undefined : second), exitCode: 0 }, text])
  }
})

test('without a recorded end nothing behind it follows, and without the entry in the plan the rest does', async () => {
  const cases: readonly (readonly [string, (one: Shop) => unknown, boolean])[] = [
    [
      work,
      ({ holdFile }) => {
        holdFile(work, 'EBUSY', Infinity)
      },
      false,
    ],
    [
      'another conversation took this folder',
      ({ beside, files }) => {
        beside.call = (args) => {
          const taken = JSON.stringify({ conversation: 'another', title: null, work: 'shop' })
          if (args.includes('worktree') && args.includes('remove')) files.set(held, taken)
        }
      },
      false,
    ],
    [
      plan,
      ({ holdFile }) => {
        holdFile(plan, 'EBUSY', Infinity)
      },
      true,
    ],
  ]
  for (const [says, prepare, isEnded] of cases) {
    const one = shop({ isBranchOurs: true })
    withAgent(one)
    one.files.set(plan, planFileOf(planned('running')))
    prepare(one)
    const before = one.files.get(plan)
    const { text, exitCode } = await one.call()
    expect(text).toContain(says)
    expect([says, exitCode, one.endOf() !== null, one.files.get(plan)]).toEqual([says, isEnded ? 0 : 1, isEnded, before])
    expect([says, one.git.commitOf('shop-1') === null]).toEqual([says, isEnded])
  }
})

test('a handback given again names a copy that is left, also once the branch of the session is gone', async () => {
  const one = shop({ isBranchOurs: true })
  withAgent(one)
  one.git.held.add(`${tree}/a.txt`)
  for (const call of ['first', 'again']) {
    const { text, exitCode } = await one.call()
    expect([call, exitCode, one.git.commitOf('shop-1')]).toEqual([call, 0, null])
    const [, left] = text.split(`## ${handbackTexts.headings.left}`)
    expect([call, left]).toEqual([call, expect.stringContaining(`The folder ${tree} of an agent's copy`)])
  }
})

test('a step that breaks is one fault, what stays is named, and the session has ended', async () => {
  for (const [command, says] of [
    // The sweep asks for the remote, and what a runner left is staged before it is kept.
    ['remote', ended],
    ['add', tree],
  ] as const) {
    const one = shop({ isBranchOurs: true })
    withAgent(one, 'proof', [])
    if (command === 'add') one.write('found.txt')
    one.beside.call = (args) => {
      if (args.includes(command)) throw new Error('planted')
    }
    const { text, exitCode } = await one.call()
    expect([exitCode, text.startsWith(ended), faultsIn(one).length]).toEqual([0, true, 1])
    expect(text).toContain(says)
    expect(typeof one.endOf()).toBe('string')
  }
})
