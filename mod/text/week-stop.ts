// What is said of the person's stop for the week as a turn ends: the message on the stop, and what goes on after the reset.
import type { Waiting } from '../core/due.ts'
import { timeAt } from '../core/time.ts'
import { dueTexts, opening } from './due.ts'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The day and the time of a reset on this computer's clock, to the nearest minute, with `between` in the middle. */
export function momentOf(resetsAt: string, between = ' '): string {
  const at = Math.round(Date.parse(resetsAt) / 60_000) * 60_000
  return `${days[new Date(at).getDay()] ?? ''}${between}${timeAt(at).slice(11, 16)}`
}

/** How a sentence on the reset opens. */
export const onceAnew = (resetsAt: string | null): string =>
  `Once the week has begun anew${resetsAt === null ? '' : `, on ${momentOf(resetsAt, ' at ')}`}`

/** When the week begins anew, and whether the session then goes on by itself. */
export interface After {
  readonly resetsAt: string | null
  /** Whether the reset lies at most 24 hours ahead. */
  readonly isNear: boolean
  readonly continueAfterReset: boolean
}

const used = (share: number): string => `${String(share)} % of your weekly limit is used`

/**
 * What happens at the reset, in the words the person reads. A message here is the one way on, as every other sentence on the
 * stop says, and the command is for a conversation that was closed.
 */
function whatFollows({ resetsAt, isNear, continueAfterReset }: After): string {
  const write = `${onceAnew(resetsAt)}, write me a message here and I go on`
  const closed = 'If this conversation is closed by then, type `/orchestra:start` in a new one.'
  if (resetsAt === null || !isNear) {
    const isFar = resetsAt !== null && continueAfterReset
    return `${write}.${isFar ? ' That is more than a day away, so I do not go on by myself.' : ''} ${closed}`
  }
  // The timer lives in this run of Claude Code alone.
  return continueAfterReset
    ? `I go on by myself once the week has begun anew, on ${momentOf(resetsAt, ' at ')}, if this computer is on and this conversation still open then. If not, write me a message here, or type \`/orchestra:start\` in a new conversation. Say "wait for me" if you do not want that.`
    : `${write}, or say now that I should go on by myself then, for which this computer has to stay on and this conversation open. ${closed}`
}

export const weekStopTexts = {
  /** The message on the stop. `wasReckoned` says that the person heard before that the rest would fit. */
  stopped: (share: number, stop: number, after: After, wasReckoned: boolean): string =>
    [
      ...(wasReckoned ? ['The week has filled up faster than I reckoned.'] : []),
      `${used(share)}, and orchestra stops at ${String(stop)} %. So no new agent starts, and the rest of the work waits.`,
      ...(share < 100 ? ['To go on now all the same, say "run to the limit".'] : []),
      whatFollows(after),
    ].join(' '),
  /** That the session goes on above the stop. `end` is the share it ends at at most. */
  goesOn: (share: number, stop: number, end: number): string =>
    `${used(share)}, and your stop is ${String(stop)} %. If nothing else uses Claude meanwhile, the rest should bring the ` +
    `week to ${String(Math.ceil(end))} % at the most, so I finish it.`,
  /** Below the stop, once the week has begun anew, for a person who had no message on the stop. */
  waits: 'The week has begun anew, and what is left waits for you: write a message and I go on.',
  /** On the phone of a person who is away, where a longer one is cut off before what they can do. */
  phone: (
    work: string,
    { share, stop, resetsAt }: { readonly share: number; readonly stop: number; readonly resetsAt: string | null },
    isByItself: boolean,
  ): string => {
    if (share < stop) return weekStopTexts.waits
    const nothing = `Nothing new starts in "${work}"`
    if (isByItself && resetsAt !== null) {
      const why = share < 100 ? `your weekly stop of ${String(stop)} % is reached` : 'your weekly limit is reached'
      return `${nothing}: ${why}. It goes on by itself on ${momentOf(resetsAt, ' at ')}, if this computer is on and the conversation open.`
    }
    if (share < 100) return `${nothing}: your weekly stop of ${String(stop)} % is reached. Open the conversation to say how it goes on.`
    return `${nothing}: your weekly limit is reached. ${onceAnew(resetsAt)}, a message of yours lets it go on.`
  },
  /** For the coordinator, around a message it passes on. */
  passOn: (message: string): string => `Tell the person, in these words: "${message}"`,
  /**
   * For a conversation that builds by itself, while its turn runs. Where the reply that brought the figure was the turn's
   * last, it is read in the next one, which may begin with their word or after the reset.
   */
  stopBuilding: (message: string): string =>
    `Unless the person has just said "run to the limit" or the week has begun anew since, commit what stands, end this turn, and tell them, in these words: "${message}"`,
  /** For the same conversation after the reset, where nothing else waited. */
  goOn: 'This work has not ended: go on with it now to its end. Where all that is left waits for the person, end the turn.',
  /** After the reset, where the session goes on by itself, with what waited for it. */
  begun: ({ entries, items, others }: Waiting): string =>
    [
      `${opening} The week has begun anew, and by the person's setting the work goes on by itself.`,
      ...(entries.length === 0
        ? []
        : ['These waited for it; make each again now:', ...entries.map(({ id, text }) => `- ${id}: ${text}`)]),
      ...(items.length === 0 ? [] : [dueTexts.ready(items)]),
      ...others,
    ].join('\n'),
}

/** The step of the timer, as a fault names it. */
export const goOnStep = 'go on after the reset of the week'
