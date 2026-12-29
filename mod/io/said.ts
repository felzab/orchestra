// What the person said, in `answers.jsonl` of a work.
import type { EngineInterface } from 'claude-code'
import type { Said } from '../../types/index.d.ts'

/** Writes into a work, by its name, what they said before it was open, and empties `saidBefore`. */
export function writeSaidBefore($: EngineInterface, work: string): Promise<void>
export function writeSaidBefore(): Promise<void> {
  return Promise.resolve()
}

/** The questions of a work that they have not answered, the oldest first. */
export function findOpenQuestions($: EngineInterface, work: string): Promise<readonly Said[]>
export function findOpenQuestions(): Promise<readonly Said[]> {
  return Promise.resolve([])
}
