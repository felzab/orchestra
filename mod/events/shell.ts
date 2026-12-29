// The guards on a shell command, before it runs.
import type { EngineInterface, ToolCheckInput, ToolCheckResult } from 'claude-code'
import { copyOf } from '../core/agent-tree.ts'
import { type Harm, harmsIn, isLoss } from '../core/guards.ts'
import { readShell } from '../core/shell.ts'
import { verdictOn } from '../io/deny-rules.ts'
import { ask } from '../io/git.ts'
import { findOwnWork } from '../io/store.ts'
import { guardTexts } from '../text/guards.ts'

/** The commands that were refused once, each with its conversation and its agent. A reload of the mod costs one refusal more. */
const refused = new Set<string>()

/**
 * The refusal of a command that throws work away, prints every variable or waits for a keyboard, or the question to the person
 * at the second try of one that throws work away, or `null`.
 */
export async function judgeCommand($: EngineInterface, e: ToolCheckInput): Promise<ToolCheckResult | null> {
  const { command } = e.input as { readonly command?: unknown }
  // Without an id nothing is about to run: a mod asks what the person's rules say of the call, and that is no try of it.
  if (e.tool_use_id === undefined || typeof command !== 'string' || (await findOwnWork($)) === null) return null
  const isPowerShell = e.tool === 'PowerShell'
  const isWindows = (await $.session.info()).platform === 'windows'
  const found = harmsIn(readShell(command, isPowerShell, await $.session.cwd()), isPowerShell, isWindows)
  const harms = new Set<Harm>()
  for (const { harm, folder } of found) {
    // What a push replaces and the one stash of all copies are everybody's.
    const isOfCopy = harm === 'reset' || harm === 'restore' || harm === 'clean'
    if (!isOfCopy || e.agentId === undefined || !(await isInCopyOf($, e.agentId, folder))) harms.add(harm)
  }
  if (harms.size === 0) return null

  const key = JSON.stringify([await $.session.id(), e.agentId ?? null, command])
  const isAgain = refused.has(key)
  refused.add(key)
  const losses = [...harms].filter(isLoss)
  const canAsk = e.approver !== undefined
  if (harms.has('environment') || (!isAgain && (canAsk || losses.length === 0))) {
    return { decision: 'deny', reason: guardTexts.refused([...harms]) }
  }
  if (losses.length === 0) return null
  // An `ask` of a mod's would come before a rule of the person's that denies the command.
  const isDenied = (await verdictOn($, { tool: e.tool, input: e.input })) === 'deny'
  return isDenied || !canAsk
    ? { decision: 'deny', reason: guardTexts.stays(losses) }
    : { decision: 'ask', reason: guardTexts.question(losses) }
}

/** Whether git acts on the agent's own copy from this folder, `null` being one that the command does not tell. */
async function isInCopyOf($: EngineInterface, agentId: string, folder: string | null): Promise<boolean> {
  const top = folder === null ? null : await ask($, folder, ['rev-parse', '--show-toplevel'])
  return top?.trim().endsWith(copyOf('', agentId)) === true
}
