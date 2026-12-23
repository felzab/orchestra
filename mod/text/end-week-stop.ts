import { momentOf } from './week-stop.ts'

export const endWeekStopTexts = {
  /** Behind how the next session begins, where the week stands at or above the person's stop. */
  waits: (share: number, stop: number, resetsAt: string | null): string =>
    `The week stands at ${String(share)} %, ${share > stop ? 'above your stop of' : 'which is your stop of'} ${String(stop)} %, so new agents would wait until ${resetsAt === null ? 'it begins anew' : momentOf(resetsAt)}.`,
}

/** The name of the part, as a fault gives it. */
export const endWeekStopStep = 'how the week stands for the next session'
