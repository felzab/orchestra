// The set-up of a fresh tree by the project's own command, and what it left there.
import type { EngineInterface } from 'claude-code'
import type { LeftBySetUp } from '../core/records.ts'
import type { AgentTree, Scope } from '../core/types.ts'

/** What the set-up of a tree came to. */
type SetUp =
  /** The project has no such command. */
  | { readonly kind: 'none' }
  | { readonly kind: 'notRun'; readonly command: string }
  /** `exitCode` is `null` where the command outlasted its time. */
  | { readonly kind: 'ran'; readonly command: string; readonly exitCode: number | null }

/** Brings the included files into the tree and runs the command there, before the agent's first turn. */
export function setUpTree($: EngineInterface, scope: Scope, tree: AgentTree): Promise<SetUp>
export function setUpTree(): Promise<SetUp> {
  return Promise.resolve({ kind: 'none' })
}

/** What the set-up left in the tree of the agent of this id, from its file, so that a later process knows it too. */
export function leftBySetUp($: EngineInterface, scope: Scope, agentId: string): Promise<LeftBySetUp>
export function leftBySetUp(): Promise<LeftBySetUp> {
  return Promise.resolve({ files: [] })
}

/** Each path that git reports as changed or new in the tree beyond what the set-up left there. */
export function changedBeyondSetUp($: EngineInterface, scope: Scope, tree: AgentTree): Promise<readonly string[]>
export function changedBeyondSetUp(): Promise<readonly string[]> {
  return Promise.resolve([])
}

/** The sentence for the reply to a dispatch whose agent's tree was not set up as it should be, or `null`. */
export function setUpNote($: EngineInterface, scope: Scope, agentId: string): Promise<string | null>
export function setUpNote(): Promise<string | null> {
  return Promise.resolve(null)
}
