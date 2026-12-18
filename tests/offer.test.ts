import { expect, test } from 'claude-code/testing'
import { isOffered, setOffered } from '../mod/events/offer.ts'
import { makeEngine } from './engine.ts'

test('a conversation is offered the tools from the moment it is said until it is taken back', async () => {
  const { $ } = makeEngine()
  expect(await isOffered($)).toBe(false)
  await setOffered($, true)
  expect(await isOffered($)).toBe(true)
  await setOffered($, false)
  expect(await isOffered($)).toBe(false)
})
