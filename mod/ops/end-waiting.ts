// What is still open at an end: the reports nobody judged, and what a work leaves for its project.
import type { EngineInterface } from 'claude-code'
import { sortEntries } from '../core/covered.ts'
import { findUnjudged } from '../core/due.ts'
import { agentsFolder, logFolder, reportsFolder } from '../core/paths.ts'
import { isForPerson } from '../core/questions.ts'
import { asHelper, asLogLine, asWaitingEntry, type LedgerEntry } from '../core/records.ts'
import { isSavingsProposal } from '../core/savings.ts'
import { isSimple } from '../core/simple.ts'
import type { Call, EndFacts, Gathered } from '../core/types.ts'
import { findRunning } from '../io/agents.ts'
import type { Live } from '../io/holder.ts'
import { readOpen } from '../io/ledger.ts'
import { reach, readEntries, readLines, removeFile } from '../io/store.ts'
import { leaveOpen, leftName, waitingPlace } from '../io/waiting.ts'
import { endUnwritten, nameFile, ran } from '../io/work.ts'
import { endWaitingTexts } from '../text/end-waiting.ts'
import { handbackTexts } from '../text/handback.ts'

/**
 * Whether an entry is still owed once its work has ended. A claim, a call held back, an action and an agent's question
 * all wait for agents of that work; what an agent did not land is named by `unlandedWork` itself. A saving was proposed for
 * a plan that is over.
 */
export const outlives = (entry: LedgerEntry): boolean =>
  !isSavingsProposal(entry) && (['finding', 'step', 'upstream'].includes(entry.kind) || isForPerson(entry))

/** What the list took over: the sentence on it, and whether nothing is missing there. */
interface LeftForProject {
  readonly text: string | null
  readonly isWhole: boolean
}

/** One entry as the handback of a work with a plan words it. */
const lineOf = (work: string, { id, kind, text, holder }: LedgerEntry): string =>
  holder === 'person'
    ? handbackTexts.listedYours(text, kind === 'question', leftName(work, id))
    : handbackTexts.listed(text, holder === 'coordinator' ? null : holder, leftName(work, id))

/** With a session planned next the work goes on, and so does its ledger. */
export async function leaveForProject($: EngineInterface, { call, work, next, plan }: EndFacts): Promise<LeftForProject> {
  if (next !== null) return { text: null, isWhole: true }
  const { items, unreadable } = await readOpen($, call, work.name)
  const outliving = items.filter(outlives)
  const left = await leaveOpen($, call, work.name, outliving)
  // Where a part of the ledger cannot be read, what stands there may be open still.
  const unremoved = unreadable.length > 0 ? [] : await dropClosed($, call, work.name, outliving)
  const waiting = sortEntries(outliving).waiting.map(({ id }) => leftName(work.name, id))
  const told = left.map(({ name, written }) => ({ name, why: endUnwritten(written)?.text ?? null }))
  // What the person let stand and what is wrong with orchestra stand in the list too, and are nothing to be done here.
  const standing = told.filter(({ name, why }) => why === null && waiting.includes(name))
  const missing = told.filter(({ why }) => why !== null)
  // The handback of a work with a plan holds them itself.
  const lines = isSimple(work, plan) ? outliving.filter(({ id }) => standing.some(({ name }) => name === leftName(work.name, id))).map((entry) => lineOf(work.name, entry)) : []
  const { text } = ran([
    ...unreadable.map(nameFile),
    lines.length === 0 ? null : endWaitingTexts.left(lines),
    missing.length === 0 ? null : endWaitingTexts.notLeft(missing.map(({ name }) => name)),
    ...missing.map(({ why }) => why),
    ...unremoved,
  ])
  return { text: text || null, isWhole: unreadable.length === 0 && missing.length === 0 && unremoved.length === 0 }
}

/**
 * Takes off the list what an `end` that broke off had put there and that was closed since. It gives a sentence on each file
 * that stands there still.
 */
async function dropClosed($: EngineInterface, call: Call, work: string, open: readonly LedgerEntry[]): Promise<readonly string[]> {
  const place = await waitingPlace($, call.place)
  const { items: listed } = await readEntries($, place, asWaitingEntry)
  const said: string[] = []
  for (const { id: name, value } of listed) {
    if (value.work !== work || open.some(({ id }) => id === value.id)) continue
    const unwritten = endUnwritten(await removeFile($, call, `${place}/${name}.json`))
    if (unwritten !== null) said.push(unwritten.text)
  }
  return said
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
