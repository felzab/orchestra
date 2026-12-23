// What the coordinator reads where the week holds an agent back.
import { momentOf } from './week-stop.ts'

export const weekHoldTexts = {
  /** At or above the stop. `agent` is the agent's name, or "it". */
  held: (agent: string, share: number, stop: number, resetsAt: string | null): string =>
    [
      `${String(share)} % of the week is used and the person's stop is ${String(stop)} %, so ${agent} waits in the ledger;`,
      `orchestra names it once the week lets new agents start again${resetsAt === null ? '' : `; it begins anew on ${momentOf(resetsAt, ' at ')}`}.`,
      'Let the agents that run finish and land their work: once none runs, orchestra gives you the message for the person. It does so once: where they heard it before, tell them yourself in this reply that the week still holds new agents, and until when.',
    ].join(' '),
  /** Below the stop, once the week has begun anew. */
  waits: (agent: string): string =>
    `The week has begun anew, and new agents go out once the person has written a message, so ${agent} waits in the ledger; orchestra names it then.`,
}
