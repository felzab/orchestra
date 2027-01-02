// Whether the person is away, what waits for them, and what they are told meanwhile.
import type { EngineInterface, SessionRateLimit } from 'claude-code'
import type { Said } from '../../types/index.d.ts'
import { refusedFile, type Work } from '../core/work.ts'
import { awayTexts } from '../text/away.ts'
import { opening } from '../text/week.ts'
import { findWaitingPage } from './asked.ts'
import { orFault } from './fault.ts'
import { findOpenQuestions } from './said.ts'
import { readTime } from './scope.ts'
import { addLines, changeWork, findLastWork, readLines, workFolder } from './store.ts'

/** A work whose person is away. */
export type AwayWork = Work & { readonly awaySince: string }

/**
 * The work this conversation held last, where the person is away, or `null`. The end of a work ends no absence, since what
 * follows it may still ask.
 */
export async function findAwayWork($: EngineInterface): Promise<AwayWork | null> {
  const work = await findLastWork($)
  return work !== null && work.awaySince !== null ? { ...work, awaySince: work.awaySince } : null
}

/** A permission prompt that was refused, as a line of `refused.jsonl`. */
export interface Refused {
  readonly at: string
  readonly tool: string
  /** The command, the path or the address, or else all the call was given, without secrets. */
  readonly about: string
}

export async function noteRefused($: EngineInterface, { name }: Work, refused: Omit<Refused, 'at'>): Promise<void> {
  await addLines($, refusedFile(await workFolder($, name)), [{ at: await readTime($), ...refused }])
}

/**
 * What waits for a person who is away, each a sentence for them: their questions, the page, and what was refused since they
 * left. A file that cannot be read is named to them and costs no other sentence.
 */
export async function wordWaiting($: EngineInterface, work: AwayWork, questions: readonly Said[]): Promise<readonly string[]> {
  const page = await findWaitingPage($, work.name)
  const refused = (await orFault($, { event: 'away' }, async () => readLines($, refusedFile(await workFolder($, work.name))))) ?? []
  const prompts = countAlike((refused as readonly Refused[]).filter(({ at }) => at >= work.awaySince))
  return [
    ...(questions.length === 0 ? [] : [awayTexts.questions(questions.length)]),
    ...(page === null ? [] : [awayTexts.page(page.title, page.count, page.at)]),
    ...(prompts.length === 0 ? [] : [awayTexts.refused(prompts)]),
  ]
}

/** Each different prompt once with how often it was refused, the most frequent first. */
function countAlike(refused: readonly Refused[]): readonly (Refused & { readonly count: number })[] {
  const found = new Map<string, Refused & { readonly count: number }>()
  for (const one of refused) {
    const key = JSON.stringify([one.tool, one.about])
    found.set(key, { ...one, count: (found.get(key)?.count ?? 0) + 1 })
  }
  return [...found.values()].sort((one, other) => other.count - one.count)
}

/** What a person who is away hears of once in an absence, and `phone`, how to hear of it at all, once in a work. */
export type News = 'waits' | 'limit' | 'week' | 'ended' | 'phone' | 'alone'

/** Keeps that they were told. */
export async function noteNews($: EngineInterface, work: Work, news: readonly News[]): Promise<void> {
  await changeWork($, work.name, ({ told }) => ({ told: [...new Set([...told, ...news])] }))
}

/** The window of five hours, where all of it is used, or `undefined`. */
export async function findFullWindow($: EngineInterface): Promise<SessionRateLimit | undefined> {
  return (await $.session.usage()).rateLimits.find(({ kind, percentUsed }) => kind === 'five_hour' && percentUsed >= 100)
}

/** Tells them that nothing runs any more, and how much waits for them. */
export async function tellWaits($: EngineInterface, work: Work): Promise<void> {
  await notify($, work, 'waits', awayTexts.waits(work.name, (await findOpenQuestions($, work.name)).length))
}

/**
 * Begins a turn that nobody typed, and gives whether it began. Behind a turn that the person stopped Claude Code drops the
 * prompt: no end of a turn then tells somebody who is away that nothing goes on.
 */
export async function goOnBy($: EngineInterface, text: string, consent?: string): Promise<boolean> {
  const { drop } = await $.prompt.submit({ text: `${opening} ${text}`, ...(consent === undefined ? {} : { consent }) })
  if (drop === undefined) return true
  const work = await findAwayWork($)
  if (work !== null) await tellWaits($, work)
  return false
}

/** The questions that nobody has answered. A file that cannot be read is named to them, and the rest is said. */
export async function readOpenQuestions($: EngineInterface, { name }: Work): Promise<readonly Said[]> {
  return (await orFault($, { event: 'away' }, () => findOpenQuestions($, name))) ?? []
}

/** Notifies them on their phone. A notice that did not go out does not count, so the next quiet end tries once more. */
export async function notify($: EngineInterface, work: Work, news: News, message: string): Promise<void> {
  if (!work.told.includes(news) && (await sendToPhone($, message))) await noteNews($, work, [news])
}

/** Sends a message to their phone, and gives whether it went out. */
export async function sendToPhone($: EngineInterface, message: string): Promise<boolean> {
  const sent = await $.tool.call({ tool: 'PushNotification', message, status: 'proactive' }).catch(() => null)
  if (sent === null || sent.deny !== undefined || sent.isError === true) return false
  // Without Remote Control, or with the person at the keyboard, the call succeeds and nothing goes out (docs/platform.md, D32).
  return (Object(sent.result) as { readonly pushSent?: unknown }).pushSent !== false
}
