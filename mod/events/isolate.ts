// The copy of the project that an agent gets before its first turn.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { makeCopy } from '../io/make-tree.ts'
import { findOwnWork } from '../io/store.ts'

/**
 * The copy that orchestra makes for each agent that is to get one while a work is open here, since the event does not say
 * which agent it is. Without an open work, and for the session itself, Claude Code makes its own.
 */
export async function answerIsolate(
  $: EngineInterface,
  e: VcsIsolateInput,
  goOn: (e: VcsIsolateInput) => Promise<VcsIsolateResult>,
): Promise<VcsIsolateResult> {
  const { agentId } = e
  const work = e.for === 'agent' && agentId !== undefined ? await findOwnWork($) : null
  if (work === null || agentId === undefined) return goOn(e)
  const made = await makeCopy($, work.folder, agentId)
  return 'refusal' in made
    ? { deny: made.refusal }
    : { path: made.path, vcs: 'orchestra', branch: made.branch, revision: made.commit }
}
