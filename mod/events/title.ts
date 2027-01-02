// The title of a conversation, which is the desktop app's or the person's and never orchestra's.
import type { EngineInterface } from 'claude-code'
import { changeWork, findOwnWork } from '../io/store.ts'
import { maskWords } from '../io/words.ts'

/**
 * Notes the title that stands at a prompt, so that another conversation can name this one by it. That the event came at all is
 * noted in `hearsClassic`.
 */
export async function noteTitle(
  $: EngineInterface,
  e: { readonly session_title?: string; readonly agent_id?: string },
): Promise<void> {
  if (e.agent_id !== undefined) return
  await $.state.set({ plugin: 'orchestra', key: 'hearsClassic' }, true)
  const work = await findOwnWork($)
  if (work === null) return
  const { text } = await maskWords($, e.session_title ?? '')
  if (text !== '' && text !== work.title) await changeWork($, work.name, () => ({ title: text }))
}
