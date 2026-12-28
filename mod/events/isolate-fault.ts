// A tree for an agent although orchestra's own handler of its making broke.
import type { EngineInterface, VcsIsolateInput, VcsIsolateResult } from 'claude-code'
import { makeScope } from '../io/scope.ts'
import { makePlainTree } from '../io/tree-fallback.ts'
import { findWorkspace } from '../io/workspace.ts'
import { workToLose } from './holder.ts'

/**
 * For the `.catch` of `vcs.isolate`: the tree the agent starts in past a fault of orchestra's, or `null` where none was
 * made, as where git refuses one, and for a failure beneath, which is Claude Code's own. `next` is the `.catch`'s, which
 * answers what lies beneath once: called again it gives the same tree or the same failure. It never throws, and it notes
 * and sets up nothing, since that may be what broke.
 */
export async function isolatePastFault(
  $: EngineInterface,
  e: VcsIsolateInput,
  next: { (e: VcsIsolateInput): Promise<VcsIsolateResult>; readonly called: boolean },
): Promise<VcsIsolateResult | null> {
  const { agentId } = e
  try {
    if (e.for !== 'agent' || agentId === undefined || (await workToLose($)) === null) return null
    const scope = await makeScope($, { signal: new AbortController().signal, budget: { remainingMs: 5000 } })
    // As the handler decides it. Where that went on before it broke, the same answer comes again.
    const isAtSession = e.base === 'head' && (await findWorkspace($, e.from)).path === scope.place.workspace
    const given = isAtSession ? await next(e) : null
    if (given?.path !== undefined) return given
    const made = await makePlainTree($, scope, agentId)
    if ('refusal' in made) return null
    const { path, branch, commit } = made
    return { path, vcs: 'orchestra', branch, revision: commit ?? undefined }
  } catch {
    return null
  }
}
