// The two handlers of Claude Code's own tools: which calls orchestra judges, and that each it lets through goes on once and
// as it came. A case goes red where a handler judges a plain chat or another plugin's agent, or changes a call or its result.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Scope } from '../mod/core/types.ts'
import { answerCommand } from '../mod/events/command.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { agentFiles, makeCaller, me, run, worked } from './caller.ts'

const started = agentFiles('a1', 'S1-BUILD')

interface Setting {
  readonly isOffered?: boolean
  /** The work this conversation holds, `null` for none. */
  readonly heldWork?: string | null
  /** Whether another conversation took the folder since. */
  readonly isReplaced?: boolean
  /** A page the person typed before the call. */
  readonly typed?: string
}

/**
 * Makes the call through its handler, and says whether orchestra judged it, which takes the scope, and how many files in
 * `started/` it read.
 */
async function make(
  fields: Record<string, unknown>,
  { isOffered = true, heldWork = 'shop', isReplaced = false, typed }: Setting = {},
) {
  const engine = makeCaller({ files: { ...worked(me).files, ...started } })
  engine.state.set('offered', isOffered)
  engine.state.set('heldWork', heldWork)
  engine.state.set('isReplaced', isReplaced)
  const list = () =>
    Promise.resolve([
      { id: 'a2', type: 'orchestra:runner' },
      { id: 'a3', type: 'general-purpose' },
    ])
  let startedRead = 0
  const read = (path: string) => {
    if (path.includes('/started/')) startedRead += 1
    return engine.$.fs.read(path)
  }
  const $ = { ...engine.$, agent: { list }, fs: { ...engine.$.fs, read } } as unknown as EngineInterface
  if (typed !== undefined) {
    const page = { command: typed, args: '', presentation: { isFullscreen: false, columns: 80 } }
    await answerCommand($, { ...page, origin: { kind: 'composer' } }, run)
  }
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
  expect([made.length, made[0] === e, result === beneath]).toEqual([1, true, true])
  return { isJudged: known.length > 0, startedRead }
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
    for (const fields of [bash, edit, read]) expect(await call({ ...fields, agentId }, plain)).toBe(true)
  }
})

test('after a page typed in a chat without a work, and once another conversation took the folder, no call is judged', async () => {
  const typed = { isOffered: false, heldWork: null, typed: 'orchestra:issue' }
  for (const setting of [typed, { isReplaced: true }]) {
    for (const fields of [bash, edit, { ...bash, agentId: 'a3' }, { ...edit, agentId: 'a3' }]) {
      expect([setting, fields, await call(fields, setting)]).toEqual([setting, fields, false])
    }
  }
})

test("a call of another plugin's agent reads no file of orchestra's on whose agent it is", async () => {
  for (const isOffered of [true, false]) {
    for (const fields of [bash, edit, read]) {
      expect((await make({ ...fields, agentId: 'a3' }, { isOffered })).startedRead).toBe(0)
    }
  }
})
