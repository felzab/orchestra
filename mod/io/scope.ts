// Where a conversation stands, as each handler of an event asks it first.
import type { EngineInterface } from 'claude-code'
import { keyOf } from '../core/paths.ts'
import type { Run, Scope, Written } from '../core/types.ts'
import { lookFor } from './agents.ts'
import { look } from './holder.ts'
import { findRoots } from './store.ts'
import { step } from './work.ts'
import { findWorkspace } from './workspace.ts'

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
