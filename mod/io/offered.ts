// Whether a conversation is offered orchestra's tools. A plain chat gets none.
import type { EngineInterface } from 'claude-code'

export async function isOffered($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'orchestra', key: 'offered' })).value === true
}

/**
 * The next request then holds the tools, or holds them no longer.
 *
 * It is set where a page goes to a model, where a conversation takes a folder, and at a `session.start` that finds the
 * folder's file naming this conversation, whether or not its session has ended: the person answers the closing message there.
 * After a `/resume` in a running Claude Code, which raises no such start, it takes a typed page. It is taken back at
 * `session.end` alone, so a chat that typed `setup` or `issue` keeps it until then. Claude Code empties the state there
 * itself, but after a `/branch` it goes on offering the tools unless it is told to ask again.
 */
export async function setOffered($: EngineInterface, offered: boolean): Promise<void> {
  await $.state.set({ plugin: 'orchestra', key: 'offered' }, offered)
  $.ui.invalidate('tool.offer')
}
