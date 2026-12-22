// A call of a tool for files before it runs: the fence, then the person's own rules, then the claim on the path, then the
// call itself. The coordinator's own change of the project is a line of the log first.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { type FaultPlace, StepFailed } from '../core/fault.ts'
import { workFile, workFolder } from '../core/paths.ts'
import { liesIn } from '../core/places.ts'
import { asWork } from '../core/records.ts'
import { type FileCall, fileCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Refusal, Scope } from '../core/types.ts'
import { isOwnAgent } from '../io/agents.ts'
import { claimPath } from '../io/claims.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { logLine } from '../io/log.ts'
import { readJson } from '../io/store.ts'
import { spellPath } from '../io/workspace.ts'
import { settleRefusal, withContext } from '../ops/do.ts'
import { ownEditSteps } from '../text/edits.ts'
import { fenceEdit, wholePath } from './edit-fence.ts'
import { judgeFile } from './file-rules.ts'
import { stepBack, workToLose } from './holder.ts'
import { makeScope } from './session.ts'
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
    async () => {
      if (!isWrite) return null
      return settle(agentId === null ? await noteOwnEdit($, scope, call) : await claimPath($, scope, call))
    },
  ])
  return deny === null ? withContext(await run.goOn(e), missed) : { deny }
}

/**
 * Writes the log's line on a change the coordinator is about to make, so that the end of an agent does not name the file
 * as somebody else's. The line is not written where another conversation has taken the folder since, and then the change
 * is refused. Where it cannot be written for another reason that is thrown, and the change goes on.
 */
async function noteOwnEdit($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  const path = await findWatched($, scope, call)
  if (path === null) return null
  const written = await logLine($, scope, 'ownEdit', { path })
  if (written === null || written.kind === 'stopped') return meetTaker($, scope, call)
  if (written.kind !== 'written') throw new StepFailed(ownEditSteps.writeLine, new Error(written.kind))
  return null
}

/**
 * The refusal of the coordinator's change where another conversation has taken the folder, or `null`. It comes once, since
 * the conversation is a plain chat from then on, and never where the work this one held has ended.
 */
async function meetTaker($: EngineInterface, scope: Scope, call: FileCall): Promise<Refusal | null> {
  const work = await workToLose($)
  if (work === null || (await findWatched($, scope, call)) === null) return null
  const record = await readJson($, workFile(workFolder(scope.place.roots, work)), asWork)
  if (record.kind === 'found' && record.value.end !== null) return null
  const sentence = await stepBack($, scope)
  return sentence === null ? null : { reason: sentence, instead: null, isPassable: false }
}

/**
 * The whole path of the file, where it is one of the project's or a document in the `design/` or `specs/` of the work this
 * conversation holds, and else `null`. The data root may lie in the project, where that is the person's home folder.
 */
async function findWatched($: EngineInterface, scope: Scope, call: FileCall): Promise<string | null> {
  const { roots, workspace } = scope.place
  const work = await workToLose($)
  if (work === null) return null
  const path = await spellPath($, await wholePath($, call.path))
  const places = liesIn(path, roots.data)
    ? ['design', 'specs'].map((name) => `${workFolder(roots, work)}/${name}`)
    : [workspace]
  return places.some((place) => liesIn(path, place)) ? path : null
}

/**
 * The first refusal's text these questions give, asked one after the other, or `null` for none. One that breaks is recorded
 * as a fault and counts as no refusal, and the next is asked, so that a broken fence costs no claim on the path.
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
