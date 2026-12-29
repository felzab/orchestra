// The start of a session, and a conversation that is taken up again, branched or rewound.
import type { EngineInterface, SessionLoadInput, SessionLoadResult } from 'claude-code'
import { messageOf, refusedCallIn } from '../core/fault.ts'
import type { GoingOn, Run, Scope } from '../core/types.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { keepWork, markGone, readHeld } from '../io/holder.ts'
import { setOffered } from '../io/offered.ts'
import { noteRefusedTools, type RefusedTool } from '../io/refused-tools.ts'
import { makeScope } from '../io/scope.ts'
import { hasTool, makeRegistry } from '../ops/registry.ts'

// The tools

/**
 * Each is registered by itself, so that a refusal costs that one tool alone. Claude Code then lists them by name. None is
 * marked `isConcurrencySafe`, so Claude Code runs two calls of one message one after the other, which spares
 * `gate` a queue of its own.
 *
 * It is done at the start, though a plain chat is offered none: the first request behind a typed page leaves out the name
 * of a tool that was registered only then (docs/platform.md, "What orchestra must not do").
 */
export async function registerTools($: EngineInterface): Promise<void> {
  const found: RefusedTool[] = []
  for (const { name, summary, input } of makeRegistry($).operations.filter(hasTool)) {
    try {
      await $.tool.register({ name, description: summary, inputSchema: { ...input } })
    } catch (error) {
      found.push({ operation: name, reason: messageOf(error) })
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
 * Run at each `session.start`. A new conversation, which has no transcript yet, holds no work, and one whose transcript
 * held it has it back by now, so neither is looked up. Any other is, since the transcript can lack a work that the folder's
 * file gives it: Claude Code keeps a value with a turn, and a typed command that opened the work may have had none.
 */
export async function lookUpWork($: EngineInterface, run: Run): Promise<void> {
  const { value } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  if (value !== undefined) return
  const { transcriptPath } = await $.session.info()
  if (transcriptPath === '' || !(await $.fs.exists(transcriptPath))) return
  const scope = await makeScope($, run)
  run.know(scope)
  const work = await takeUp($, scope, null)
  if (work !== null) await keepWork($, work)
}

/**
 * The work of a conversation that is taken up again or branched. `kept` is what its transcript held, or `null` for none.
 *
 * The folder's file decides. Where it names this conversation, the work named there is the one, also once it has ended,
 * since the person answers the closing message here. The conversation is offered the tools then, and goes on, maybe in a
 * new process, in which no agent of the old one runs. Where it names another, or cannot be read, `kept` stays, by which
 * `stepBack` tells the person where the work goes on. A branch is such a conversation, since it has an id of its own.
 */
export async function takeUp($: EngineInterface, scope: Scope, kept: string | null): Promise<string | null> {
  const held = await readHeld($, scope)
  if (held.kind === 'missing') return null
  if (held.kind === 'unreadable' || held.value.conversation !== scope.place.conversation) return kept
  const { work } = held.value
  await setOffered($, true)
  await markGone($, scope, work)
  return work
}

/**
 * Whatever puts another conversation in this one's place. A rewind goes on with the same one, and changes what was said
 * and not who holds the folder. But Claude Code empties a value that was kept behind the point it goes back to, so the
 * work is kept again.
 */
export async function answerLoad(
  $: EngineInterface,
  e: SessionLoadInput,
  run: GoingOn<SessionLoadInput, SessionLoadResult>,
): Promise<SessionLoadResult> {
  const { value: work = null } = await $.state.get({ plugin: 'orchestra', key: 'heldWork' })
  const loaded = await run.goOn(e)
  const isRewound = e.id !== undefined && e.messages !== undefined && loaded.skip === undefined
  if (isRewound && work !== null) await keepWork($, work)
  return loaded
}
