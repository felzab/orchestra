// A call of a tool for files before it runs: the fence, then the person's own rules, then the claim on the path, then the
// call itself.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { fileCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Refusal } from '../core/types.ts'
import { isOwnAgent } from '../io/agents.ts'
import { claimPath } from '../io/claims.ts'
import { settleRefusal, withContext } from '../ops/do.ts'
import { fenceEdit } from './edit-fence.ts'
import { judgeFile } from './file-rules.ts'
import { isOffered } from './offer.ts'
import { makeScope } from './session.ts'

/**
 * The answer to a call that reads or changes a file. Judged are each call of an agent of orchestra's and, where the
 * conversation is offered orchestra's tools, the coordinator's own changes. Any other goes on as it came. The person's
 * rule that asks is no refusal: `tool.check` puts its question.
 */
export async function answerFileCall<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
): Promise<ToolCallResult> {
  const call = fileCallOf(e.tool, e, e.agentId)
  if (call === null) return run.goOn(e)
  const { agentId, isWrite } = call
  const isJudged = agentId === null ? isWrite && (await isOffered($)) : await isOwnAgent($, agentId)
  if (!isJudged) return run.goOn(e)
  const scope = await makeScope($, run)
  run.know(scope)

  const missed: string[] = []
  /** The refusal's text where nothing passes it. */
  const settle = async (refusal: Refusal | null): Promise<string | null> => {
    const { deny, unsaved } = await settleRefusal($, scope, e.tool, agentId, refusal)
    missed.push(...unsaved)
    return deny
  }
  const fenced = isWrite ? await settle(await fenceEdit($, scope, call)) : null
  if (fenced !== null) return { deny: fenced }
  const rule = agentId === null ? null : await judgeFile($, scope, call)
  const ruled = rule?.decision === 'deny' ? { reason: rule.reason, instead: null, isPassable: false } : null
  const barred = await settle(ruled)
  if (barred !== null) return { deny: barred }
  const claimed = isWrite && agentId !== null ? await settle(await claimPath($, scope, call)) : null
  if (claimed !== null) return { deny: claimed }
  return withContext(await run.goOn(e), missed)
}
