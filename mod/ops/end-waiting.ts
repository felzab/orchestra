// What a work leaves open for its project as it ends.
import type { EngineInterface } from 'claude-code'
import { sortEntries } from '../core/left-entries.ts'
import { isForPerson } from '../core/questions.ts'
import { asWaitingEntry, type LedgerEntry } from '../core/records.ts'
import type { Call, EndFacts } from '../core/types.ts'
import { readOpen } from '../io/ledger.ts'
import { readEntries, removeFile } from '../io/store.ts'
import { leaveOpen, leftName, waitingPlace } from '../io/waiting.ts'
import { endUnwritten, nameFile, ran } from '../io/work.ts'
import { endWaitingTexts } from '../text/end-waiting.ts'
import { entryTexts } from '../text/entries.ts'

/**
 * Whether an entry is still owed once its work has ended. A call held back, an action and an agent's question all wait for
 * agents of that work. A finding stands in the ledger of a work that began with an earlier version of orchestra.
 */
export const outlives = (entry: LedgerEntry): boolean => ['finding', 'step', 'upstream'].includes(entry.kind) || isForPerson(entry)

/** What the list took over: the sentence on it, and whether nothing is missing there. */
interface LeftForProject {
  readonly text: string | null
  readonly isWhole: boolean
}

/** One entry in the words the person reads. */
const lineOf = (work: string, { id, kind, text, holder }: LedgerEntry): string =>
  holder === 'person'
    ? entryTexts.listedYours(text, kind === 'question', leftName(work, id))
    : entryTexts.listed(text, holder === 'coordinator' ? null : holder, leftName(work, id))

/** Puts what is still open into the project's list. */
export async function leaveForProject($: EngineInterface, { call, work }: Pick<EndFacts, 'call' | 'work'>): Promise<LeftForProject> {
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
  const lines = outliving.filter(({ id }) => standing.some(({ name }) => name === leftName(work.name, id))).map((entry) => lineOf(work.name, entry))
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
