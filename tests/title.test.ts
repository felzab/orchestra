// The title of a conversation, by which another one names it.
import { expect, test } from 'claude-code/testing'
import { noteTitle } from '../mod/events/title.ts'
import { makeCaller } from './caller.ts'

test('the title that stands at a prompt is noted with the work, without a key in it, and none leaves the last one', async () => {
  const { $, record } = makeCaller({ work: {} })
  const key = `ghp_${'a1B2'.repeat(9)}`
  await noteTitle($, { session_title: `My ${key}` })
  expect([record().title?.startsWith('My '), record().title?.includes(key)]).toEqual([true, false])
  await noteTitle($, { session_title: 'My till' })
  await noteTitle($, {})
  expect(record().title).toBe('My till')
})

test('that prompts reach this event is noted in a chat without a work too, and an agent notes nothing', async () => {
  const chat = makeCaller()
  await noteTitle(chat.$, {})
  expect(chat.state.get('hearsClassic')).toBe(true)
  const agent = makeCaller({ work: {} })
  await noteTitle(agent.$, { session_title: 'Agent', agent_id: 'a1' })
  expect([agent.record().title, agent.state.has('hearsClassic')]).toEqual([null, false])
})
