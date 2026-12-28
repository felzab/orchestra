// What is due at the end of a turn of the main conversation, and the one line that names it.
import { dueTexts } from '../text/due.ts'
import { asOneLine } from './one-line.ts'
import { type Helper, isOfKind, type LedgerEntry, type LogLine, type Session } from './records.ts'

/** What was read of the work. */
export interface DueFacts {
  readonly session: Session
  readonly isWeekHeld: boolean
  readonly isAway: boolean
  readonly helpers: readonly Helper[]
  /** The names of the agents that run. */
  readonly running: readonly string[]
  /** The open entries of the ledger. */
  readonly entries: readonly LedgerEntry[]
  /** `null` where a part of it could not be read. */
  readonly log: readonly LogLine[] | null
}

/** One thing that is due. `key` holds its state, so that a thing whose state has changed is another one. */
interface Due {
  readonly key: string
  readonly sentence: string
}

/** What `toldDue` holds of this line begins so, since the text on the week's stop notes there too. */
const mark = 'due '

/**
 * The line, or `null` where nothing is due that `told` does not hold, and what `told` is from then on. A thing that is not
 * due now, or is silent, leaves `told`, so that it is named once it is due again.
 */
export function nameDue(facts: DueFacts, told: readonly string[]): { readonly line: string | null; readonly told: readonly string[] } {
  const due = [...findCome(facts), ...findQuestions(facts), ...(facts.isWeekHeld ? [] : findAlone(facts))]
  const fresh = due.filter(({ key }) => !told.includes(`${mark}${key}`))
  return {
    line: fresh.length === 0 ? null : [dueTexts.opening, ...fresh.map(({ sentence }) => sentence)].join(' '),
    told: [...told.filter((key) => !key.startsWith(mark)), ...due.map(({ key }) => `${mark}${key}`)],
  }
}

/** The questions of agents that wait for an answer, and how many to the person were not put to them yet. */
function findQuestions({ session, isAway, entries, helpers, running }: DueFacts): readonly Due[] {
  const questions = entries.filter(({ kind }) => kind === 'question')
  const hasEnded = (name: string): boolean => helpers.some((one) => one.name === name) && !running.includes(name)
  const ofAgents = questions
    .filter(({ holder }) => holder === 'coordinator')
    .map(({ id, agent = '' }) => ({ key: `question ${id}`, sentence: dueTexts.question(id, agent, hasEnded(agent)) }))
  const canAsk = !isAway && session.stoppedAt === null
  const unasked = questions.filter(({ holder, askedAt }) => canAsk && holder === 'person' && askedAt === undefined).map(({ id }) => id)
  // One thing, since the sentence counts them: one that did not fit into a dialog is named again with those that are left.
  return [...ofAgents, ...(unasked.length === 0 ? [] : [{ key: `unasked ${unasked.join(' ')}`, sentence: dueTexts.unasked(unasked.length) }])]
}

/**
 * The work that is left lying while the person is away: nobody runs whose end would wake the conversation. It is due anew
 * with each word by which they leave.
 */
function findAlone({ session, isAway, running, log }: Omit<DueFacts, 'isWeekHeld'>): readonly Due[] {
  if (!liesStill({ session, isAway, running }) || log === null) return []
  return [{ key: `alone ${String(log.filter((line) => isOfKind(line, 'away') && line.isOn).length)}`, sentence: dueTexts.alone }]
}

/** Whether nobody is at the work while the person is away. */
export const liesStill = ({ session, isAway, running }: Pick<DueFacts, 'session' | 'isAway' | 'running'>): boolean =>
  session.end === null && session.stoppedAt === null && isAway && running.length === 0

/**
 * The starts that wait for the week or, silent while it holds, for a free place or since the person's stop was lifted. While
 * the week holds the line at a turn's end names none of them.
 */
export const heldStarts = ({ session, entries }: Pick<DueFacts, 'session' | 'entries'>): readonly LedgerEntry[] =>
  entries.filter(({ trigger }) => trigger === 'reset' || trigger === 'slot' || (session.stoppedAt === null && trigger === 'go-on'))

/** The entries whose trigger has come, each with the reason. While the person's stop stands every one is silent. */
function findCome(facts: DueFacts): readonly Due[] {
  if (facts.session.stoppedAt !== null) return []
  return facts.entries.flatMap((entry) => {
    const { id, text, trigger = '' } = entry
    const why = whyCome(entry, facts)
    return why === null ? [] : [{ key: `entry ${id} ${trigger}`, sentence: dueTexts.entry(id, why, asOneLine(text)) }]
  })
}

function whyCome({ kind, trigger = '' }: LedgerEntry, { isWeekHeld, helpers, running }: DueFacts): string | null {
  if (trigger === 'reset') return isWeekHeld ? null : dueTexts.weekFree
  // The lift of the stop names it too, and the turn may have ended before it went out.
  if (trigger === 'go-on') return isWeekHeld ? null : dueTexts.wentOn
  // Where an agent runs, the text at its end names what waits for a free place.
  if (trigger === 'slot') return isWeekHeld || running.length > 0 ? null : dueTexts.slotFree
  const [, name] = /^reported:(.+)$/.exec(trigger) ?? []
  const agent = kind === 'action' ? helpers.find((one) => one.name === name) : undefined
  if (agent === undefined || agent.state === 'dispatched' || agent.state === 'running') return null
  return agent.state === 'reported' ? dueTexts.reported(agent.name) : dueTexts.unreported(agent.name)
}
