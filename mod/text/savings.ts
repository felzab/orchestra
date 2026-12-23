// What the coordinator reads of a session that takes more than it needs.
import { listed } from './stop.ts'

const times = (ratio: number, what: string): string => `${ratio.toFixed(1)} times the ${what}`

/** Each names what was seen, in which job or parts, and the one step to take. */
export const wasteTexts = {
  /** Each ratio is `null` where it is no sign. */
  dear: (job: string, { minutes, use }: { readonly minutes: number | null; readonly use: number | null }, calls: number): string => {
    const taken = [minutes === null ? [] : times(minutes, 'minutes'), use === null ? [] : times(use, 'usage')].flat()
    return (
      `An agent with the job ${job} takes ${listed(taken)} that one took in the session before, and ` +
      `${String(calls)} more are still to go out. Look for the cause in their reports and change the orders still to come, ` +
      'without taking away a check, a review or a reading.'
    )
  },
  grown: (before: number, now: number, items: readonly string[]): string =>
    `The plan has grown from ${String(before)} parts to ${String(now)}, and ${listed(items)} ` +
    `${items.length === 1 ? 'rests' : 'rest'} on derived requirements alone. Decide for each whether it repairs something, is ` +
    'needed, or is for the person to decide, and ask them about those of the last kind.',
}
