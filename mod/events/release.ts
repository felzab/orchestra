// The end of a tree as Claude Code sees it: whether it takes the tree away once the agent in it has ended.
import type { EngineInterface, VcsReleaseInput, VcsReleaseResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'
import { findStarted } from '../io/agents.ts'
import { findLiveSession } from '../io/at-hand.ts'
import { makeScope } from '../io/scope.ts'
import { releaseTexts } from '../text/release.ts'

/**
 * Keeps the unused tree of an agent of orchestra's while a session is live, since a message to an agent whose tree is
 * gone sets it to work in the session's checkout. Every other tree is Claude Code's to take away.
 */
export async function answerRelease(
  $: EngineInterface,
  e: VcsReleaseInput,
  run: GoingOn<VcsReleaseInput, VcsReleaseResult>,
): Promise<VcsReleaseResult> {
  const { agentId } = e
  if (agentId === undefined) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  // An entry that cannot be read is there all the same, so its agent is orchestra's.
  if ((await findStarted($, agentId)).kind === 'missing') return run.goOn(e)
  // A session nobody can read about may be live.
  const isKept = (await findLiveSession($, scope).catch(() => true)) !== null
  return isKept ? { kept: releaseTexts.kept } : run.goOn(e)
}
