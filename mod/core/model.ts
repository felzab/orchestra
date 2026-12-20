// The model and effort an agent of orchestra's runs on, which the dispatch names on its `Agent` call.
//
// They are set on the call and nowhere later, so that the person's own variables win as Claude Code lets them
// (docs/platform.md, D34): CLAUDE_CODE_SUBAGENT_MODEL_FORCE with CLAUDE_CODE_SUBAGENT_MODEL over the model, and
// CLAUDE_CODE_EFFORT_LEVEL over the effort, which a step's own effort would beat.
import type { Layers } from './config.ts'
import { settingOf } from './config.ts'
import type { Job } from './jobs.ts'

/** What the `Agent` call names. The model is one of Claude Code's four names, which it resolves itself. */
export interface ModelOfCall {
  readonly model: string
  readonly effort: 'high'
}

/**
 * Whether the person's `strongestModelFor` lets an agent on this job run on the strongest model: `plans-and-designs` a
 * `build` or `fix` in a plan session, `plans-designs-and-riskiest-review` besides these the four `review-` jobs, and
 * `nothing`, the default, none. A project's file cannot set it.
 */
export function strongestAllows(layers: Layers, job: Job, isPlanSession: boolean): boolean {
  const { value } = settingOf('strongestModelFor', layers)
  const plans = isPlanSession && (job === 'build' || job === 'fix')
  if (value === 'plans-and-designs') return plans
  if (value === 'plans-designs-and-riskiest-review') return plans || job.startsWith('review-')
  return false
}

/**
 * The model and effort of one agent. `strongest` is whether the coordinator asked for the strongest model and
 * `strongestAllows` lets it, read again where the agent is dispatched, since the person may change the entry after the
 * order was written: where it holds, the agent runs on `fable`. Otherwise the person's `agentModel` decides, which a
 * project's file cannot set. The effort is always `high`.
 */
export function modelOf(layers: Layers, strongest: boolean): ModelOfCall {
  const { value } = settingOf('agentModel', layers)
  const chosen = typeof value === 'string' ? value : 'opus'
  return { model: strongest ? 'fable' : chosen, effort: 'high' }
}
