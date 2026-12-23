// The open questions to the person: entries of the ledger of the kind `question` with the holder `person`. An agent's
// question to the coordinator has the same kind and another holder, and is none of them.
import type { EngineInterface } from 'claude-code'
import type { LedgerEntry } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, Scope, Written } from '../core/types.ts'
import { changeEntry, enter, openEntry, type Opened, readOpen } from './ledger.ts'
import { inTurn } from './store.ts'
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
 * What a question was kept as: the id of its entry, whether a secret was taken out of its note, which the person is told
 * once with `notKept`, and `fault` as in `MaskedValue`. Or why nothing was written.
 */
type KeptOpen =
  | { readonly kind: 'opened'; readonly id: string; readonly isMasked: boolean; readonly fault: string | null }
  | Exclude<Opened, { readonly kind: 'opened' }>

/**
 * The open question to the person that this text asks, or `null`: the same text, or one of the two with a line break
 * behind it and then more, such as a sketch. Of several it is the one closest in length, and of two alike the older. An
 * entry holds its text with the secrets taken out, so `text` is given as `maskWords` leaves it.
 */
export function matchQuestion(entries: readonly LedgerEntry[], text: string): LedgerEntry | null {
  const isSame = (entry: LedgerEntry): boolean => goesOn(entry.text, text) || goesOn(text, entry.text)
  const farFrom = (entry: LedgerEntry): number => Math.abs(entry.text.length - text.length)
  const matching = entries.filter((entry) => isForPerson(entry) && isSame(entry))
  return matching.sort((one, other) => farFrom(one) - farFrom(other))[0] ?? null
}

/** Whether `longer` is this text, alone or with more on the lines below it. */
const goesOn = (text: string, longer: string): boolean =>
  text !== '' && longer.startsWith(text) && /^[^\S\n]*(?:\n|$)/.test(longer.slice(text.length))

const isForPerson = (entry: LedgerEntry): boolean => entry.kind === kind && entry.holder === holder

/** The questions to the person that are open in the work this conversation holds, as `readOpen` gives them. */
export async function readForPerson($: EngineInterface, scope: Scope): Promise<Gathered<LedgerEntry>> {
  const { items, unreadable } = await readOpen($, scope)
  return { items: items.filter(isForPerson), unreadable }
}

/**
 * Leaves a question open for the person: in the entry that stands open for it, as `matchQuestion` finds it, or in a new
 * one. A standing entry keeps its text, takes the options and the recommendation of now, and gets a further note on a line
 * below the older. A recommendation that fell away stays, since no change takes one off. A question held back was not put
 * to the person, so its entry has no `askedAt` afterwards. `null` where `openEntry` gives it.
 */
export function holdForPerson($: EngineInterface, scope: Scope, asked: PersonQuestion): Promise<KeptOpen | null> {
  return keepOpen($, scope, asked, null)
}

/** The same for a question that was put to the person and came back without an answer: its entry gets `askedAt`. */
export async function leaveUnanswered(
  $: EngineInterface,
  scope: Scope,
  asked: PersonQuestion,
): Promise<KeptOpen | null> {
  return keepOpen($, scope, asked, timeAt(await $.clock.now()))
}

async function keepOpen(
  $: EngineInterface,
  scope: Scope,
  asked: PersonQuestion,
  askedAt: string | null,
): Promise<KeptOpen | null> {
  const { value, fields, fault } = await maskValue($, scope, { ...asked }, '')
  const kept = value as unknown as PersonQuestion
  // Two calls at once would both find no entry, and each would open one.
  const written = await inTurn('the open questions to the person', () => writeOpen($, scope, kept, askedAt))
  return written?.kind === 'opened' ? { ...written, isMasked: fields.includes('note'), fault } : written
}

async function writeOpen(
  $: EngineInterface,
  scope: Scope,
  { question, options, recommended, note }: PersonQuestion,
  askedAt: string | null,
): Promise<Opened | null> {
  const { items, unreadable } = await readForPerson($, scope)
  const standing = matchQuestion(items, question)
  const advice = recommended === null ? {} : { recommended }
  if (standing === null) {
    // The question may stand in what could not be read.
    const [file] = unreadable
    if (file !== undefined) return { kind: 'unreadable', file }
    const fields = { ...advice, ...(note === null ? {} : { note }), ...(askedAt === null ? {} : { askedAt }) }
    return openEntry($, scope, { kind, text: question, holder, options, ...fields })
  }
  const now = { options, ...advice, ...(note === null ? {} : { note: addNote(standing.note, note) }), askedAt }
  const old: Partial<Record<string, unknown>> = { askedAt: null, ...standing }
  const changed = Object.entries(now).filter(([name, field]) => JSON.stringify(field) !== JSON.stringify(old[name]))
  if (changed.length > 0) {
    const written = await changeEntry($, scope, standing.id, Object.fromEntries(changed))
    if (written?.kind !== 'written') return written
  }
  return { kind: 'opened', id: standing.id }
}

/** The note with these words below what it holds, where they do not stand in it already. */
const addNote = (old: string | undefined, words: string): string =>
  old === undefined ? words : `\n${old}\n`.includes(`\n${words}\n`) ? old : `${old}\n${words}`

/**
 * Notes that these entries were put to the person now, and that `unasked` no longer count as put. `show` alone calls it. An
 * entry that is closed by now gets no line.
 */
export async function markAsked(
  $: EngineInterface,
  scope: Scope,
  asked: readonly string[],
  unasked: readonly string[],
): Promise<Written | null> {
  const { items } = await readForPerson($, scope)
  const now = timeAt(await $.clock.now())
  const change = items
    .filter(({ id, askedAt }) => asked.includes(id) || (unasked.includes(id) && askedAt !== undefined))
    .map(({ id }) => ({ id, fields: { askedAt: asked.includes(id) ? now : null } }))
  const entered = await enter($, scope, { change })
  return entered?.kind === 'entered' ? { kind: 'written' } : entered
}

/**
 * Closes the entries of questions the person has answered, each with the number of its ruling as evidence, in one write:
 * all of them or none.
 */
export async function closeByRuling(
  $: EngineInterface,
  scope: Scope,
  answered: readonly { readonly id: string; readonly ruling: number }[],
): Promise<Written | null> {
  const close = answered.map(({ id, ruling }) => ({ id, how: 'answered', evidence: `ruling ${String(ruling)}` }))
  const entered = await enter($, scope, { close })
  return entered?.kind === 'entered' ? { kind: 'written' } : entered
}
