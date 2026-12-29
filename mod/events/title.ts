// The title of a conversation, which bears the name of the work it holds.
import type { EngineInterface } from 'claude-code'
import { changeWork, findOwnWork } from '../io/store.ts'
import { maskWords } from '../io/words.ts'

/**
 * The title that this prompt sets, or `null` where the one that stands stays. It is set once for each conversation, whatever
 * stood there, since nothing documented tells a title the person typed from the desktop app's own. From then on it is the
 * person's, and only noted, so that another conversation can name this one by it. That the event came at all is noted in
 * `hearsClassic`.
 */
export async function titleOf(
  $: EngineInterface,
  e: { readonly session_title?: string; readonly agent_id?: string },
): Promise<string | null> {
  if (e.agent_id !== undefined) return null
  await $.state.set({ plugin: 'orchestra', key: 'hearsClassic' }, true)
  const work = await findOwnWork($)
  if (work === null) return null
  const { name, title: known, conversations } = work
  const standing = e.session_title ?? ''
  // One that comes back to the work has its own already: ` (c)`, ` (c2)` and so on stand behind the name in each further one.
  const isOwn = standing === name || /^ \(c\d*\)$/.test(standing.startsWith(name) ? standing.slice(name.length) : '')
  if (known !== null || isOwn) {
    const { text } = await maskWords($, standing)
    if (text !== '' && text !== known) await changeWork($, name, () => ({ title: text }))
    return null
  }
  const place = conversations.length - 1
  const title = place === 0 ? name : `${name} (c${place === 1 ? '' : String(place)})`
  await changeWork($, name, () => ({ title }))
  return title
}
