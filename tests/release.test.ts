// Whether Claude Code takes an unused tree away once the agent in it has ended.
import type { VcsReleaseResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answerRelease } from '../mod/events/release.ts'
import { releaseTexts } from '../mod/text/release.ts'
import { agentFiles, data, makeCaller, me, recorded, run, worked } from './caller.ts'

/** As checks/payloads/windows/vcs.release.json holds it, with the path and the id of these tests. */
const event = {
  path: '/shop/.claude/worktrees/agent-a7',
  name: 'agent-a7',
  vcs: 'git',
  agentId: 'a7',
  isDiscard: false,
  reason: 'the subagent ended',
} as const
const own = agentFiles('a7', 'S1-BUILD')

/** What is answered, and how often Claude Code was let go on, which deletes the tree. */
async function release(
  files: Readonly<Record<string, string>> = {},
  { e = {}, isHeld = true }: { readonly e?: object; readonly isHeld?: boolean } = {},
) {
  const { $, state } = makeCaller({ files: { ...worked(me).files, ...own, ...files } })
  if (isHeld) state.set('heldWork', 'shop')
  const answer: VcsReleaseResult = { isReleased: true }
  let calls = 0
  const goOn = () => {
    calls += 1
    return Promise.resolve(answer)
  }
  return [await answerRelease($, { ...event, ...e }, { ...run, goOn }), calls]
}

test("the unused tree of an agent of orchestra's stays while a session is live", async () => {
  // One whose entry cannot be read is orchestra's too.
  const kept = [{ kept: releaseTexts.kept }, 0]
  expect(await release()).toEqual(kept)
  expect(await release({ [`${data}/started/a7.json`]: 'torn' })).toEqual(kept)
})

test('every other tree is given back as Claude Code would, and so is each where no session is live', async () => {
  const passed = [{ isReleased: true }, 1]
  expect(await release({}, { e: { agentId: 'a8', name: 'agent-a8' } })).toEqual(passed)
  expect(await release({}, { isHeld: false })).toEqual(passed)
  expect(await release(worked(me, { end: recorded.createdAt }).files)).toEqual(passed)
  expect(await release(worked('another').files)).toEqual(passed)
})
