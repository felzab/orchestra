// What a work that ends leaves open for its project.
import type { EngineInterface } from 'claude-code'
import type { LedgerEntry } from '../core/records.ts'
import type { EndFacts, EndStep } from '../core/types.ts'
import { readOpen } from '../io/ledger.ts'
import { leaveOpen, leftName } from '../io/waiting.ts'
import { endUnwritten, nameFile, ran } from '../io/work.ts'
import { endWaitingStep, endWaitingTexts } from '../text/end-waiting.ts'

export function waitingSteps($: EngineInterface): readonly EndStep[] {
  return [{ name: endWaitingStep, run: (facts) => leaveForProject($, facts) }]
}

/**
 * Whether an entry is still owed once its work has ended. A claim, a call held back, an action and an agent's question
 * all wait for agents of that work; what an agent did not land is named by `unlandedWork` itself.
 */
const outlives = ({ kind, holder }: LedgerEntry): boolean =>
  ['finding', 'step', 'upstream'].includes(kind) || (kind === 'question' && holder === 'person')

/** With a session planned next the work goes on, and so does its ledger. */
async function leaveForProject($: EngineInterface, { call, work, next }: EndFacts): Promise<string | null> {
  if (next !== null) return null
  const { items, unreadable } = await readOpen($, call, work.name)
  const left = items.filter(outlives)
  const unwritten = endUnwritten(await leaveOpen($, call, work.name, left))
  const names = left.map(({ id }) => leftName(work.name, id))
  const told = unwritten !== null ? unwritten.text : names.length === 0 ? null : endWaitingTexts.left(names)
  return ran([...unreadable.map(nameFile), told]).text || null
}
