// The start of an agent: the `Agent` call, its spawn, and each request of its loop.
import type {
  AgentSpawnInput,
  AgentSpawnResult,
  EngineInterface,
  ToolCallInput,
  ToolCallResult,
  TurnStepInput,
} from 'claude-code'
import type { GoingOn } from '../core/types.ts'
import type { Run } from '../ops/do.ts'

/** The answer to an `Agent` call. It goes on by `goOn`, with the call as it is or changed, or refuses it. */
export function answerAgentCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  return run.goOn(e)
}

/**
 * The answer to a spawn. It lets the agent start by `goOn`, or refuses it with `{ deny }` before it calls `goOn`: a refusal
 * after `goOn` fails the hook, whose `.catch` then lets the agent start all the same.
 */
export function answerSpawn(
  $: EngineInterface,
  e: AgentSpawnInput,
  run: GoingOn<AgentSpawnInput, AgentSpawnResult>,
): Promise<AgentSpawnResult> {
  return run.goOn(e)
}

/** Takes note of one request of a loop, which goes on as it is. */
export function noteStep($: EngineInterface, e: TurnStepInput, run: Run): Promise<void>
export function noteStep(): Promise<void> {
  return Promise.resolve()
}
