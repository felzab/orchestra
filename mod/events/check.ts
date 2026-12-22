// The verdict on a tool call before it runs, which decides whether Claude Code asks. An agent of orchestra's reads the
// work's folder, this session's cache folder and orchestra's own pages, and writes its own scratch folder, all outside
// its tree, where Claude Code would ask each time and refuse under `dontAsk` (docs/platform.md, D60).
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { isAbsoluteOn } from '../core/paths.ts'
import { type FileCall, fileCallOf, globCallOf, shellCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { allowOpen } from '../core/verdict.ts'
import { isOwnAgent } from '../io/agents.ts'
import { placesOf } from '../io/own-places.ts'
import { spellPath } from '../io/workspace.ts'
import { judgeFile } from './file-rules.ts'
import { mayCommit } from './own-commits.ts'
import { makeScope } from './session.ts'
import { fenceShell } from './shell-fence.ts'

/**
 * The verdict. It takes the one beneath from `goOn`, once for every call. Of an agent of orchestra's it then refuses a
 * shell command by the fence and a call on a file by the person's own rules, and gives every `allow` by `allowOpen`
 * alone. A `deny` beneath stands.
 */
export async function answerCheck(
  $: EngineInterface,
  e: ToolCheckInput,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
): Promise<ToolCheckResult> {
  const beneath = await run.goOn(e)
  const { tool, input, agentId } = e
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
  // look is refused, or that leads nowhere, admits nothing and takes nothing from the others.
  const spell = (folder: string): Promise<string | null> => spellPath($, folder).catch(() => null)
  const { session, reads, changes } = places
  const scratch = changes.flatMap((place) => (place.kind === 'scratch' ? [place.path] : []))
  const [path, ...folders] = await Promise.all([spellPath($, asked), ...(isWrite ? scratch : reads.map(spell))])
  if (!isWrite) folders.push(session)
  // A root ends with its separator, so a place that a link makes one admits nothing below it.
  return folders.some((folder) => folder !== null && (path === folder || path.startsWith(`${folder}/`)))
}
