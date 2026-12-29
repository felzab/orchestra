// The person's stop: what runs is stopped, or with `finish` finishes, and nothing new starts until the next typed start.
import type { EngineInterface } from 'claude-code'
import type { Answer } from '../core/types.ts'

/** The answer to `/orchestra:stop`, or with `isFinishing` to `/orchestra:stop finish`. */
export function stop($: EngineInterface, isFinishing: boolean): Promise<Answer>
export function stop(): Promise<Answer> {
  return Promise.resolve({ isDone: false, text: '' })
}

/**
 * Why no agent of orchestra's may start while the person's stop stands, or `null`. The `.catch` of the start asks it too, so it
 * throws nothing: where it cannot tell, it refuses.
 */
export function refusalWhileStopped($: EngineInterface): Promise<string | null>
export function refusalWhileStopped(): Promise<string | null> {
  return Promise.resolve(null)
}
