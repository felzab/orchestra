// What the coordinator reads where the week holds an agent back.
import { momentOf } from './week-stop.ts'

export const weekHoldTexts = {
  /**
   * At or above the stop. `agent` is the agent's name, or "it". What the person is told of it stands in the message at the
   * turn's end alone, since they would otherwise read the same twice, with two ways on.
   */
  held: (agent: string, share: number, stop: number, resetsAt: string | null): string =>
    [
      `${String(share)} % of the week is used and the person's stop is ${String(stop)} %, so ${agent} waits in the ledger;`,
      `orchestra names it once the week lets new agents start again${resetsAt === null ? '' : `; it begins anew on ${momentOf(resetsAt, ' at ')}`}.`,
      'Do not tell the person of this in your reply, nor name them a way on: as this turn ends, orchestra gives you the message for them, which says both.',
      `While another agent still runs, let it finish and land its work: the message then comes once none runs, and until then you say only that ${agent} waits.`,
      `Where you gave them that message before, it does not come again: say in this reply that the week still holds new agents, and until when${share < 100 ? ', and that "run to the limit" lets them start now all the same' : ''}.`,
    ].join(' '),
  /** Below the stop, once the week has begun anew. */
  waits: (agent: string): string =>
    `The week has begun anew, and new agents go out once the person has written a message, so ${agent} waits in the ledger; orchestra names it then.`,
}
