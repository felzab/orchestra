// The two handlers of Claude Code's own tools: which calls orchestra judges, and that each it lets through goes on once and
// as it came. A case goes red where a handler judges a plain chat or another plugin's agent, or changes a call or its result.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Scope } from '../mod/core/types.ts'
import { answerFileCall } from '../mod/events/edits.ts'
import { answerShellCall } from '../mod/events/shell.ts'
import { data, makeCaller, me, recorded, worked } from './caller.ts'

const started = {
  [`${data}/started/a1.json`]: JSON.stringify({
    agentId: 'a1',
    workspace: '/shop',
    work: 'shop',
    name: 'S1-BUILD',
    type: 'orchestra:writer',
    session: 'shop-1',
    conversation: me,
    dispatchedAt: recorded.createdAt,
  }),
}

/** Makes the call through its handler, and says whether orchestra judged it, which takes the scope. */
async function call(fields: Record<string, unknown>, { isOffered = true }: { readonly isOffered?: boolean } = {}) {
  const engine = makeCaller({ files: { ...worked(me).files, ...started } })
  engine.state.set('offered', isOffered)
  const list = () =>
    Promise.resolve([
      { id: 'a2', type: 'orchestra:runner' },
      { id: 'a3', type: 'general-purpose' },
    ])
  const $ = { ...engine.$, agent: { list } } as unknown as EngineInterface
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
  return known.length > 0
}

const bash = { tool: 'Bash', command: 'git status' }
const edit = { tool: 'Edit', file_path: '/shop/a.txt', old_string: 'a', new_string: 'b' }
const read = { tool: 'Read', file_path: '/shop/a.txt' }

test("in an offered conversation each shell command and each of the coordinator's changes is judged, and goes on as it came", async () => {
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
