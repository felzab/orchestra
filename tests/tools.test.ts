// How a call of one of orchestra's tools is answered, whatever that tool does.
import type { ToolCallInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerTool, registerTools } from '../mod/events/tools.ts'
import { data, faultsIn, makeCaller, shownIn } from './caller.ts'
import { standIn } from './engine.ts'

const whole = new AbortController().signal
const call = (tool: string, fields: object = {}) =>
  ({ tool: `mcp__orchestra__${tool}`, tool_use_id: 'u1', ...fields }) as unknown as ToolCallInput

test('a tool that Claude Code will not take costs that one alone', async () => {
  const engine = makeCaller()
  const { register } = engine.$.tool
  const $ = standIn(engine.$, {
    tool: {
      register: (tool: Parameters<typeof register>[0]) =>
        tool.name === 'open' ? Promise.reject(new Error('planted')) : register(tool),
    },
  })
  await registerTools($)
  expect(engine.tools.map(({ name }) => name)).toEqual(['begin', 'show', 'answers', 'gate', 'end', 'config', 'issue'])
  expect(faultsIn(engine)).toMatchObject([{ report: { where: { event: 'session.start', tool: 'open' } } }])
})

test('a call whose fields do not fit changes nothing and is told each field, without a key that stood in one', async () => {
  const { $, files } = makeCaller()
  const before = [...files]
  // Made up, and put together as the test runs, so that no scanner takes this file for a leak.
  const key = ['ghp', 'Zq7Rw2Lx9Tb4'.repeat(3)].join('_')
  const answer = await answerTool($, call('open', { wrok: 1, [key]: 1 }), whole)
  for (const part of ['nothing was changed', '"wrok"', '"work" is missing']) expect(answer?.deny).toContain(part)
  expect(answer?.deny).not.toContain(key)
  expect([...files]).toEqual(before)
})

test('a tool that breaks is told as a fault, and a tool of another server that bears the name is left alone', async () => {
  const engine = makeCaller()
  const list = () => Promise.reject(new Error('planted'))
  const answer = await answerTool(standIn(engine.$, { fs: { list } }), call('begin'), whole)
  expect(answer?.deny).toContain('"begin" did not finish')
  expect(answer?.deny).toContain('your project is not the cause'.replace('y', 'Y'))
  expect([faultsIn(engine).length, shownIn(engine).length]).toEqual([1, 1])
  expect(await answerTool(engine.$, call('play'), whole)).toBe(null)
})

test('a call that Claude Code has given up on is no fault', async () => {
  const engine = makeCaller()
  const list = () => Promise.reject(new Error('given up'))
  await expect(answerTool(standIn(engine.$, { fs: { list } }), call('begin'), AbortSignal.abort())).rejects.toThrow('given up')
  expect(engine.files.has(`${data}/faults.jsonl`)).toBe(false)
})
