// The one rule for every `allow` orchestra gives at `tool.check`.
import type { ToolCheckResult } from 'claude-code'

/**
 * Only over an `ask` that names no `rule`, `hook`, `setting` or `plugin`, since each of them is somebody's own question:
 * a rule of the settings, a `PreToolUse` hook, the switch `permissions.blockReadsOutsideWorkingDirectories`, or another
 * mod. Every other verdict stays as it came. Under `dontAsk` Claude Code's own question reads `ask` here too (D85), so the
 * rule is the same there. `isAllowed` is asked only over such an ask.
 */
export async function allowOpen(beneath: ToolCheckResult, isAllowed: () => Promise<boolean>): Promise<ToolCheckResult> {
  const { decision, rule, hook, setting, plugin } = beneath
  const isOpen = decision === 'ask' && [rule, hook, setting, plugin].every((name) => name === undefined)
  return isOpen && (await isAllowed()) ? { decision: 'allow' } : beneath
}
