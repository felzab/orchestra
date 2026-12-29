import type { ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerTool } from '../mod/events/tool.ts'
import { toolOf } from '../mod/ops/sections.ts'
import { makeCaller, run } from './caller.ts'

/** A call as recorded with Claude Code 2.1.352, with a tool of orchestra's. */
const fromCoordinator = { tool: toolOf('status'), tool_use_id: 'toolu_example0005' } as ToolCallInput
const fromAgent = { ...fromCoordinator, tool_use_id: 'toolu_example0017', agentId: 'a0000000000000003' }

test('an agent is refused every tool of orchestra', async () => {
  const engine = makeCaller()
  const { deny = '' } = (await answerTool(engine.$, fromAgent, run)) ?? {}
  expect(deny).toMatch(/"status".*say so in your answer/)
  expect(engine.steps).toEqual([])
})

test('the coordinator is refused what the person alone may call', async () => {
  const away = { ...fromCoordinator, tool: toolOf('away') } as ToolCallInput
  const { deny = '' } = (await answerTool(makeCaller().$, away, run)) ?? {}
  expect(deny).toContain('The person can type /orchestra:do away.')
})

test('a tool answers with the text, also where another plugin gives the words that consent to it', async () => {
  const given = { ...fromCoordinator, tool: toolOf('config'), consent: 'Typed /go' } as ToolCallInput
  const { result } = (await answerTool(makeCaller().$, given, run)) ?? {}
  expect(result).toContain('usageStopPercent')
})
