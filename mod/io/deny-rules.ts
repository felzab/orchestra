// The person's rules on their files, as Claude Code itself answers them.
import type { EngineInterface, ToolCheckResult } from 'claude-code'
import type { Scope } from '../core/types.ts'

/**
 * A rule whose tool is one for files, or whose tool's name holds a wildcard that may cover one, as `*` does and `mcp__*`
 * does not (https://code.claude.com/docs/en/permissions, "Tool name wildcards"). One question too many costs little.
 */
const isForFiles = /^(?:(?:Read|Edit|Write|NotebookEdit|Grep|Glob)(?:\(|$)|(?!mcp__)[^(]*\*)/

/**
 * Whether a rule of the person's can say anything of a file. Claude Code gives no rules where they are kept on another
 * machine or are too many, and then one may.
 */
export async function mayHoldRules($: EngineInterface): Promise<boolean> {
  const { value: known } = await $.state.get({ plugin: 'engine', key: 'rules' })
  return known?.rules.some(({ behavior, rule }) => behavior !== 'allow' && isForFiles.test(rule)) ?? true
}

/**
 * What a rule of the person's says of reading or changing the file at this path of the session's checkout. It rejects where
 * the question fails, and each caller decides what then happens: an agent's call goes on, and a commit leaves the file out.
 */
export async function ruleFor(
  $: EngineInterface,
  _scope: Scope,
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
