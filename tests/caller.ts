// A made-up call of an operation, for the tests of the dispatch and of what stands around it.
import type { EngineInterface, On } from 'claude-code'
import { keyOf } from '../mod/core/paths.ts'
import type { Landing } from '../mod/core/landing.ts'
import type { Helper, Work } from '../mod/core/records.ts'
import type { Answer, Caller, Hold, JsonObject, Operation, Outcome } from '../mod/core/types.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerCall, type Incoming, type Run } from '../mod/ops/do.ts'
import { toolOf } from '../mod/ops/sections.ts'
import { type Engine, type Given, makeEngine } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

export const callers: readonly Caller[] = ['coordinator', 'agent', 'person']
export const me = 'this-conversation'
export const data = '/home/ada/.local/share/orchestra'
export const held = `${data}/held/${await keyOf('/shop')}.json`

/** The made-up engine with the calls the operations make beside files, clock and state. */
export function makeCaller(given: Given = {}, refuses: Readonly<Record<string, string>> = {}) {
  const engine = makeEngine({
    conversation: me,
    env: { HOME: '/home/ada' },
    ...given,
    files: { '/shop/a.txt': '', ...given.files },
  })
  const tools: Record<string, unknown>[] = []
  const $ = {
    ...engine.$,
    session: { ...engine.$.session, root: () => Promise.resolve('/shop') },
    vcs: { detect: () => Promise.resolve(null) },
    process: { run: () => Promise.reject(new Error('$.process.run(git) failed to start: ENOENT')) },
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
  } as unknown as EngineInterface
  return { ...engine, $, tools }
}

/** The same engine in a folder with git, which a test makes by `makeGit(engine.files)` and calls itself beforehand. */
export function withGit<E extends Pick<Engine, '$'>>(engine: E, git: MadeUpGit): E {
  const process = {
    run: (
      [program = '', ...args]: readonly string[],
      init: { readonly cwd?: string; readonly stdin?: string } = {},
    ) => {
      if (program !== 'git') return Promise.reject(new Error(`$.process.run(${program}) failed to start: ENOENT`))
      // A setting for this call alone, as `-c core.hooksPath=<folder>`, changes nothing here.
      const own = args.findIndex((arg, index) => arg !== '-c' && args[index - 1] !== '-c')
      return Promise.resolve().then(() => git.run(init.cwd ?? '/shop', args.slice(own), init.stdin))
    },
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
  return { ...engine, $: { ...engine.$, process, vcs: { detect } } as unknown as EngineInterface }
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

export const planted = (handler: Operation['handler'], changes: Operation['changes'] = 'nothing'): Operation => ({
  name: 'planted',
  summary: 'Does what the test says',
  input: { type: 'object', properties: {}, additionalProperties: false },
  callers: ['coordinator', 'agent'],
  changes,
  handler,
  byHand: ['Do the first thing.', 'Then do the second.'],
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

/** Calls a planted operation, with planted holds, as the coordinator does unless another caller is named. */
export const call = (
  { $ }: Pick<Engine, '$'>,
  operation: Operation,
  holds: readonly Hold[] = [],
  caller: Caller = 'coordinator',
): Promise<Answer> => answerCall($, { operations: [operation], holds }, callOf(operation.name, caller), run)

export const faultsIn = ({ files }: Pick<Engine, 'files'>) =>
  [...files.keys()].filter((path) => path.includes('/issues/'))

/** The kinds of the log's lines. */
export const logged = ({ files }: Pick<Engine, 'files'>): string[] =>
  [...files]
    .flatMap(([path, text]) => (path.includes('/log/') ? text.trim().split('\n') : []))
    .map((line) => (JSON.parse(line) as { kind: string }).kind)

export const recorded: Work = {
  format: 1,
  name: 'shop',
  kind: 'build',
  workspace: '/shop',
  remote: null,
  pluginVersion: '1.0.0',
  createdAt: '2026-01-02T03:04:05+00:00',
  confirmed: '2026-01-02T03:04:05+00:00',
  end: null,
  sessions: [
    {
      number: 1,
      name: 'shop-1',
      branch: null,
      base: null,
      conversations: [{ id: 'other', title: 'shop-1', since: '2026-01-02T03:04:05+00:00' }],
      start: '2026-01-02T03:04:05+00:00',
      end: null,
      way: 'thorough',
      wayReason: null,
      stoppedAt: null,
      beganAt: '0a1b2c3',
      carried: [],
    },
  ],
}

/** A folder in which a conversation works whose session has no end. */
export const worked = (conversation: string, change: Partial<Work['sessions'][0]> = {}): Given => ({
  files: {
    [held]: JSON.stringify({ conversation, title: 'shop-1', work: 'shop' }),
    [`${data}/shop/work.json`]: JSON.stringify({
      ...recorded,
      sessions: recorded.sessions.map((session) => ({ ...session, ...change })),
    }),
  },
})

/** What a session's record holds besides once `open` has cut its branch at this commit. */
export const cutAt = (commit: string, change: Partial<Work['sessions'][0]> = {}): Partial<Work['sessions'][0]> => ({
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
    type: 'orchestra:writer',
    job: 'build',
    item: 'S1',
    tree,
    branch,
    rounds: 1,
    dispatchedAt: recorded.createdAt,
    created: [
      { kind: 'tree', path: tree, commit: '0a1b2c3' },
      { kind: 'branch', name: branch },
    ],
    ...change,
  }
  const index = {
    agentId,
    workspace: '/shop',
    work: 'shop',
    name,
    type: 'orchestra:writer',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: recorded.createdAt,
  }
  return {
    [`${data}/started/${agentId}.json`]: JSON.stringify(index),
    [`${data}/shop/agents/${name}.json`]: JSON.stringify(record),
  }
}

/** The landing of S1-BUILD's work, one commit on one path, as `land` hands it to its phases. */
export async function landingOf($: EngineInterface, change: Partial<Landing> = {}): Promise<Landing> {
  return {
    scope: await makeScope($, run),
    work: 'shop',
    folder: `${data}/shop`,
    agent: { name: 'S1-BUILD', session: 'shop-1', state: 'reported', report: null },
    item: { id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] },
    tree: {
      agentId: 'a7',
      path: '/shop/.claude/worktrees/agent-a7',
      branch: 'worktree-agent-a7',
      commit: '0a1b2c3',
    },
    sessionBranch: 'shop-1',
    sessionTip: '0a1b2c3',
    paths: ['src/till.ts'],
    ownCommits: ['4d5e6f7'],
    leftBySetUp: { files: [] },
    ...change,
  }
}

/** What the person is shown beside the answers. */
export const shownIn = ({ logged }: Pick<Engine, 'logged'>) =>
  logged.filter(({ to }) => to === 'transcript').map(({ text }) => text)

/** Claude Code's answers but for those to some events, which a test gives itself, since an event takes one answer alone. */
export const without = (on: On, events: RegExp): On =>
  ((event: string, ...rest: unknown[]) =>
    events.test(event) ? undefined : (on as (...all: unknown[]) => unknown)(event, ...rest)) as On

/** Answers the mod as Claude Code would, from the files in memory. On Windows `/shop` arrives as `C:\\shop`. */
export function answerFrom({ $ }: Pick<Engine, '$'>, on: On, conversation: string): void {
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
  on('process.run', () => ({ deny: 'git failed to start: ENOENT' }))
  on('vcs.detect', () => null)
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'linux' } }))
  on('session.id', () => ({ value: conversation }))
  on('session.root', () => ({ value: '/shop' }))
  on('session.cwd', () => ({ value: '/shop' }))
  on('session.start', () => ({ cwd: '/shop' }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  // No figure of the week yet, as before the first reply.
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 1_000_000 }, rateLimits: [] } }))
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('command.run', () => ({ text: 'the page' }))
  on('tool.offer', () => ({ isOffered: true }))
}
