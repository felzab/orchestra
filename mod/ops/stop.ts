// The person's stop: what runs is stopped, or with `finish` finishes, and nothing new starts until the work goes on.
import type { EngineInterface } from 'claude-code'
import { checkType } from '../core/names.ts'
import type { Answer } from '../core/types.ts'
import type { Work } from '../core/work.ts'
import { hasEnded, stopOne } from '../io/agents.ts'
import { findFolder, readTime } from '../io/scope.ts'
import { changeWork, findOwnWork, readWorks, takeWork, wasClearedHere } from '../io/store.ts'
import { stopTexts } from '../text/stop.ts'

/** The answer to `/orchestra:stop`, or with `isFinishing` to `/orchestra:stop finish`. */
export async function stop($: EngineInterface, isFinishing: boolean): Promise<Answer> {
  const own = await findOwnWork($)
  const work = own ?? (await findHere($))
  if (work === null) return { isDone: false, text: stopTexts.noWork }
  // The agents of a conversation that was cleared here run on in this one.
  if (own === null && !wasClearedHere(work.name)) return { isDone: false, text: stopTexts.elsewhere(work.name, work.title) }
  if (own === null) await takeWork($, work.name, (was) => was ?? work)
  const stoppedAt = await readTime($)
  await changeWork($, work.name, () => ({ stoppedAt }))
  const running = (await $.agent.list()).filter(({ type, status }) => type === checkType && !hasEnded(status))
  if (isFinishing) {
    return { isDone: true, text: running.length === 0 ? stopTexts.canChange : stopTexts.finishing(running.length) }
  }
  const refusals: string[] = []
  for (const { id } of running) {
    const words = await stopOne($, id)
    if (words !== null) refusals.push(words)
  }
  return { isDone: refusals.length === 0, text: stopTexts.stopped(running.length - refusals.length, refusals) }
}

/** The unfinished work of this folder that was worked on last. */
async function findHere($: EngineInterface): Promise<Work | null> {
  const folder = await findFolder($)
  const { works } = await readWorks($)
  const waiting = works.filter((work) => work.folder === folder && work.endedAt === null)
  return waiting.toSorted((one, other) => one.workedAt.localeCompare(other.workedAt)).at(-1) ?? null
}

/**
 * Why no agent may start while the person's stop stands, or `null`. The `.catch` of the start asks it too, so it throws nothing:
 * where it cannot tell, the agent starts, as without orchestra.
 */
export async function refusalWhileStopped($: EngineInterface): Promise<string | null> {
  const work = await findOwnWork($).catch(() => null)
  return work === null || work.stoppedAt === null ? null : stopTexts.refused(work.name)
}
