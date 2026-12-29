// What a conversation does when another one has taken its folder.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork, type Held } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { stopRunning, worksFor } from '../io/agents.ts'
import { countsAsTyped, look } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { tellModel } from '../io/tell-model.ts'
import { takeoverStrings } from '../text/takeover.ts'

/**
 * The work this conversation would lose to another, or `null`. One that never held the folder has none, and one that was
 * replaced is a plain chat from then on. A branch has that of the conversation it came from until `stepBack` has told it
 * who holds the folder. It reads the state alone, so ask it before anything that costs more.
 */
export async function workToLose($: EngineInterface): Promise<string | null> {
  const { value: isReplaced = false } = await $.state.get({ plugin: 'orchestra', key: 'isReplaced' })
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  return isReplaced ? null : heldWork
}

/**
 * Run before each prompt and each turn of the main conversation, by mod/events/turn.ts, which leaves the sentence
 * unused, and before each change it makes itself, by mod/events/edits.ts, which refuses the change with it.
 * Where another conversation has taken the folder, it stops this conversation's own agents, tells the person and the
 * model, and gives the sentence, which says which agents it stopped. The tools stay, and a call that changes the work is
 * declined. Every later call gives `null`, until this conversation takes the folder back or is opened again. It writes no
 * file. Where the work this conversation held has ended and no agent of it ran, nobody is told anything.
 */
export async function stepBack($: EngineInterface, scope: Scope): Promise<string | null> {
  const heldWork = await workToLose($)
  // A typed `start` that still counts is about to take the folder back.
  if (heldWork === null || (await countsAsTyped($, null, 'begin'))) return null
  const standing = await look($, scope)
  // Without a file nobody else is named, so there is nowhere to send the person.
  if (standing.kind !== 'replaced' || standing.by === null) return null

  const stopped = await stopOwn($, scope, heldWork, standing.by)
  await $.state.set({ plugin: 'orchestra', key: 'isReplaced' }, true)
  if (stopped === null) {
    const record = await readJson($, workFile(workFolder(scope.place.roots, heldWork)), asWork)
    if (record.kind === 'found' && record.value.end !== null) return null
  }
  const said = takeoverStrings.goesOn(standing.by.title)
  const sentence = stopped === null ? said : `${said} ${stopped}`
  await tell($, sentence)
  return sentence
}

/** Shows the sentence to the person, and gives it to the model, which sees nothing of what the person is shown. */
async function tell($: EngineInterface, sentence: string): Promise<void> {
  $.ui.log(sentence)
  const text = takeoverStrings.forModel(sentence)
  await tellModel($, text)
}

/**
 * Stops the agents of the work, as `stop` does, and gives the sentence on who stopped, or `null` where nobody did. Claude
 * Code lists the agents of this process alone, those sent out before a `/clear` among them. Those that `by`, who holds the
 * folder now, sent out go on, as in a branch those of the conversation it came from. The trees stay. It writes nothing
 * into the work, whose folder is another's now: the end of each comes through `agent.report`, whose writes the look bars.
 */
async function stopOwn($: EngineInterface, scope: Scope, work: string, by: Held): Promise<string | null> {
  const folder = workFolder(scope.place.roots, work)
  const { ended } = await stopRunning($, work, folder, ({ dispatcher }) => !worksFor(by, scope, dispatcher))
  const names = ended.map(({ name }) => name)
  return names.length === 0 ? null : takeoverStrings.stopped(work, names)
}
