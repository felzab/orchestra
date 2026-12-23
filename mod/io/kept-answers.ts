// What the person answered before a work was open.
import type { EngineInterface } from 'claude-code'
import type { KeptAnswer } from '../../types/index.d.ts'
import { timeAt } from '../core/time.ts'
import type { Scope } from '../core/types.ts'
import { dialogTexts } from '../text/dialog.ts'
import { findLiveSession } from './holder.ts'
import { type NewRuling, recordRulings } from './rulings.ts'
import { maskValue } from './words.ts'

/** One answer of the ask tool, which is a ruling once it is recorded. */
export type DialogAnswer = Omit<KeptAnswer, 'at'>

export const asDialogRuling = (answer: DialogAnswer): NewRuling => ({
  ...answer,
  reach: 'question',
  source: 'dialog',
  withdraws: null,
  sets: null,
  replaces: null,
})

/** Keeps answers for the work a typed `start` is about to open, without their secrets. It gives the sentences beside them. */
export async function keepAnswers(
  $: EngineInterface,
  scope: Scope,
  answers: readonly DialogAnswer[],
): Promise<readonly string[]> {
  const { value: kept = [] } = await $.state.get({ plugin: 'orchestra', key: 'keptAnswers' })
  const at = timeAt(await $.clock.now())
  const added: KeptAnswer[] = []
  let isMasked = false
  for (const answer of answers) {
    const { value, fields } = await maskValue($, scope, { ...answer }, '')
    isMasked ||= fields.some((field) => field === 'answer' || field === 'note')
    added.push({ ...(value as unknown as DialogAnswer), at })
  }
  await $.state.set({ plugin: 'orchestra', key: 'keptAnswers' }, [...kept, ...added])
  return isMasked ? [dialogTexts.notKept] : []
}

/**
 * Writes the kept answers as rulings of the work that was just made, and gives the sentences for the answer of `open`. A
 * work that stood before they were given, one with a planned session or with an open one, gets none of them, since they
 * may belong to another whose `start` was called off: they are named, for the coordinator to record. Nothing is kept
 * afterwards, but where the record could not be written, so that a second `open` writes what the first could not.
 */
export async function writeKept($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const { value: kept = [] } = await $.state.get({ plugin: 'orchestra', key: 'keptAnswers' })
  if (kept.length === 0) return []
  const session = (await findLiveSession($, scope))?.session
  if (session === undefined) return []
  const isForWork = ({ at }: KeptAnswer): boolean =>
    session.number === 1 && Date.parse(at) <= Date.parse(session.start)
  const answers = kept.filter(isForWork)
  const told: string[] = []
  if (answers.length > 0) {
    const recorded = await recordRulings($, scope, answers.map(asDialogRuling))
    if (recorded?.kind !== 'recorded') return [dialogTexts.keptUnwritten]
    told.push(dialogTexts.keptRecorded(recorded.numbers))
  }
  await $.state.set({ plugin: 'orchestra', key: 'keptAnswers' }, [])
  const apart = kept.filter((answer) => !isForWork(answer))
  if (apart.length > 0) told.push(dialogTexts.keptApart(apart.map(({ question }) => question)))
  return told
}
