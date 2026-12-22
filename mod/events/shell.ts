// A shell command before it runs and once it has: the guards, then the limit on a search, then the command itself.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { shellCallOf } from '../core/tool-calls.ts'
import type { GoingOn } from '../core/types.ts'
import { isOwnAgent } from '../io/agents.ts'
import { type Run, settleRefusal, withContext } from '../ops/do.ts'
import { findLiveSession } from './dispatch.ts'
import { workToLose } from './holder.ts'
import { isOffered } from './offer.ts'
import { limitSearch, endSearch } from './search-limit.ts'
import { makeScope } from './session.ts'
import { guardShell } from './shell-guards.ts'

/**
 * Whether the coordinator's own calls are judged: this conversation is offered orchestra's tools and holds a work that no
 * other conversation took, whose session has no end. The offer alone does not say so, since a chat that typed `setup` or
 * `issue` has it too, also once its session has ended. The state is asked first, so a chat without a work costs no file.
 */
export async function holdsSession($: EngineInterface, run: Pick<Run, 'signal' | 'budget'>): Promise<boolean> {
  if (!(await isOffered($)) || (await workToLose($)) === null) return false
  return (await findLiveSession($, await makeScope($, run))) !== null
}

/**
 * The answer to a call of a shell. In a plain chat it goes on as it came. An agent of orchestra's is judged after a clear
 * too, which empties the flag while the agent works on.
 */
export async function answerShellCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  const call = shellCallOf(e.tool, e, e.agentId)
  if (call === null) return run.goOn(e)
  if (!(await holdsSession($, run)) && (call.agentId === null || !(await isOwnAgent($, call.agentId))))
    return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)

  const refusal = await guardShell($, scope, call)
  const { deny, unsaved } = await settleRefusal($, scope, e.tool, call.agentId, refusal)
  if (deny !== null) return { deny }
  const limited = await limitSearch($, scope, e)
  const result = await run.goOn(limited ?? e)
  return withContext(limited === null ? result : await endSearch($, scope, limited, result), unsaved)
}
