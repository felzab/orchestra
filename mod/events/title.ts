// The title of a conversation, which bears the name of the session it works in.
import type { EngineInterface } from 'claude-code'
import { heldFile } from '../core/paths.ts'
import { asHeld } from '../core/records.ts'
import type { Run } from '../core/types.ts'
import { makeScope } from '../io/scope.ts'
import { changeJson } from '../io/store.ts'
import { changeSession, readRecord } from '../io/work-record.ts'
import { maskWords } from '../io/words.ts'
import { workToLose } from './holder.ts'

/**
 * The title this prompt sets, or `null` where the one that stands stays. It is set once for each conversation of a session,
 * whatever stood there, since nothing documented tells a title the person typed from the desktop app's own. From then on
 * it is the person's, and only noted, so that another conversation can name this one by it. That this event came at all is
 * noted too, since `away` promises more where it does.
 */
export async function titleOf(
  $: EngineInterface,
  e: { readonly session_title?: string; readonly agent_id?: string },
  run: Run,
): Promise<string | null> {
  if (e.agent_id !== undefined) return null
  await $.state.set({ plugin: 'orchestra', key: 'hearsClassic' }, true)
  const work = await workToLose($)
  if (work === null) return null
  const scope = await makeScope($, run)
  run.know(scope)
  const { conversation } = scope.place
  const record = await readRecord($, scope, work)
  if (record.kind !== 'found' || record.session === null) return null
  const { name, conversations } = record.session
  const place = conversations.findIndex(({ id }) => id === conversation)
  const last = conversations[place]?.title
  // ` (c)`, ` (c2)` and so on stand behind the session's name in each further conversation of it.
  const own = place === 0 ? name : `${name} (c${place === 1 ? '' : String(place)})`
  const title = last === null ? own : e.session_title
  if (last === undefined || title === undefined || title === '') return null

  // The person may have typed a secret as the title.
  const { text } = await maskWords($, scope, title)
  const noted = await changeJson($, scope, heldFile(scope.place), asHeld, (old) =>
    old?.conversation === conversation && old.title !== text ? { title: text } : null,
  )
  if (noted.kind === 'held') throw new Error(noted.kind)
  if (last === text) return null
  // Last, since once it stands no prompt sets the title again.
  const written = await changeSession($, scope, record.folder, name, (session) => ({
    conversations: session.conversations.map((one) => (one.id === conversation ? { ...one, title: text } : one)),
  }))
  if (written.kind === 'held') throw new Error(written.kind)
  return last === null && written.kind === 'written' ? title : null
}
