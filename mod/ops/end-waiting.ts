// What is still open at an end: the reports nobody judged, and what a work leaves for its project.
import type { EngineInterface } from 'claude-code'
import { isLetStand } from '../core/covered.ts'
import { findUnjudged } from '../core/due.ts'
import { agentsFolder, logFolder, reportsFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import { asHelper, asLogLine, type LedgerEntry } from '../core/records.ts'
import type { EndFacts, Gathered } from '../core/types.ts'
import { findRunning } from '../io/agents.ts'
import type { Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { reach, readEntries, readLines } from '../io/store.ts'
import { leaveOpen, leftName } from '../io/waiting.ts'
import { endUnwritten, nameFile, ran } from '../io/work.ts'
import { endWaitingTexts } from '../text/end-waiting.ts'
import { isSavingsProposal } from './agents-section.ts'

/**
 * Whether an entry is still owed once its work has ended. A claim, a call held back, an action and an agent's question
 * all wait for agents of that work; what an agent did not land is named by `unlandedWork` itself. A saving was proposed for
 * a plan that is over.
 */
export const outlives = (entry: LedgerEntry): boolean =>
  !isSavingsProposal(entry) && (['finding', 'step', 'upstream'].includes(entry.kind) || isForPerson(entry))

/**
 * The entries of one work that wait, those the person let stand, and those about orchestra itself. One of these
 * says so in its text, as `guide/ending.md` has it, and may name others by their ids in brackets. One of those that is the
 * person's or important waits all the same, since a text can name an entry for another reason too.
 */
export function sortEntries<T extends LedgerEntry>(items: readonly T[]) {
  const reports = items.filter(({ kind, text }) => kind === 'finding' && /\bto report\b.*\borchestra's own\b/is.test(text))
  const isMinor = ({ kind, holder, class: weight }: LedgerEntry): boolean =>
    kind === 'finding' && holder === 'coordinator' && weight !== 'important'
  const isOwnFault = (entry: LedgerEntry): boolean =>
    reports.some((one) => one === entry || (isMinor(entry) && one.text.includes(`(${entry.id})`)))
  const others = items.filter((entry) => !isOwnFault(entry))
  return {
    waiting: others.filter((entry) => !isLetStand(entry)),
    letStand: others.filter(isLetStand),
    ownFaults: items.filter(isOwnFault),
  }
}

/** What the list took over: the sentence on it, and whether nothing is missing there. */
interface LeftForProject {
  readonly text: string | null
  readonly isWhole: boolean
}

/** With a session planned next the work goes on, and so does its ledger. */
export async function leaveForProject($: EngineInterface, { call, work, next }: EndFacts): Promise<LeftForProject> {
  if (next !== null) return { text: null, isWhole: true }
  const { items, unreadable } = await readOpen($, call, work.name)
  const outliving = items.filter(outlives)
  const left = await leaveOpen($, call, work.name, outliving)
  const waiting = sortEntries(outliving).waiting.map(({ id }) => leftName(work.name, id))
  const told = left.map(({ name, written }) => ({ name, why: endUnwritten(written)?.text ?? null }))
  // What the person let stand and what is wrong with orchestra stand in the list too, and are nothing to be done here.
  const standing = told.filter(({ name, why }) => why === null && waiting.includes(name))
  const missing = told.filter(({ why }) => why !== null)
  const { text } = ran([
    ...unreadable.map(nameFile),
    standing.length === 0 ? null : endWaitingTexts.left(standing.length),
    missing.length === 0 ? null : endWaitingTexts.notLeft(missing.map(({ name }) => name)),
    ...missing.map(({ why }) => why),
  ])
  return { text: text || null, isWhole: unreadable.length === 0 && missing.length === 0 }
}

/**
 * The reports of agents of this session that nobody judged, and none where a part of the log cannot be read, since what was
 * judged is then unknown. `unreadable` is the folder of the reports where it cannot be listed.
 */
export async function findUnread(
  $: EngineInterface,
  { folder, work, session }: Pick<Live, 'folder' | 'work' | 'session'>,
): Promise<Gathered<{ readonly name: string; readonly round: number }>> {
  const reports = reportsFolder(folder)
  const [helpers, { agents }, filed, log] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    findRunning($, work, folder),
    reach($, reports, $.fs.list(reports)),
    readLines($, logFolder(folder), asLogLine),
  ])
  const items = findUnjudged({
    session,
    helpers: helpers.items.map(({ value }) => value),
    running: agents.map(({ name }) => name),
    filed: filed.kind === 'found' ? filed.value.map(({ name }) => name) : [],
    log: log.unreadable.length === 0 ? log.items : null,
  })
  return { items, unreadable: filed.kind === 'unreadable' ? [filed.file] : [] }
}
