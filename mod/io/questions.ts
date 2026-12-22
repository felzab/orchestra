// The open questions to the person: entries of the ledger of the kind `question` with the holder `person`. An agent's
// question to the coordinator has the same kind and another holder, and is none of them.
import type { EngineInterface } from 'claude-code'
import type { LedgerEntry } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, Scope, Written } from '../core/types.ts'
import { changeEntry, enter, openEntry, type Opened, readOpen } from './ledger.ts'
import { maskValue } from './words.ts'

const kind = 'question'
const holder = 'person'

export interface PersonQuestion {
  readonly question: string
  readonly options: readonly string[]
  readonly recommended: string | null
  readonly note: string | null
}

/**
 * The open question to the person with whose text this one begins, the longest first and of two alike the older, or
 * `null`: behind the text a sketch may stand. An entry holds its text with the secrets taken out, so `text` is given as
 * `maskWords` leaves it.
 */
export function matchQuestion(entries: readonly LedgerEntry[], text: string): LedgerEntry | null {
  const matching = entries.filter((entry) => isForPerson(entry) && text.startsWith(entry.text))
  return matching.sort((one, other) => other.text.length - one.text.length)[0] ?? null
}

const isForPerson = (entry: LedgerEntry): boolean => entry.kind === kind && entry.holder === holder

/** The questions to the person that are open in the work this conversation holds, as `readOpen` gives them. */
export async function readForPerson($: EngineInterface, scope: Scope): Promise<Gathered<LedgerEntry>> {
  const { items, unreadable } = await readOpen($, scope)
  return { items: items.filter(isForPerson), unreadable }
}

/**
 * Leaves a question open for the person and gives the id of its entry: the one that stands open for it, as
 * `matchQuestion` finds it, or a new one. A note is written on either. `null` as `openEntry` gives it.
 */
export function holdForPerson($: EngineInterface, scope: Scope, asked: PersonQuestion): Promise<Opened | null> {
  return keepOpen($, scope, asked, {})
}

/** The same for a question that was put to the person and came back without an answer: its entry gets `askedAt`. */
export async function leaveUnanswered(
  $: EngineInterface,
  scope: Scope,
  asked: PersonQuestion,
): Promise<Opened | null> {
  return keepOpen($, scope, asked, { askedAt: timeAt(await $.clock.now()) })
}

async function keepOpen(
  $: EngineInterface,
  scope: Scope,
  asked: PersonQuestion,
  put: Pick<LedgerEntry, 'askedAt'>,
): Promise<Opened | null> {
  const { value } = await maskValue($, scope, { ...asked }, '')
  const { question, options, recommended, note } = value as unknown as PersonQuestion
  const fields = { ...put, ...(note === null ? {} : { note }) }
  const standing = matchQuestion((await readForPerson($, scope)).items, question)
  if (standing === null) {
    const advice = recommended === null ? {} : { recommended }
    return openEntry($, scope, { kind, text: question, holder, options, ...advice, ...fields })
  }
  const opened: Opened = { kind: 'opened', id: standing.id }
  if (Object.keys(fields).length === 0) return opened
  const changed = await changeEntry($, scope, standing.id, fields)
  return changed?.kind === 'written' ? opened : changed
}

/** Closes the entries of questions the person has answered, all or none, with the number of the ruling as evidence. */
export async function closeByRuling(
  $: EngineInterface,
  scope: Scope,
  ids: readonly string[],
  ruling: number,
): Promise<Written | null> {
  const close = ids.map((id) => ({ id, how: 'answered', evidence: `ruling ${String(ruling)}` }))
  const entered = await enter($, scope, { close })
  return entered?.kind === 'entered' ? { kind: 'written' } : entered
}
