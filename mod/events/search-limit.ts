// The limit on searches: one that Claude Code moved to the background at its time limit is stopped, and Claude told once.
//
// Claude Code lets such a command run on there, for hours where it is stuck (docs/platform.md, "What the Bash tool does with the
// slow search by itself"). One that does other work is left alone, since it would be cut in the middle of that, and so is
// whatever was started in the background on purpose.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import { onlyReads, readShell } from '../core/shell.ts'
import { stopOne } from '../io/agents.ts'
import { findOwnWork } from '../io/store.ts'
import { searchTexts } from '../text/guards.ts'

/** The fields of a result that say a command runs on in the background, which Claude Code tells the model by them. */
const ofBackground = ['timedOutAfterMs', 'backgroundTaskId', 'backgroundOutputPath', 'backgroundEndsWithFinalResponse']

/** The result of a shell command, which `goOn` runs once. */
export async function limitSearch<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  goOn: (e: E) => Promise<ToolCallResult>,
): Promise<ToolCallResult> {
  const result = await goOn(e)
  if (result.deny !== undefined || result.isError === true) return result
  const fields = (result.result ?? {}) as Partial<Record<string, unknown>>
  // Every result bears these names, and most without a value. One started there on purpose has no time.
  const { timedOutAfterMs, backgroundTaskId, stderr = '' } = fields
  if (typeof timedOutAfterMs !== 'number' || typeof backgroundTaskId !== 'string' || !onlySearches(e)) return result
  if ((await findOwnWork($)) === null) return result
  // Where it could not be stopped it may run on, as Claude Code's own words say.
  if ((await stopOne($, backgroundTaskId)) !== null) return result
  const kept = Object.entries(fields).filter(([name]) => !ofBackground.includes(name))
  const lines = [String(stderr).trimEnd(), searchTexts.stopped(timedOutAfterMs / 1000)].filter((line) => line !== '')
  // Without its `ref`, by which Claude Code would show the model its own words for the call: that the command runs on.
  return {
    result: { ...Object.fromEntries(kept), stderr: lines.join('\n') },
    ...(result.context && { context: result.context }),
  }
}

/** Whether nothing in the command does any work. One that cannot be read to its end may do some. */
function onlySearches(e: ToolCallInput): boolean {
  const { command } = e as { readonly command?: unknown }
  if (e.tool !== 'Bash' || typeof command !== 'string') return false
  const { commands, isWhole } = readShell(command, false, '/')
  return isWhole && commands.every(onlyReads)
}
