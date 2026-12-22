// The person's rules on their files, as Claude Code itself answers them.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'

/**
 * A rule whose tool is one for files, or whose tool's name holds a wildcard that may cover one, as `*` does and `mcp__*`
 * does not (https://code.claude.com/docs/en/permissions, "Tool name wildcards"). One question too many costs little.
 */
const isForFiles = /^(?:(?:Read|Edit|Write|NotebookEdit|Grep|Glob)(?:\(|$)|(?!mcp__)[^(]*\*)/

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
  // Claude Code gives no rules where they are kept on another machine or are too many, and then the question is asked.
  const { value: known } = await $.state.get({ plugin: 'engine', key: 'rules' })
  const mayHold = known?.rules.some(({ behavior, rule }) => behavior !== 'allow' && isForFiles.test(rule)) ?? true
  if (!mayHold) return null
  const read = { tool: 'Read', input: { file_path: original } }
  // A `Read` deny rule keeps a file from `Edit` and `Write` too, which those tools say themselves and the check of a `Write`
  // does not (https://code.claude.com/docs/en/permissions, "Read and Edit").
  if (use === 'change' && (await $.tool.check(read)).decision === 'deny') return 'deny'
  const { decision, rule } = await $.tool.check(
    use === 'read' ? read : { tool: 'Write', input: { file_path: original, content: '' } },
  )
  if (decision === 'deny') return 'deny'
  // An ask that names no rule is the mode's or Claude Code's own, and it asks that of the agent's call itself.
  return decision === 'ask' && rule !== undefined ? 'ask' : null
}
