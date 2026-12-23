// Which refusals `override` and `unchecked` pass, each met by the call that meets it in a session and passed by the
// operation itself. Held elsewhere: the dispatch by dispatch.test.ts, an order by brief.test.ts and brief-claims.test.ts, a
// path another writer holds by claims.test.ts, a planted reason of a landing by land.test.ts, the person's rules on an
// agent's copy by file-rules.test.ts, an agent's change outside its places by edit-fence.test.ts, and a folder another
// conversation took by do.test.ts and takeover.test.ts.
import type { AgentInfo, EngineInterface, ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { keyOf } from '../mod/core/paths.ts'
import type { JsonObject } from '../mod/core/types.ts'
import { answerCheck } from '../mod/events/check.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { answerCall } from '../mod/ops/do.ts'
import { makeRegistry } from '../mod/ops/registry.ts'
import { agentFiles, callOf, cutAt, data, logged, makeCaller, me, recorded, run, withGit } from './caller.ts'
import { makeGit } from './git.ts'

const tree = '/shop/.claude/worktrees/agent-a7'
const linked = '/trees/till'

interface Setting {
  /** The folder the session runs in. */
  readonly root?: string
  readonly isWindows?: boolean
  /** Whether the agent is still at work. */
  readonly runs?: boolean
  /** A file of the project a rule of the person's closes to Claude. */
  readonly denied?: string
}

/** A session on `shop-1`, whose agent `a7` has committed `src/till.ts` in its tree, and which nothing keeps from landing. */
async function shop({ root = '/shop', isWindows = false, runs = false, denied }: Setting = {}) {
  const drive = isWindows ? 'C:' : ''
  const [session] = recorded.sessions
  const record = {
    ...recorded,
    workspace: `${drive}${root}`,
    sessions: [{ ...session, ...cutAt('0a1b2c3', { way: 'quick' }) }],
  }
  const files: Record<string, string> = {
    '/shop/a.txt': '',
    [`${data}/held/${await keyOf(record.workspace)}.json`]: JSON.stringify({
      conversation: me,
      title: null,
      work: 'shop',
    }),
    [`${data}/shop/work.json`]: JSON.stringify(record),
    [`${data}/shop/plan.json`]: JSON.stringify({
      format: 1,
      sessions: [],
      items: [{ id: 'S1', title: 'The till', paths: ['src/till.ts'], requirements: [], premises: [] }],
    }),
    ...agentFiles('a7', 'S1-BUILD', { state: runs ? 'running' : 'reported' }),
  }
  const made = makeCaller({
    files: Object.fromEntries(Object.entries(files).map(([path, text]) => [`${drive}${path}`, text])),
    ...(isWindows ? { platform: 'windows', env: { USERPROFILE: String.raw`C:\home\ada` } } : {}),
    cwd: `${drive}${root}`,
  })
  const git = makeGit(made.files)
  const does = (folder: string, ...args: readonly string[]): void => {
    expect([args, git.run(folder, args).exitCode]).toEqual([args, 0])
  }
  if (!isWindows) {
    does('/shop', 'init', '-b', 'main')
    made.files.set('/shop/.git/info/exclude', '/.claude/worktrees/\n')
    does('/shop', 'add', '-A')
    does('/shop', 'commit', '-m', 'first')
    does('/shop', 'switch', '-c', 'shop-1')
    does('/shop', 'worktree', 'add', '-b', 'worktree-agent-a7', tree)
    does('/shop', 'worktree', 'add', '-b', 'till', linked)
    made.files.set(`${tree}/src/till.ts`, 'till\n')
    does(tree, 'add', '-A')
    does(tree, 'commit', '-m', 'The till')
  }
  const engine = isWindows ? made : withGit(made, git)
  engine.state.set('offered', true)
  engine.state.set('heldWork', 'shop')
  const agents = [{ id: 'a7', type: 'orchestra:writer', status: runs ? 'running' : 'completed' }]
  const $ = {
    ...engine.$,
    agent: { list: () => Promise.resolve(agents as unknown as AgentInfo[]) },
    plugin: { root: '/plugins/orchestra' },
    session: { ...engine.$.session, root: () => Promise.resolve(`${drive}${root}`) },
    tool: {
      ...engine.$.tool,
      check: ({ input }: { readonly input: { readonly file_path?: string } }) =>
        Promise.resolve({ decision: input.file_path === denied ? 'deny' : 'allow' }),
    },
  } as unknown as EngineInterface
  return { ...engine, $, does }
}
type Shop = Awaited<ReturnType<typeof shop>>

/** Lets the next refusal pass, or every one, as Claude and the person do it. */
async function pass({ $ }: Shop, by: 'override' | 'unchecked'): Promise<void> {
  const call = by === 'override' ? callOf(by, 'coordinator', { reason: 'The person agreed.' }) : callOf(by, 'person')
  expect((await answerCall($, makeRegistry($), call, run)).exitCode).toBe(0)
}

const goOn = () => Promise.resolve({ result: 'done' })

/** Runs the command as the coordinator, or as an agent, and gives the refusal, or `null` where it goes on. */
async function shell({ $ }: Shop, command: string, agentId?: string): Promise<string | null> {
  const e = { tool: 'Bash', tool_use_id: 'u1', command, ...(agentId === undefined ? {} : { agentId }) }
  return (await answerShellCall($, e as unknown as ToolCallInput, { ...run, goOn })).deny ?? null
}

/** Changes the file as the coordinator, and gives the refusal, or `null` where it goes on. */
async function edit({ $ }: Shop, path: string): Promise<string | null> {
  const e = { tool: 'Edit', tool_use_id: 'u1', file_path: path }
  return (await answerFileCall($, e as unknown as ToolCallInput, { ...run, goOn })).deny ?? null
}

/** Calls the operation as the coordinator, and gives its answer, or `null` where it ran. */
async function operate({ $ }: Shop, operation: string, input: JsonObject): Promise<string | null> {
  const { text, exitCode } = await answerCall($, makeRegistry($), callOf(operation, 'coordinator', input), run)
  return exitCode === 0 ? null : text
}

test("override passes the coordinator's change of the main checkout and each guard's refusal, once", async () => {
  const cases: readonly (readonly [string, (shop: Shop) => Promise<string | null>, Setting?])[] = [
    ['belongs to the project', (shop) => edit(shop, '/shop/a.txt'), { root: linked }],
    ['Python', (shop) => shell(shop, 'python'), { isWindows: true }],
    ['backtick', (shop) => shell(shop, 'git commit -m "the `start` page"')],
    ['every environment variable', (shop) => shell(shop, 'printenv')],
    ['in no Git commit', (shop) => shell(shop, 'git reset --hard')],
  ]
  for (const [words, call, setting] of cases) {
    const made = await shop(setting)
    const refused = await call(made)
    expect(refused).toContain(words)
    expect(refused).toContain('call "override"')
    await pass(made, 'override')
    expect([words, await call(made)]).toEqual([words, null])
    expect(await call(made)).toContain(words)
  }
})

test("override leaves an agent's guarded command refused and passes the coordinator's next one, and unchecked passes both", async () => {
  const made = await shop()
  const command = 'git push --force'
  await pass(made, 'override')
  const refused = await shell(made, command, 'a7')
  expect(refused).toContain('A forced push')
  expect(refused).not.toContain('override')
  expect(await shell(made, command)).toBeNull()
  await pass(made, 'unchecked')
  expect([await shell(made, command, 'a7'), await shell(made, command)]).toEqual([null, null])
})

test('neither override nor unchecked passes a denied path, another branch, a running agent, a refused place or a publishing agent', async () => {
  const land = (shop: Shop) => operate(shop, 'land', { agent: 'S1-BUILD' })
  const cases: readonly (readonly [string, (shop: Shop) => Promise<string | null>, Setting?])[] = [
    ['forbid Claude to change "src/till.ts"', land, { denied: '/shop/src/till.ts' }],
    [
      'has the branch "main" checked out',
      (shop) => {
        shop.does('/shop', 'switch', 'main')
        return land(shop)
      },
    ],
    ['S1-BUILD still runs', land, { runs: true }],
    [
      'where orchestra never sets up Git',
      ({ $, ...rest }) => {
        const session = { ...$.session, root: () => Promise.resolve('/home/ada') }
        const atHome = { ...rest, $: { ...$, session, vcs: { detect: () => Promise.resolve(null) } } }
        return operate(atHome as unknown as Shop, 'open', { work: 'home', kind: 'build', request: ['Make it.'] })
      },
    ],
    [
      'publishes work',
      async ({ $ }) => {
        const e = { tool: 'Bash', input: { command: 'git push origin till' }, agentId: 'a7' }
        const allows = () => Promise.resolve({ decision: 'allow' as const })
        const { decision, reason = '' } = await answerCheck($, e, { ...run, goOn: allows })
        return decision === 'deny' ? reason : null
      },
    ],
  ]
  for (const [words, call, setting] of cases) {
    for (const by of ['override', 'unchecked'] as const) {
      const made = await shop(setting)
      await pass(made, by)
      const refused = await call(made)
      expect([by, refused]).toEqual([by, expect.stringContaining(words)])
      expect(refused).not.toContain('override')
      expect(logged(made)).not.toContain('landed')
    }
  }
  // Nothing but the reason keeps the work from landing.
  expect(await land(await shop())).toBeNull()
})
