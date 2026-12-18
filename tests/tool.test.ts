import type { ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerTool } from '../mod/events/tool.ts'
import { toolOf } from '../mod/ops/sections.ts'
import { makeCaller, run } from './caller.ts'

/** checks/payloads/windows/tool.call.Read.main.json and tool.call.Read.agent.json, with a tool of orchestra's. */
const fromCoordinator = { tool: toolOf('status'), tool_use_id: 'toolu_example0005' } as ToolCallInput
const fromAgent = { ...fromCoordinator, tool_use_id: 'toolu_example0017', agentId: 'a0000000000000003' }

test('an agent is refused what the coordinator may call', async () => {
  const engine = makeCaller()
  const { deny = '' } = (await answerTool(engine.$, fromAgent, run)) ?? {}
  expect(deny).toMatch(/"status".*message the coordinator/)
  expect(engine.steps).toEqual([])
})

test('the coordinator is refused what the person alone may call', async () => {
  const unchecked = { ...fromCoordinator, tool: toolOf('unchecked') } as ToolCallInput
  const { deny = '' } = (await answerTool(makeCaller().$, unchecked, run)) ?? {}
  expect(deny).toContain('The person can type /orchestra:do unchecked.')
})

test('a tool answers with the text, also where another plugin gives the words that consent to it', async () => {
  const given = { ...fromCoordinator, tool: toolOf('config'), consent: 'Typed /go' } as ToolCallInput
  const { result } = (await answerTool(makeCaller().$, given, run)) ?? {}
  expect(result).toContain('usageStopPercent')
})

test('a tool of another server is left to it', async () => {
  const unknown = { ...fromCoordinator, tool: toolOf('no-such-operation') } as ToolCallInput
  // A server a person connected may bear the name too, and its tools are its own.
  expect(await answerTool(makeCaller().$, unknown, run)).toBeNull()
})
