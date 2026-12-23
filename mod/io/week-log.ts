// The week's share at a session's start and end, as the log holds it.
import type { EngineInterface } from 'claude-code'
import { settingOf } from '../core/config.ts'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, logFolder, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asWork } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { readSettings } from './config.ts'
import { look } from './holder.ts'
import { lineInto } from './log.ts'
import { readEntries, readJson, readLines } from './store.ts'
import { readUsage } from './usage.ts'

/**
 * Writes the line `usage` of a session's start or end: the share, how many agents the session has sent out and the stop
 * in force. The end is written of the last session, whose record names its end by then. A session gets each line once,
 * and none where no reading of the week stands. A line that is not written costs a forecast alone, so nobody is told.
 */
export async function noteWeek($: EngineInterface, scope: Scope, when: 'start' | 'end'): Promise<void> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return
  const { work: name, conversation } = standing.held
  const folder = workFolder(scope.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind !== 'found') return
  const session = when === 'start' ? findOpenSession(work.value) : work.value.sessions.at(-1)
  if (session === null || session === undefined) return
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  if (lines.some((line) => line.kind === 'usage' && line.when === when && line.session === session.name)) return
  const week = await readUsage($)
  if (week.kind !== 'read') return

  const [agents, { layers }] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readSettings($, scope, name),
  ])
  await lineInto($, scope, { folder, session: session.name, conversation }, 'usage', {
    when,
    percent: week.percent,
    resetsAt: week.resetsAt,
    agents: agents.items.filter(({ value }) => value.session === session.name).length,
    // The session's own word on the stop counts to its end, though its record names one already.
    stop: settingOf('usageStopPercent', { ...layers, session: session.name }).value,
  })
}
