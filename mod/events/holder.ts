// What a conversation does when another one has taken its folder.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asHelper, asWork } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { recordFile, stopRunning } from '../io/agents.ts'
import { countsAsTyped, look } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { setOffered } from './offer.ts'

/**
 * The work this conversation would lose to another, or `null`. One that never held the folder has none, and one that was
 * replaced is a plain chat from then on. It reads the state alone, so ask it before anything that costs more.
 */
export async function workToLose($: EngineInterface): Promise<string | null> {
  const { value: isReplaced = false } = await $.state.get({ plugin: 'orchestra', key: 'isReplaced' })
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  return isReplaced ? null : heldWork
}

/**
 * Run before each prompt and each turn of the main conversation, and before each edit the coordinator itself makes.
 * Where another conversation has taken the folder, it stops this conversation's own agents, tells the person and the
 * model, withdraws the tools and gives the sentence, with which the edit under way is refused. What it did to the
 * agents is said in that sentence, and where the work has ended, in a line of its own. Every later call gives `null`, until this conversation
 * takes the folder back or is opened again. It writes no file. `isAnswerLost`: the person had just answered a question.
 *
 * The edit under way is every edit of the message the model has already sent, so whoever asks before an edit refuses
 * them all, up to the model's next request, though this gives the sentence for the first alone.
 */
export async function stepBack($: EngineInterface, scope: Scope, isAnswerLost = false): Promise<string | null> {
  const heldWork = await workToLose($)
  // A typed `start` that still counts is about to take the folder back.
  if (heldWork === null || (await countsAsTyped($, null, 'begin'))) return null
  const standing = await look($, scope)
  // Without a file nobody else is named, so there is nowhere to send the person.
  if (standing.kind !== 'replaced' || standing.by === null) return null
  const { title, work } = standing.by

  const done = await stopOwn($, scope, heldWork)
  const isSilent = await isOver($, scope, heldWork)
  await setOffered($, false)
  await $.state.set({ plugin: 'orchestra', key: 'isReplaced' }, true)
  // Nothing is said of a work that has ended, but what was done to its agents is, with its cause.
  if (isSilent) {
    if (done.length > 0) await tell($, [takeoverStrings.taken, ...done].join(' '))
    return null
  }

  const said = work === heldWork ? takeoverStrings.sameWork(title) : takeoverStrings.otherWork(title)
  const sentence = [said, ...(isAnswerLost ? [takeoverStrings.answerLost] : []), ...done].join(' ')
  await tell($, sentence)
  return sentence
}

/** Shows the sentence to the person, and gives it to the model, which sees nothing of what the person is shown. */
async function tell($: EngineInterface, sentence: string): Promise<void> {
  $.ui.log(sentence)
  const text = takeoverStrings.forModel(sentence)
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
}

/**
 * Stops this conversation's own agents of the work, as `stop` does, and gives the sentences on what it did: who stopped,
 * who did not, and each file that kept it from knowing. Claude Code lists the agents of this process alone, those sent
 * out before a `/clear` among them, and `stop` stops those of the work that run. Their trees stay. It writes nothing
 * into the work, whose folder is another's now: the end of each comes through `agent.report`, whose writes the look
 * bars. So the record of each stopped one is set in this conversation's memory alone, for `runs`, where the list no
 * longer names it.
 */
async function stopOwn($: EngineInterface, scope: Scope, work: string): Promise<readonly string[]> {
  const folder = workFolder(scope.place.roots, work)
  const { ended, unstopped, unreadable } = await stopRunning($, scope, work, folder)
  for (const name of ended) {
    const record = await readJson($, recordFile(folder, name), asHelper)
    const agentId = record.kind === 'found' ? (record.value.agentId ?? null) : null
    if (agentId !== null) await $.state.set({ plugin: 'orchestra', key: 'startedAgents', id: agentId }, false)
  }
  const names = unstopped.map(({ name }) => name)
  return [
    ...(ended.length === 0 ? [] : [takeoverStrings.stopped(work, ended)]),
    ...(names.length === 0 ? [] : [takeoverStrings.unstopped(work, names)]),
    ...unreadable.map(({ path }) => takeoverStrings.unread(path)),
  ]
}

/** Whether a work has its end, or is gone. One that cannot be read now may still go on. */
async function isOver($: EngineInterface, { place }: Scope, work: string): Promise<boolean> {
  const record = await readJson($, workFile(workFolder(place.roots, work)), asWork)
  return record.kind === 'missing' || (record.kind === 'found' && record.value.end !== null)
}
