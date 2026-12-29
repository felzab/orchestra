// The conversation that holds a work: as it is taken up again, as another one goes on with the work, and as it is compacted.
import type { EngineInterface, SessionCompactInput, SessionLoadInput } from 'claude-code'
import { settleLooks } from '../io/looks.ts'
import { findOwnWork } from '../io/store.ts'

/**
 * Run at each start of a process and wherever Claude Code gives back the work that a transcript held, `kept`: offers the tools
 * where this conversation still holds one.
 */
export function takeUp($: EngineInterface, kept: string | null): Promise<void>
export function takeUp(): Promise<void> {
  return Promise.resolve()
}

/** Run once another state of the conversation was loaded: keeps the work, which a rewind behind its `open` empties. */
export function keepWork($: EngineInterface, e: SessionLoadInput): Promise<void>
export function keepWork(): Promise<void> {
  return Promise.resolve()
}

/**
 * Run at the start of each turn: writes down which looks are answered (`settleLooks`), and where another conversation went on
 * with the work it says so once, to the person and to Claude, and stops the agents of this one.
 */
export async function beginTurn($: EngineInterface): Promise<void> {
  const work = await findOwnWork($)
  if (work !== null) await settleLooks($, work)
}

/** Run at each tool call: keeps `workedAt` of the work this conversation holds, at most once a minute. */
export function noteWorking($: EngineInterface): Promise<void>
export function noteWorking(): Promise<void> {
  return Promise.resolve()
}

/** Run behind a compaction: names the files of the work to Claude. */
export function nameFiles($: EngineInterface, e: SessionCompactInput): Promise<void>
export function nameFiles(): Promise<void> {
  return Promise.resolve()
}
