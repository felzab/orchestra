// The stop at the person's share of the week, as a turn's end meets it.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import type { Live } from '../io/holder.ts'

/**
 * Run after every turn of the main conversation. It gives the text on the stop, or `null`, and always `null` where the
 * turn did not end with an answer, since nothing is said then. What it notes in `toldDue` counts as told only once the
 * text went in: `noteTurnEnd` takes the note back otherwise. Not built yet: it gives `null`.
 */
export function weekLine(
  _$: EngineInterface,
  _scope: Scope,
  _live: Live,
  _isAnswered: boolean,
): Promise<string | null> {
  return Promise.resolve(null)
}
