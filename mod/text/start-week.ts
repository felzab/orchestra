import { momentOf } from './week-stop.ts'

export const startWeekTexts = {
  /** Where the week stands close below the person's stop. */
  near: (share: number, stop: number): string =>
    `Say in the playback: "New work stops once ${String(stop)} % of the week's allowance is used; ${String(share)} % is used now. \`/orchestra:setup\` changes it."`,
  /** Where the message on the stop is due, which then comes here alone. */
  stopped: (message: string): string => `Tell the person in the reply that ends this turn, in these words: "${message}"`,
  /** Where it stands at the stop or above it otherwise. `isHeld` says that no new agent starts. */
  reached: (share: number, stop: number, resetsAt: string | null, isHeld: boolean): string => {
    const until = resetsAt === null ? 'the week begins anew' : momentOf(resetsAt, ' at ')
    const follows = isHeld ? `so no new agent starts before ${until}` : 'but what is left of this session still goes out'
    return `Say in the playback: "${String(share)} % of the week's allowance is used, and new work stops at ${String(stop)} %, ${follows}. \`/orchestra:setup\` changes it."`
  },
  noLimit:
    'Say in the playback: "No usage limit is read on this account, so nothing stops by itself; a spending limit is set with your provider." Give there how many agents you expect and the model for each job too.',
}
