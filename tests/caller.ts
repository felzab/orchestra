// A made-up call of an operation, for the tests of the dispatch and of what stands around it.
import type { On } from 'claude-code'
import { mock } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { Helper, Session, Work } from '../mod/core/records.ts'
import type { Answer, Caller, JsonObject, Operation, Outcome, Run, Scope } from '../mod/core/types.ts'
import { answerCall, type Incoming } from '../mod/ops/do.ts'
import { toolOf } from '../mod/ops/sections.ts'
import { type Engine, type Given, makeEngine, now, standIn } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

export const callers: readonly Caller[] = ['coordinator', 'agent', 'person']
export const me = 'this-conversation'
export const data = '/home/ada/.local/share/orchestra'
export const cache = '/home/ada/.cache/orchestra'
const workspaceKey = await keyOf('/shop')
export const held = `${data}/held/${workspaceKey}.json`

/** The made-up engine with the calls the operations make beside files, clock and state. */
export function makeCaller(given: Given = {}, refuses: Readonly<Record<string, string>> = {}) {
  const engine = makeEngine({
    conversation: me,
    env: { HOME: '/home/ada' },
    ...given,
    files: { '/shop/a.txt': '', ...given.files },
  })
  const tools: Record<string, unknown>[] = []
  const $ = standIn(engine.$, {
    tool: {
      // No rule of the person's on any file.
      check: () => Promise.resolve({ decision: 'allow' }),
      register: (spec: { name: string }) => {
        const reason = refuses[spec.name]
        if (reason !== undefined) return Promise.reject(new Error(reason))
        tools.push(spec)
        return Promise.resolve({ tool: toolOf(spec.name), dispose: () => Promise.resolve() })
      },
    },
  })
  return { ...engine, $, tools }
}

/** The same engine in a folder with git, which a test makes by `makeGit(engine.files)` and calls itself beforehand. */
export function withGit<E extends Pick<Engine, '$'>>(engine: E, git: MadeUpGit): E {
  const run = (
    [program = '', ...args]: readonly string[],
    init: { readonly cwd?: string; readonly stdin?: string } = {},
  ) => {
    if (program !== 'git') return engine.$.process.run([program, ...args])
    // A setting for this call alone, as `-c core.hooksPath=<folder>`, changes nothing here.
    const own = args.findIndex((arg, index) => arg !== '-c' && args[index - 1] !== '-c')
    return Promise.resolve().then(() => git.run(init.cwd ?? '/shop', args.slice(own), init.stdin))
  }
  const detect = ({ path }: { readonly path: string }) => {
    const root = git.run(path, ['rev-parse', '--show-toplevel'])
    if (root.exitCode !== 0) return Promise.resolve(null)
    const head = git.run(path, ['rev-parse', '--verify', '--quiet', 'HEAD']).stdout.trim()
    const branch = git.run(path, ['branch', '--show-current']).stdout.trim()
    return Promise.resolve({
      vcs: 'git',
      root: root.stdout.trim(),
      mainRoot: git.checkouts()[0]?.path ?? null,
      revision: head === '' ? null : head,
      branch: branch === '' ? null : branch,
      defaultBranch: null,
      remote: null,
    })
  }
  return { ...engine, $: standIn(engine.$, { process: { run }, vcs: { detect } }) }
}

/** The same engine in a project: its folder has git, with one commit of what stands in it on `main`. */
export function inProject<E extends Pick<Engine, '$' | 'files'>>(engine: E, folder = '/shop'): E & { made: MadeUpGit } {
  const made = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
  ]) {
    made.run(folder, args)
  }
  return { ...withGit(engine, made), made }
}

export const run: Run = {
  signal: new AbortController().signal,
  budget: { remainingMs: 40_000 },
  know: () => undefined,
}

/** What is known of a call in `/shop` below its handler, where nothing bars a write. */
export const scopeOf = (conversation = me): Scope => ({
  place: { conversation, workspace: '/shop', workspaceKey, roots: { data, cache } },
  signal: run.signal,
  patience: { msLeft: 30_000 },
  whatBars: () => Promise.resolve(null),
})

export const planted = (handler: Operation['handler'], changes: Operation['changes'] = 'nothing'): Operation => ({
  name: 'planted',
  summary: 'Does what the test says',
  input: { type: 'object', properties: {}, additionalProperties: false },
  callers: ['coordinator'],
  changes,
  handler,
})

export const answering = (outcome: Outcome): Operation => planted(() => Promise.resolve(outcome))
export const broken = (): Promise<never> => Promise.reject(new Error('planted'))
export const ran = answering({ kind: 'ran', text: 'done' })

export const callOf = (operation: string, caller: Caller, input: JsonObject = {}): Incoming => ({
  operation,
  input,
  caller,
  agentId: caller === 'agent' ? 'a0000000000000001' : null,
  origin: caller === 'person' ? 'composer' : null,
})

/** Calls a planted operation, as the coordinator does unless another caller is named. */
export const call = (
  { $ }: Pick<Engine, '$'>,
  operation: Operation,
  caller: Caller = 'coordinator',
): Promise<Answer> => answerCall($, { operations: [operation] }, callOf(operation.name, caller), run)

export const faultsIn = ({ files }: Pick<Engine, 'files'>) =>
  [...files.keys()].filter((path) => path.includes('/issues/'))

/** The kinds of the log's lines. */
export const logged = ({ files }: Pick<Engine, 'files'>): string[] =>
  [...files]
    .flatMap(([path, text]) => (path.includes('/log/') ? text.trim().split('\n') : []))
    .map((line) => (JSON.parse(line) as { kind: string }).kind)

/** The shared `now` in a record. What orchestra writes itself bears the computer's own offset, as `timeAt(now)`. */
export const at = '2026-01-02T03:04:05+00:00'

/** The record of the session `shop-1` of this conversation, whose set-up is finished, with `change` in it. */
export const sessionRecord = ({ start = at, ...change }: Partial<Session> = {}): Session => ({
  number: 1,
  name: 'shop-1',
  branch: null,
  base: null,
  conversations: [{ id: me, title: null, since: start }],
  start,
  end: null,
  way: 'thorough',
  wayReason: null,
  stoppedAt: null,
  beganAt: '0a1b2c3',
  carried: [],
  ...change,
})

/** The record of the work `shop`, which stands in that session, with `change` in it. */
export const workRecord = (change: Partial<Work> = {}): Work => ({
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  pluginVersion: '1.0.0',
  createdAt: at,
  end: null,
  sessions: [sessionRecord()],
  ...change,
})

/** A folder in which a conversation works whose session has no end. */
export const worked = (conversation: string, change: Partial<Session> = {}): Given => {
  const session = sessionRecord({ conversations: [{ id: conversation, title: null, since: at }], ...change })
  return {
    files: {
      [held]: JSON.stringify({ conversation, title: 'shop-1', work: 'shop' }),
      [`${data}/shop/work.json`]: JSON.stringify(workRecord({ sessions: [session] })),
    },
  }
}

/** What a session's record holds besides once `open` has cut its branch at this commit. */
export const cutAt = (commit: string, change: Partial<Session> = {}): Partial<Session> => ({
  branch: 'shop-1',
  base: 'main',
  isBranchOurs: true,
  beganAt: commit,
  carried: [],
  ...change,
})

/** The record and the index of an agent of the work `shop` that has a tree, as its spawn wrote them. */
export function agentFiles(
  agentId: string,
  name: string,
  change: Partial<Helper> = {},
): Readonly<Record<string, string>> {
  const tree = `/shop/.claude/worktrees/agent-${agentId}`
  const branch = `worktree-agent-${agentId}`
  const record: Helper = {
    name,
    session: 'shop-1',
    state: 'running',
    report: null,
    agentId,
    tree,
    branch,
    rounds: 1,
    dispatchedAt: at,
    ...change,
  }
  const index = {
    work: 'shop',
    name,
    session: 'shop-1',
    conversation: me,
    dispatchedAt: at,
  }
  return {
    [`${data}/started/${agentId}.json`]: JSON.stringify(index),
    [`${data}/shop/agents/${name}.json`]: JSON.stringify(record),
  }
}

/** What the person is shown beside the answers. */
export const shownIn = ({ logged }: Pick<Engine, 'logged'>) =>
  logged.filter(({ to }) => to === 'transcript').map(({ text }) => text)

/** The start of a conversation in the folder, as Claude Code tells the mod of it. */
export const started = { cwd: '/shop', surface: null, isInteractive: true } as const

/** An event a test may answer itself, since each takes one answer alone. */
type OwnEvent = 'session.start' | 'session.end' | 'prompt.submit' | 'tool.register'

/**
 * Answers the mod as Claude Code would: each call from the engine, and each event but those of `own` as where nothing
 * else hears of it. On Windows `/shop` arrives as `C:\\shop`.
 */
export function answerFrom({ $ }: Pick<Engine, '$'>, on: On, own: readonly OwnEvent[] = []): void {
  const plain = (path = ''): string => path.replace(/^[A-Za-z]:/, '').replaceAll('\\', '/')
  const tell = <T>(call: Promise<T>) =>
    call.then(
      (value) => ({ value }),
      (error: unknown) => ({ deny: String(error) }),
    )
  on('fs.read', (_$, e) => tell($.fs.read(plain(e.path))))
  on('fs.exists', (_$, e) => tell($.fs.exists(plain(e.path))))
  on('fs.stat', (_$, e) => tell($.fs.stat(plain(e.path))))
  on('fs.list', (_$, e) => tell($.fs.list(plain(e.path))))
  on('fs.write', (_$, e) => tell($.fs.write(plain(e.path), e.text)))
  on('fs.rename', (_$, e) => tell($.fs.rename(plain(e.from), plain(e.to))))
  on('fs.remove', (_$, e) => tell($.fs.remove(plain(e.path))))
  on('process.run', (_$, e) => tell($.process.run(e.argv, e.init)))
  on('vcs.detect', (_$, e) => $.vcs.detect(e))
  on('env.get', (_$, e) => tell($.env.get(e.name)))
  mock.clock(on, { now })
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.log', (_$, e) => {
    $.ui.log(e.text, { to: e.to })
    return { value: undefined }
  })
  // It has a transcript, as a conversation that goes on, so its start looks up the work it holds.
  on('session.info', async () => ({ value: { ...(await $.session.info()), transcriptPath: '/shop/a.txt' } }))
  on('session.id', () => tell($.session.id()))
  on('session.root', () => tell($.session.root()))
  on('session.cwd', () => tell($.session.cwd()))
  on('session.usage', () => tell($.session.usage()))
  on('session.redact', (_$, e) => tell($.session.redact(e.text)))
  on('agent.list', () => tell($.agent.list()))
  if (!own.includes('session.start')) on('session.start', () => ({ cwd: '/shop' }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  if (!own.includes('session.end')) on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  if (!own.includes('prompt.submit')) on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('command.run', () => ({ text: 'the page' }))
  on('tool.offer', () => ({ isOffered: true }))
  if (!own.includes('tool.register')) on('tool.register', () => ({ deny: 'it is only listed' }))
}
