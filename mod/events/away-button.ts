// The button above the message box, by which the person leaves and comes back. It calls what `/orchestra:away` and
// `/orchestra:back` call, and acts at once also while Claude works, where a typed command waits for the turn's end.
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'
import type { Run } from '../core/types.ts'
import { readAtHand } from '../io/at-hand.ts'
import { orFault } from '../io/fault.ts'
import { makeScope } from '../io/scope.ts'
import { answerCall } from '../ops/do.ts'
import { exitCodes, makeRegistry } from '../ops/registry.ts'
import { awaySteps, awayTexts } from '../text/away.ts'
import { workToLose } from './holder.ts'
import { sendDue } from './turn-end.ts'

/**
 * The button as the work's record has it now, or `null` where this conversation holds no open work. An absence outlasts the
 * work's end, so the way back stands until it is taken.
 */
export async function drawButton(
  $: EngineInterface,
  e: RenderInput<'AbovePrompt'>,
  run: Run,
): Promise<RenderElement | null> {
  // The state is asked before any file, so that a plain chat costs none.
  if (e.props.hasSurvey || (await workToLose($)) === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  const found = await readAtHand($, scope)
  if (found.kind !== 'found') return null
  const { away, end } = found.work
  if (away === undefined && end !== null) return null
  const operation = away === undefined ? 'away' : 'back'
  const elements = $.ui.resolve(e)
  const onPress = () => press($, operation, e.props.isWorking)
  // A key of its own for each, so that the second press of a double click does not take back the first.
  return elements.Box({ children: [elements.Button({ key: operation, label: awayTexts.button[operation], onPress })] })
}

/**
 * Shows the answer line by line, since a press has no reply of its own. Where a turn runs, its end names what is due.
 */
async function press($: EngineInterface, operation: 'away' | 'back', isWorking: boolean): Promise<void> {
  const run: Run = { signal: new AbortController().signal, budget: { remainingMs: 40_000 }, know: () => undefined }
  const typed = { operation, input: {}, caller: 'person', agentId: null, origin: 'composer' } as const
  const { text, exitCode } = await answerCall($, makeRegistry($), typed, run)
  for (const line of text.split('\n\n')) $.ui.log(line)
  if (isWorking || exitCode !== exitCodes.ran) return
  await orFault($, { event: 'ui.press', signal: run.signal }, awaySteps.sendDue, () => sendDue($, run, awayTexts.button[operation]))
}
