// The person's own deny and ask rules, kept in force on a file's copy in an agent's tree.
import type { EngineInterface } from 'claude-code'
import { liesIn } from '../core/places.ts'
import type { FileCall } from '../core/tool-calls.ts'
import type { Scope } from '../core/types.ts'
import { ruleFor } from '../io/deny-rules.ts'
import { spellPath } from '../io/workspace.ts'
import { fileRuleTexts } from '../text/file-rules.ts'
import { wholePath } from './edit-fence.ts'

/**
 * What a rule of the person's says of an agent's call on a copied file, with the sentence for it, or `null` for none. A
 * rule that names the person's folder does not match the copy (docs/platform.md, D9), so it is asked about the original.
 */
export async function judgeFile(
  $: EngineInterface,
  scope: Scope,
  call: FileCall,
): Promise<{ readonly decision: 'deny' | 'ask'; readonly reason: string } | null> {
  const path = await spellPath($, await wholePath($, call.path))
  const original = await originalOf($, scope, path)
  if (original === null) return null
  const decision = await askOf($, scope, call, original)
  if (decision === null) return null
  const text = decision === 'deny' ? fileRuleTexts.denied : fileRuleTexts.asks
  return { decision, reason: text(path, original) }
}

/**
 * What the rules say of this call on the original. A `Read` deny rule bars `Edit` and `Write` too, and `NotebookEdit` not:
 * those two tools say so themselves, and the check of a `Write` does not (https://code.claude.com/docs/en/permissions, "Read and Edit").
 */
async function askOf(
  $: EngineInterface,
  scope: Scope,
  call: FileCall,
  original: string,
): Promise<'deny' | 'ask' | null> {
  if (!call.isWrite) return ruleFor($, scope, 'read', original)
  const isBarred = call.tool !== 'NotebookEdit' && (await ruleFor($, scope, 'read', original)) === 'deny'
  return isBarred ? 'deny' : ruleFor($, scope, 'change', original)
}

/**
 * The path in the session's checkout that a path in an agent's tree is a copy of, or `null` for one in no tree, which
 * Claude Code judges as it stands. It is told by the place and not by the agent, so that another agent's tree is no way
 * around a rule. Every tree lies under the main checkout, also for a session in a linked worktree (docs/platform.md, D24).
 */
async function originalOf($: EngineInterface, scope: Scope, path: string): Promise<string | null> {
  const { workspace } = scope.place
  // Asked of Claude Code alone: `historyOf` starts git several times, and this runs twice at each call on a file.
  const main = (await $.vcs.detect({ path: workspace }))?.mainRoot ?? workspace
  const trees = `${await spellPath($, main)}/.claude/worktrees`
  const below = liesIn(path, trees) ? /^\/agent-[^/]+(\/.+)$/.exec(path.slice(trees.length))?.[1] : undefined
  return below === undefined ? null : `${workspace}${below}`
}
