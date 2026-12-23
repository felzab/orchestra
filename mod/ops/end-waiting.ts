// What a work that ends leaves open for its project.
import type { EngineInterface } from 'claude-code'
import type { LedgerEntry } from '../core/records.ts'
import type { EndFacts } from '../core/types.ts'
import { readOpen } from '../io/ledger.ts'
import { leaveOpen } from '../io/waiting.ts'
import { endUnwritten, nameFile, ran } from '../io/work.ts'
import { endWaitingTexts } from '../text/end-waiting.ts'

/**
 * Whether an entry is still owed once its work has ended. A claim, a call held back, an action and an agent's question
 * all wait for agents of that work; what an agent did not land is named by `unlandedWork` itself.
 */
const outlives = ({ kind, holder }: LedgerEntry): boolean =>
  ['finding', 'step', 'upstream'].includes(kind) || (kind === 'question' && holder === 'person')

/** What the list took over: the sentence on it, and whether nothing is missing there. */
interface LeftForProject {
  readonly text: string | null
  readonly isWhole: boolean
}

/** With a session planned next the work goes on, and so does its ledger. */
export async function leaveForProject($: EngineInterface, { call, work, next }: EndFacts): Promise<LeftForProject> {
  if (next !== null) return { text: null, isWhole: true }
  const { items, unreadable } = await readOpen($, call, work.name)
  const left = await leaveOpen($, call, work.name, items.filter(outlives))
  const told = left.map(({ name, written }) => ({ name, why: endUnwritten(written)?.text ?? null }))
  const standing = told.filter(({ why }) => why === null)
  const missing = told.filter(({ why }) => why !== null)
  const { text } = ran([
    ...unreadable.map(nameFile),
    standing.length === 0 ? null : endWaitingTexts.left(standing.map(({ name }) => name)),
    missing.length === 0 ? null : endWaitingTexts.notLeft(missing.map(({ name }) => name)),
    ...missing.map(({ why }) => why),
  ])
  return { text: text || null, isWhole: unreadable.length === 0 && missing.length === 0 }
}
