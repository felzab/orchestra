// The verdict at `tool.check`: the one rule for every `allow` of orchestra's, the places an agent of orchestra's reads and
// writes outside its tree, and a fault, which leaves Claude Code's own verdict standing.
import type { AgentInfo, EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { answerCheck } from '../mod/events/check.ts'
import { answerFrom, data, faultsIn, makeCaller, me, worked } from './caller.ts'

const work = `${data}/shop`
const session = '/home/ada/.cache/orchestra/shop/shop-1'
const scratch = `${session}/scratch/S7-EXERCISE`
const root = '/plugins/orchestra'
/** A folder a link in the work's folder leads to. */
const elsewhere = '/elsewhere'

/** A file in each place, so that each folder stands as it does once an agent works. */
const placed = {
  [`${work}/briefs/S7-EXERCISE.md`]: '',
  [`${session}/captures/home.png`]: '',
  [`${scratch}/notes.md`]: '',
  [`${session}/scratch/S7-BUILD/notes.md`]: '',
  [`${root}/guide/method.md`]: '',
  [`${root}/jobs/exercise.md`]: '',
  [`${root}/checklists/web.md`]: '',
  [`${elsewhere}/secret.txt`]: '',
}

const agentOf = (id: string, type: string, name: string): AgentInfo =>
  ({ id, type, name, description: name, status: 'running', kind: 'local_agent' }) as unknown as AgentInfo

const runner = agentOf('a1', 'orchestra:runner', 'S7-EXERCISE')
const helper = agentOf('a2', 'general-purpose', 'S7-EXERCISE')

interface Checked {
  readonly verdict: ToolCheckResult
  /** Each call that reached `goOn`. */
  readonly beneath: readonly ToolCheckInput[]
  /** How often `$.agent.list()` was asked. */
  readonly listed: number
}

/** Checks one call of the agent `a1`, a runner of orchestra's unless `agents` says otherwise, over `beneath`. */
async function check(
  tool: string,
  input: Record<string, unknown>,
  {
    beneath = { decision: 'ask' },
    agents = [runner],
    agentId = 'a1',
  }: { beneath?: ToolCheckResult; agents?: readonly AgentInfo[]; agentId?: string | null } = {},
): Promise<Checked> {
  const engine = makeCaller({ files: { ...worked(me).files, ...placed } })
  let listed = 0
  const { stat } = engine.$.fs
  const $ = {
    ...engine.$,
    agent: {
      list: () => {
        listed += 1
        return Promise.resolve(agents)
      },
    },
    plugin: { root },
    fs: {
      ...engine.$.fs,
      // `link` in the work's folder leads elsewhere.
      stat: async (path: string) => {
        const real = path.replace(`${work}/link`, elsewhere)
        return { ...(await stat(real)), realPath: real }
      },
    },
  } as unknown as EngineInterface
  const calls: ToolCheckInput[] = []
  // The coordinator's own call carries no `agentId`.
  const e = agentId === null ? { tool, input } : { tool, input, agentId }
  const verdict = await answerCheck($, e, {
    signal: new AbortController().signal,
    budget: { remainingMs: 40_000 },
    know: () => undefined,
    goOn: (call) => {
      calls.push(call)
      return Promise.resolve(beneath)
    },
  })
  return { verdict, beneath: calls, listed }
}

const allowed: ToolCheckResult = { decision: 'allow' }
const asked: ToolCheckResult = { decision: 'ask' }
const brief = { file_path: `${work}/briefs/S7-EXERCISE.md` }

// The one rule

test("orchestra's allow stands only over an ask that names nobody's own question", async () => {
  expect((await check('Read', brief)).verdict).toEqual(allowed)
  for (const beneath of [
    { decision: 'ask', rule: 'Read(//home/ada/.local/share/**)' },
    { decision: 'ask', hook: 'PreToolUse' },
    { decision: 'ask', setting: 'permissions.blockReadsOutsideWorkingDirectories' },
    { decision: 'ask', plugin: 'guard@market' },
    { decision: 'deny', reason: 'a deny rule', rule: 'Read(//home/ada/**)' },
    { decision: 'deny' },
    { decision: 'allow', rule: 'Read' },
  ] as const) {
    expect((await check('Read', brief, { beneath })).verdict).toEqual(beneath)
  }
})

test("each verdict that is not orchestra's allow is the one goOn gave, which the call reaches once", async () => {
  for (const { beneath, agents } of [
    { beneath: { decision: 'ask', hook: 'PreToolUse' }, agents: [runner] },
    { beneath: { decision: 'deny', rule: 'Read(//home/ada/**)' }, agents: [runner] },
    { beneath: { decision: 'ask' }, agents: [helper] },
  ] as const) {
    const checked = await check('Read', brief, { beneath, agents })
    expect(checked.beneath).toEqual([{ tool: 'Read', input: brief, agentId: 'a1' }])
    expect(checked.verdict).toBe(beneath)
  }
})

// The reads

test('a runner reads, searches and lists the three places by their absolute paths', async () => {
  const places = [work, session, `${root}/guide`, `${root}/jobs`, `${root}/checklists`]
  for (const folder of places) {
    for (const [tool, input] of [
      ['Read', { file_path: `${folder}/any.md` }],
      ['Grep', { pattern: 'tool.check', path: folder }],
      ['Glob', { pattern: '**/*.md', path: folder }],
    ] as const) {
      expect([tool, folder, (await check(tool, input)).verdict]).toEqual([tool, folder, allowed])
    }
  }
  expect((await check('Read', { file_path: `${session}/captures/home.png` })).verdict).toEqual(allowed)
})

test('a path that leaves the places by .. or by a link, or a pattern that can, is asked about', async () => {
  for (const [tool, input] of [
    ['Read', { file_path: `${work}/../other/request.md` }],
    ['Read', { file_path: `${work}/link/secret.txt` }],
    ['Grep', { pattern: 'key', path: `${work}/link` }],
    ['Read', { file_path: `${root}/mod/index.ts` }],
    ['Glob', { pattern: '/elsewhere/*', path: work }],
    ['Glob', { pattern: '../**', path: work }],
    ['Glob', { pattern: '**/*.md' }],
    ['Read', { file_path: 'briefs/S7-EXERCISE.md' }],
  ] as const) {
    expect([tool, input, (await check(tool, input)).verdict]).toEqual([tool, input, asked])
  }
})

test("a shell command, another agent's call and the coordinator's are left as Claude Code answers", async () => {
  const shell = await check('Bash', { command: `cat ${work}/briefs/S7-EXERCISE.md` })
  const helped = await check('Read', brief, { agents: [helper] })
  const coordinator = await check('Read', brief, { agentId: null })
  expect([shell.verdict, helped.verdict, coordinator.verdict]).toEqual([asked, asked, asked])
  // `tool.check` runs for every call of the conversation.
  expect([shell.listed, helped.listed, coordinator.listed]).toEqual([0, 1, 0])
})

// The scratch folder

test('an agent changes files in its own scratch folder, and in no other', async () => {
  for (const tool of ['Edit', 'Write']) {
    expect((await check(tool, { file_path: `${scratch}/notes.md` })).verdict).toEqual(allowed)
    expect((await check(tool, { file_path: `${scratch}/new/draft.md` })).verdict).toEqual(allowed)
    expect((await check(tool, { file_path: `${session}/scratch/S7-BUILD/notes.md` })).verdict).toEqual(asked)
    expect((await check(tool, { file_path: `${work}/briefs/S7-EXERCISE.md` })).verdict).toEqual(asked)
  }
})

// The fault

test("where the rule throws, Claude Code's own verdict stands and one fault is recorded", async ($, on) => {
  const engine = makeCaller(worked(me))
  answerFrom(engine, on, me)
  mock.env(on, { HOME: '/home/ada' })
  mock.clock(on, { now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  on('tool.check', () => ({ decision: 'ask' as const }))
  // A list that is none breaks the rule. A refused call would be no fault of orchestra's.
  on('agent.list', () => ({ value: null as unknown as [] }))
  const checked = await $.tool.check({ tool: 'Read', input: brief, agentId: 'a1' })
  expect(checked.decision).toBe('ask')
  expect(faultsIn(engine)).toHaveLength(1)
})
