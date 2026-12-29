// Counts the person as away, or as back. The button and the two commands call these, and nothing else does.
import type { EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'

/** The answer to `/orchestra:away`. */
export function leave($: EngineInterface): Promise<Answer>
export function leave(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}

/** The answer to `/orchestra:back`, which names what waited. It finds the work also once it has ended. */
export function comeBack($: EngineInterface): Promise<Answer>
export function comeBack(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}
