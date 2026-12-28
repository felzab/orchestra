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
import { briefFile, keyOf } from '../mod/core/paths.ts'
import type { LogLine } from '../mod/core/records.ts'
import type { AgentTree } from '../mod/core/types.ts'
import { answerAgentCall, answerSpawn } from '../mod/events/dispatch.ts'
import { answerIsolate, startInTurn, type TreeSteps } from '../mod/events/isolate.ts'
import { makeScope } from '../mod/events/session.ts'
import { changedBeyondSetUp } from '../mod/io/tree-setup.ts'
import { startSteps } from '../mod/ops/registry.ts'
import { headTexts } from '../mod/text/check.ts'
import { agentFiles, cutAt, data, faultsIn, logged, makeCaller, me, recorded, run, withGit, worked } from './caller.ts'
import type { Given } from './engine.ts'
import { makeGit } from './git.ts'

/** As recorded with Claude Code 2.1.352, with the id of these tests and the base a live session gives. */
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
    [{ given: { files: { ...worked(me).files, ...agentFiles('a7', 'CHECK') } } }, ['remakeTree CHECK']],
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
  const files = { ...worked(me).files, ...agentFiles('a7', 'CHECK'), [`${path}/.git`]: 'gitdir: x\n' }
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

test('each of several agents that start at once is set up at the commit its own order names, or where its tree began', async () => {
  const given = { files: { ...worked(me).files, [`${data}/shop/request.md`]: 'A till.\n', ...agentFiles('a5', 'CHECK-3'), ...agentFiles('a6', 'CHECK-4') } }
  const one = project({ given })
  Object.entries(worked(me, cutAt(one.git.commitOf('main') ?? '')).files ?? {}).forEach(([file, text]) => one.files.set(file, text))
  // The session's branch, whose work is checked, while the folder stands on another commit.
  one.git.run('/shop', ['switch', '-c', 'shop-1'])
  one.files.set('/shop/till.ts', 'tea')
  one.git.run('/shop', ['add', '--', 'till.ts'])
  one.git.run('/shop', ['commit', '-m', 'built'])
  const built = one.git.commitOf('shop-1')
  one.git.run('/shop', ['switch', 'main'])
  one.files.set('/shop/landed.txt', 'later')
  one.git.run('/shop', ['add', '--', 'landed.txt'])
  one.git.run('/shop', ['commit', '-m', 'landed'])
  const began = one.git.commitOf('main')
  one.files.set('/shop/.claude/orchestra/config.json', '{"tree.setup":"pnpm install"}')
  const nowhere = '1234567890123456789012345678901234567890'
  /** The order of one that went out earlier. */
  const order = (name: string, commit: string | null) => {
    const lines = [headTexts.agent(name), headTexts.reads(commit ?? '')]
    one.files.set(briefFile(`${data}/shop`, name), `${lines.join('\n')}\n`)
  }
  const folderOf = (id: string): string => `/shop/.claude/worktrees/agent-${id}`
  /** By the agent's id: the commit its tree stands on as its set-up runs, and whether the later file is there. */
  const setUpAt: Record<string, unknown> = {}
  const write = (file: string, text: string) => {
    const [, id] = /agent-(\w+)\/set-up\.txt/.exec(file) ?? []
    if (id !== undefined) {
      const head = one.git.run(folderOf(id), ['rev-parse', 'HEAD']).stdout.trim()
      setUpAt[id] = [head, one.files.has(`${folderOf(id)}/landed.txt`)]
    }
    return one.$.fs.write(file, text)
  }
  // The clock of these tests is over a wait at once, and here each turn comes in time.
  const clock = { ...one.$.clock, sleep: () => new Promise(() => undefined) }
  const engine = { clock, fs: { ...one.$.fs, write }, plugin: { root: '/plugin' }, agent: { list: () => Promise.resolve([]) } }
  const $ = { ...one.$, ...engine } as unknown as EngineInterface
  const going = <E, R>(goOn: (e: E) => Promise<R>) => ({ ...run, goOn })
  const isolate = (id: string, beneath?: VcsIsolateResult) => {
    const goOn = () => {
      const made = { path: folderOf(id), vcs: 'git', branch: `worktree-agent-${id}` }
      if (beneath === undefined) one.git.run('/shop', ['worktree', 'add', '-b', made.branch, made.path])
      return Promise.resolve(beneath ?? made)
    }
    return answerIsolate($, { ...event, name: `agent-${id}`, agentId: id }, going(goOn))
  }
  const calls = [
    ['a1', 'CHECK'],
    // Claude Code can make it none.
    ['a3', 'CHECK-2', refusal],
    ['a4', 'looker'],
  ] as const
  let arrived = 0
  let begin = (): void => undefined
  const together = new Promise<void>((resolve) => {
    begin = resolve
  })
  /** An `Agent` call as Claude Code answers it. The spawns begin together. */
  const start = async ([id, name, beneath]: (typeof calls)[number]) => {
    const spawned = async (): Promise<AgentSpawnResult> => {
      // The first is the last whose tree would be asked for, and the one without an order comes while that is on its way.
      const wait = id === 'a1' ? 1000 : id === 'a4' ? 300 : 0
      for (let turn = 0; turn < wait; turn += 1) await Promise.resolve()
      const { deny } = await isolate(id, beneath)
      return deny === undefined ? { model: 'claude-opus-5-5', agentId: id } : { deny }
    }
    const call = { tool: 'Agent', tool_use_id: `u-${id}`, subagent_type: 'general-purpose', name, prompt: '', isolation: 'worktree' }
    const spawn = { ...call, subagentType: 'general-purpose', prompt: '', description: '' } as unknown as AgentSpawnInput
    const goOn = async (): Promise<ToolCallResult> => {
      arrived += 1
      if (arrived === calls.length) begin()
      await together
      const { agentId } = await answerSpawn($, spawn, going(spawned), [], startSteps($))
      return { result: agentId ?? 'none' }
    }
    return answerAgentCall($, call as unknown as ToolCallInput, going(goOn), [], startSteps($))
  }
  const started = await Promise.all(calls.map(start))
  expect(started.map(({ result }) => result)).toEqual(calls.map(([id]) => id))
  // Two whose trees are gone are started again by a message, one of them by an order whose commit exists no more.
  order('CHECK-3', built)
  await isolate('a5')
  order('CHECK-4', nowhere)
  await isolate('a6')
  const [read, base] = [
    [built, false],
    [began, true],
  ]
  expect(setUpAt).toEqual({ a1: read, a3: read, a4: base, a5: read, a6: base })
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
    const goOn = () => {
      one.git.run('/shop', ['worktree', 'add', '-b', `of-${id}`, folder])
      return Promise.resolve({ path: folder, vcs: 'git', branch: `of-${id}` })
    }
    await answerIsolate(one.$, { ...event, name: `agent-${id}`, agentId: id }, { ...run, goOn })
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
  const waiting = (sleep: () => Promise<void>) => ({ ...one.$, clock: { ...one.$.clock, sleep } }) as EngineInterface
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

test('a private file copied into a tree is not taken for the work of the agent whose commit does not ignore it', async () => {
  // With a set-up nobody has said yes to, and without one.
  for (const config of ['{"tree.setup":"pnpm install"}', '{}']) {
    const one = project()
    const frozen = one.git.commitOf('main')
    one.files.set('/shop/.gitignore', '.env\n')
    one.git.run('/shop', ['add', '--', '.gitignore'])
    one.git.run('/shop', ['commit', '-m', 'ignore'])
    one.files.set('/shop/.claude/orchestra/config.json', config)
    const goOn = () => {
      one.git.run('/shop', ['worktree', 'add', '-b', branch, path])
      one.files.set(`${path}/.env`, 'private')
      return Promise.resolve({ path, vcs: 'git', branch })
    }
    await startInTurn(one.$, run.signal, frozen, () => answerIsolate(one.$, event, { ...run, goOn }))
    expect(one.git.run(path, ['status', '--porcelain', '-uall']).stdout).toBe('?? .env\n')
    expect(await changedBeyondSetUp(one.$, await makeScope(one.$, run), own)).toEqual([])
  }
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
