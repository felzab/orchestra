// What goes on of a prompt: each step stands by itself, so that one that breaks costs the person nothing else.
import type { PromptSubmitInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { takePrompt } from '../mod/events/prompt.ts'
import { awayTexts } from '../mod/text/away.ts'
import { sessionTexts } from '../mod/text/work.ts'
import { data, makeCaller, workRecord } from './caller.ts'
import { standIn } from './engine.ts'

const typed: PromptSubmitInput = { text: 'How far are you?', wait: false, origin: { kind: 'composer' } }
const since = workRecord().wishAt

test('a message of a person who is away ends nothing, and Claude reads beside it that they still are', async () => {
  const { $, record } = makeCaller({ work: { awaySince: since } })
  const context = ['of another plugin', awayTexts.forClaude(since)]
  expect(await takePrompt($, { ...typed, context: ['of another plugin'] })).toEqual({ ...typed, context })
  expect(record().awaySince).toBe(since)
})

test('what nobody typed goes on as it came, and so does a prompt to somebody who is there', async () => {
  const { $ } = makeCaller({ work: { awaySince: since } })
  const notice: PromptSubmitInput = { ...typed, origin: { kind: 'task-notification' } }
  expect(await takePrompt($, notice)).toEqual(notice)
  expect(await takePrompt(makeCaller({ work: {} }).$, typed)).toEqual(typed)
})

test('where their words cannot be written down, all else of a prompt is still done', async () => {
  const { $ } = makeCaller({ work: { awaySince: since } })
  const messages = () => Promise.reject(new Error('planted'))
  const { context } = await takePrompt(standIn($, { session: { messages } }), typed)
  expect(context).toEqual([awayTexts.forClaude(since)])
})

test("a page's answers are none of the person's typed words", async () => {
  const { $, files } = makeCaller({ work: {} })
  await takePrompt($, { ...typed, text: 'orchestra answers k3f2 round 1\n1 B' })
  expect(files.has(`${data}/works/shop/answers.jsonl`)).toBe(false)
})

test('a start that was pasted counts as typed, though Claude Code runs no command in a paste', async () => {
  const framed = (text: string) => `\n\n<pasted_content id="1">\n${text}\n</pasted_content id="1">\n`
  const request = 'Build a till.\n\nWith a receipt.\nIn red.'
  for (const [text, words] of [
    [framed(`/orchestra:start ${request}`), request],
    [`${framed(`/orchestra:start ${request}`)}\nGood night`, `${request}\n\nGood night`],
    [framed(`They wrote:\n/orchestra:start ${request}`), undefined],
    [`What does this do?${framed(`/orchestra:start ${request}`)}`, undefined],
  ] as const) {
    // Their work went on elsewhere, which is not told beside a start.
    const { $, state, appended } = makeCaller({ work: { gaveWayTo: 'till' } })
    const { context } = await takePrompt($, { ...typed, text })
    const isStart = words !== undefined
    const saidBefore = state.get('saidBefore') as { words: string }[] | undefined
    expect([state.get('offered') === true, context !== undefined, appended.length === 0]).toEqual([isStart, isStart, isStart])
    if (isStart) expect(saidBefore?.[0]?.words).toBe(words)
    if (isStart) expect(context).toEqual([sessionTexts.startWasPasted(`${$.plugin.root}/skills/start/SKILL.md`)])
  }
})
