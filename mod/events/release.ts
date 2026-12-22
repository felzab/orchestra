// The end of a tree as Claude Code sees it: whether it takes the tree away once the agent in it has ended.
import type { EngineInterface, VcsReleaseInput, VcsReleaseResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'
import { findStarted } from '../io/agents.ts'
import { findLiveSession } from '../io/holder.ts'
import { releaseTexts } from '../text/release.ts'
import { workToLose } from './holder.ts'
import { makeScope } from './session.ts'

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
  // The state is asked before any file, so that a plain chat costs none.
  if (agentId === undefined || (await workToLose($)) === null) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)
  if ((await findLiveSession($, scope)) === null) return run.goOn(e)
  // An entry that cannot be read is there all the same, so its agent is orchestra's.
  return (await findStarted($, agentId)).kind === 'missing' ? run.goOn(e) : { kept: releaseTexts.kept }
}
