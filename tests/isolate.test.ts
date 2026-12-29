// The making of a tree, before the agent that works in it takes its first turn.
import type {
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
  VcsIsolateInput,
  VcsIsolateResult,
} from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { LogLine } from '../mod/core/records.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { answerIsolate, startInTurn } from '../mod/events/isolate.ts'
import { agentFiles, at, cutAt, data, faultsIn, logged, makeCaller, me, run, withGit, worked } from './caller.ts'
import { type Given, standIn } from './engine.ts'
import { makeGit } from './git.ts'

/** As recorded with Claude Code 2.1.352, with the id of these tests. */
const event = { name: 'agent-a7', from: '/shop', for: 'agent', agentId: 'a7', base: 'fresh' } as const
const path = '/shop/.claude/worktrees/agent-a7'
const branch = 'worktree-agent-a7'
const exclude = '/shop/.git/info/exclude'
const refusal = { deny: 'Cannot create agent worktree: not in a git repository' }
const setUp = '/home/ada/.cache/orchestra/shop/shop-1/scratch/agent-a7/set-up.txt'

interface Case {
  readonly given?: Given
  readonly isHeld?: boolean
  readonly hasGit?: boolean
  readonly e?: Partial<VcsIsolateInput>
  /** What Claude Code answers where it is asked. Without one it makes the tree. */
  readonly beneath?: VcsIsolateResult
  /** Git's own words where it makes no tree. */
  readonly gitRefuses?: string
}

/**
 * A project whose set-up nobody has said yes to, in which an agent is about to get its tree. `calls` holds each step of the
 * making in its order: the line in git's exclude file, the line in the log, Claude Code's own making, orchestra's and the
 * set-up.
 */
function project({ given = worked(me), isHeld = true, hasGit = true, e = {}, beneath, gitRefuses }: Case = {}) {
  const engine = makeCaller({ ...given, files: { '/shop/.claude/orchestra/config.json': '{"tree.setup":"pnpm install"}', ...given.files } })
  if (isHeld) engine.state.set('heldWork', 'shop')
  const git = makeGit(engine.files)
  if (hasGit) {
    git.run('/shop', ['init', '-b', 'main'])
    git.run('/shop', ['add', '--', 'a.txt'])
    git.run('/shop', ['commit', '-m', 'one'])
  }
  const inGit = withGit(engine, git).$
  const calls: string[] = []
  const answers: VcsIsolateResult[] = []
  const write = async (file: string, text: string): Promise<void> => {
    await inGit.fs.write(file, text)
    if (file === exclude) calls.push('excluded')
  }
  // Each file of orchestra's own is written beside its place first.
  const rename = async (from: string, to: string): Promise<void> => {
    await inGit.fs.rename(from, to)
    if (to === setUp) calls.push('set up')
    if (to.includes('/log/') && logged(engine).at(-1) === 'treeMade') calls.push('noted')
  }
  const runGit = (argv: readonly string[], init: object) => {
    if (!argv.includes('add')) return inGit.process.run(argv, init)
    calls.push('made by git')
    if (gitRefuses !== undefined) return Promise.resolve({ exitCode: 128, stdout: '', stderr: gitRefuses })
    return inGit.process.run(argv, init)
  }
  const $ = standIn(inGit, { fs: { write, rename }, process: { run: runGit }, session: { append: () => Promise.resolve() } })
  const goOn = () => {
    calls.push('made')
    if (beneath === undefined) git.run('/shop', ['worktree', 'add', '-b', branch, path])
    const answer = beneath ?? { path, vcs: 'git', branch }
    answers.push(answer)
    return Promise.resolve(answer)
  }
  const isolate = (on: EngineInterface = $, signal = run.signal) =>
    answerIsolate(on, { ...event, ...e }, { ...run, signal, goOn })
  /** The answer for a tree of orchestra's own, which begins at the session's commit. */
  const ownAnswer = { path, vcs: 'orchestra', branch, revision: git.commitOf('main') }
  return { ...engine, $, git, calls, answers, isolate, ownAnswer }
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
    { given: worked(me, { end: at }) },
  ] as const) {
    const { isolate, calls, answers, steps } = project(one)
    expect([await isolate(), calls, steps]).toEqual([answers[0], ['made'], []])
  }
})

test("in a live session orchestra makes each tree at the session's commit, whatever base Claude Code names, and anew where it is gone", async () => {
  const own = ['noted', 'made by git', 'set up']
  for (const [given, calls] of [
    [{}, ['excluded', ...own]],
    // As where the person has set `worktree.baseRef`.
    [{ e: { base: 'head' } }, ['excluded', ...own]],
    // The shell stands in the tree of another agent.
    [{ e: { from: '/shop/.claude/worktrees/agent-a1' } }, ['excluded', ...own]],
    [{ given: { files: { ...worked(me).files, ...agentFiles('a7', 'CHECK') } } }, own],
  ] as const) {
    const one = project(given)
    expect([await one.isolate(), one.calls]).toEqual([one.ownAnswer, calls])
    expect(linesIn(one)).toMatchObject([{ agentId: 'a7', path, branch, commit: one.git.commitOf('main') }])
  }
})

test('without git, and for an agent of no record that had a tree before, the answer is what Claude Code says', async () => {
  const noted = { at, kind: 'treeMade', session: 'shop-1', conversation: me, agentId: 'a7', path, branch, commit: 'beef' }
  const log = { [`${data}/shop/log/0001.jsonl`]: `${JSON.stringify(noted)}\n` }
  for (const given of [
    { hasGit: false, beneath: refusal },
    { beneath: refusal, given: { files: { ...worked(me).files, ...log } } },
  ] as const) {
    const { isolate, calls } = project(given)
    expect([await isolate(), calls]).toEqual([refusal, ['made']])
  }
})

test("where git makes no tree, the agent's start is refused in git's words", async () => {
  const gitRefuses = 'fatal: could not create work tree dir'
  expect(await project({ gitRefuses }).isolate()).toEqual({ deny: gitRefuses })
})

test('an agent that goes on in a new process keeps its tree, which is not set up or noted a second time', async () => {
  const files = { ...worked(me).files, ...agentFiles('a7', 'CHECK'), [`${path}/.git`]: 'gitdir: x\n' }
  const one = project({ given: { files } })
  expect(await one.isolate()).toEqual({ path, vcs: 'orchestra', branch })
  expect([one.calls, logged(one)]).toEqual([[], []])
})

test('an exclude file or a log that cannot be written keeps no agent from its tree, and is one fault', async () => {
  for (const shut of [exclude, `${data}/shop/log/0001.jsonl`]) {
    const one = project()
    one.holdFile(shut, 'EPERM', Infinity)
    expect(await one.isolate()).toEqual(one.ownAnswer)
    expect([shut, one.calls, faultsIn(one).length]).toEqual([shut, [shut === exclude ? 'noted' : 'excluded', 'made by git', 'set up'], 1])
  }
})

test('a step that breaks because Claude Code has given up on the handler is no fault', async () => {
  const one = project()
  const run = (argv: readonly string[]) =>
    argv.includes('--git-path') ? Promise.reject(new Error('the call was stopped')) : one.$.process.run(argv)
  const $ = standIn(one.$, { process: { run } })
  const thrown = await one.isolate($, AbortSignal.abort()).catch(String)
  expect([thrown, one.calls, faultsIn(one)]).toEqual(['Error: the call was stopped', [], []])
})

test('each of several agents that start at once is set up at the commit its own order names, or where its tree began', async () => {
  const given = { files: { ...worked(me).files, [`${data}/shop/request.md`]: 'A till.\n' } }
  const one = project({ given })
  Object.entries(worked(me, cutAt(one.git.commitOf('main') ?? '')).files ?? {}).forEach(([file, text]) => one.files.set(file, text))
  // The session's branch, whose work is checked, while the folder stands on another commit.
  one.git.run('/shop', ['switch', '-c', 'shop-1'])
  one.files.set('/shop/till.ts', 'tea')
  one.git.run('/shop', ['add', '--', 'till.ts'])
  one.git.run('/shop', ['commit', '-m', 'built'])
  const built = one.git.commitOf('shop-1')
  one.git.run('/shop', ['switch', 'main'])
  one.files.set('/shop/later.txt', 'later')
  one.git.run('/shop', ['add', '--', 'later.txt'])
  one.git.run('/shop', ['commit', '-m', 'later'])
  const began = one.git.commitOf('main')
  one.files.set('/shop/.claude/orchestra/config.json', '{"tree.setup":"pnpm install"}')
  const nowhere = '1234567890123456789012345678901234567890'
  const folderOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
  /** By the agent's id: the commit its tree stands on as its set-up runs, and whether the later file is there. */
  const setUpAt: Record<string, unknown> = {}
  const write = (file: string, text: string) => {
    const [, id] = /agent-(\w+)\/set-up\.txt/.exec(file) ?? []
    if (id !== undefined) {
      const head = one.git.run(folderOf(id), ['rev-parse', 'HEAD']).stdout.trim()
      setUpAt[id] = [head, one.files.has(`${folderOf(id)}/later.txt`)]
    }
    return one.$.fs.write(file, text)
  }
  // The clock of these tests is over a wait at once, and here each turn comes in time.
  const $ = standIn(one.$, { clock: { sleep: () => new Promise(() => undefined) }, fs: { write } })
  const isolate = (id: string) => answerIsolate($, { ...event, name: `agent-${id}`, agentId: id }, { ...run, goOn: () => Promise.resolve(refusal) })
  const calls = [
    ['a1', 'CHECK'],
    ['a3', 'CHECK-2'],
    ['a4', 'looker'],
  ] as const
  let arrived = 0
  let begin = (): void => undefined
  const together = new Promise<void>((resolve) => {
    begin = resolve
  })
  /** An `Agent` call as Claude Code answers it. The spawns begin together. */
  const start = async ([id, name]: (typeof calls)[number]) => {
    const spawned = async (): Promise<AgentSpawnResult> => {
      // The first is the last whose tree would be asked for, and the one without an order comes while that is on its way.
      const wait = id === 'a1' ? 1000 : id === 'a4' ? 300 : 0
      for (let turn = 0; turn < wait; turn += 1) await Promise.resolve()
      const { deny } = await isolate(id)
      return deny === undefined ? { model: 'claude-opus-5-5', agentId: id } : { deny }
    }
    const call = { tool: 'Agent', tool_use_id: `u-${id}`, subagent_type: 'general-purpose', name, prompt: '', isolation: 'worktree' }
    const spawn = { ...call, subagentType: 'general-purpose', prompt: '', description: '' } as unknown as AgentSpawnInput
    const goOn = async (): Promise<ToolCallResult> => {
      arrived += 1
      if (arrived === calls.length) {
        // The session goes on building once the orders are written.
        one.git.run('/shop', ['switch', 'shop-1'])
        one.git.run('/shop', ['commit', '--allow-empty', '-m', 'built further'])
        one.git.run('/shop', ['switch', 'main'])
        begin()
      }
      await together
      const { agentId } = await answerSpawn($, spawn, { ...run, goOn: spawned }, [])
      return { result: agentId ?? 'none' }
    }
    return answerAgentCall($, call as unknown as ToolCallInput, { ...run, goOn }, [])
  }
  const started = await Promise.all(calls.map(start))
  expect(started.map(({ result }) => result)).toEqual(calls.map(([id]) => id))
  // Two whose trees are gone are started again by a message, one of them for a commit that exists no more.
  for (const [id, name, reads] of [['a5', 'CHECK-3', built], ['a6', 'CHECK-4', nowhere]] as const) {
    Object.entries(agentFiles(id, name, { reads })).forEach(([file, text]) => one.files.set(file, text))
    await isolate(id)
  }
  const read = [built, false]
  expect(setUpAt).toEqual({ a1: read, a3: read, a4: [one.git.commitOf('shop-1'), false], a5: read, a6: [began, true] })
  expect(faultsIn(one)).toHaveLength(1)
})

/** A project with two commits on `main`, and the making of the tree of the agent of an id at the later one. */
function twoCommits() {
  const one = project()
  const began = one.git.commitOf('main')
  one.git.run('/shop', ['commit', '--allow-empty', '-m', 'two'])
  const later = one.git.commitOf('main')
  /** Gives the commit the tree then stands on. */
  const isolate = async (id: string): Promise<string> => {
    const folder = `/shop/.claude/worktrees/agent-${id}`
    await answerIsolate(one.$, { ...event, name: `agent-${id}`, agentId: id }, { ...run, goOn: () => Promise.resolve(refusal) })
    return one.git.run(folder, ['rev-parse', 'HEAD']).stdout.trim()
  }
  return { one, began, later, isolate }
}

test('behind a start that hangs the next ones go on without a commit, until the line is empty', async () => {
  const { one, began, later, isolate } = twoCommits()
  let answer = (): void => undefined
  const hanging = startInTurn(one.$, run.signal, began, () => new Promise<void>((resolve) => (answer = resolve)))
  const start = (id: string, signal = run.signal) => startInTurn(one.$, signal, began, () => isolate(id))
  // The person stopped this one as it waited.
  expect(await start('a1', AbortSignal.abort()).catch(() => 'stopped')).toBe('stopped')
  expect([await start('a2'), await start('a3')]).toEqual([later, later])
  answer()
  await hanging
  expect(await start('a4')).toBe(began)
})

test('a start that is stopped as it waits lets no later one go on before the start ahead of both', async () => {
  const { one, began, later, isolate } = twoCommits()
  /** The clock of a handler whose wait ends so. */
  const waiting = (sleep: () => Promise<void>) => standIn(one.$, { clock: { sleep } })
  const long = waiting(() => new Promise(() => undefined))
  let ask = (): void => undefined
  const asked = new Promise<void>((resolve) => (ask = resolve))
  const slow = startInTurn(long, run.signal, null, () => asked.then(() => isolate('a1')))
  const stopped = startInTurn(
    waiting(() => Promise.reject(new Error('stopped'))),
    run.signal,
    null,
    () => isolate('a2'),
  )
  await expect(stopped).rejects.toThrow('stopped')
  // Had it gone on by now, the slow one's tree would be asked for first and get its commit.
  const last = startInTurn(long, run.signal, began, () => asked.then(() => isolate('a3')))
  for (let turn = 0; turn < 100; turn += 1) await Promise.resolve()
  ask()
  expect([await slow, await last]).toEqual([later, began])
})
