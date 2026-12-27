// The `Agent` call that starts an agent of orchestra's, and the model and effort the agent runs on.
//
// The two are set on the call and nowhere later, so that the person's own variables win as Claude Code lets them
// (docs/platform.md, D34): CLAUDE_CODE_SUBAGENT_MODEL_FORCE with CLAUDE_CODE_SUBAGENT_MODEL over the model, and
// CLAUDE_CODE_EFFORT_LEVEL over the effort, which a step's own effort would beat. In the modes `auto` and `plan` the
// call goes on as it came, with the model that `brief` gave, and the effort is the definition's.
import { briefCallTexts } from '../text/brief.ts'
import { dispatchTexts } from '../text/dispatch.ts'
import type { Layers } from './config.ts'
import { settingOf } from './config.ts'
import { calledAs, type Job } from './jobs.ts'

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

/** What the `Agent` call for an order is built from. */
export interface Ordered {
  readonly name: string
  readonly job: Job
  readonly item: string
  /** The item's title in the plan. Left out where the item is none of the plan's or bears no title of its own. */
  readonly title?: string
  /** The order's file. */
  readonly path: string
  /** Whether the agent gets a tree of its own. */
  readonly hasTree: boolean
  readonly layers: Layers
}

/** The `Agent` call that starts the agent of an order. */
interface AgentCall {
  readonly subagent_type: string
  readonly name: string
  readonly description: string
  readonly prompt: string
  readonly isolation?: 'worktree'
  readonly model: string
}

/** The call as `brief` gives it. In the modes `auto` and `plan` the dispatch holds the coordinator's call to it. */
export function agentCallOf({ name, job, item, title, path, hasTree, layers }: Ordered): AgentCall {
  return {
    subagent_type: calledAs(job),
    name,
    description: briefCallTexts.description(job, item, title),
    prompt: dispatchTexts.orderLine(path),
    ...(hasTree ? { isolation: 'worktree' } : {}),
    model: modelOf(layers).model,
  }
}
