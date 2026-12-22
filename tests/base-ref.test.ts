// The one value of the settings that orchestra answers.
import { expect, test } from 'claude-code/testing'
import { layBaseRef } from '../mod/events/settings.ts'
import { makeCaller, run } from './caller.ts'

test('the settings are answered as Claude Code reads them', async () => {
  const read = { value: { worktree: { baseRef: 'fresh' as const } } }
  const asked: unknown[] = []
  const goOn = (e: unknown) => {
    asked.push(e)
    return Promise.resolve(read)
  }
  const e = { layers: [] }
  expect(await layBaseRef(makeCaller().$, e, { ...run, goOn })).toBe(read)
  expect(asked).toEqual([e])
})
