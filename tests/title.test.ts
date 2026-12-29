// The title of a conversation, which bears the name of its work.
import { expect, test } from 'claude-code/testing'
import type { Work } from '../mod/core/work.ts'
import { titleOf } from '../mod/events/title.ts'
import { makeCaller, me } from './caller.ts'

/** The title that a prompt sets where this one stands, and what the record holds then. */
async function titled(standing: string | undefined, work: Partial<Work>) {
  const { $, record } = makeCaller({ work })
  const title = await titleOf($, standing === undefined ? {} : { session_title: standing })
  return [title, record().title]
}

test('a conversation gets the name of its work once, and a further one of the same work its number', async () => {
  expect(await titled(undefined, {})).toEqual(['shop', 'shop'])
  expect(await titled('Hello', {})).toEqual(['shop', 'shop'])
  expect(await titled('Hello', { conversations: ['one', me] })).toEqual(['shop (c)', 'shop (c)'])
  expect(await titled('Hello', { conversations: ['one', 'two', me] })).toEqual(['shop (c2)', 'shop (c2)'])
})

test('a title that the person gave stays and is noted, and one that has the name already is not numbered anew', async () => {
  expect(await titled('My till', { title: 'shop' })).toEqual([null, 'My till'])
  const key = `ghp_${'a1B2'.repeat(9)}`
  expect((await titled(`My ${key}`, { title: 'shop' }))[1]?.includes(key)).toBe(false)
  expect(await titled('shop', { title: null, conversations: ['one', me] })).toEqual([null, 'shop'])
  expect(await titled('shop (c)', { title: null, conversations: ['one', 'two', me] })).toEqual([null, 'shop (c)'])
  expect(await titled('shop (old)', {})).toEqual(['shop', 'shop'])
})

test('that prompts reach this event is noted in a chat without a work too, and an agent gets no title', async () => {
  const chat = makeCaller()
  expect([await titleOf(chat.$, {}), chat.state.get('hearsClassic')]).toEqual([null, true])
  const agent = makeCaller({ work: {} })
  expect([await titleOf(agent.$, { agent_id: 'a1' }), agent.state.has('hearsClassic')]).toEqual([null, false])
})
