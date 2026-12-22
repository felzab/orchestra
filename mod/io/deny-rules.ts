// The person's rules on their files, as Claude Code itself answers them.
import type { EngineInterface, ToolCheckResult } from 'claude-code'
import { isMatched } from '../core/globs.ts'

/**
 * A rule whose tool is one for files, or whose tool's name holds a wildcard that may cover one, as `*` does and `mcp__*`
 * does not (https://code.claude.com/docs/en/permissions, "Tool name wildcards"). One question too many costs little.
 */
const isForFiles = /^(?:(?:Read|Edit|Write|NotebookEdit|Grep|Glob)(?:\(|$)|(?!mcp__)[^(]*\*)/

/**
 * Whether a rule of the person's can say anything of a file, or of the one at this path. Claude Code gives no rules where
 * they are kept on another machine or are too many, and then one may.
 */
export async function mayHoldRules($: EngineInterface, path: string | null = null): Promise<boolean> {
  const { value: known } = await $.state.get({ plugin: 'engine', key: 'rules' })
  if (known === undefined) return true
  const some = known.rules.filter(({ behavior, rule }) => behavior !== 'allow' && isForFiles.test(rule))
  return some.some(({ rule }) => path === null || mayName(rule, path))
}

/**
 * Whether the rule can mean the file at this path: the last name of its pattern that is none of `*`, `.` and `~` has to stand
 * in the path, however the case is. A question to Claude Code takes some 20 milliseconds, which for the files of a large
 * folder is a quarter of an hour. Whatever could be read in another way than it stands counts as a yes.
 */
function mayName(rule: string, path: string): boolean {
  const pattern = /^[^(]+\((.*)\)$/.exec(rule)?.[1] ?? ''
  const name = pattern.split('/').findLast((one) => !/^(?:\*+|\.{0,2}|~)$/.test(one))
  if (name === undefined || /[^\x20-\x7E]|[[\]{}\\!:]|\s$/.test(name)) return true
  const last = name.toLowerCase()
  return isMatched([`**/${last}`, `**/${last}/**`], [path.toLowerCase()])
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
  if (!(await mayHoldRules($, original))) return null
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
