// The `Agent` call that starts whoever checks the work, and the model and effort the agent runs on.
//
// The two are set on the call and nowhere later, so that the person's own variables win as Claude Code lets them
// (docs/platform.md, D34): CLAUDE_CODE_SUBAGENT_MODEL_FORCE with CLAUDE_CODE_SUBAGENT_MODEL over the model, and
// CLAUDE_CODE_EFFORT_LEVEL over the effort, which a step's own effort would beat. In the modes `auto` and `plan` the
// call goes on as it came, with the model that `end` gave, and the effort is Claude Code's own.
import { dispatchTexts } from '../text/dispatch.ts'
import type { Layers } from './config.ts'
import { settingOf } from './config.ts'

/** What the `Agent` call names. The model is one of Claude Code's four names, which it resolves itself. */
export interface ModelOfCall {
  readonly model: string
  readonly effort: 'high'
}

/**
 * The model and effort of one agent. The person's `agentModel` decides the model, which a project's file cannot set. The
 * effort is always `high`.
 */
export function modelOf(layers: Layers): ModelOfCall {
  const { value } = settingOf('agentModel', layers)
  return { model: typeof value === 'string' ? value : 'opus', effort: 'high' }
}

/**
 * Whoever checks starts as Claude Code's own general agent, with no definition and no page of orchestra's: with them the
 * same order found 3.3 of six known faults, and without them 4.0.
 */
export const checkType = 'general-purpose'

/** The `Agent` call that starts whoever checks. */
interface CheckCall {
  readonly subagent_type: string
  readonly name: string
  readonly description: string
  readonly prompt: string
  readonly isolation?: 'worktree'
  readonly model: string
}

/**
 * The call as `end` gives it. In the modes `auto` and `plan` the start holds Claude's call to it. `path` is the order's
 * file, and `hasTree` whether the agent gets a copy of its own.
 */
export function checkCallOf({ name, session, path, hasTree, layers }: {
  readonly name: string
  readonly session: string
  readonly path: string
  readonly hasTree: boolean
  readonly layers: Layers
}): CheckCall {
  return {
    subagent_type: checkType,
    name,
    description: dispatchTexts.description(session),
    prompt: dispatchTexts.orderLine(path),
    ...(hasTree ? { isolation: 'worktree' } : {}),
    model: modelOf(layers).model,
  }
}
