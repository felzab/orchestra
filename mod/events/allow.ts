// The verdict on a call before it runs, which decides whether Claude Code asks the person.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { copiesFolder } from '../core/agent-tree.ts'
import { mayHoldRules } from '../io/deny-rules.ts'
import { findFolder, mainCheckoutOf, realPath } from '../io/scope.ts'
import { dataFolder, readWork } from '../io/store.ts'
import { copyTexts } from '../text/folder.ts'

/** The fields of Claude Code's tools that can name a file. */
const named = ['file_path', 'notebook_path', 'path', 'pattern', 'command'] as const

/**
 * The refusal of what a deny rule of the person's keeps from an agent in the project's folder, in the agent's copy too, or
 * `null`. A rule that names one certain folder does not match the copy (docs/platform.md, D9), so Claude Code is asked about
 * the same call with the project's folder in the place of the copy's.
 */
export async function refuseDenied($: EngineInterface, e: ToolCheckInput): Promise<ToolCheckResult | null> {
  if (e.agentId === undefined || !(await mayHoldRules($))) return null
  const folder = await findFolder($)
  const given = e.input as Readonly<Record<string, unknown>>
  const copy = copyPattern(await mainCheckoutOf($, folder))
  const texts = named.flatMap((name) => {
    const text = given[name]
    return typeof text === 'string' ? [[name, text.replace(copy, () => folder)] as const] : []
  })
  const input = { ...given, ...Object.fromEntries(texts) }
  // A command reads a relative path from the copy. Any other call that names no copy is judged beneath as it stands.
  if (!isShell(e.tool) && texts.every(([name, text]) => text === given[name])) return null
  const calls = [{ tool: e.tool, input }]
  // A `Read` rule bars these two as well, which the check of a `Write` does not tell.
  if (e.tool === 'Edit' || e.tool === 'Write') calls.push({ tool: 'Read', input: { file_path: input.file_path } })
  for (const call of calls) {
    // It rejects for a tool that the conversation itself lacks. What the mode alone refuses is not told by a rule.
    const { decision, rule, reason } = await $.tool.check(call).catch(() => ({ decision: 'ask', rule: undefined, reason: undefined }))
    if (decision === 'deny' && rule !== undefined) return { decision, reason: copyTexts.denied(rule, reason) }
  }
  return null
}

const isShell = (tool: string): boolean => tool === 'Bash' || tool === 'PowerShell'

/** The folder of any agent's copy, with either separator and with a drive as Git Bash writes it too. */
function copyPattern(root: string): RegExp {
  const path = `${root}/${copiesFolder}`
    .replace(/[.*+?^$()|[\]{}]/g, '\\$&')
    .replaceAll('/', '[\\\\/]+')
    .replace(/^([A-Za-z]):/, '(?:$1:|/$1)')
  return new RegExp(`${path}agent-[0-9a-z]+`, 'gi')
}

/**
 * The verdict beneath, or `allow` for what Claude Code would ask about by itself and is orchestra's own: a look into its files,
 * and the step by which an agent brings its copy to the commit it is to check. Where a rule of the person's asks, it asks.
 */
export async function allowOwn(
  $: EngineInterface,
  e: ToolCheckInput,
  goOn: (e: ToolCheckInput) => Promise<ToolCheckResult>,
): Promise<ToolCheckResult> {
  const verdict = await goOn(e)
  if (verdict.decision !== 'ask' || verdict.rule !== undefined) return verdict
  const input = e.input as Readonly<Record<string, unknown>>
  const isOwn =
    isShell(e.tool)
      ? e.agentId !== undefined && isStepToCommit(input) && (await isInCopy($))
      : await isOwnFile($, input.file_path ?? input.path)
  return isOwn ? { decision: 'allow' } : verdict
}

/** Whether it does nothing else. Without `--force` git keeps what the agent changed there. */
const isStepToCommit = ({ command, dangerouslyDisableSandbox }: Readonly<Record<string, unknown>>): boolean =>
  typeof command === 'string' && /^git checkout --detach [0-9a-f]{7,40}$/.test(command) && dangerouslyDisableSandbox !== true

/** Within an agent's call this is the folder its commands run in. */
async function isInCopy($: EngineInterface): Promise<boolean> {
  return (await $.session.cwd()).replaceAll('\\', '/').includes(`/${copiesFolder}agent-`)
}

/**
 * Whether a path leads to orchestra's pages and code, to the person's settings, or into a work of this project. A link or `..`
 * in it is followed first.
 */
async function isOwnFile($: EngineInterface, asked: unknown): Promise<boolean> {
  // A relative path is read from a folder of the project, about which Claude Code asks nothing.
  if (typeof asked !== 'string' || !/^(?:\/|[A-Za-z]:[\\/])/.test(asked)) return false
  const path = await realPath($, asked)
  if (path === null) return false
  const data = await dataFolder($)
  const isAt = async (place: string): Promise<boolean> => {
    const real = await realPath($, place)
    return real !== null && (path === real || path.startsWith(`${real}/`))
  }
  if ((await isAt($.plugin.root)) || (await isAt(`${data}/my-settings.json`))) return true
  const works = await realPath($, `${data}/works`)
  if (works === null || !path.startsWith(`${works}/`)) return false
  const work = await readWork($, path.slice(works.length + 1).split('/')[0] ?? '')
  return work.kind === 'found' && work.value.folder === (await findFolder($))
}
