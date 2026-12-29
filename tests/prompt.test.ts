// What goes on of a prompt: each step stands by itself, so that one that breaks costs the person nothing else.
import type { PromptSubmitInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { takePrompt } from '../mod/events/prompt.ts'
import { awayTexts } from '../mod/text/away.ts'
import { data, makeCaller, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const typed: PromptSubmitInput = { text: 'How far are you?', wait: false, origin: { kind: 'composer' } }
const since = workRecord().beganAt

test('a message of a person who is away ends nothing, and Claude reads beside it that they still are', async () => {
  const { $, record, state } = makeCaller({ work: { awaySince: since } })
  state.set('waitsForPerson', 81)
  const context = ['of another plugin', awayTexts.forClaude(since)]
  expect(await takePrompt($, { ...typed, context: ['of another plugin'] })).toEqual({ ...typed, context })
  expect([record().awaySince, state.get('waitsForPerson')]).toEqual([since, null])
})

test('what nobody typed brings neither, and a prompt to somebody who is there goes on as it came', async () => {
  const { $, state } = makeCaller({ work: { awaySince: since } })
  state.set('waitsForPerson', 81)
  const notice: PromptSubmitInput = { ...typed, origin: { kind: 'task-notification' } }
  expect([await takePrompt($, notice), state.get('waitsForPerson')]).toEqual([notice, 81])
  expect(await takePrompt(makeCaller({ work: {} }).$, typed)).toEqual(typed)
})

test('where their words cannot be written down, all else of a prompt is still done', async () => {
  const { $, state } = makeCaller({ work: { awaySince: since } })
  state.set('waitsForPerson', 81)
  const messages = () => Promise.reject(new Error('planted'))
  const { context } = await takePrompt(standIn($, { session: { messages } }), typed)
  expect([context, state.get('waitsForPerson')]).toEqual([[awayTexts.forClaude(since)], null])
})

test("a page's answers are none of the person's typed words", async () => {
  const { $, files } = makeCaller({ work: {} })
  await takePrompt($, { ...typed, text: 'orchestra answers k3f2 round 1\n1 B' })
  expect(files.has(`${data}/works/shop/answers.jsonl`)).toBe(false)
})
