// The call that sends somebody to check a work, and whether that is somebody fresh or one who knows it.
import type { EngineInterface } from 'claude-code'
import { isAnswered, isSeen, reportsOf } from '../core/check.ts'
import { checkType } from '../core/names.ts'
import { answersFile, type Check, messageFile, type Work } from '../core/work.ts'
import { checkTexts } from '../text/check.ts'
import { sayOlder } from './branches.ts'
import { commitAt } from './git.ts'
import { readSettings } from './settings.ts'
import { workFolder } from './store.ts'

/** What an agent wrote stays with Claude for five minutes. Behind that waking it pays for its whole conversation again. */
const staysFor = 5 * 60_000
/** The tokens of a conversation up to which waking it costs no more than what a new agent has to read. */
const mostToWake = 100_000

/** The order as `open` and `end` give it. `from` is the state before what is to be checked, and left out where nothing is built. */
export async function orderOf($: EngineInterface, { name }: Work, from?: string | null): Promise<string> {
  return checkTexts.order(answersFile(await workFolder($, name)), from)
}

/**
 * The `Agent` call as it stands, with these lines behind its order. The agent's definition names the model and the effort, and
 * the person's setting comes first. Without a commit there is nothing to make a copy of.
 */
export async function callToCheck(
  $: EngineInterface,
  work: Work,
  from: string | null | undefined,
  behind: readonly string[] = [],
): Promise<string> {
  const { agentModel: model } = (await readSettings($, work.folder, work)).values
  const call = {
    subagent_type: checkType,
    description: checkTexts.description,
    prompt: [await orderOf($, work, from), ...behind].join('\n'),
    ...((await commitAt($, work.folder, 'HEAD')) === null ? {} : { isolation: 'worktree' }),
    ...(model === 'opus' ? {} : { model }),
  }
  return JSON.stringify(call, null, 2)
}

/**
 * The call that has all looked at which came since the last wish, and behind it the line for what stood there before. A later
 * stage is one that can break what stood before it, where that was checked.
 */
export async function callForAll($: EngineInterface, work: Work, from: string | null): Promise<string> {
  const call = await callToCheck($, work, from, work.isStage && isSeen(work) ? [checkTexts.furtherPart] : [])
  const older = await sayOlder($, work)
  return older === null ? call : `${call}\n${older}`
}

/**
 * Whether somebody fresh goes out in place of an agent that has checked: where it costs more to wake or cannot be reached, or
 * where it reviewed files without Git, and so would try things out among the person's own.
 */
export async function isToBeReplaced(
  $: EngineInterface,
  { kind }: Work,
  { errand, startedIn, looks }: Check,
): Promise<boolean> {
  const { answeredAt = null, tokens = null, commit = null } = looks.at(-1) ?? {}
  // Whoever read how the work is made is asked about their own points, which nobody else knows, and who never answered found none.
  if (errand === 'made' || !looks.some(isAnswered)) return false
  // Also where a further look was cut off, and nobody can be asked for that one any more.
  if (startedIn !== (await $.session.id()) || (kind === 'build' && commit === null)) return true
  return answeredAt !== null && (tokens ?? 0) > mostToWake && (await $.clock.now()) - Date.parse(answeredAt) > staysFor
}

/** The call of somebody fresh in place of one who has checked, who takes its reports. `hasMessage` is whether a message to that one was kept. */
export async function callInPlace($: EngineInterface, work: Work, check: Check, hasMessage: boolean): Promise<string> {
  const { agentId, looks } = check
  const folder = await workFolder($, work.name)
  const message = hasMessage ? messageFile(folder, agentId) : null
  const seen = looks.findLast(isAnswered)?.commit ?? work.from
  return callToCheck($, work, seen, [checkTexts.inPlace(agentId, reportsOf(folder, [check]), message)])
}

/** How a wish is looked at that comes to a work somebody has checked: by one message to that agent, or by somebody in its place. */
export async function sayLook($: EngineInterface, work: Work, agentId: string): Promise<string> {
  const known = work.checks.find((check) => check.agentId === agentId)
  if (known !== undefined && (await isToBeReplaced($, work, known))) {
    return checkTexts.callForWish(await callInPlace($, work, known, false))
  }
  return checkTexts.sendWish(agentId, answersFile(await workFolder($, work.name)))
}
