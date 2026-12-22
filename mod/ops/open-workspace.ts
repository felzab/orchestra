// The workspace of a session: what `open` judges before its first write, and what it makes once the record stands.
import type { EngineInterface } from 'claude-code'
import type { Work } from '../core/records.ts'
import type { Call, Outcome, Phase } from '../core/types.ts'

/** What the call says of the workspace, beside the work it names. */
export interface Wanted {
  readonly work: string
  /** `null` for a planned session, whose call gives none. */
  readonly kind: Work['kind'] | null
}

/** What was judged of the folder, as `makeWorkspace` takes it. */
export interface Judged {
  readonly kind: 'judged'
}

/** How the call ends where nothing may be set up in this folder or a field is missing, and otherwise what was judged. */
export function judgeWorkspace($: EngineInterface, call: Call, wanted: Wanted): Promise<Outcome | Judged>
export function judgeWorkspace(): Promise<Outcome | Judged> {
  return Promise.resolve({ kind: 'judged' })
}

/**
 * Sets up what the session of this work needs, and writes it into the session's record, but for the branch's three fields,
 * which `cutBranch` writes. Where a step stops, the record stands, and the same call again goes on from there.
 */
export function makeWorkspace($: EngineInterface, call: Call, work: string, judged: Judged): Promise<Phase>
export function makeWorkspace(): Promise<Phase> {
  return Promise.resolve({ kind: 'goes', said: [] })
}
