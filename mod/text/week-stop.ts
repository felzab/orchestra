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

/** What happens at the reset, in the words the person reads. */
function whatFollows({ resetsAt, isNear, continueAfterReset }: After): string {
  if (resetsAt === null) return 'Type `/orchestra:start` once the week has begun anew.'
  const on = `on ${momentOf(resetsAt, ' at ')}`
  if (!isNear) return `Type \`/orchestra:start\` once the week has begun anew, ${on}.`
  return continueAfterReset
    ? `I go on by myself once the week has begun anew, ${on}. Say "wait for me" if you do not want that.`
    : `Type \`/orchestra:start\` once the week has begun anew, ${on}, or say now that I should go on by myself then.`
}

export const weekStopTexts = {
  /** The message on the stop. `wasReckoned` says that the person heard before that the rest would fit. */
  stopped: (share: number, stop: number, after: After, wasReckoned: boolean): string =>
    [
      ...(wasReckoned ? ['What is left takes more of the week than I reckoned.'] : []),
      `${String(share)} % of the week is used, and your stop is ${String(stop)} %, so no new agent starts, and what is left waits.`,
      whatFollows(after),
    ].join(' '),
  /** That the session goes on above the stop. `end` is the share it ends at at most. */
  goesOn: (share: number, stop: number, end: number): string =>
    `${String(share)} % of the week is used, and your stop is ${String(stop)} %. What is left should end at ${String(Math.ceil(end))} % at the most, so I finish it.`,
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
