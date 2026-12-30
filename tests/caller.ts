// The made-up engine as a conversation of orchestra's has it: with a home folder, a project in `/shop`, and a work where a
// test names one. Beside it what a test hands the whole mod, so that it runs as within Claude Code.
import type { AgentStatus, On } from 'claude-code'
import { mock } from 'claude-code/testing'
import type { Check, Look, Work } from '../mod/core/work.ts'
import type { AskedPage } from '../mod/io/asked.ts'
import type { Fault } from '../mod/io/fault.ts'
import { type Engine, type Given, makeEngine, now, standIn } from './engine.ts'
import { makeGit, type MadeUpGit } from './git.ts'

export const me = 'this-conversation'
export const data = '/home/ada/.local/share/orchestra'
/** The shared `now`, as a record holds it. */
const at = '2026-01-02T03:04:05.000Z'

/** The record of the work `shop` that this conversation builds in `/shop`, with `change` in it. */
export const workRecord = (change: Partial<Work> = {}): Work => ({
  format: 2,
  name: 'shop',
  folder: '/shop',
  kind: 'build',
  conversations: [me],
  gaveWayTo: null,
  title: null,
  level: 'simple',
  beganAt: at,
  isStage: false,
  wishAt: at,
  workedAt: at,
  from: null,
  stoodOn: null,
  branch: null,
  checks: [],
  gateAt: null,
  gateSeconds: null,
  settings: {},
  mayUseCredits: null,
  awaySince: null,
  told: [],
  stoppedAt: null,
  weekAt: null,
  endedAt: null,
  nextStage: null,
  leftToDo: null,
  ...change,
})

/** A look that was answered at once, with `change` in it. */
export const lookRecord = (change: Partial<Look> = {}): Look => ({
  askedAt: at,
  commit: null,
  answeredAt: at,
  status: 'completed',
  tokens: null,
  ...change,
})

/** The agent `a1`, which this conversation sent to check all of the work, with `change` in it. */
export const checkRecord = (change: Partial<Check> = {}): Check => ({
  agentId: 'a1',
  errand: 'all',
  inPlaceOf: null,
  startedIn: me,
  looks: [lookRecord()],
  ...change,
})

export const recordPath = `${data}/works/shop/work.json`

const pageItem = { kind: 'choose', question: 'Which corner?', number: 1, options: [{ name: 'Round' }, { name: 'Square' }] } as const
const pageRound = { round: 1, title: 'The shop', file: '/pages/k3f2-1.html', items: [pageItem], answers: null, isSettled: false }
const page: AskedPage = { page: 'k3f2', link: 'https://claude.ai/artifact/k3f2', rounds: [pageRound] }
/** The work's page "The shop" on the person's account, where one question waits for them. */
export const pageThatWaits = { [`${data}/works/shop/pages/page.json`]: JSON.stringify(page) }

/** An agent as Claude Code lists it. */
interface Listed {
  readonly id: string
  readonly type: string
  status: AgentStatus
  readonly tokenCount?: number
}

/** The made-up engine. `work` changes the record of the work it holds, and is left out where it holds none. */
export function makeCaller({ work, ...given }: Given & { readonly work?: Partial<Work> } = {}) {
  const files: Readonly<Record<string, string>> = work === undefined ? {} : { [recordPath]: JSON.stringify(workRecord(work)) }
  const engine = makeEngine({
    conversation: me,
    env: { HOME: '/home/ada' },
    ...given,
    files: { '/shop/a.txt': '', '/plugin/.claude-plugin/plugin.json': '{"version":"1.0.0"}', ...files, ...given.files },
  })
  if (work !== undefined) engine.state.set('heldWork', 'shop')
  const agents: Listed[] = []
  const tools: { readonly name: string }[] = []
  const $ = standIn(engine.$, {
    agent: { list: () => Promise.resolve([...agents]) },
    tool: {
      // No rule of the person's on any file.
      check: () => Promise.resolve({ decision: 'allow' }),
      // `TaskStop` alone, which finds an agent that runs.
      call: ({ task_id: id }: { readonly task_id: string }) => {
        const agent = agents.find((one) => one.id === id)
        if (agent !== undefined) agent.status = 'killed'
        return Promise.resolve(agent === undefined ? { isError: true, text: `No task found with ID: ${id}` } : {})
      },
      register: (tool: { readonly name: string }) => {
        tools.push(tool)
        return Promise.resolve({ tool: `mcp__orchestra__${tool.name}`, dispose: () => Promise.resolve() })
      },
    },
  })
  const record = (name = 'shop') => JSON.parse(engine.files.get(`${data}/works/${name}/work.json`) ?? 'null') as Work
  return { ...engine, $, agents, tools, record }
}

/** The same engine in a folder with git, which a test makes by `makeGit(engine.files)` and calls itself beforehand. */
function withGit<E extends Pick<Engine, '$'>>(engine: E, git: MadeUpGit): E {
  const run = ([program = '', ...args]: readonly string[], init: { readonly cwd?: string; readonly stdin?: string } = {}) => {
    if (program !== 'git') return engine.$.process.run([program, ...args])
    // A setting for this call alone, as `-c core.hooksPath=<folder>`, changes nothing here.
    const own = args.findIndex((arg, index) => arg !== '-c' && args[index - 1] !== '-c')
    return Promise.resolve().then(() => git.run(init.cwd ?? '/shop', args.slice(own), init.stdin))
  }
  return { ...engine, $: standIn(engine.$, { process: { run } }) }
}

/** The same engine in a project: its folder has git, with one commit of what stands in it on `main`. */
export function inProject<E extends Pick<Engine, '$' | 'files'>>(engine: E): E & { readonly made: MadeUpGit } {
  const made = makeGit(engine.files)
  for (const args of [
    ['init', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-m', 'first'],
  ]) {
    made.run('/shop', args)
  }
  return { ...withGit(engine, made), made }
}

/** A project in whose folder these works stand, with these files beside their records. */
export function withWorks(works: readonly Partial<Work>[], files: Readonly<Record<string, string>> = {}) {
  const records = works.map(workRecord).map((work) => [`${data}/works/${work.name}/work.json`, JSON.stringify(work)] as const)
  return inProject(makeCaller({ files: { ...Object.fromEntries(records), ...files } }))
}

export const faultsIn = ({ files }: Pick<Engine, 'files'>): readonly Fault[] =>
  (files.get(`${data}/faults.jsonl`) ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Fault)

/** What the person is shown beside the answers. */
export const shownIn = ({ logged }: Pick<Engine, 'logged'>): readonly string[] =>
  logged.filter(({ to }) => to === 'transcript').map(({ text }) => text)

/** The start of a conversation in the folder, as Claude Code tells the mod of it. */
export const started = { cwd: '/shop', surface: null, isInteractive: true } as const

/** An event a test may answer itself, since each takes one answer alone. */
type OwnEvent = 'session.start' | 'session.end'

/** Answers the mod as Claude Code would: each call from the engine, and each event but those of `own` as where nothing else hears of it. */
export function answerFrom({ $, state }: Pick<Engine, '$' | 'state'>, on: On, own: readonly OwnEvent[] = []): void {
  // On Windows `/shop` arrives as `C:\shop`.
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
  on('env.get', (_$, e) => tell($.env.get(e.name)))
  // The work it holds, as Claude Code gives it back with a transcript.
  on('state.get', { plugin: 'orchestra', key: 'heldWork' }, (_$, e, next) =>
    state.has('heldWork') ? { value: { value: state.get('heldWork'), version: 1 } } : next(e),
  )
  mock.clock(on, { now })
  on('ui.invalidate', (_$, e) => {
    $.ui.invalidate(e.event)
    return { value: undefined }
  })
  on('ui.log', (_$, e) => {
    $.ui.log(e.text, { to: e.to })
    return { value: undefined }
  })
  on('session.info', () => tell($.session.info()))
  on('session.version', () => tell($.session.version()))
  on('session.id', () => tell($.session.id()))
  on('session.root', () => tell($.session.root()))
  on('session.usage', () => tell($.session.usage()))
  on('session.redact', (_$, e) => tell($.session.redact(e.text)))
  on('agent.list', () => tell($.agent.list()))
  on('tool.register', async (_$, e) => {
    await $.tool.register(e)
    return { value: { tool: e.name } }
  })
  if (!own.includes('session.start')) on('session.start', () => ({ cwd: '/shop' }))
  if (!own.includes('session.end')) on('session.end', (_$, e) => ({ sessionId: e.sessionId }))
  on('session.measure', (_$, e) => ({ changed: e.changed }))
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('command.run', () => ({ text: 'the page' }))
  on('tool.offer', () => ({ isOffered: true }))
}
