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

/** The model that each definition in `agents/` names, on which an agent runs whose call names none. */
export const definitionModel = 'opus'

/**
 * The model and effort of one agent. The person's `agentModel` decides the model, which a project's file cannot set. The
 * effort is always `high`.
 */
export function modelOf(layers: Layers): ModelOfCall {
  const { value } = settingOf('agentModel', layers)
  return { model: typeof value === 'string' ? value : definitionModel, effort: 'high' }
}
