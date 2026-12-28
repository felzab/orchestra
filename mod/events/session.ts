// The start of a session.
import type { EngineInterface } from 'claude-code'
import { refusedCallIn } from '../core/fault.ts'
import type { Work } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { markGone, readHeld } from '../io/holder.ts'
import { setOffered } from '../io/offered.ts'
import { noteRefusedTools, type RefusedTool } from '../io/refused-tools.ts'
import { findWorks } from '../io/works.ts'
import { hasTool, makeRegistry } from '../ops/registry.ts'

// The tools

/**
 * Each is registered by itself, so that a refusal costs that one tool alone. Claude Code then lists them by name. None is
 * marked `isConcurrencySafe`, so Claude Code runs two calls of one message one after the other, which spares
 * `gate` a queue of its own.
 */
export async function registerTools($: EngineInterface): Promise<void> {
  const found: RefusedTool[] = []
  for (const { name, summary, input } of makeRegistry($).operations.filter(hasTool)) {
    try {
      await $.tool.register({ name, description: summary, inputSchema: { ...input } })
    } catch (error) {
      found.push({ operation: name, reason: error instanceof Error ? error.message : String(error) })
      const place = { event: 'session.start', operation: name, tool: null, agentId: null }
      // `status` names a refused tool by the list above, and would name it twice by what is kept of refused calls.
      if (refusedCallIn(error) !== null) continue
      showFault($, place, await recordFault($, null, error, place))
    }
  }
  noteRefusedTools(found)
}

// The work this conversation holds

/**
 * Run at each `session.start`, whatever its source. The state is empty where a conversation is taken up again. `/resume`,
 * `/branch` and `/clear` in a running Claude Code raise none, so there a typed `start` finds the work again:
 * https://code.claude.com/docs/en/plugins/mods/interface
 */
export async function findHeldWork($: EngineInterface, scope: Scope): Promise<void> {
  const file = await readHeld($, scope)
  // Nobody works in a folder without one, so a chat there does not wait until the record of every work has been read.
  if (file.kind === 'missing') {
    await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, null)
    return
  }
  const { items } = await findWorks($, scope)
  const { conversation } = scope.place
  // Where the file names this conversation, that work is the one. A conversation that went back to an earlier work keeps
  // its old moment there, so the moments decide among the rest alone.
  const held = file.kind === 'found' && file.value.conversation === conversation ? file.value.work : null
  const work = held ?? lastWorkOf(items, conversation)?.name ?? null
  await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, work)
  const isLive = items.some(({ name, sessions }) => name === held && sessions.some(({ end }) => end === null))
  if (held === null) return
  // Behind a recorded end too, since the person answers the closing message here.
  await setOffered($, true)
  // It goes on with its session, maybe in a new process, in which no agent of the old one runs.
  if (isLive) await markGone($, scope, held)
}

/** The work a conversation went on with last, or `null`. */
export function lastWorkOf(works: readonly Work[], conversation: string): Work | null {
  const since = ({ sessions }: Work): number =>
    Math.max(
      ...sessions.flatMap(({ conversations }) =>
        conversations.filter(({ id }) => id === conversation).map((own) => Date.parse(own.since)),
      ),
    )
  const own = works.filter((work) => since(work) > -Infinity)
  return own.reduce<Work | null>((last, work) => (last === null || since(work) > since(last) ? work : last), null)
}
