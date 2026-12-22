// The making of a tree, before the agent that works in it takes its first turn.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { LogLine } from '../mod/core/records.ts'
import type { AgentTree } from '../mod/core/types.ts'
import { answerIsolate, type TreeSteps } from '../mod/events/isolate.ts'
import { agentFiles, data, faultsIn, logged, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import type { Given } from './engine.ts'
import { makeGit } from './git.ts'

/** As checks/payloads/windows/vcs.isolate.json holds it, with the id of these tests and the base a live session gives. */
const event = { name: 'agent-a7', from: '/shop', for: 'agent', agentId: 'a7', base: 'head' } as const
const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const exclude = '/shop/.git/info/exclude'
const refusal = { deny: 'Cannot create agent worktree: not in a git repository' }
const own: AgentTree = { agentId: 'a7', path, branch, commit: 'beef', isOurs: true }
const ownAnswer = { path, vcs: 'orchestra', branch, revision: 'beef' }

interface Case {
  readonly given?: Given
  readonly isHeld?: boolean
  readonly hasGit?: boolean
  readonly e?: Partial<VcsIsolateInput>
  /** What Claude Code answers. Without one it makes the tree. */
  readonly beneath?: VcsIsolateResult
  readonly made?: Awaited<ReturnType<TreeSteps['makeTree']>>
}

/** A project in which an agent is about to get its tree, and each step of the making in its order. */
function project({ given = worked(me), isHeld = true, hasGit = true, e = {}, beneath, made = own }: Case = {}) {
  const engine = makeCaller(given)
  if (isHeld) engine.state.set('heldWork', 'shop')
  const git = makeGit(engine.files)
  if (hasGit) {
    git.run('/shop', ['init', '-b', 'main'])
    git.run('/shop', ['add', '--', 'a.txt'])
    git.run('/shop', ['commit', '-m', 'one'])
  }
  const { $ } = withGit(engine, git)
  const calls: string[] = []
  const answers: VcsIsolateResult[] = []
  /** What stands by now of what has to stand before a step. */
  const stands = () => [...(engine.files.has(exclude) ? ['excluded'] : []), ...logged(engine)].join(' ')
  const goOn = () => {
    calls.push(`next: ${stands()}`)
    if (beneath === undefined) git.run('/shop', ['worktree', 'add', '-b', branch, path])
    const answer = beneath ?? { path, vcs: 'git', branch }
    answers.push(answer)
    return Promise.resolve(answer)
  }
  const steps: TreeSteps = {
    setUpTree: (_scope, tree) => {
      calls.push(`setUpTree ${tree.path}: ${stands()}`)
      return Promise.resolve()
    },
    makeTree: (_scope, agentId) => {
      calls.push(`makeTree ${agentId}: ${stands()}`)
      return Promise.resolve(made)
    },
    remakeTree: (_scope, { name }) => {
      calls.push(`remakeTree ${name}`)
      return Promise.resolve(made)
    },
  }
  const isolate = (on: EngineInterface = $, signal = run.signal) =>
    answerIsolate(on, { ...event, ...e }, { ...run, signal, goOn }, steps)
  return { ...engine, $, git, calls, answers, isolate }
}

const linesIn = ({ files }: Pick<ReturnType<typeof project>, 'files'>): LogLine[] =>
  [...files].flatMap(([file, text]) =>
    file.includes('/log/')
      ? text
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as LogLine)
      : [],
  )

test("a session's own tree, and any tree where no session is live, are Claude Code's alone", async () => {
  for (const one of [
    { e: { for: 'session', agentId: undefined } },
    { given: {}, isHeld: false },
    { given: worked(me, { end: recorded.createdAt }) },
  ] as const) {
    const { isolate, calls, answers, steps } = project(one)
    expect([await isolate(), calls, steps]).toEqual([answers[0], ['next: '], []])
  }
})

test("in a live session Claude Code's tree is kept out of git, made, noted and set up, and answered as it came", async () => {
  const one = project()
  expect(await one.isolate()).toBe(one.answers[0])
  expect(one.calls).toEqual(['next: excluded', `setUpTree ${path}: excluded treeMade`])
  expect(linesIn(one)).toMatchObject([{ agentId: 'a7', path, branch, commit: one.git.commitOf('main'), isOurs: false }])
})

test('orchestra makes the tree where the base is another, where Claude Code refuses, and anew where it is gone', async () => {
  for (const [given, calls] of [
    [{ e: { base: 'fresh' } }, ['makeTree a7: excluded']],
    [{ beneath: refusal }, ['next: excluded', 'makeTree a7: excluded']],
    [{ given: { files: { ...worked(me).files, ...agentFiles('a7', 'S1-BUILD') } } }, ['remakeTree S1-BUILD']],
  ] as const) {
    const one = project(given)
    // It comes back noted and set up, so neither is done again.
    expect([await one.isolate(), one.calls, logged(one)]).toEqual([ownAnswer, calls, []])
  }
})

test("a dispatch from another checkout than the session's gets a tree of the session's commit", async () => {
  const one = project({ e: { from: '/shop/.claude/worktrees/agent-a1' } })
  one.git.run('/shop', ['worktree', 'add', '-b', 'worktree-agent-a1', '/shop/.claude/worktrees/agent-a1'])
  expect([await one.isolate(), one.calls]).toEqual([ownAnswer, ['makeTree a7: excluded']])

  // A folder below the session's checkout is the same checkout.
  const below = project({
    e: { from: '/shop/src' },
    given: { files: { ...worked(me).files, '/shop/src/till.ts': '' } },
  })
  await below.isolate()
  expect(below.calls[0]).toBe('next: excluded')
})

test('a refusal is handed on as it came without git, and for an agent of no record that had a tree before', async () => {
  const noted = { at: recorded.createdAt, kind: 'treeMade', session: 'shop-1', conversation: me, ...own }
  const log = { [`${data}/shop/log/0001.jsonl`]: `${JSON.stringify(noted)}\n` }
  for (const given of [
    { hasGit: false, beneath: refusal },
    { hasGit: false, beneath: refusal, e: { base: 'fresh' } },
    { beneath: refusal, given: { files: { ...worked(me).files, ...log } } },
  ] as const) {
    const { isolate, calls } = project(given)
    expect([await isolate(), calls.length]).toEqual([refusal, 1])
  }
})

test("where git makes no tree either, the agent's start is refused in git's words, behind Claude Code's reason", async () => {
  const made = { refusal: 'fatal: could not create work tree dir' }
  expect(await project({ e: { base: 'fresh' }, made }).isolate()).toEqual({ deny: made.refusal })
  expect(await project({ beneath: refusal, made }).isolate()).toEqual({ deny: `${refusal.deny}\n${made.refusal}` })
})

test('an agent that goes on in a new process keeps its tree, which is not set up or noted a second time', async () => {
  const files = { ...worked(me).files, ...agentFiles('a7', 'S1-BUILD'), [`${path}/.git`]: 'gitdir: x\n' }
  const one = project({ given: { files } })
  expect(await one.isolate()).toEqual({ path, vcs: 'orchestra', branch })
  expect([one.calls, logged(one)]).toEqual([[], []])
})

test('an exclude file or a log that cannot be written keeps no agent from its tree, and is one fault', async () => {
  for (const shut of [exclude, `${data}/shop/log/0001.jsonl`]) {
    const one = project()
    one.holdFile(shut, 'EPERM', Infinity)
    expect(await one.isolate()).toBe(one.answers[0])
    expect([shut, one.calls.length, faultsIn(one).length]).toEqual([shut, 2, 1])
  }
})

test('a step that breaks because Claude Code has given up on the handler is no fault', async () => {
  const one = project()
  const process = {
    run: (argv: readonly string[]) =>
      argv.includes('--git-path') ? Promise.reject(new Error('the call was stopped')) : one.$.process.run([...argv]),
  }
  const $ = { ...one.$, process } as unknown as EngineInterface
  const thrown = await one.isolate($, AbortSignal.abort()).catch(String)
  expect([thrown, one.calls, faultsIn(one)]).toEqual(['Error: the call was stopped', [], []])
})

test("Claude Code's own spelling of a path is answered, and the log holds orchestra's", async () => {
  const root = 'C:/Büro Ä/shop'
  const home = 'C:/Users/ada/.local/share/orchestra'
  const windows = { platform: 'windows', env: { USERPROFILE: 'C:\\Users\\ada' } } as const
  const answer = { path: 'C:\\Büro Ä\\shop\\.claude\\worktrees\\agent-a7', vcs: 'git', branch, revision: 'beef' }
  const one = project({ given: windows, hasGit: false, e: { from: 'C:\\Büro Ä\\shop' }, beneath: answer })
  const session = { ...one.$.session, root: () => Promise.resolve('C:\\Büro Ä\\shop') }
  const $ = { ...one.$, session }
  one.files.set(`${root}/a.txt`, '')
  one.files.set(
    `${home}/held/${await keyOf(root)}.json`,
    JSON.stringify({ conversation: me, title: null, work: 'shop' }),
  )
  one.files.set(`${home}/shop/work.json`, JSON.stringify({ ...recorded, workspace: root }))
  expect(await one.isolate($)).toBe(one.answers[0])
  expect(linesIn(one)).toMatchObject([{ path: `${root}/.claude/worktrees/agent-a7`, commit: 'beef' }])
})
