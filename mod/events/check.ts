// The verdict on a tool call before it runs, which decides whether Claude Code asks. An agent of orchestra's reads the
// work's folder, this session's cache folder and orchestra's own pages, and writes its own scratch folder, all outside
// its tree, where Claude Code would ask each time and refuse under `dontAsk` (docs/platform.md, D60).
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { AgentType } from '../core/jobs.ts'
import { scratchFolder, sessionCacheFolder, workFolder } from '../core/paths.ts'
import { admittedPlaces } from '../core/places.ts'
import type { GoingOn } from '../core/types.ts'
import { findStarted, lookFor } from '../io/agents.ts'
import { spellPath } from '../io/workspace.ts'
import { dispatchSteps } from '../text/dispatch.ts'
import { makeScope } from './session.ts'

/** The verdict. It takes the one beneath from `goOn`, once for every call, and changes it by `allowOpen` alone. */
export async function answerCheck(
  $: EngineInterface,
  e: ToolCheckInput,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
): Promise<ToolCheckResult> {
  const beneath = await run.goOn(e)
  return allowOpen(beneath, () => isOwnPlace($, e, run))
}

/**
 * The one rule for every `allow` orchestra gives: only over an `ask` that names no `rule`, `hook`, `setting` or `plugin`,
 * since each of them is somebody's own question: a rule of the settings, a `PreToolUse` hook, the switch
 * `permissions.blockReadsOutsideWorkingDirectories`, or another mod. Every other verdict stays as it came. Under `dontAsk`
 * Claude Code's own question reads `ask` here too (D85), so the rule is the same there. `isAllowed` is asked only over
 * such an ask.
 */
async function allowOpen(beneath: ToolCheckResult, isAllowed: () => Promise<boolean>): Promise<ToolCheckResult> {
  const { decision, rule, hook, setting, plugin } = beneath
  const isOpen = decision === 'ask' && [rule, hook, setting, plugin].every((name) => name === undefined)
  return isOpen && (await isAllowed()) ? { decision: 'allow' } : beneath
}

/** The tools the rule answers for, each with the field that holds its path and whether it changes a file. */
const tools: Readonly<Record<string, { readonly field: 'file_path' | 'path'; readonly isWrite: boolean }>> = {
  Read: { field: 'file_path', isWrite: false },
  Grep: { field: 'path', isWrite: false },
  Glob: { field: 'path', isWrite: false },
  Edit: { field: 'file_path', isWrite: true },
  Write: { field: 'file_path', isWrite: true },
}

/** The types of orchestra's agents as `$.agent.list()` names them, after `orchestra:`. */
const ownTypes = ['writer', 'runner', 'reviewer'] as const satisfies readonly AgentType[]

/**
 * Whether the call is an agent's of orchestra's in a place it reads, or for a change in its own scratch folder. The
 * coordinator's call, which carries no `agentId`, costs no look at the agents, and any other agent's costs one.
 */
async function isOwnPlace(
  $: EngineInterface,
  e: ToolCheckInput,
  run: GoingOn<ToolCheckInput, ToolCheckResult>,
): Promise<boolean> {
  const tool = Object.hasOwn(tools, e.tool) ? tools[e.tool] : undefined
  const input: Partial<Record<string, unknown>> = typeof e.input === 'object' && e.input !== null ? e.input : {}
  const asked = tool === undefined ? undefined : input[tool.field]
  // A pattern can leave the folder it is given.
  const pattern = e.tool === 'Glob' ? input.pattern : ''
  const isPatternInside =
    typeof pattern === 'string' && !/^(?:[\\/]|[A-Za-z]:)/.test(pattern) && !pattern.includes('..')
  if (e.agentId === undefined || tool === undefined || typeof asked !== 'string' || !isPatternInside) return false
  // The list's type decides where it names the agent, and the record of its spawn where it does not.
  const listed = (await $.agent.list()).find(({ id }) => id === e.agentId)
  if (listed !== undefined && !ownTypes.some((one) => listed.type === `orchestra:${one}`)) return false
  const started = await findStarted($, e.agentId)
  // Where it cannot be read, Claude Code asks, and the person is told once which file keeps the agent's reads shut.
  if (started.kind === 'unreadable') throw new StepFailed(dispatchSteps.started, new Error(started.file.cause))
  if (started.kind !== 'found') return false
  const { work, name } = started.value
  const type = ownTypes.find((one) => (listed?.type ?? started.value.type) === `orchestra:${one}`)
  if (type === undefined) return false
  const session = await $.session.info()
  // A relative path is read from the agent's own folder, which the program does not know here.
  if (!(session.platform === 'windows' ? /^[A-Za-z]:[\\/]/ : /^\//).test(asked)) return false

  const scope = await makeScope($, run)
  run.know(scope)
  // An agent of a work another conversation has taken keeps no reads there, after a clear too.
  const standing = await lookFor($, scope, started.value.conversation)
  if (standing.kind === 'replaced' || standing.kind === 'unknown') return false
  const { roots } = scope.place
  const sessionFolder = sessionCacheFolder(roots, work, started.value.session)
  const pages = ['guide', 'jobs', 'checklists'].map((folder) => `${$.plugin.root}/${folder}`)
  const reads = [workFolder(roots, work), sessionFolder, ...pages]
  // Each place is spelled as `spellPath` spells it, so that `..` or a link in the asked path leads nowhere else. One whose
  // look is refused, or that leads nowhere, admits nothing and takes nothing from the others.
  const spell = (folder: string): Promise<string | null> => spellPath($, folder).catch(() => null)
  // The scratch folder is put together below the session folder's spelling, and not spelled through links of its own, so
  // that a link at `scratch/` or at the scratch folder leads no write elsewhere: Claude Code's own allow, too, applies only
  // where both the asked path and the file it resolves to match (permissions, "Symlinks"). A name that is no plain word
  // could lead out of the scratch folders.
  const isPlainName = /^[\w-]+$/.test(name)
  const spelledSession = tool.isWrite && isPlainName ? await spell(sessionFolder) : null
  const places =
    spelledSession === null
      ? []
      : admittedPlaces({ type, tree: null, scratch: scratchFolder(spelledSession, name), session })
  const writes = places.flatMap((place) => (place.kind === 'scratch' ? [place.path] : []))
  const [path, ...folders] = await Promise.all([spellPath($, asked), ...(tool.isWrite ? writes : reads.map(spell))])
  // No place is a root, so one spelled as a root, which ends with its separator, admits nothing.
  return folders.some((folder) => folder !== null && (path === folder || path.startsWith(`${folder}/`)))
}
