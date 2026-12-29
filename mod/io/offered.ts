// Whether a conversation is offered orchestra's tools and its agent. A plain chat gets neither.
import type { EngineInterface } from 'claude-code'

export async function isOffered($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'orchestra', key: 'offered' })).value === true
}

/**
 * The next request then holds the tools, or holds them no longer.
 *
 * It is set where a page goes to a model, where a conversation takes a folder, and where one is taken up again that the
 * folder's file names. It is taken back at `session.end` alone, so a chat that typed `setup` or `issue` keeps it until
 * then. Claude Code empties the state there itself, but after a `/clear` or a `/branch` it goes on offering the tools
 * unless it is told to ask again.
 */
export async function setOffered($: EngineInterface, offered: boolean): Promise<void> {
  await $.state.set({ plugin: 'orchestra', key: 'offered' }, offered)
  $.ui.invalidate('tool.offer')
}
