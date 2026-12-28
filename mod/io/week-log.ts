// The week's share at a session's start and end, as the log holds it.
import type { EngineInterface } from 'claude-code'
import { logFolder } from '../core/paths.ts'
import { asLogLine } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { readAtHand } from './at-hand.ts'
import { lineInto } from './log.ts'
import { readLines } from './store.ts'
import { readUsage } from './usage.ts'

/**
 * Writes the line `usage` of a session's start or end. The end is written of the last session, whose record names its end by then. A session gets each line once,
 * and none where no reading of the week stands. A line that is not written costs a forecast alone, so nobody is told.
 */
export async function noteWeek($: EngineInterface, scope: Scope, when: 'start' | 'end'): Promise<void> {
  const found = await readAtHand($, scope)
  if (found.kind !== 'found') return
  const { held, folder, work } = found
  const session = when === 'start' ? found.session : work.sessions.at(-1)
  if (session === null || session === undefined) return
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  if (lines.some((line) => line.kind === 'usage' && line.when === when && line.session === session.name)) return
  const week = await readUsage($)
  if (week.kind !== 'read') return
  await lineInto($, scope, { folder, session: session.name, conversation: held.conversation }, 'usage', {
    when,
    percent: week.percent,
    resetsAt: week.resetsAt,
  })
}
