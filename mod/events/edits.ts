// A call of a tool for files before it runs: the fence, then the person's own rules, then the graphics card, then the call
// itself.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { type FaultPlace } from '../core/fault.ts'
import { liesIn } from '../core/places.ts'
import { type FileCall, fileCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Refusal, Scope } from '../core/types.ts'
import { isOwnAgent } from '../io/agents.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { judgeFile } from '../io/file-rules.ts'
import { makeScope } from '../io/scope.ts'
import { spellPath, wholePath } from '../io/workspace.ts'
import { settleRefusal, withContext } from '../ops/do.ts'
import { fenceEdit } from './edit-fence.ts'
import { stepBack, workToLose } from './holder.ts'
import { fenceScript } from './shell-fence.ts'
import { holdsSession } from './shell.ts'

/**
 * The answer to a call that reads or changes a file. Judged are each call of an agent of orchestra's and, where the
 * conversation holds a session, the coordinator's own changes. Any other goes on as it came, but for the first change of
 * the project once another conversation has taken the folder. The person's rule that asks is no refusal: `tool.check` puts
 * its question.
 */
export async function answerFileCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  const call = fileCallOf(e.tool, e, e.agentId)
  if (call === null) return run.goOn(e)
  const { agentId, isWrite } = call
  const isJudged = agentId === null ? isWrite && (await holdsSession($, run)) : await isOwnAgent($, agentId)
  if (!isJudged && (agentId !== null || !isWrite || (await workToLose($)) === null)) return run.goOn(e)
  const scope = await makeScope($, run)
  if (!isJudged) {
    const { deny } = await settleRefusal($, scope, e.tool, null, await meetTaker($, scope, call))
    return deny === null ? run.goOn(e) : { deny }
  }
  run.know(scope)

  const missed: string[] = []
  /** The refusal's text where nothing passes it. */
  const settle = async (refusal: Refusal | null): Promise<string | null> => {
    const { deny, unsaved } = await settleRefusal($, scope, e.tool, agentId, refusal)
    missed.push(...unsaved)
    return deny
  }
  const place = { event: 'tool.call', operation: null, tool: e.tool, agentId }
  const deny = await askEach($, scope, place, [
    async () => (isWrite ? settle(await fenceEdit($, scope, call)) : null),
    async () => {
      const rule = agentId === null ? null : await judgeFile($, scope, call)
      return settle(rule?.decision === 'deny' ? { reason: rule.reason, instead: null, isPassable: false } : null)
    },
    async () => (isWrite ? settle(await fenceScript($, scope, call, e)) : null),
    async () => (isWrite && agentId === null ? settle(await meetTaker($, scope, call)) : null),
  ])
  return deny === null ? withContext(await run.goOn(e), missed) : { deny }
}

/**
 * The refusal of the main conversation's own change of the project where another one has taken the folder, or `null`. It
 * comes once, since the conversation is a plain chat from then on.
 */
async function meetTaker($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  if ((await workToLose($)) === null) return null
  if (!liesIn(await spellPath($, await wholePath($, call.path)), scope.place.workspace)) return null
  const sentence = await stepBack($, scope)
  return sentence === null ? null : { reason: sentence, instead: null, isPassable: false }
}

/**
 * The first refusal's text these questions give, asked one after the other, or `null` for none. One that breaks is recorded
 * as a fault and counts as no refusal, and the next is asked, so that a broken fence costs none of those behind it.
 */
export async function askEach(
  $: EngineInterface,
  scope: Scope,
  place: FaultPlace,
  questions: readonly (() => Promise<string | null>)[],
): Promise<string | null> {
  for (const ask of questions) {
    try {
      const deny = await ask()
      if (deny !== null) return deny
    } catch (error) {
      // Claude Code has given up on the handler, and its calls reject for that alone.
      if (scope.signal.aborted) throw error
      showFault($, place, await recordFault($, scope, error, place))
    }
  }
  return null
}
