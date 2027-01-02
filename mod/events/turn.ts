// The turn of the main conversation that began last. It may have ended since.
import type { TurnStartInput } from 'claude-code'

let turn = ''

export function noteTurn({ agentId, turnId }: TurnStartInput): void {
  if (agentId === undefined) turn = turnId
}

export const turnNow = (): string => turn
