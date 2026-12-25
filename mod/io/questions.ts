// The open questions to the person: entries of the ledger of the kind `question` with the holder `person`. An agent's
// question to the coordinator has the same kind and another holder, and is none of them.
import type { EngineInterface, ToolCallInput } from 'claude-code'
import { ledgerFolder, workFolder } from '../core/paths.ts'
import { addNote, holder, isForPerson, kind, matchQuestion } from '../core/questions.ts'
import { asLedgerLine, type LedgerEntry } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import type { Gathered, Scope, Written } from '../core/types.ts'
import { asWritten, changeEntry, enter, openEntry, type Opened, readOpen } from './ledger.ts'
import { look } from './holder.ts'
import { inTurn, readLines } from './store.ts'
import { maskValue } from './words.ts'

export interface PersonQuestion {
  readonly question: string
  readonly options: readonly string[]
  readonly recommended: string | null
  readonly note: string | null
  /** What each option means, in the words of whoever asks. The entry's note holds it above `note`. */
  readonly meanings?: string | null
}

/**
 * The questions of a call of the ask tool as it puts them, with no note yet, or `null` where the call has not the tool's
 * form, which Claude Code refuses itself: https://code.claude.com/docs/en/agent-sdk/typescript, "AskUserQuestion". An
 * option's description and preview are its meaning. They are kept, since a question may be put again after a compaction.
 */
export function readQuestions(e: ToolCallInput): readonly (PersonQuestion & { readonly note: null })[] | null {
  const { questions } = e as { readonly questions?: unknown }
  if (!Array.isArray(questions)) return null
  const read = (questions as readonly unknown[]).map((one) => {
    const { question, options } = Object(one) as { readonly question?: unknown; readonly options?: unknown }
    if (typeof question !== 'string' || !Array.isArray(options)) return null
    const given = options.map((option) => Object(option) as Readonly<Partial<Record<string, unknown>>>)
    const labels = given.map(({ label }) => String(label))
    const recommended = labels.find((label) => /\(recommended\)/i.test(label)) ?? null
    const said = given.flatMap(({ description, preview }, index) => {
      const texts = [description, preview].filter((text) => typeof text === 'string' && text !== '')
      return texts.length === 0 ? [] : [`${labels[index] ?? ''}: ${texts.join('\n')}`]
    })
    return { question, options: labels, recommended, note: null, meanings: said.length === 0 ? null : said.join('\n') }
  })
  return read.includes(null) ? null : read.filter((one) => one !== null)
}

/**
 * What a question was kept as: the id of its entry, whether a secret was taken out of its note, which the person is told
 * once with `notKept`, and `fault` as in `MaskedValue`. Or why nothing was written.
 */
type KeptOpen =
  | { readonly kind: 'opened'; readonly id: string; readonly isMasked: boolean; readonly fault: string | null }
  | Exclude<Opened, { readonly kind: 'opened' }>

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
  { question, options, recommended, note, meanings = null }: PersonQuestion,
  askedAt: string | null,
): Promise<Opened | null> {
  const { items, unreadable } = await readForPerson($, scope)
  const standing = matchQuestion(items, question)
  const advice = recommended === null ? {} : { recommended }
  // Each by itself, so that the meanings do not stand twice where a further note comes with them.
  const noted = [meanings, note].reduce((old, words) => (words === null ? old : addNote(old, words)), standing?.note)
  const notes = noted === undefined ? {} : { note: noted }
  if (standing === null) {
    // The question may stand in what could not be read.
    const [file] = unreadable
    if (file !== undefined) return { kind: 'unreadable', file }
    const fields = { ...advice, ...notes, ...(askedAt === null ? {} : { askedAt }) }
    return openEntry($, scope, { kind, text: question, holder, options, ...fields })
  }
  const now = { options, ...advice, ...notes, askedAt }
  const old: Partial<Record<string, unknown>> = { askedAt: null, ...standing }
  const changed = Object.entries(now).filter(([name, field]) => JSON.stringify(field) !== JSON.stringify(old[name]))
  if (changed.length > 0) {
    const written = await changeEntry($, scope, standing.id, Object.fromEntries(changed))
    if (written?.kind !== 'written') return written
  }
  return { kind: 'opened', id: standing.id }
}

/**
 * Notes that these entries were put to the person now, and that `unasked` no longer count as put. `show` alone calls it. It
 * asks for no entry whether it is open, since a change opens none that is closed.
 */
export async function markAsked(
  $: EngineInterface,
  scope: Scope,
  asked: readonly string[],
  unasked: readonly string[],
): Promise<Written | null> {
  const now = timeAt(await $.clock.now())
  const change = [
    ...asked.map((id) => ({ id, fields: { askedAt: now } })),
    ...unasked.map((id) => ({ id, fields: { askedAt: null } })),
  ]
  return asWritten(await enter($, scope, { change }))
}

/** An option without the mark that `readQuestions` finds the recommended one by. */
const unmarked = (option: string): string => option.replace(/\s*\(recommended\)\s*$/i, '')

/** Whether this answer is the option by which the finding that was asked stays as it is. */
export const isLeaving = ({ leaves }: LedgerEntry, answer: string): boolean =>
  leaves !== undefined && unmarked(answer) === unmarked(leaves)

/** An answer to the question of an entry. `isLeft` is as `isLeaving` says. */
export interface Answered {
  readonly id: string
  readonly ruling: number
  readonly isLeft?: boolean
}

/**
 * Closes the entries of questions the person has answered, each with the number of its ruling as evidence. One that is
 * left is a finding again, in the words it was opened with, and theirs by that ruling. It is one write: all or none.
 */
export async function closeByRuling(
  $: EngineInterface,
  scope: Scope,
  answered: readonly Answered[],
): Promise<Written | null> {
  const left = answered.filter(({ isLeft = false }) => isLeft)
  const close = answered
    .filter((one) => !left.includes(one))
    .map(({ id, ruling }) => ({ id, how: 'answered', evidence: `ruling ${String(ruling)}` }))
  const words = left.length === 0 ? new Map<string, string>() : await readWords($, scope)
  const change = left.map(({ id, ruling }) => {
    const text = words.get(id)
    return { id, fields: { kind: 'finding', ...(text === undefined ? {} : { text }), ruling } }
  })
  return asWritten(await enter($, scope, { change, close }))
}

/** The words each entry of the work this conversation holds was opened with, by its id. */
async function readWords($: EngineInterface, scope: Scope): Promise<ReadonlyMap<string, string>> {
  const standing = await look($, scope)
  if (standing.kind !== 'holds') return new Map()
  const { items } = await readLines($, ledgerFolder(workFolder(scope.place.roots, standing.held.work)), asLedgerLine)
  return new Map(items.flatMap((line) => (line.event === 'open' ? [[line.id, line.text]] : [])))
}
