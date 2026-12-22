// What must stay out of a history, and the commit the program makes of the person's own files without it.
import type { EngineInterface } from 'claude-code'
import type { Scope } from '../core/types.ts'
import { notYetTexts } from '../text/not-yet.ts'

/** The paths no commit of orchestra's may take, each from the repository's root. */
interface KeptOut {
  /** Those a rule of the person's denies to `Read`, and those for which `ruleFor` rejects: nobody knows that they may. */
  readonly denied: readonly string[]
  /** Each `.key` file whose first line opens with `-----BEGIN`. */
  readonly secret: readonly string[]
}

/**
 * Looks through what git reports as uncommitted in the folder, and commits nothing. The first commit asks it, and so do the
 * note on a repository without a commit and the list of the person's changes that come along, so that all three name the
 * same files.
 */
export function keptOut($: EngineInterface, scope: Scope): Promise<KeptOut>
export function keptOut(): Promise<KeptOut> {
  return Promise.resolve({ denied: [], secret: [] })
}

/** What a commit came to. */
type Committed =
  | { readonly kind: 'committed'; readonly commit: string }
  /** Another program holds this file, and nothing was committed. */
  | { readonly kind: 'held'; readonly path: string }
  /** Git or a hook of the project's refused it, in its own words. */
  | { readonly kind: 'failed'; readonly text: string }

/** Makes the first commit of a repository, of all but what `keptOut` names. An empty folder gets one too. */
export function commitOwn($: EngineInterface, scope: Scope, message: string): Promise<Committed>
export function commitOwn(): Promise<Committed> {
  return Promise.resolve({ kind: 'failed', text: notYetTexts.step })
}
