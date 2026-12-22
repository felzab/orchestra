// The ask tool: a dialog that waits for the person.
import type { EngineInterface, ToolCallInput, ToolCallResult } from 'claude-code'
import type { GoingOn } from '../core/types.ts'
import { holdAsk } from './away.ts'
import { workToLose } from './holder.ts'
import { ownPlugin } from './messages.ts'
import { makeScope } from './session.ts'

/**
 * The answer to a call of the ask tool: a refusal while the person is away, and otherwise the dialog's own. A dialog that
 * orchestra opens from a handler comes through here too, as `origin` names it. One it opens from a timer reaches no hook
 * at all, so code that would do so asks by itself whether the person is away.
 *
 * What the person answers is still to be recorded here, behind `goOn`, and only where `origin.plugin` is `engine`: a
 * dialog the model asked for, and none of another plugin's.
 */
export async function answerAsk<E extends ToolCallInput>(
  $: EngineInterface,
  e: E,
  run: GoingOn<E, ToolCallResult>,
  origin: { readonly plugin: string },
): Promise<ToolCallResult> {
  // The state is asked before any file, so that a plain chat costs none.
  if ((await workToLose($)) !== null) {
    const scope = await makeScope($, run)
    run.know(scope)
    const deny = await holdAsk($, scope, e, ownPlugin.test(origin.plugin))
    if (deny !== null) return { deny }
  }
  return run.goOn(e)
}
