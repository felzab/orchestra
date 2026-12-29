// Whether the person is away, what waits for them, and what they are told meanwhile.
import type { EngineInterface } from 'claude-code'
import { refusedFile, type Work } from '../core/work.ts'
import { awayTexts } from '../text/away.ts'
import { hasEnded } from './agents.ts'
import { findWaitingPages } from './asked.ts'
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

/** Whether an agent of any type is at work, whose end begins the next turn. */
export async function areAgentsAtWork($: EngineInterface): Promise<boolean> {
  return (await $.agent.list()).some(({ status }) => !hasEnded(status))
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
 * What waits for a person who is away, each a sentence for them: their questions, the pages, and what was refused since they
 * left. A file that cannot be read is named to them and costs no other sentence.
 */
export async function wordWaiting($: EngineInterface, work: AwayWork): Promise<readonly string[]> {
  const place = { event: 'away' }
  const questions = (await orFault($, place, () => findOpenDialogs($, work))) ?? []
  const pages = (await orFault($, place, () => findWaitingPages($, work.name))) ?? []
  const refused = (await orFault($, place, async () => (await readLines($, refusedFile(await workFolder($, work.name)))).lines)) ?? []
  const prompts = countAlike((refused as readonly Refused[]).filter(({ at }) => at >= work.awaySince))
  return [
    ...(questions.length === 0 ? [] : [awayTexts.questions(questions.length)]),
    ...pages.map(({ title, count, at }) => awayTexts.page(title, count, at)),
    ...(prompts.length === 0 ? [] : [awayTexts.refused(prompts)]),
  ]
}

/** The questions Claude put in a dialog that did not open. Those of a page stand on the page. */
export async function findOpenDialogs($: EngineInterface, { name }: Work): ReturnType<typeof findOpenQuestions> {
  return (await findOpenQuestions($, name)).filter(({ by }) => by === 'dialog')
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

/** Notifies them on their phone. A notice that did not go out does not count, so the next quiet end tries once more. */
export async function notify($: EngineInterface, work: Work, news: News, message: string): Promise<void> {
  if (work.told.includes(news)) return
  const sent = await $.tool.call({ tool: 'PushNotification', message, status: 'proactive' }).catch(() => null)
  if (sent === null || sent.deny !== undefined || sent.isError === true) return
  // Without Remote Control, or with the person at the keyboard, the call succeeds and nothing goes out (docs/platform.md, D32).
  if ((Object(sent.result) as { readonly pushSent?: unknown }).pushSent === false) return
  await noteNews($, work, [news])
}
