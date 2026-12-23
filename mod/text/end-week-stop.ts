import { momentOf } from './week-stop.ts'

export const endWeekStopTexts = {
  /** Behind how the next session begins, where the week stands at or above the person's stop. */
  waits: (next: string, share: number, stop: number, resetsAt: string | null): string =>
    `${String(share)} % of this week's Claude allowance is used, and your stop is ${String(stop)} %. If you start ` +
    `\`${next}\` before ${resetsAt === null ? 'the week begins anew' : momentOf(resetsAt)}, its agents cannot start before then` +
    `${share < 100 ? ', unless you say "run to the limit" there' : ''}.`,
}

/** The name of the part, as a fault gives it. */
export const endWeekStopStep = 'how the week stands for the next session'
