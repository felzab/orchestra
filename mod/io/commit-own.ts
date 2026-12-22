// A commit the program makes of the person's own files, without what must stay out of a history.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** The paths that stay uncommitted, in one list or the other. */
interface Uncommitted {
  /** Each one left out by a rule or a line, as it should be. */
  readonly leftOut: readonly string[]
  /** Each one that could not be read, which a caller that passed over it names to the person. */
  readonly unreadable: readonly string[]
}

/** What a commit came to. */
type Committed =
  | ({ readonly kind: 'committed'; readonly commit: string } & Uncommitted)
  | ({ readonly kind: 'nothing' } & Uncommitted)
  /** Another program holds this file, and nothing was committed. */
  | { readonly kind: 'held'; readonly path: string }
  /** Git or a hook of the project's refused it, in its own words. */
  | { readonly kind: 'failed'; readonly text: string }

interface CommitOptions {
  /** The paths it takes, where it does not take everything. */
  readonly only?: readonly string[]
  /** For the first commit of a repository, which is made of an empty folder too. */
  readonly isFirst?: boolean
  /** Whether a file that cannot be read is left out and named, and does not stop the commit. */
  readonly passesUnreadable?: boolean
}

export function commitOwn($: EngineInterface, scope: Scope, message: string, options: CommitOptions): Promise<Committed>
export function commitOwn(): Promise<Committed> {
  return Promise.resolve({ kind: 'failed', text: notYetTexts.step })
}
