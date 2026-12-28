// A shell command before it runs and once it has: the guards, the look at what it would publish, the limits on a search and on
// an agent's wait, then the command itself.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { publishingIn } from '../core/pushed.ts'
import { shellCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Run } from '../core/types.ts'
import { isOwnAgent } from '../io/agents.ts'
import { findLiveSession } from '../io/at-hand.ts'
import { isOffered } from '../io/offered.ts'
import { makeScope } from '../io/scope.ts'
import { settleRefusal, withContext } from '../ops/do.ts'
import { pushTexts } from '../text/push-check.ts'
import { mustStayAsMade } from './dispatch.ts'
import { workToLose } from './holder.ts'
import { lookThrough, prepare, publishedIn, ungated } from './push-check.ts'
import { endLook, limitWait, noteMoved, onlyLooks } from './search-limit.ts'
import { fenceCard, fenceShell } from './shell-fence.ts'
import { guardShell } from './shell-guards.ts'

/**
 * Whether the coordinator's own calls are judged: this conversation is offered orchestra's tools and holds a work that no
 * other conversation took, whose session has no end. The offer alone does not say so, since a chat that typed `setup` or
 * `issue` has it too, also once its session has ended. The state is asked first, so a chat without a work costs no file.
 * Where a file that says so cannot be read, the state's word stands: the calls are judged, and no fault is made of each.
 */
export async function holdsSession($: EngineInterface, run: Pick<Run, 'signal' | 'budget'>): Promise<boolean> {
  if (!(await isOffered($)) || (await workToLose($)) === null) return false
  const scope = await makeScope($, run)
  try {
    return (await findLiveSession($, scope)) !== null
  } catch (error) {
    if (error instanceof StepFailed) return true
    throw error
  }
}

/**
 * The answer to a call of a shell. In a plain chat it goes on as it came. An agent of orchestra's is judged after a clear
 * too, which empties the flag while the agent works on, and is asked for first, since Claude Code's list tells it without a
 * file. What publishes is looked through wherever orchestra's tools are offered, so also before a session is open.
 */
export async function answerShellCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  const call = shellCallOf(e.tool, e, e.agentId)
  if (call === null) return run.goOn(e)
  const isOwn = call.agentId !== null && (await isOwnAgent($, call.agentId))
  const isHeld = isOwn || (await holdsSession($, run))
  const publishing = publishedIn(e) !== null && (await isOffered($)) ? publishingIn(call, await $.session.cwd()) : null
  if (!isHeld && publishing === null) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)

  const settle = (reason: string | null, isPassable: boolean) =>
    settleRefusal($, scope, e.tool, call.agentId, reason === null ? null : { reason, instead: null, isPassable })
  const { deny: onCard } = await settle(isHeld ? ((await fenceCard($, scope, call))?.reason ?? null) : null, false)
  if (onCard !== null) return { deny: onCard }
  // What no word of the person's passes comes first, so that nobody is asked for one in vain. The fence refuses an agent's
  // push only behind this handler, once the person would have answered.
  const fenced = isOwn && publishing !== null ? await fenceShell($, scope, call) : null
  if (fenced !== null) return { deny: fenced }
  const { deny: malformed } = await settle(publishing?.refusal ? pushTexts[publishing.refusal] : null, false)
  if (malformed !== null) return { deny: malformed }
  const prepared = publishing === null ? null : await prepare($, publishing)
  const barred = [
    isHeld ? ((await guardShell($, scope, call))?.reason ?? null) : null,
    isHeld && prepared !== null ? await ungated($, scope, prepared) : null,
  ].filter((reason) => reason !== null)
  const { deny, unsaved } = await settle(barred.length === 0 ? null : barred.join('. '), true)
  if (deny !== null) return { deny }
  // The last question before the push, since the person's answer counts for this call alone.
  const { deny: found } = await settle(prepared === null ? null : await lookThrough($, prepared), false)
  if (found !== null) return { deny: found }
  const changed = (isOwn ? limitWait(e) : null) ?? e
  const given = await run.goOn(changed === e || (await mustStayAsMade($)) ? e : changed)
  // An agent that asked for longer than it may wait gets the result once the command ends.
  const result = changed === e && onlyLooks(e) ? await endLook($, given) : given
  if (isOwn) noteMoved(call.agentId, result)
  return withContext(result, unsaved)
}
