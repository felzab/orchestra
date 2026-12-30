// The person's stop: what runs is stopped, or with `finish` finishes, and nothing new starts until the work goes on.
import type { AgentInfo, EngineInterface } from 'claude-code'
import { checkType } from '../core/names.ts'
import type { Answer } from '../core/types.ts'
import { holderOf, type Work, worksIn } from '../core/work.ts'
import { hasEnded, stopOne } from '../io/agents.ts'
import { findFolder, readTime } from '../io/scope.ts'
import { changeWork, findOwnWork, readWorks, takeWork, wasClearedHere } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { stopTexts } from '../text/stop.ts'

/** The work whose person waits for its last agent, so as to change the account. */
let finishing: string | null = null

/** The agents that check and have not ended. */
async function findRunning($: EngineInterface): Promise<readonly AgentInfo[]> {
  return (await $.agent.list()).filter(({ type, status }) => type === checkType && !hasEnded(status))
}

/** Run as a turn begins, as one does once an agent has ended: tells them, by a notice and by Claude, that the account can change now. */
export async function tellCanChange($: EngineInterface, { name, stoppedAt }: Work): Promise<void> {
  if (finishing !== name) return
  if (stoppedAt !== null && (await findRunning($)).length > 0) return
  finishing = null
  if (stoppedAt === null) return
  await tellModel($, stopTexts.canChangeForModel)
  await $.ui.notify(stopTexts.canChangeNow)
}

/** The answer to `/orchestra:stop`, or with `isFinishing` to `/orchestra:stop finish`. */
export async function stop($: EngineInterface, isFinishing: boolean): Promise<Answer> {
  const own = await findOwnWork($)
  const work = own ?? (await findHere($))
  if (work === null) return { isDone: false, text: stopTexts.noWork }
  // The agents of a conversation that was cleared here run on in this one.
  if (own === null && holderOf(work) !== undefined && !wasClearedHere(work.name)) return { isDone: false, text: stopTexts.elsewhere(work.name, work.title) }
  if (own === null) await takeWork($, work.name, (was) => was ?? work)
  const stoppedAt = await readTime($)
  await changeWork($, work.name, () => ({ stoppedAt }))
  const running = await findRunning($)
  finishing = isFinishing && running.length > 0 ? work.name : null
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
  const { works } = await readWorks($)
  return worksIn(works, await findFolder($)).find(({ endedAt }) => endedAt === null) ?? null
}

/**
 * Why no agent may start while the person's stop stands, or `null`. The `.catch` of the start asks it too, so it throws nothing:
 * where it cannot tell, the agent starts, as without orchestra.
 */
export async function refusalWhileStopped($: EngineInterface): Promise<string | null> {
  const work = await findOwnWork($).catch(() => null)
  return work === null || work.stoppedAt === null ? null : stopTexts.refused(work.name)
}
