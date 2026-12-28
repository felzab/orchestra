import { aroundOffer, momentOf, type Share } from './week-stop.ts'

const say = 'Say in the question "Shall I build this?"'

export const startWeekTexts = {
  /** Where the week stands close below the person's stop. */
  near: (share: number, stop: number): string =>
    `${say}: "No new work begins once ${String(stop)} % of your weekly limit is used; ${String(share)} % is used now. To change that, type \`/orchestra:setup\`."`,
  /** Where the message on the stop is due, which then comes here alone. */
  stopped: (message: string, stand: Share): string =>
    aroundOffer(`Tell the person in the reply that ends this turn, in these words: "${message}"`, stand),
  /** Where it stands at the stop or above it otherwise, and no new agent starts. */
  reached: (share: number, stop: number, resetsAt: string | null): string => {
    const until = resetsAt === null ? 'the week begins anew' : momentOf(resetsAt, ' at ')
    return `${say}: "${String(share)} % of your weekly limit is used, and no new work begins from ${String(stop)} % on, so no new agent starts before ${until}. To change that, type \`/orchestra:setup\`."`
  },
  noLimit:
    `${say}: "No usage limit is read on this account, so nothing stops by itself; a spending limit is set with your provider." Give there how many agents you expect and their model too.`,
}
