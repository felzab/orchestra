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
  {
    e = {},
    isHeld = true,
    isReplaced = false,
  }: { readonly e?: object; readonly isHeld?: boolean; readonly isReplaced?: boolean } = {},
) {
  const { $, state } = makeCaller({ files: { ...worked(me).files, ...own, ...files } })
  if (isHeld) state.set('heldWork', 'shop')
  state.set('isReplaced', isReplaced)
  const answer: VcsReleaseResult = { isReleased: true }
  let calls = 0
  const goOn = () => {
    calls += 1
    return Promise.resolve(answer)
  }
  return [await answerRelease($, { ...event, ...e }, { ...run, goOn }), calls]
}

const kept = [{ kept: releaseTexts.kept }, 0]
const reported = agentFiles('a7', 'S1-BUILD', { state: 'reported' })
const over = worked(me, { end: recorded.createdAt }).files

test("the unused tree of an agent of orchestra's stays while a session is live", async () => {
  expect(await release(reported)).toEqual(kept)
})

test('the tree of an agent that was stopped or is under way stays after the end too, and so does one nobody can read about', async () => {
  for (const [what, files] of [
    ['stopped', agentFiles('a7', 'S1-BUILD', { state: 'stopped' })],
    ['failed', agentFiles('a7', 'S1-BUILD', { state: 'failed' })],
    ['under way', own],
    ['no record to read', { [`${data}/shop/agents/S1-BUILD.json`]: 'torn' }],
    ['no entry to read', { [`${data}/started/a7.json`]: 'torn' }],
  ] as const) {
    expect([what, await release({ ...over, ...files })]).toEqual([what, kept])
  }
  expect(await release({ ...reported, [`${data}/shop/work.json`]: 'torn' })).toEqual(kept)
  // After a clear the conversation holds no work.
  expect(await release(agentFiles('a7', 'S1-BUILD', { state: 'stopped' }), { isHeld: false })).toEqual(kept)
  // Another conversation took the folder, which stopped the agent.
  expect(await release(worked('another').files, { isReplaced: true })).toEqual(kept)
})

test('every other tree is given back as Claude Code would, and so is that of an agent that reported once no session is live', async () => {
  const passed = [{ isReleased: true }, 1]
  expect(await release({}, { e: { agentId: 'a8', name: 'agent-a8' } })).toEqual(passed)
  expect(await release({ ...over, ...reported })).toEqual(passed)
  expect(await release({ ...worked('another').files, ...reported })).toEqual(passed)
})
