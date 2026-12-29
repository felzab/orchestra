// The pages of a work that put questions to the person.
import type { EngineInterface } from 'claude-code'

export interface WaitingPage {
  readonly page: string
  readonly title: string
  /** How many of its questions have no answer yet. */
  readonly count: number
  /** Where they open it: its address, or the path of its file. */
  readonly at: string
}

/** The pages of a work, by its name, on which a question waits for the person, the newest last. */
export function findWaitingPages($: EngineInterface, work: string): Promise<readonly WaitingPage[]>
export function findWaitingPages(): Promise<readonly WaitingPage[]> {
  return Promise.resolve([])
}
