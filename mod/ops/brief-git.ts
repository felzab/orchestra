// What an order says and refuses because of the folder's git.
import type { EngineInterface } from 'claude-code'
import type { BriefPart, BriefRefusal } from '../core/types.ts'

/** Refuses an order that would change files of a folder without git. */
export function gitRefusal($: EngineInterface): BriefRefusal
export function gitRefusal(): BriefRefusal {
  return { name: 'git', isPassable: false, ask: () => Promise.resolve(null) }
}

/** Says, in the conversation that set git up, that the folder has it now. */
export function gitSincePart($: EngineInterface): BriefPart
export function gitSincePart(): BriefPart {
  return { name: 'git since', applies: () => false, text: () => Promise.resolve('') }
}
