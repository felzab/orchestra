// The stop at the person's share of the week, and the going on after it.
import type { EngineInterface, SessionMeasureInput, TurnCompleteInput } from 'claude-code'

/** Run where a window of the account's has moved, in a conversation that is offered the tools: tells Claude once to stop building. */
export function noteWeek($: EngineInterface, e: SessionMeasureInput): Promise<void>
export function noteWeek(): Promise<void> {
  return Promise.resolve()
}

/** Run at each prompt of the person's own, which lets the work go on in a new week. */
export function liftWeek($: EngineInterface): Promise<void>
export function liftWeek(): Promise<void> {
  return Promise.resolve()
}

/** Run at the end of each turn: sets the timer that goes on after the reset. */
export function waitForReset($: EngineInterface, e: TurnCompleteInput): Promise<void>
export function waitForReset(): Promise<void> {
  return Promise.resolve()
}
