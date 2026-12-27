import { momentOf } from './week-stop.ts'

/** A work without a plan has no playback, and says it in the one question before it is built. */
const say = 'Say in the playback, or in the question "Shall I build this?"'

export const startWeekTexts = {
  /** Where the week stands close below the person's stop. */
  near: (share: number, stop: number): string =>
    `${say}: "No new work begins once ${String(stop)} % of your weekly limit is used; ${String(share)} % is used now. To change that, type \`/orchestra:setup\`."`,
  /** Where the message on the stop is due, which then comes here alone. */
  stopped: (message: string): string => `Tell the person in the reply that ends this turn, in these words: "${message}"`,
  /** Where it stands at the stop or above it otherwise. `isHeld` says that no new agent starts. */
  reached: (share: number, stop: number, resetsAt: string | null, isHeld: boolean): string => {
    const until = resetsAt === null ? 'the week begins anew' : momentOf(resetsAt, ' at ')
    const follows = isHeld ? `so no new agent starts before ${until}` : 'but what is left of this session still goes out'
    return `${say}: "${String(share)} % of your weekly limit is used, and no new work begins from ${String(stop)} % on, ${follows}. To change that, type \`/orchestra:setup\`."`
  },
  noLimit:
    `${say}: "No usage limit is read on this account, so nothing stops by itself; a spending limit is set with your provider." Give there how many agents you expect and the model for each job too.`,
}
