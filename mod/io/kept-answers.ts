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
 * Writes the kept answers as rulings of the session that was just opened, and gives the sentences for the answer of
 * `open`. What was written is kept no longer, so a second `open` writes only what the first could not. An answer younger
 * than the session was given for another work, whose `start` was called off, and is not written into this one.
 */
export async function writeKept($: EngineInterface, scope: Scope): Promise<readonly string[]> {
  const { value: kept = [] } = await $.state.get({ plugin: 'orchestra', key: 'keptAnswers' })
  if (kept.length === 0) return []
  const start = Date.parse((await findLiveSession($, scope))?.session.start ?? '')
  const isOfSession = ({ at }: KeptAnswer): boolean => Date.parse(at) <= start
  const answers = kept.filter(isOfSession)
  if (answers.length === 0) return []
  const recorded = await recordRulings($, scope, answers.map(asDialogRuling))
  if (recorded?.kind !== 'recorded') return [dialogTexts.keptUnwritten]
  const rest = kept.filter((answer) => !isOfSession(answer))
  await $.state.set({ plugin: 'orchestra', key: 'keptAnswers' }, rest)
  return []
}
