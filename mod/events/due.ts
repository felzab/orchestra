// What is due once a turn of the main conversation has ended.
import type { EngineInterface } from 'claude-code'
import { askedPoints, type DueFacts, findSteps, findWaiting, nameDue, type Waiting } from '../core/due.ts'
import { isWriter } from '../core/jobs.ts'
import { readFacts } from '../core/order.ts'
import { agentsFolder, ledgerFolder, logFolder, messagesFile, planFile, reportsFolder, rulingsFile, workFile } from '../core/paths.ts'
import { asHelper, asLedgerLine, asLogLine, asPlan, asRuling, asWork, isOfKind, openEntries } from '../core/records.ts'
import type { Scope, Unreadable } from '../core/types.ts'
import type { WasteSign } from '../core/waste.ts'
import { findRunning, readOrders } from '../io/agents.ts'
import { readAway } from '../io/away.ts'
import type { Live } from '../io/holder.ts'
import { enter } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { newestFixReading } from '../io/messages.ts'
import { reach, readEntries, readJson, readLines, readText } from '../io/store.ts'
import { unlandedAgents } from '../io/unlanded-agents.ts'
import { isWeekHeld } from '../io/week-held.ts'
import { findTogether } from '../ops/end-review.ts'
import { lookAhead } from '../ops/landing-reading.ts'
import { dueTexts, landingStep, togetherStep, unlandedStep } from '../text/due.ts'
import { askPart } from './turn.ts'

const toldDue = { plugin: 'orchestra', key: 'toldDue' } as const

/** What is due in one text, or `null`, and the signs of waste it names, which `noteSigns` writes once it went in. */
export interface DueLine {
  readonly line: string | null
  readonly signs: readonly WasteSign[]
}

/**
 * Names what is due, each thing once until its own state changes. What it notes in `toldDue` counts as
 * told only once the text went in: `noteTurnEnd` takes the note back otherwise. A file that cannot be read is named by the
 * health block and not here, since the line would then begin a turn after each turn. What such a file would have said is
 * not taken for nothing: where it could show that an item is not ready or a report is judged, neither is named. A single
 * broken line of the ledger or the log, which stays so, costs itself alone.
 */
export async function dueLine($: EngineInterface, scope: Scope, live: Live): Promise<DueLine> {
  const [facts, isHeld] = await Promise.all([readDue($, scope, live), isWeekHeld($, scope)])
  const { value: told = [] } = await $.state.get(toldDue)
  const [landings, together] = await Promise.all([readLandings($, scope, live, facts), readTogether($, scope, live, facts)])
  const named = nameDue({ ...facts, ...landings, together, isWeekHeld: isHeld }, told)
  // One that could not be closed stays open and in `toldDue`, so the next end tries again.
  const close = named.closes.map((id) => ({ id, how: 'named', evidence: dueTexts.named }))
  if (close.length > 0) await enter($, scope, { close }, live.work)
  const { savings, waste } = named
  if (savings !== null && !savings.isNoted) {
    await logLine($, scope, 'savings', { why: savings.why, agents: savings.agents }, live.work)
  }
  await noteSigns($, scope, live.work, waste.filter(({ sentence }) => sentence === null))
  await $.state.set(toldDue, [...named.told])
  return { line: named.line, signs: waste.filter(({ sentence }) => sentence !== null) }
}

/** What an agent goes out for as soon as the week lets one start, and with `isReset` all that goes on then. */
export async function readWaiting($: EngineInterface, scope: Scope, live: Live, isReset = false): Promise<Waiting> {
  const facts = await readDue($, scope, live)
  return findWaiting({ ...facts, together: await readTogether($, scope, live, facts) }, isReset)
}

/** Writes the signs into the log of this work, after which none of them is named again in the session. */
export async function noteSigns($: EngineInterface, scope: Scope, work: string, signs: readonly WasteSign[]): Promise<void> {
  for (const { sign, job, parts } of signs) await logLine($, scope, 'waste', { sign, job, parts }, work)
}

/**
 * What the line needs besides of the accepted work that waits for its landing, of what the coordinator made itself, and of
 * a message that waits for the person's word on another round of fixes.
 */
async function readLandings(
  $: EngineInterface,
  scope: Scope,
  { folder, session }: Live,
  facts: Omit<DueFacts, 'isWeekHeld'>,
): Promise<Pick<DueFacts, 'landings' | 'own' | 'rounds'>> {
  if (session.stoppedAt !== null) return {}
  const { accepted } = findSteps({ ...facts, isWeekHeld: false })
  const isOwnAsked =
    session.way !== 'quick' && facts.log?.some((line) => isOfKind(line, 'landed') && line.agent === null) === true
  const isAsked = accepted.length > 0 || isOwnAsked || facts.entries.some(({ trigger }) => trigger === 'rounds')
  if (!isAsked) return {}
  const ask = { event: 'turn.complete', signal: scope.signal }
  return (await askPart($, ask, landingStep, () => lookAhead($, scope, folder, accepted, isOwnAsked))) ?? { landings: null }
}

/** The small findings that are left once all else is done, by who mends them together. */
async function readTogether(
  $: EngineInterface,
  scope: Scope,
  { folder, session }: Live,
  facts: Omit<DueFacts, 'isWeekHeld'>,
): Promise<NonNullable<DueFacts['together']>> {
  const { accepted, reports, sentBack } = findSteps({ ...facts, isWeekHeld: false })
  // While somebody is at work or something of theirs lies there, more can come that is mended together with it.
  const isAllDone = facts.running.length + accepted.length + reports.length + sentBack.length === 0
  if (session.stoppedAt !== null || !isAllDone || !facts.entries.some(({ kind }) => kind === 'finding')) return []
  const ask = { event: 'turn.complete', signal: scope.signal }
  return (await askPart($, ask, togetherStep, () => findTogether($, scope, folder))) ?? []
}

/** Reads what decides what is due, but whether the week holds, which `mod/io/week-held.ts` says. */
export async function readDue(
  $: EngineInterface,
  scope: Scope,
  { work, folder, session }: Live,
): Promise<Omit<DueFacts, 'isWeekHeld'>> {
  const reports = reportsFolder(folder)
  const [record, plan, agents, running, filed, ledger, log, orders, away, rulings] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, work, folder),
    reach($, reports, $.fs.list(reports)),
    readLines($, ledgerFolder(folder), asLedgerLine),
    readLines($, logFolder(folder), asLogLine),
    readOrders($, folder),
    readAway($, scope),
    readLines($, rulingsFile(folder), asRuling),
  ])
  const planned = plan.kind === 'found' ? plan.value : null
  // Git is asked only where an item could need its answer.
  const isAsked = session.stoppedAt === null && (planned?.items ?? []).length > 0
  const ask = { event: 'turn.complete', signal: scope.signal }
  const unlanded = isAsked ? await askPart($, ask, unlandedStep, () => unlandedAgents($, scope, work)) : null
  const isCut = ({ line }: Unreadable): boolean => line === null
  const isWhole =
    [...agents.unreadable, ...running.unreadable, ...(unlanded?.unreadable ?? [])].length === 0 &&
    !ledger.unreadable.some(isCut)
  const helpers = agents.items.map(({ value }) => value)
  const asked = helpers.filter((one) => one.session === session.name && !isWriter(one.job ?? ''))
  const rereads = await Promise.all(
    asked.map(async ({ name }) => {
      const messages = await readText($, messagesFile(folder, name))
      const fix = messages.kind === 'found' ? newestFixReading(messages.value, null) : null
      return fix === null ? [] : [{ name, commit: fix.commit }]
    }),
  )
  return {
    work: record.kind === 'found' ? record.value : null,
    session,
    isAway: away !== null,
    plan: planned,
    helpers,
    isShut: agents.unreadable.length + orders.unreadable.length > 0,
    running: running.agents.map(({ name }) => name),
    filed: filed.kind === 'found' ? filed.value.map(({ name }) => name) : [],
    unlanded: isWhole ? (unlanded?.items ?? null) : null,
    entries: openEntries(ledger.items),
    log: log.unreadable.some(isCut) ? null : log.items,
    ...(rulings.unreadable.some(isCut) ? {} : { rulings: rulings.items }),
    orders: orders.items.flatMap(({ name, text }) => {
      const facts = readFacts(text, name)
      return facts === null ? [] : [{ ...facts, name }]
    }),
    takenBack: orders.items.filter(({ name, text }) => readFacts(text, name) === null).map(({ name }) => name),
    asked: askedPoints(ledger.items),
    rereads: rereads.flat(),
  }
}
