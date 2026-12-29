// What Claude Code says of a file that orchestra opens by itself, and the person's own rules, kept in force on a file's copy in
// an agent's tree.
import type { EngineInterface } from 'claude-code'
import { treesFolder } from '../core/agent-tree.ts'
import { isFromPerson } from '../core/holder.ts'
import { liesIn } from '../core/places.ts'
import type { FileCall } from '../core/tool-calls.ts'
import type { Call, Scope } from '../core/types.ts'
import { mayHoldRules, ruleFor, verdictOn } from './deny-rules.ts'
import { mainCheckoutOf } from './own-places.ts'
import { spellOrNull, spellPath, wholePath } from './workspace.ts'
import { fileRuleTexts } from '../text/file-rules.ts'

/**
 * What Claude Code would say if Claude read this file, for an operation that opens one by itself: by the path that was asked
 * for and by the one it leads to, as Claude Code's own rules go
 * (https://code.claude.com/docs/en/permissions, "How rules match a symlinked path"), and where it is a copy in an agent's
 * tree, by the rules on the original. The question comes by `answerCheck` too, which lets Claude read what orchestra keeps
 * for this project. Nobody has to be asked about what they typed.
 */
export async function verdictOnRead($: EngineInterface, call: Call, asked: string): Promise<'allow' | 'ask' | 'deny'> {
  const real = await spellOrNull($, asked)
  const verdicts = await Promise.all(
    [...new Set([asked, real ?? asked])].flatMap((path) => [
      verdictOn($, { tool: 'Read', input: { file_path: path } }),
      judgeFile($, call, { tool: 'Read', path, isWrite: false, agentId: call.agentId }).then((copy) => copy?.decision),
    ]),
  )
  if (verdicts.includes('deny')) return 'deny'
  return verdicts.includes('ask') && !isFromPerson(call.origin) ? 'ask' : 'allow'
}

/**
 * What a rule of the person's says of an agent's call on a copied file, with the sentence for it, or `null` for none. A
 * rule that names the person's folder does not match the copy (docs/platform.md, D9), so it is asked about the original.
 * As with Claude Code's own, a rule holds where it names the asked path or the file that leads to
 * (https://code.claude.com/docs/en/permissions, "How rules match a symlinked path").
 */
export async function judgeFile(
  $: EngineInterface,
  scope: Scope,
  call: FileCall,
): Promise<{ readonly decision: 'deny' | 'ask'; readonly reason: string } | null> {
  // Asked before any path is looked up, since most people have no such rule and this runs twice at each call on a file.
  if (!(await mayHoldRules($))) return null
  const asked = await wholePath($, call.path)
  // The asked path with the links in the tree left in it, and those above the tree followed.
  const [, tree = '', below = ''] = /^(.*[\\/]agent-[^\\/]+)[\\/](.+)$/.exec(asked) ?? []
  const [real, top] = await Promise.all([spellOrNull($, asked), tree === '' ? null : spellPath($, tree)])
  const named = top === null ? [] : [`${top}/${below.replaceAll('\\', '/')}`]
  // A path that this user may not look at is Claude Code's to answer for, and is judged as it was asked alone.
  // Git is asked for the trees only where a path can lie in one, so that a folder it refuses shuts no other read.
  const paths = [...new Set([...(real === null ? [] : [real]), ...named])].filter((path) => path.includes('/agent-'))
  if (paths.length === 0) return null
  const originalOf = await findOriginals($, scope)
  let question: { readonly decision: 'ask'; readonly reason: string } | null = null
  for (const path of paths) {
    const original = originalOf(path)
    const decision = original === null ? null : await askOf($, call, original)
    if (original === null || decision === null) continue
    if (decision === 'deny') return { decision, reason: fileRuleTexts.denied(path, original) }
    question ??= { decision, reason: fileRuleTexts.asks(path, original) }
  }
  return question
}

/**
 * What the rules say of this call on the original. A `Read` deny rule bars `Edit` and `Write` too, and `NotebookEdit` not:
 * those two tools say so themselves, and the check of a `Write` does not (the same page, "Read and Edit").
 */
async function askOf($: EngineInterface, call: FileCall, original: string): Promise<'deny' | 'ask' | null> {
  if (!call.isWrite) return ruleFor($, 'read', original)
  const isBarred = call.tool !== 'NotebookEdit' && (await ruleFor($, 'read', original)) === 'deny'
  return isBarred ? 'deny' : ruleFor($, 'change', original)
}

/**
 * Gives the path in the session's checkout that a path in an agent's tree is a copy of, or `null` for one in no tree, which
 * Claude Code judges as it stands. It is told by the place and not by the agent, so that another agent's tree is no way
 * around a rule. Every tree lies under the main checkout, also for a session in a linked worktree (docs/platform.md, D24).
 */
async function findOriginals($: EngineInterface, scope: Scope): Promise<(path: string) => string | null> {
  const { workspace } = scope.place
  const trees = await spellPath($, `${await mainCheckoutOf($, workspace)}/${treesFolder}`)
  return (path) => {
    const below = liesIn(path, trees) ? /^\/agent-[^/]+(\/.+)$/.exec(path.slice(trees.length))?.[1] : undefined
    return below === undefined ? null : `${workspace}${below}`
  }
}
