// What a conversation does when another one has taken its folder.
import type { EngineInterface } from 'claude-code'
import { workFile, workFolder } from '../core/paths.ts'
import { asWork } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { countsAsTyped, look } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { takeoverStrings } from '../text/takeover.ts'
import { setOffered } from './offer.ts'

/**
 * The work this conversation would lose to another, or `null`. One that never held the folder has none, and one that was
 * replaced is a plain chat from then on. It reads the state alone, so ask it before anything that costs more.
 */
export async function workToLose($: EngineInterface): Promise<string | null> {
  const { value: told = null } = await $.state.get({ plugin: 'orchestra', key: 'toldReplacedBy' })
  const { value: heldWork = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  return told === null ? heldWork : null
}

/**
 * Run at the start of each turn of the main conversation, after `noteTurn`, and before each edit the coordinator itself
 * makes. Where another conversation has taken the folder, it tells the person and the model, withdraws the tools and
 * gives the sentence, with which the edit under way is refused. Every later call gives `null`, until this conversation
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
  const { conversation, title, work } = standing.by

  // The place to stop this conversation's own helpers, whose trees stay. None can be started yet.
  const { value: typed = null } = await $.state.get({ plugin: 'orchestra', key: 'typedStart' })
  // A typed `setup` needs the tools in any chat, and it counts in this turn alone.
  const keepsTools = typed?.page === 'setup'
  const isSilent = await isOver($, scope, heldWork)
  if (!keepsTools) await setOffered($, false)
  await $.state.set({ plugin: 'orchestra', key: 'toldReplacedBy' }, conversation)
  if (isSilent) return null

  const said = work === heldWork ? takeoverStrings.sameWork(title) : takeoverStrings.otherWork(title)
  const sentence = isAnswerLost ? `${said} ${takeoverStrings.answerLost}` : said
  $.ui.log(sentence)
  // The line above never reaches the model, and this one never the person.
  const text = takeoverStrings.forModel(sentence, keepsTools)
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  return sentence
}

/** Whether a work has its end, or is gone. One that cannot be read now may still go on. */
async function isOver($: EngineInterface, { place }: Scope, work: string): Promise<boolean> {
  const record = await readJson($, workFile(workFolder(place.roots, work)), asWork)
  return record.kind === 'missing' || (record.kind === 'found' && record.value.end !== null)
}
