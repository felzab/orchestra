// The verdict on a tool call before it runs, which decides whether Claude Code asks. An agent of orchestra's reads the
// work's folder, this session's cache folder and orchestra's own pages, and writes its own scratch folder, all outside
// its tree, where Claude Code would ask each time and refuse under `dontAsk` (docs/platform.md, D60). The coordinator reads
// the pages and its work's folder.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { isAbsoluteOn } from '../core/paths.ts'
import { liesIn } from '../core/places.ts'
import { type FileCall, fileCallOf, globCallOf, shellCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { allowOpen } from '../core/verdict.ts'
import { isOwnAgent } from '../io/agents.ts'
import { coordinatorReads, placesOf } from '../io/own-places.ts'
import { spellOrNull } from '../io/workspace.ts'
import { judgeFile } from './file-rules.ts'
import { isOffered } from './offer.ts'
import { mayCommit } from './own-commits.ts'
import { makeScope } from './session.ts'
import { fenceShell } from './shell-fence.ts'

/**
 * The verdict. It takes the one beneath from `goOn`, once for every call. Of an agent of orchestra's it then refuses a
 * shell command by the fence and a call on a file by the person's own rules, and gives every `allow` by `allowOpen`
 * alone. A `deny` beneath stands. Of the coordinator's calls it answers `Read`, `Grep` and `Glob` alone, by the first line
 * on `agentId`: without that line Claude Code asks about each of them again.
 */
export async function answerCheck(
  $: EngineInterface,
  e: ToolCheckInput,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
): Promise<ToolCheckResult> {
  const beneath = await run.goOn(e)
  const { tool, input, agentId } = e
  if (agentId === undefined && /^(?:Read|Grep|Glob)$/.test(tool)) return allowOpen(beneath, () => isCoordinatorRead($, run, e))
  const shell = shellCallOf(tool, input, agentId, e.isReadOnly)
  if (agentId === undefined || beneath.decision === 'deny') return beneath
  const file = fileCallOf(tool, input, agentId)
  const place = file ?? globCallOf(tool, input, agentId)
  if ((shell === null && place === null) || !(await isOwnAgent($, agentId))) return beneath
  const scope = await makeScope($, run)
  run.know(scope)
  if (shell !== null) {
    const reason = await fenceShell($, scope, shell)
    return reason === null ? allowOpen(beneath, () => mayCommit($, scope, shell)) : { decision: 'deny', reason }
  }
  const ruled = file === null ? null : await judgeFile($, scope, file)
  return ruled ?? allowOpen(beneath, async () => place !== null && (await isOwnPlace($, scope, place)))
}

/**
 * Whether a `Read`, `Grep` or `Glob` of the main conversation is one of the coordinator's in its own places. A rule of the person's on such a
 * file needs no `judgeFile`, which speaks of copies in an agent's tree: Claude Code matches it itself and names it beneath.
 */
async function isCoordinatorRead(
  $: EngineInterface,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
  { tool, input }: ToolCheckInput,
): Promise<boolean> {
  // The state alone is asked first, since every read of a plain chat that Claude Code asks about comes by here.
  if (!(await isOffered($)) || !(await hasStarted($))) return false
  const asked = (fileCallOf(tool, input) ?? globCallOf(tool, input))?.path
  if (asked === undefined || !isAbsoluteOn((await $.session.info()).platform, asked)) return false
  const path = await spellOrNull($, asked)
  if (path === null) return false
  const scope = await makeScope($, run)
  run.know(scope)
  return liesInOne(path, await Promise.all((await coordinatorReads($, scope)).map((one) => spellOrNull($, one))))
}

/**
 * Whether `/orchestra:start` ran in this conversation, or it holds a work, as one that was taken up again does. The page of
 * the set-up offers the tools too, and is no start.
 */
async function hasStarted($: EngineInterface): Promise<boolean> {
  const { value: origin } = await $.state.get({ plugin: 'orchestra', key: 'startOrigin' })
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  return origin !== undefined || heldWork !== null
}

/**
 * Whether an agent's call lies in a place it reads, or is a change in its own scratch folder. An open question on a
 * notebook stays Claude Code's.
 */
async function isOwnPlace(
  $: EngineInterface,
  scope: Scope,
  { tool, path: asked, isWrite, agentId }: FileCall,
): Promise<boolean> {
  if (agentId === null || tool === 'NotebookEdit') return false
  // A relative path is read from the agent's own folder, which the program does not know here.
  if (!isAbsoluteOn((await $.session.info()).platform, asked)) return false

  const places = await placesOf($, scope, agentId)
  if (places === null) return false
  // Each place is spelled as `spellPath` spells it, so that `..` or a link in the asked path leads nowhere else. One whose
  // look is refused, or that leads nowhere, admits nothing and takes nothing from the others. An asked path that this user
  // may not look at is no fault: Claude Code answers for it.
  const { session, reads, scratch } = places
  const [path, ...folders] = await Promise.all([
    spellOrNull($, asked),
    ...(isWrite ? [] : reads.map((folder) => spellOrNull($, folder))),
  ])
  folders.push(isWrite ? scratch : session)
  return path !== null && liesInOne(path, folders)
}

/** A root ends with its separator, so a place that a link makes one admits nothing below it. */
const liesInOne = (path: string, folders: readonly (string | null)[]): boolean =>
  folders.some((folder) => folder !== null && liesIn(path, folder))
