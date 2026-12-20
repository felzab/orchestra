// The verdict on a tool call before it runs, which decides whether Claude Code asks. An agent of orchestra's reads the
// work's folder, this session's cache folder and orchestra's own pages, and writes its own scratch folder, all outside
// its tree, where Claude Code would ask each time and refuse under `dontAsk` (docs/platform.md, D60).
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import type { AgentType } from '../core/jobs.ts'
import { scratchFolder, sessionCacheFolder, workFile, workFolder } from '../core/paths.ts'
import { admittedPlaces } from '../core/places.ts'
import { asWork } from '../core/records.ts'
import type { GoingOn } from '../core/types.ts'
import { look } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { spellPath } from '../io/workspace.ts'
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
  const agent = (await $.agent.list()).find(({ id }) => id === e.agentId)
  const type = ownTypes.find((one) => agent?.type === `orchestra:${one}`)
  if (agent === undefined || type === undefined) return false
  const session = await $.session.info()
  // A relative path is read from the agent's own folder, which the program does not know here.
  if (!(session.platform === 'windows' ? /^[A-Za-z]:[\\/]/ : /^\//).test(asked)) return false

  const scope = await makeScope($, run)
  run.know(scope)
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return false
  const { roots } = scope.place
  const { work } = standing.held
  const record = await readJson($, workFile(workFolder(roots, work)), asWork)
  const open = record.kind === 'found' ? findOpenSession(record.value) : null
  const sessionFolder = open === null ? null : sessionCacheFolder(roots, work, open.name)
  const pages = ['guide', 'jobs', 'checklists'].map((folder) => `${$.plugin.root}/${folder}`)
  const reads = [workFolder(roots, work), ...(sessionFolder === null ? [] : [sessionFolder]), ...pages]
  // A name that is no plain word could lead out of the scratch folders.
  const isPlainName = /^[\w-]+$/.test(agent.name ?? '')
  const places =
    sessionFolder === null || agent.name === undefined || !isPlainName
      ? []
      : admittedPlaces({ type, tree: null, scratch: scratchFolder(sessionFolder, agent.name), session })
  const writes = places.flatMap((place) => (place.kind === 'scratch' ? [place.path] : []))
  // Each is spelled as `spellPath` spells it, so that `..` or a link in the path leads nowhere else. A folder whose look
  // is refused, or that leads nowhere, admits nothing and takes nothing from the others.
  const [path, ...folders] = await Promise.all([
    spellPath($, asked),
    ...(tool.isWrite ? writes : reads).map((folder) => spellPath($, folder).catch(() => null)),
  ])
  return folders.some(
    (folder) => folder !== null && (path === folder || path.startsWith(folder.endsWith('/') ? folder : `${folder}/`)),
  )
}
