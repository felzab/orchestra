// The verdict on a tool call before it runs, which decides whether Claude Code asks. An agent of orchestra's reads the
// work's folder, this session's cache folder and orchestra's own pages, and writes its own scratch folder, all outside
// its tree, where Claude Code would ask each time and refuse under `dontAsk` (docs/platform.md, D60). It may bring its tree
// to a commit that it was given too. The main conversation reads the whole plugin, the person's settings and what orchestra
// keeps for this folder's works.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { isAbsoluteOn } from '../core/paths.ts'
import { liesIn } from '../core/places.ts'
import { type FileCall, fileCallOf, globCallOf, type ShellCall, shellCallOf } from '../core/tool-calls.ts'
import type { GoingOn, Scope } from '../core/types.ts'
import { allowOpen } from '../core/verdict.ts'
import { isOwnAgent } from '../io/agents.ts'
import { judgeFile } from '../io/file-rules.ts'
import { isForEveryProject, placesOf, workAt } from '../io/own-places.ts'
import { makeScope } from '../io/scope.ts'
import { spellOrNull } from '../io/workspace.ts'
import { commitsGivenTo } from '../ops/check-order.ts'
import { fenceShell } from './shell-fence.ts'

/**
 * The verdict. It takes the one beneath from `goOn`, once for every call. Of an agent of orchestra's it then refuses a
 * shell command by the fence and a call on a file by the person's own rules, and gives every `allow` by `allowOpen`
 * alone. A `deny` beneath stands. Of the main conversation's calls it answers `Read`, `Grep` and `Glob` alone, by the first
 * line on `agentId`: without that line Claude Code asks about each of them again.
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
    return reason === null ? allowOpen(beneath, () => isStepToCommit($, scope, shell)) : { decision: 'deny', reason }
  }
  const ruled = file === null ? null : await judgeFile($, scope, file)
  return ruled ?? allowOpen(beneath, async () => place !== null && (await isOwnPlace($, scope, place)))
}

/**
 * Whether a `Read`, `Grep` or `Glob` of the main conversation stays in what is orchestra's own, with or without a start.
 * The person said yes to that for this project, so another project's work is left to Claude Code. A rule of the person's on
 * such a file needs no `judgeFile`, which speaks of copies in an agent's tree: Claude Code matches it itself and names it
 * beneath.
 */
async function isCoordinatorRead(
  $: EngineInterface,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
  { tool, input }: ToolCheckInput,
): Promise<boolean> {
  const asked = (fileCallOf(tool, input) ?? globCallOf(tool, input))?.path
  if (asked === undefined || !isAbsoluteOn((await $.session.info()).platform, asked)) return false
  const path = await spellOrNull($, asked)
  if (path === null) return false
  if (await isForEveryProject($, path)) return true
  // The scope starts git, and every read of a plain chat that Claude Code asks about comes by here.
  const work = await workAt($, path)
  if (work === null) return false
  const scope = await makeScope($, run)
  run.know(scope)
  return work.workspace === scope.place.workspace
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
  const { session, own, scratch } = places
  const [path, ...folders] = await Promise.all([
    spellOrNull($, asked),
    ...(isWrite || own === null ? [] : [spellOrNull($, own.folder)]),
  ])
  folders.push(isWrite ? scratch : session)
  return path !== null && liesInOne(path, folders)
}

/** A root ends with its separator, so a place that a link makes one admits nothing below it. */
const liesInOne = (path: string, folders: readonly (string | null)[]): boolean =>
  folders.some((folder) => folder !== null && liesIn(path, folder))

/** The whole of the command by which orders and messages have an agent bring its tree to a commit. */
const stepToCommit = /^git checkout --detach ([0-9a-f]{7,40})$/

/**
 * Whether the command does nothing but bring the agent's own tree to a commit that its order or a message to it names, by the
 * hash that stands there, a short one too. Without `--force` git keeps what the agent changed there. Another form of it, or a
 * hash the agent found or cut itself, is left to Claude Code.
 */
async function isStepToCommit($: EngineInterface, scope: Scope, { command, agentId, leavesSandbox }: ShellCall): Promise<boolean> {
  const [, commit] = stepToCommit.exec(command) ?? []
  if (commit === undefined || agentId === null || leavesSandbox) return false
  const places = await placesOf($, scope, agentId)
  if (places === null || places.own === null) return false
  const [folder, changes] = await Promise.all([spellOrNull($, await $.session.cwd()), places.changes()])
  if (folder === null || !changes.some(({ kind, path }) => kind === 'tree' && liesIn(folder, path))) return false
  return (await commitsGivenTo($, places.own.folder, places.own.name)).includes(commit)
}
