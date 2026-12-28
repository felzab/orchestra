// Whether a conversation is offered orchestra's tools and agents. A plain chat gets neither.
import type { EngineInterface, ToolOfferResult } from 'claude-code'

export async function isOffered($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'orchestra', key: 'offered' })).value === true
}

/**
 * The next request then holds the tools, or holds them no longer.
 *
 * It is set where a page goes to a model, where a conversation takes a folder, and at a `session.start` that finds the
 * folder's file naming this conversation, whether or not its session has ended: the person answers the closing message there.
 * After a `/resume` in a running Claude Code, which raises no such start, it takes a typed page. It is taken back at
 * `session.end` alone, so a chat that typed `setup` or `issue` keeps it until then. Claude Code empties the state there itself, but after a
 * `/branch` it goes on offering the tools unless it is told to ask again.
 */
export async function setOffered($: EngineInterface, offered: boolean): Promise<void> {
  await $.state.set({ plugin: 'orchestra', key: 'offered' }, offered)
  $.ui.invalidate('tool.offer')
}

/** What `tool.offer` answers for a tool of orchestra's. `beneath` is asked only where the tool is offered. */
export async function answerToolOffer(
  offered: boolean,
  beneath: () => Promise<ToolOfferResult>,
): Promise<ToolOfferResult> {
  const answer = offered ? await beneath() : { isOffered: false }
  // Without it a changed answer waits for a new conversation. Tools that come by name alone were seen to keep the prompt
  // cache: docs/platform.md, D15.
  return { ...answer, breakPromptCache: true }
}
