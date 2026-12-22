// The start and the end of a session, and where a conversation stands.
import type { EngineInterface } from 'claude-code'
import { refusedCallIn } from '../core/fault.ts'
import { keyOf } from '../core/paths.ts'
import type { Work } from '../core/records.ts'
import type { Scope, Written } from '../core/types.ts'
import { lookFor } from '../io/agents.ts'
import { recordFault, showFault } from '../io/fault.ts'
import { look, markGone, readHeld } from '../io/holder.ts'
import { findRoots } from '../io/store.ts'
import { step } from '../io/work.ts'
import { findWorks } from '../io/works.ts'
import { findWorkspace } from '../io/workspace.ts'
import type { Run } from '../ops/do.ts'
import { hasTool, makeRegistry } from '../ops/registry.ts'
import { setOffered } from './offer.ts'

/**
 * The share of a handler's time that it may spend waiting for files other programs hold. A wait by `$.clock.sleep` counts
 * against that time and no other call of Claude Code's does, so what is left serves the program's own work alone. Of the
 * 40 seconds a command has it leaves the waits below 30.
 */
const patience = 0.7

const spelled = new Map<string, string>()

/**
 * The conversation's folder in one spelling, which a process works out once for each: that asks git and lists every
 * folder above, and each handler needs it. An answer git refused is not kept, since the person may set that right.
 */
async function spellRoot($: EngineInterface, root: string): Promise<string> {
  const known = spelled.get(root)
  if (known !== undefined) return known
  const { path, gitRefusal } = await findWorkspace($, root)
  if (gitRefusal === null) spelled.set(root, path)
  return path
}

/** Where the conversation stands, for one handler. */
export async function makeScope(
  $: EngineInterface,
  { signal, budget }: Pick<Run, 'signal' | 'budget'>,
): Promise<Scope> {
  const roots = await step("find orchestra's folders", () => findRoots($))
  // `$.session.cwd()` would follow the shell's `cd`, and an agent into its worktree.
  const [path, conversation] = await step('find the folder', async () => [
    await spellRoot($, await $.session.root()),
    await $.session.id(),
  ])
  const place = { conversation, workspace: path, workspaceKey: await keyOf(path), roots }
  const scope: Scope = {
    place,
    signal,
    patience: { msLeft: budget.remainingMs * patience },
    whatBars: () => whatBars($, scope),
  }
  return scope
}

/**
 * The same scope, for writes made for an agent that the conversation `dispatcher` sent out, as its entry of `started/`
 * names it: after a clear, nothing is written into a work whose folder's file names another conversation.
 */
export function scopeFor($: EngineInterface, scope: Scope, dispatcher: string): Scope {
  return { ...scope, whatBars: () => whatBars($, scope, dispatcher) }
}

async function whatBars($: EngineInterface, scope: Scope, dispatcher?: string): Promise<Written | null> {
  const standing = dispatcher === undefined ? await look($, scope) : await lookFor($, scope, dispatcher)
  switch (standing.kind) {
    case 'holds':
    case 'stranger':
      return null
    case 'replaced':
      return { kind: 'stopped' }
    case 'unknown':
      return { kind: 'unreadable', file: standing.file }
  }
}

// The tools

/** A tool that Claude Code did not take, above all where a company allows none. */
export interface RefusedTool {
  readonly operation: string
  /** What Claude Code said, which is shown as a quotation. */
  readonly reason: string
}

let refused: readonly RefusedTool[] = []

/** The tools refused at this session's start. */
export const refusedTools = (): readonly RefusedTool[] => refused

/**
 * Each is registered by itself, so that a refusal costs that one tool alone. Claude Code then lists them by name. None is
 * marked `isConcurrencySafe`, so Claude Code runs two calls of one message one after the other, which spares `land`,
 * `undo` and `gate` a queue of their own.
 */
export async function registerTools($: EngineInterface): Promise<void> {
  const found: RefusedTool[] = []
  for (const { name, summary, input } of makeRegistry($).operations.filter(hasTool)) {
    try {
      await $.tool.register({ name, description: summary, inputSchema: { ...input } })
    } catch (error) {
      found.push({ operation: name, reason: error instanceof Error ? error.message : String(error) })
      const place = { event: 'session.start', operation: name, tool: null, agentId: null, payload: null }
      // `status` names a refused tool by the list above, and would name it twice by what is kept of refused calls.
      if (refusedCallIn(error) !== null) continue
      showFault($, place, await recordFault($, null, error, place))
    }
  }
  refused = found
}

// The work this conversation holds

/** Run at each `session.start`, whatever its source. The state is empty where a conversation is taken up again. */
export async function findHeldWork($: EngineInterface, scope: Scope): Promise<void> {
  const file = await readHeld($, scope)
  // Nobody works in a folder without one, so a chat there does not wait until the record of every work has been read.
  if (file.kind === 'missing') {
    await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, null)
    return
  }
  // Another program holds the file. Nothing is noted, so the next turn looks again.
  if (file.kind === 'unreadable' && file.file.cause === 'held') return
  const { items, unreadable } = await findWorks($, scope)
  const { conversation } = scope.place
  // Where the file names this conversation, that work is the one. A conversation that went back to an earlier work keeps
  // its old moment there, so the moments decide among the rest alone.
  const held = file.kind === 'found' && file.value.conversation === conversation ? file.value.work : null
  const work = held ?? lastWorkOf(items, conversation)?.name ?? null
  // A file another program holds may be the record of this conversation's own work. Nothing is noted then, so the next turn
  // looks again. For one that does not come back each look would wait 20 seconds, so there the first answer stays.
  const isRead = items.some(({ name }) => name === work)
  if (!isRead && unreadable.some(({ cause }) => cause === 'held')) return
  await $.state.set({ plugin: 'orchestra', key: 'heldWork' }, work)
  const isLive = items.some(({ name, sessions }) => name === held && sessions.some(({ end }) => end === null))
  if (!isLive || held === null) return
  await setOffered($, true)
  // It goes on with its session, maybe in a new process, in which no agent of the old one runs.
  await markGone($, scope, held)
}

/**
 * Whether no look for the work has had an answer yet. `/resume`, `/branch` and `/clear` in a running Claude Code set the
 * state back and raise no `session.start`: https://code.claude.com/docs/en/plugins/mods/interface
 */
export async function isUnsought($: EngineInterface): Promise<boolean> {
  return (await $.state.get({ plugin: 'orchestra', key: 'heldWork' })).value === undefined
}

/** Run before anything asks which work this conversation holds. Once a look has its answer that stays, `null` too. */
export async function seekHeldWork($: EngineInterface, scope: Scope): Promise<void> {
  if (await isUnsought($)) await findHeldWork($, scope)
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
