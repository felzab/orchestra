// The work at hand: the one that the folder's file names, for this conversation or for whoever works there.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import type { Held, Session, Work } from '../core/records.ts'
import type { Scope, Unreadable } from '../core/types.ts'
import { dispatchSteps } from '../text/dispatch.ts'
import { look, readHeld } from './holder.ts'
import { readRecord, type WorkRecord } from './work-record.ts'

export type AtHand =
  /** What the record of the work holds that `held` names. */
  | (Exclude<WorkRecord, { readonly kind: 'unreadable' }> & { readonly held: Held })
  | { readonly kind: 'none' }
  /** This conversation held the folder, and another one is named there now, or nobody. */
  | { readonly kind: 'replaced' }
  /** The file `of` the folder, so that nobody knows which work is at hand, or of that work. */
  | { readonly kind: 'unreadable'; readonly of: 'folder' | 'work'; readonly file: Unreadable }

/** The work this conversation holds, or with `anyones` the one in this folder whichever conversation holds it. */
export async function readAtHand($: EngineInterface, scope: Scope, whose: 'own' | 'anyones' = 'own'): Promise<AtHand> {
  const held = whose === 'own' ? await readOwn($, scope) : await readHeld($, scope)
  if (held.kind === 'missing') return { kind: 'none' }
  if (held.kind === 'replaced') return held
  if (held.kind === 'unreadable') return { ...held, of: 'folder' }
  const record = await readRecord($, scope, held.value.work)
  return record.kind === 'unreadable' ? { ...record, of: 'work' } : { ...record, held: held.value }
}

async function readOwn($: EngineInterface, scope: Scope) {
  const standing = await look($, scope)
  switch (standing.kind) {
    case 'holds':
      return { kind: 'found', value: standing.held } as const
    case 'stranger':
      return { kind: 'missing' } as const
    case 'replaced':
      return { kind: 'replaced' } as const
    case 'unknown':
      return { kind: 'unreadable', file: standing.file } as const
  }
}

/** The live session of the work a conversation holds. */
export interface Live {
  /** The name of the work. */
  readonly work: string
  /** Its folder. */
  readonly folder: string
  readonly kind: Work['kind']
  readonly session: Session
}

/**
 * The session of the work this conversation holds, where it has no end. Where the folder's file or the work's record
 * cannot be read, nothing tells whether a session is live: that is a fault.
 */
export async function findLiveSession($: EngineInterface, scope: Scope): Promise<Live | null> {
  const found = await readAtHand($, scope)
  if (found.kind === 'unreadable') throw new StepFailed(dispatchSteps.work, new Error(found.file.cause))
  if (found.kind !== 'found' || found.session === null) return null
  const { held, folder, work, session } = found
  return { work: held.work, folder, kind: work.kind, session }
}
