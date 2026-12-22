// The one value of the settings that orchestra answers. No state is set here, since Claude Code reads its settings before
// `session.start` has noted which work the conversation holds.
import type { SettingsReadInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { layBaseRef } from '../mod/events/settings.ts'
import { makeCaller, me, recorded, run, worked } from './caller.ts'
import type { Given } from './engine.ts'

/** What Claude Code read, and what `layBaseRef` answers with it. */
async function answered(given: Given, value: Record<string, unknown>, e: SettingsReadInput = { layers: [] }) {
  const read = { value }
  const answer = await layBaseRef(makeCaller(given).$, e, { ...run, goOn: () => Promise.resolve(read) })
  return { answer, read }
}

test('in a live session each tree starts at the head, whatever the person set, and every other value stays', async () => {
  const others = { model: 'opus', permissions: { deny: ['Read(.env)'] } }
  for (const [set, kept] of [
    [{}, {}],
    [{ worktree: { baseRef: 'fresh' } }, {}],
    [{ worktree: { symlinkDirectories: ['node_modules'] } }, { symlinkDirectories: ['node_modules'] }],
  ] as const) {
    const { answer } = await answered(worked(me), { ...others, ...set })
    expect(answer).toEqual({ value: { ...others, worktree: { ...kept, baseRef: 'head' } } })
  }
})

test('a plain chat, an ended session, a folder another one took and a read of one source keep what was read', async () => {
  const fresh = { worktree: { baseRef: 'fresh' } }
  for (const { answer, read } of [
    await answered({}, fresh),
    await answered(worked(me, { end: recorded.createdAt }), fresh),
    await answered(worked('another'), fresh),
    await answered(worked(me), fresh, { source: 'user', layers: [] }),
  ]) {
    expect(answer).toBe(read)
  }
})
