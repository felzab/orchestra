// The model and effort an agent of orchestra's runs on, which the dispatch names on its `Agent` call.
//
// They are set on the call and nowhere later, so that the person's own variables win as Claude Code lets them
// (docs/platform.md, D34): CLAUDE_CODE_SUBAGENT_MODEL_FORCE with CLAUDE_CODE_SUBAGENT_MODEL over the model, and
// CLAUDE_CODE_EFFORT_LEVEL over the effort, which a step's own effort would beat.
import type { Layers } from './config.ts'
import { settingOf } from './config.ts'

/** What the `Agent` call names. The model is one of Claude Code's four names, which it resolves itself. */
export interface ModelOfCall {
  readonly model: string
  readonly effort: 'high'
}

/**
 * The model and effort of one agent. `strongest` is the answer of the rule on the strongest model, already checked when
 * the order was written: where it holds, the agent runs on `fable`. Otherwise the person's `agentModel` decides, which a
 * project's file cannot set. The effort is always `high`.
 */
export function modelOf(layers: Layers, strongest: boolean): ModelOfCall {
  const { value } = settingOf('agentModel', layers)
  const chosen = typeof value === 'string' ? value : 'opus'
  return { model: strongest ? 'fable' : chosen, effort: 'high' }
}
