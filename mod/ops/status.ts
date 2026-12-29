// What stands: the work of this folder, who checked it, what waits for the person, the week and what is wrong with orchestra.
import type { EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'

/** The answer to `/orchestra:status`. */
export function status($: EngineInterface): Promise<Answer>
export function status(): Promise<Answer> {
  return Promise.resolve({ isDone: true, text: '' })
}
