// The two handlers of Claude Code's own tools: which calls orchestra judges, and that each it lets through goes on once and
// as it came. A case goes red where a handler judges a plain chat or another plugin's agent, or changes a call or its result.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Scope } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerFileCall, askEach } from '../mod/events/edits.ts'
import { makeScope } from '../mod/events/session.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { agentFiles, broken, data, faultsIn, makeCaller, me, recorded, run, worked } from './caller.ts'

const treeOf = (agentId: string): string => `/shop/.claude/worktrees/agent-${agentId}`
const started = {
  ...agentFiles('a1', 'S1-BUILD'),
  ...Object.fromEntries(['a1', 'a2'].map((id) => [`${treeOf(id)}/.git`, ''])),
}

interface Setting {
  readonly isOffered?: boolean
  /** The work this conversation holds, `null` for none. */
  readonly heldWork?: string | null
  /** Whether another conversation took the folder since. */
  readonly isReplaced?: boolean
  /** Whether the work's session has its end. */
  readonly hasEnded?: boolean
  /** Whether the work's record is damaged. */
  readonly isDamaged?: boolean
  /** A page the person typed before the call. */
  readonly typed?: string
  /** The time limit with which the call goes on, where that is another one. */
  readonly timeout?: number
  /** Claude Code's permission mode. */
  readonly mode?: string
}

/**
 * Makes the call through its handler, and says whether orchestra judged it, which takes the scope, and how many files it
 * read, those in `started/` counted besides.
 */
async function make(
  fields: Record<string, unknown>,
  { isOffered = true, heldWork = 'shop', isReplaced = false, hasEnded = false, isDamaged = false, typed, timeout, mode = 'default' }: Setting = {},
) {
  const work = worked(me, { end: hasEnded ? recorded.createdAt : null })
  const engine = makeCaller({ files: { ...work.files, ...started } })
  if (isDamaged) engine.files.set(`${data}/shop/work.json`, '{"format":')
  engine.state.set('offered', isOffered)
  engine.state.set('heldWork', heldWork)
  engine.state.set('isReplaced', isReplaced)
  engine.state.set('mode', mode)
  const list = () =>
    Promise.resolve([
      { id: 'a2', type: 'orchestra:runner' },
      { id: 'a3', type: 'Explore' },
    ])
  let startedRead = 0
  let filesRead = 0
  const read = (path: string) => {
    filesRead += 1
    if (path.includes('/started/')) startedRead += 1
    return engine.$.fs.read(path)
  }
  const $ = {
    ...engine.$,
    agent: { list },
    plugin: { root: '/plugins/orchestra' },
    fs: { ...engine.$.fs, read },
  } as unknown as EngineInterface
  if (typed !== undefined) {
    const page = { command: typed, args: '', presentation: { isFullscreen: false, columns: 80 } }
    await answerCommand($, { ...page, origin: { kind: 'composer' } }, run)
  }
  filesRead = 0
  const e = { tool_use_id: 'u1', ...fields } as unknown as ToolCallInput
  const made: ToolCallInput[] = []
  const known: Scope[] = []
  const beneath: ToolCallResult = { result: 'done' }
  const answer = fields.tool === 'Bash' || fields.tool === 'PowerShell' ? answerShellCall : answerFileCall
  const result = await answer($, e, {
    signal: new AbortController().signal,
    budget: { remainingMs: 40_000 },
    know: (scope: Scope) => known.push(scope),
    goOn: (given: ToolCallInput) => {
      made.push(given)
      return Promise.resolve(beneath)
    },
  })
  expect([made.length, result === beneath]).toEqual([1, true])
  if (timeout === undefined) expect(made[0] === e).toBe(true)
  else expect(made).toEqual([{ ...e, timeout }])
  return { isJudged: known.length > 0, startedRead, filesRead }
}

/** Whether orchestra judged the call. */
const call = async (fields: Record<string, unknown>, setting: Setting = {}): Promise<boolean> =>
  (await make(fields, setting)).isJudged

const bash = { tool: 'Bash', command: 'git status' }
const edit = { tool: 'Edit', file_path: '/shop/a.txt', old_string: 'a', new_string: 'b' }
const read = { tool: 'Read', file_path: '/shop/a.txt' }

test("in a conversation that holds a session each shell command and each of the coordinator's changes is judged, and goes on as it came", async () => {
  expect(await call(bash)).toBe(true)
  expect(await call({ tool: 'PowerShell', command: 'git status' })).toBe(true)
  expect(await call(edit)).toBe(true)
  expect(await call({ ...bash, agentId: 'a3' })).toBe(true)
  // Where the work's record cannot be read, the state's word stands, and no fault is thrown.
  expect(await call(bash, { isDamaged: true })).toBe(true)
})

test("the coordinator's read, and a file another plugin's agent changes, goes on unjudged", async () => {
  expect([await call(read), await call({ ...edit, agentId: 'a3' })]).toEqual([false, false])
})

test("in a plain chat nothing is judged but the calls of orchestra's own agents, which outlive a clear", async () => {
  const plain = { isOffered: false }
  for (const fields of [bash, edit, { ...bash, agentId: 'a3' }, { ...edit, agentId: 'a3' }]) {
    expect([fields, await call(fields, plain)]).toEqual([fields, false])
  }
  // One that an index names, and one that Claude Code lists with a type of orchestra's.
  for (const agentId of ['a1', 'a2']) {
    const own = { ...edit, file_path: `${treeOf(agentId)}/a.txt` }
    for (const fields of [bash, own, read]) expect(await call({ ...fields, agentId }, plain)).toBe(true)
  }
})

test("an agent of orchestra's waits two minutes at most for one command, and nobody else's call gets that limit", async () => {
  const long = { ...bash, timeout: 600_000 }
  for (const tool of ['Bash', 'PowerShell']) {
    // One that an index names, and one that Claude Code lists with a type of orchestra's.
    for (const agentId of ['a1', 'a2']) await make({ ...long, tool, agentId }, { timeout: 120_000 })
    // The conversation itself, and an agent of another plugin's.
    for (const whose of [{}, { agentId: 'a3' }]) await make({ ...long, tool, ...whose })
    // What waits no longer, and what runs in the background anyway.
    for (const fields of [{ timeout: 120_000 }, { timeout: undefined }, { run_in_background: true }]) await make({ ...long, tool, agentId: 'a1', ...fields })
  }
})

test('in auto and plan mode an agent waits as long as it asked to, since its call goes on as it came', async () => {
  for (const mode of ['auto', 'plan']) {
    for (const tool of ['Bash', 'PowerShell']) await make({ ...bash, tool, timeout: 600_000, agentId: 'a1' }, { mode })
  }
})

test('no call is judged after a page typed in a chat without a work, once another conversation took the folder, or once the session ended', async () => {
  const typed = 'orchestra:issue'
  for (const setting of [
    { isOffered: false, heldWork: null, typed },
    { isReplaced: true },
    { hasEnded: true },
    { hasEnded: true, typed },
  ]) {
    for (const fields of [bash, edit, { ...bash, agentId: 'a3' }, { ...edit, agentId: 'a3' }]) {
      expect([setting, fields, await call(fields, setting)]).toEqual([setting, fields, false])
    }
  }
})

test('a question that breaks before a change of a file is one fault and no refusal, and the next is asked', async () => {
  const engine = makeCaller(worked(me))
  const place = { event: 'tool.call', operation: null, tool: 'Edit', agentId: 'a1' }
  const none = () => Promise.resolve(null)
  const claimed = () => Promise.resolve('S2-BUILD holds this file')
  const ask = async (last: () => Promise<string | null>) =>
    askEach(engine.$, await makeScope(engine.$, run), place, [broken, none, last])
  expect(await ask(claimed)).toBe('S2-BUILD holds this file')
  expect(faultsIn(engine)).toHaveLength(1)
  expect(await ask(none)).toBeNull()
})

test("no file is read at a call in a chat without a work, or of a listed agent of orchestra's, nor on whose a call of another plugin's agent is", async () => {
  for (const fields of [bash, edit]) expect((await make(fields, { heldWork: null })).filesRead).toBe(0)
  expect((await make({ ...bash, agentId: 'a2' })).filesRead).toBe(0)
  for (const isOffered of [true, false]) {
    for (const fields of [bash, edit, read]) {
      expect((await make({ ...fields, agentId: 'a3' }, { isOffered })).startedRead).toBe(0)
    }
  }
})
