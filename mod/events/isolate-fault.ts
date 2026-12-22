// A tree for an agent although orchestra's own handler of its making broke.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'

/**
 * For the `.catch` of `vcs.isolate`: the tree the agent starts in past a fault of orchestra's, or `null` where none was
 * made, as where git refuses one, and for a failure beneath, which is Claude Code's own. `next` is the `.catch`'s, which
 * answers what lies beneath once: called again it gives the same tree or the same failure.
 */
export function isolatePastFault(
  $: EngineInterface,
  e: VcsIsolateInput,
  next: { (e: VcsIsolateInput): Promise<VcsIsolateResult>; readonly called: boolean },
): Promise<VcsIsolateResult | null>
export function isolatePastFault(): Promise<VcsIsolateResult | null> {
  return Promise.resolve(null)
}
