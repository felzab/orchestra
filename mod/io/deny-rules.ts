// The person's rules on their files, as Claude Code itself answers them.
import type { EngineInterface, ToolCheckResult } from 'claude-code'
import { isMatched } from '../core/globs.ts'
import { readHome } from './store.ts'
import { spellOrNull } from './workspace.ts'

/**
 * A rule whose tool is one for files, or whose tool's name holds a wildcard that may cover one, as `*` does and `mcp__*`
 * does not (https://code.claude.com/docs/en/permissions, "Tool name wildcards"). One question too many costs little.
 */
const isForFiles = /^(?:(?:Read|Edit|Write|NotebookEdit|Grep|Glob)(?:\(|$)|(?!mcp__)[^(]*\*)/

/**
 * The person's deny and ask rules that can say something of a file, or `null` where Claude Code gives none, since they are
 * kept on another machine or are too many. Then one may.
 */
async function fileRules($: EngineInterface): Promise<readonly string[] | null> {
  const { value: known } = await $.state.get({ plugin: 'engine', key: 'rules' })
  if (known === undefined) return null
  return known.rules.flatMap(({ behavior, rule }) => (behavior !== 'allow' && isForFiles.test(rule) ? [rule] : []))
}

/** Whether a rule of the person's can say anything of a file. */
export async function mayHoldRules($: EngineInterface): Promise<boolean> {
  return (await fileRules($))?.length !== 0
}

/**
 * For a look over all files of a folder: whether a rule can mean the file at a path, so that Claude Code has to be asked. A
 * question takes it some 20 milliseconds, which for the files of a large folder is a quarter of an hour. The last name of a
 * rule's pattern that is none of `*`, `.` and `~` has to stand in the path, however the case is. Claude Code follows links on
 * both sides (https://code.claude.com/docs/en/permissions, "How rules match a symlinked path"), so where the pattern's own
 * path and the file's folder really lie counts too. Whatever cannot be told counts as a yes. A file that is itself a link is
 * passed over, since git commits no more of it than where it leads.
 */
export async function makeRuleSieve(
  $: EngineInterface,
  workspace: string,
): Promise<(path: string) => Promise<boolean>> {
  const rules = await fileRules($)
  const names = await Promise.all((rules ?? ['*']).map((rule) => namesOf($, workspace, rule)))
  if (names.length === 0) return () => Promise.resolve(false)
  if (names.includes(null)) return () => Promise.resolve(true)
  const globs = names.flatMap((some) => (some ?? []).flatMap((name) => [`**/${name}`, `**/${name}/**`]))
  const folders = new Map<string, Promise<string | null>>()
  return async (path) => {
    const at = path.lastIndexOf('/')
    const folder = path.slice(0, at)
    const real = folders.get(folder) ?? realFolder($, folder)
    folders.set(folder, real)
    const landed = await real
    return landed === null || isMatched(globs, [path.toLowerCase(), `${landed}${path.slice(at)}`.toLowerCase()])
  }
}

/** Where a folder really lies, or `null` where that cannot be told. */
async function realFolder($: EngineInterface, folder: string): Promise<string | null> {
  const { realPath } = await $.fs.stat(folder, { resolve: true }).catch(() => ({ realPath: undefined }))
  return realPath?.replaceAll('\\', '/') ?? null
}

/** A name that Claude Code can read in another way than it stands, or that the match of names here cannot. */
const isOdd = /[^\x20-\x7E]|[[\]{}\\!:]|\s$/

/** The names of which one stands in each path the rule can mean, or `null` where the rule may mean any path. */
async function namesOf($: EngineInterface, workspace: string, rule: string): Promise<readonly string[] | null> {
  const pattern = /^[^(]+\((.*)\)$/.exec(rule)?.[1] ?? ''
  const parts = pattern.split('/')
  const at = parts.findLastIndex((one) => !/^(?:\*+|\.{0,2}|~)$/.test(one))
  const name = parts[at]
  if (name === undefined || isOdd.test(name)) return null
  const plain = parts.slice(0, at + 1).join('/')
  if (/[*?]/.test(plain)) return [name.toLowerCase()]
  // Two slashes open a path from the root, and `~` one from the person's own folder. Any other is from the project.
  const whole = plain.startsWith('//')
    ? plain.slice(1)
    : plain.startsWith('~/')
      ? `${await readHome($)}${plain.slice(1)}`
      : `${workspace}/${plain.replace(/^\.?\//, '')}`
  const real = await spellOrNull($, whole)
  const last = real?.slice(real.lastIndexOf('/') + 1)
  return last === undefined || isOdd.test(last) ? null : [name.toLowerCase(), last.toLowerCase()]
}

/**
 * What Claude Code would say to this call of Claude's own, by the person's rules, the mode and its own checks. A session
 * that lacks the tool may not do by orchestra what the tool does, so there it is `deny` (docs/platform.md, D9).
 */
export function verdictOn(
  $: EngineInterface,
  call: Parameters<EngineInterface['tool']['check']>[0],
): Promise<ToolCheckResult['decision']> {
  return $.tool.check(call).then(
    ({ decision }) => decision,
    () => 'deny',
  )
}

/**
 * What a rule of the person's says of reading or changing the file at this path of the session's checkout. It rejects where
 * the question fails, and each caller decides what then happens: an agent's call goes on, and a commit leaves the file out.
 */
export async function ruleFor(
  $: EngineInterface,
  use: 'read' | 'change',
  original: string,
): Promise<'deny' | 'ask' | null> {
  if (!(await mayHoldRules($))) return null
  const file = { file_path: original }
  if (use === 'read') return ruleIn(await $.tool.check({ tool: 'Read', input: file }))
  const onWrite = ruleIn(await $.tool.check({ tool: 'Write', input: { ...file, content: '' } }))
  if (onWrite === null) return null
  // A rule on a path holds for every tool that changes files. One on a whole tool, as `Write` alone, speaks of no file, and
  // Claude Code keeps it by itself, so what counts is the milder answer of two tools.
  const onEdit = ruleIn(await $.tool.check({ tool: 'Edit', input: { ...file, old_string: '', new_string: '' } }))
  return onWrite === 'ask' && onEdit === 'deny' ? 'ask' : onEdit
}

function ruleIn({ decision, rule }: ToolCheckResult): 'deny' | 'ask' | null {
  if (decision === 'deny') return 'deny'
  // An ask that names no rule is the mode's or Claude Code's own, and it asks that of the agent's call itself.
  return decision === 'ask' && rule !== undefined ? 'ask' : null
}
