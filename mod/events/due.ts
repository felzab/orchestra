// What is due once a turn of the main conversation has ended.
import type { EngineInterface } from 'claude-code'
import { nameDue } from '../core/due.ts'
import type { Scope } from '../core/types.ts'
import type { Live } from '../io/at-hand.ts'
import { readDue } from '../io/due.ts'
import { noteTold, readTold } from '../io/told.ts'
import { isWeekHeld } from '../io/week-held.ts'

/**
 * Names what is due in one text, each thing once until its own state changes, or gives `null`. What it notes in `toldDue`
 * counts as told only once the text went in: `noteTurnEnd` takes the note back otherwise. A file that cannot be read is named
 * by the health block and not here, since the line would then begin a turn after each turn.
 */
export async function dueLine($: EngineInterface, scope: Scope, live: Live): Promise<string | null> {
  const [facts, isHeld] = await Promise.all([readDue($, scope, live), isWeekHeld($, scope)])
  const told = await readTold($)
  const named = nameDue({ ...facts, isWeekHeld: isHeld }, told)
  await noteTold($, named.told)
  return named.line
}
