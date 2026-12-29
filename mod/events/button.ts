// The button above the message box, by which the person leaves and comes back. It calls what `/orchestra:away` and
// `/orchestra:back` call, and acts at once also while Claude works, where a typed command waits for the turn's end.
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'
import { orFault } from '../io/fault.ts'
import { findLastWork } from '../io/store.ts'
import { comeBack, leave, type Press } from '../ops/away.ts'
import { awayTexts } from '../text/away.ts'

/** The button, or `null` where this conversation holds no work and nobody is away. A press calls `leave` or `comeBack`. */
export async function drawButton($: EngineInterface, e: RenderInput<'AbovePrompt'>): Promise<RenderElement | null> {
  const work = e.props.hasSurvey ? null : await findLastWork($)
  // An absence outlasts the end of the work, so the way back stands until it is taken.
  if (work === null || (work.awaySince === null && work.endedAt !== null)) return null
  const key = work.awaySince === null ? 'leave' : 'back'
  const press: Press = { label: awayTexts.button[key], isWorking: e.props.isWorking }
  const elements = $.ui.resolve(e)
  // A key of its own for each, so that the second press of a double click does not take back the first.
  return elements.Box({ children: [elements.Button({ key, label: press.label, onPress: () => take($, key, press) })] })
}

/** Shows the answer line by line, since a press has no reply of its own. */
async function take($: EngineInterface, key: 'leave' | 'back', press: Press): Promise<void> {
  const answer = await orFault($, { event: 'ui.press' }, () => (key === 'leave' ? leave($, press) : comeBack($, press)))
  for (const line of answer?.text.split('\n\n') ?? []) $.ui.log(line)
}
