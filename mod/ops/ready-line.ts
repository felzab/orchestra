// The ready line: one short text that is the coordinator's whole reply, where a turn brought nothing the person has to hear.
//
// Here stands when it may be given: once every report of the turn is judged, nothing that one met beside its task is left
// unweighed, important or the person's, and neither the told end nor a part has moved. `judge` gives it behind the last report,
// and `settle` behind the last thing that was to be weighed. Each says only whether what it did itself is news.
import type { EngineInterface } from 'claude-code'
import { nobody } from '../core/covered.ts'
import { isWriter } from '../core/jobs.ts'
import { endIn, partsIn } from '../core/likely.ts'
import type { LedgerEntry } from '../core/records.ts'
import type { Call } from '../core/types.ts'
import { findRunning } from '../io/agents.ts'
import type { Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { readOwn } from '../io/likely.ts'
import { estimateTexts } from '../text/estimate.ts'
import { judgeTexts as texts } from '../text/judge.ts'
import { statusTexts } from '../text/status.ts'
import { findUnread } from './end-waiting.ts'
import { findForPerson } from './status.ts'

type At = Pick<Live, 'work' | 'folder' | 'session'>

/** What a judged report leaves for the reply. */
interface Judged {
  /** Its agent, or `null` where it brought something the person may have to hear beside `unweighed`. */
  readonly agent: string | null
  /** The ids of what it met beside its task and nobody has weighed. That has no class yet, and may matter. */
  readonly unweighed: readonly string[]
}

const toWeigh = { plugin: 'orchestra', key: 'toWeigh' } as const

/**
 * What the coordinator does before it writes to the person, or else its whole reply, where the report just judged brought
 * nothing they have to hear. The answer to a script goes to nobody who writes to them.
 */
export async function sayNext($: EngineInterface, call: Call, at: At, { agent, unweighed }: Judged): Promise<readonly string[]> {
  if (call.caller !== 'coordinator') return []
  const { value: before = null } = await $.state.get(toWeigh)
  const ids = await findNews($, call, [...new Set([...(before?.ids ?? []), ...unweighed])])
  await $.state.set(toWeigh, { agent, ids })
  const { items, unreadable } = await findUnread($, at)
  if (items.length > 0) return [texts.judgeToo(items)]
  return agent === null || ids.length + unreadable.length > 0 ? [] : replyBehind($, call, at, agent)
}

/** The whole reply for `settle`, once the call has weighed the last of what waited for that, and none of it is news to the person. */
export async function sayOnceWeighed($: EngineInterface, call: Call, at: At): Promise<readonly string[]> {
  const { value: waits = null } = await $.state.get(toWeigh)
  if (waits === null || waits.ids.length === 0 || (await findNews($, call, waits.ids)).length > 0) return []
  await $.state.set(toWeigh, null)
  const { items, unreadable } = await findUnread($, at)
  return waits.agent === null || items.length + unreadable.length > 0 ? [] : replyBehind($, call, at, waits.agent)
}

/** Those of these entries that nobody has weighed yet, that are important, or that the person holds. */
async function findNews($: EngineInterface, call: Call, ids: readonly string[]): Promise<readonly string[]> {
  if (ids.length === 0) return []
  const isNews = ({ class: weight, holder }: LedgerEntry): boolean =>
    holder !== nobody && (weight === undefined || weight === 'important' || holder === 'person')
  const { items } = await readOpen($, call)
  return items.filter((one) => ids.includes(one.id) && isNews(one)).map(({ id }) => id)
}

/** The reply behind the report of this agent, or nothing where the told end moved or a part is done with it, which is news. */
async function replyBehind($: EngineInterface, call: Call, at: At, agent: string): Promise<readonly string[]> {
  const own = await readOwn($, call)
  if (own === null) return []
  const { records, outlook } = own
  const { parts, said, move, likely, end, isHeld, now, pause } = outlook
  const wasTold = said?.isLeast === false && !isHeld
  // Whoever ended since the last judgement before this report belongs to this turn too, and what their text said of the end is new.
  const reported = records.lines.findLastIndex((line) => (line.kind === 'reported' || line.kind === 'ended') && line.agent === agent)
  const judged = records.lines.slice(0, reported).findLastIndex(({ kind }) => kind === 'judged')
  const since = records.lines.slice(judged < 0 ? reported : judged)
  const isEndNews = (wasTold && (move !== 'same' || pause.move !== null)) || since.some(({ kind }) => kind === 'toldEnd' || kind === 'weekFull')
  // A part of which nothing lands is done with the last report on it, so it was open while this agent was at work.
  const helpers = records.helpers.map((one) => (one.name === agent ? { ...one, state: 'running' as const } : one))
  const before = partsIn({ kind: records.work.kind, plan: records.plan, session: at.session, helpers }, [], records.rulings)
  if (parts.all === 0 || isEndNews || (before?.open ?? 0) > parts.open) return []
  const { page, isWhole, ...counts } = await findForPerson($, call, records.work, true)
  if (!isWhole) return []
  const running = (await findRunning($, records.work.name, at.folder)).agents
  // No step of theirs holds up what goes on, so beside an agent at work it does not read as waiting for them.
  const later = running.length > 0 ? counts.steps : 0
  const waiting = { ...counts, steps: counts.steps - later }
  const isAny = Object.values(waiting).some((count) => count > 0)
  const waits = isAny ? statusTexts.waitsForYou({ ...waiting, isWhole, isBesidePage: page !== null, work: null }) : null
  const noted = later === 0 ? null : statusTexts.noted(later, !isAny && page === null)
  const others = [waits, noted].filter((one) => one !== null).join(' ')
  const told = wasTold && likely !== null && end !== null ? estimateTexts.lastTold(endIn(likely), end, now, pause) : null
  // With no part open an end still to come would contradict that all are done, and what is left is the last check.
  const isLast = parts.open === 0 && (running.length > 0 || told !== null)
  const isReading = running.every(({ name }) => !isWriter(records.helpers.find((one) => one.name === name)?.job ?? 'build'))
  const begun = records.work.sessions.map(({ name }) => name)
  const hasLater = records.plan?.sessions.some(({ name, state }) => state === 'planned' && !begun.includes(name)) === true
  const left = running.length === 0 ? 'check to come' : isReading ? 'check' : 'repairs'
  const stand = isLast ? texts.allBuilt(left, hasLater) : statusTexts.partsIn(parts.all - parts.open, parts.all)
  return [texts.wholeReply(stand, [page ?? '', others].filter((one) => one !== ''), told, isLast)]
}
