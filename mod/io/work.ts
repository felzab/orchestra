// What `begin` and `open` share: the reading of one work and the answers where something does not go through.
import { StepFailed } from '../core/fault.ts'
import type { Outcome, Scope, Unreadable, Written } from '../core/types.ts'
import { storeTexts } from '../text/store.ts'
import { workTexts } from '../text/work.ts'
import type { Settled } from './holder.ts'

/** Whether the folder lies on a network location, where orchestra does not work. No local path is spelled so. */
export const isOnNetwork = ({ place }: Scope): boolean => place.workspace.startsWith('//')

/** A refusal that nothing passes. */
export function refuse(reason: string): Outcome {
  return { kind: 'refused', refusal: { reason, instead: null, isPassable: false } }
}

/** The sentence on a file that cannot be read. For one a later orchestra wrote, its form gives the whole of it. */
export function nameFile({ path, line, cause, reason }: Unreadable): string {
  return cause === 'newer' ? reason : workTexts.unreadable(path, line, reason)
}

/** How a call ends whose folder is not free for it. */
export function endUnsettled(settled: Exclude<Settled, { kind: 'free' }>): Outcome {
  return settled.kind === 'no'
    ? { kind: 'failed', text: settled.answer }
    : { kind: 'refused', refusal: refusalOf(settled) }
}

const refusalOf = ({ refusal }: Settled & { kind: 'declined' }) => ({ ...refusal, isPassable: false }) as const

/** How a call ends whose write did not go through, or `null` where it did or there was nothing to write. */
export function endUnwritten(written: Written | null): Outcome | null {
  switch (written?.kind) {
    case undefined:
    case 'written':
      return null
    case 'held':
      return { kind: 'failed', text: storeTexts.held(written.path) }
    case 'stopped':
      return { kind: 'failed', text: workTexts.stopped }
    case 'unreadable':
      return { kind: 'failed', text: nameFile(written.file) }
  }
}

/** Runs one step of an operation, so that a fault in it names the step. */
export async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw new StepFailed(name, error)
  }
}
