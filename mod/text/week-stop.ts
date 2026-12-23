// What is said of the person's stop for the week as a turn ends: the message on the stop, and what goes on after the reset.
import type { LedgerEntry } from '../core/records.ts'
import { timeAt } from '../core/time.ts'
import { dueTexts } from './due.ts'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The day and the time of a reset on this computer's clock, to the nearest minute, with `between` in the middle. */
export function momentOf(resetsAt: string, between = ' '): string {
  const at = Math.round(Date.parse(resetsAt) / 60_000) * 60_000
  return `${days[new Date(at).getDay()] ?? ''}${between}${timeAt(at).slice(11, 16)}`
}

/** When the week begins anew, and whether the session then goes on by itself. */
export interface After {
  readonly resetsAt: string | null
  /** Whether the reset lies at most 24 hours ahead. */
  readonly isNear: boolean
  readonly continueAfterReset: boolean
}

const opening = 'Orchestra wrote this for Claude, not the person, who need do nothing.'

const used = (share: number): string => `${String(share)} % of this week's Claude allowance is used`

/** What happens at the reset, in the words the person reads. */
function whatFollows({ resetsAt, isNear, continueAfterReset }: After): string {
  if (resetsAt === null) return 'Type `/orchestra:start` once the week has begun anew.'
  const on = `on ${momentOf(resetsAt, ' at ')}`
  const start = `Type \`/orchestra:start\` once the week has begun anew, ${on}`
  if (!isNear) {
    return `${start}.${continueAfterReset ? ' That is more than a day away, so I do not go on by myself.' : ''}`
  }
  // The timer lives in this run of Claude Code alone.
  return continueAfterReset
    ? `I go on by myself once the week has begun anew, ${on}, if this computer is on and this conversation still open then. If not, type \`/orchestra:start\`. Say "wait for me" if you do not want that.`
    : `${start}, or say now that I should go on by myself then, for which this computer has to stay on and this conversation open.`
}

export const weekStopTexts = {
  /** The message on the stop. `wasReckoned` says that the person heard before that the rest would fit. */
  stopped: (share: number, stop: number, after: After, wasReckoned: boolean): string =>
    [
      ...(wasReckoned ? ['What is left takes more of the week than I reckoned.'] : []),
      `${used(share)}, and orchestra stops at ${String(stop)} %. So no new agent starts, and the rest of the work waits.`,
      ...(share < 100 ? ['To go on now all the same, say "run to the limit".'] : []),
      whatFollows(after),
    ].join(' '),
  /** That the session goes on above the stop. `end` is the share it ends at at most. */
  goesOn: (share: number, stop: number, end: number): string =>
    `${used(share)}, and your stop is ${String(stop)} %. The rest should bring the week to ${String(Math.ceil(end))} % at the most, so I finish it.`,
  /** Below the stop, once the week has begun anew, for a person who had no message on the stop. */
  waits: 'The week has begun anew, and what is left waits for you: write a message and I go on.',
  /** On the phone of a person who is away, where a longer one is cut off before what they can do. */
  phone: (
    work: string,
    { share, stop, resetsAt }: { readonly share: number; readonly stop: number; readonly resetsAt: string | null },
  ): string => {
    if (share < stop) return weekStopTexts.waits
    const nothing = `Nothing new starts in "${work}"`
    if (share < 100) return `${nothing}: your weekly stop of ${String(stop)} % is reached. Open the conversation to say how it goes on.`
    const anew = resetsAt === null ? '' : ` The week begins anew on ${momentOf(resetsAt, ' at ')}.`
    return `${nothing}: this week's Claude allowance is used up.${anew}`
  },
  /** For the coordinator, around a message it passes on. */
  passOn: (message: string): string => `${opening} Tell the person, in these words: "${message}"`,
  /** After the reset, where the session goes on by itself. `entries` waited for it, and `items` can begin. */
  begun: (entries: readonly Pick<LedgerEntry, 'id' | 'text'>[], items: readonly string[]): string =>
    [
      `${opening} The week has begun anew, and by the person's setting the work goes on by itself.`,
      ...(entries.length === 0
        ? []
        : ['These waited for it; make each again now:', ...entries.map(({ id, text }) => `- ${id}: ${text}`)]),
      ...(items.length === 0 ? [] : [dueTexts.ready(items)]),
    ].join('\n'),
}

/** The step of the timer, as a fault names it. */
export const goOnStep = 'go on after the reset of the week'
