// A tree for an agent although orchestra's own handler of its making broke.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { makeScope } from '../io/scope.ts'
import { makePlainTree } from '../io/tree-fallback.ts'
import { workToLose } from './holder.ts'

/**
 * For the `.catch` of `vcs.isolate`: the tree the agent starts in past a fault of orchestra's, or `null` where none was
 * made, as where git refuses one. It never throws, and it notes and sets up nothing, since that may be what broke.
 */
export async function isolatePastFault($: EngineInterface, e: VcsIsolateInput): Promise<VcsIsolateResult | null> {
  const { agentId } = e
  try {
    if (e.for !== 'agent' || agentId === undefined || (await workToLose($)) === null) return null
    const scope = await makeScope($, { signal: new AbortController().signal, budget: { remainingMs: 5000 } })
    const made = await makePlainTree($, scope, agentId)
    if ('refusal' in made) return null
    const { path, branch, commit } = made
    return { path, vcs: 'orchestra', branch, revision: commit ?? undefined }
  } catch {
    return null
  }
}
