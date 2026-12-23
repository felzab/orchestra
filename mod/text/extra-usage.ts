// What the person reads of usage credits, which are also called extra usage.
import { momentOf } from './week-stop.ts'

export const extraUsageTexts = {
  question: (resetsAt: string | null): string =>
    [
      "Extra usage. Usage credits, also called extra usage, are switched on for your account. When the week's allowance is used up, Claude can go on with them, and that is billed on top of your plan.",
      `An example: the allowance runs out at 2 in the morning with five tasks still to do. If orchestra stops there, the agents already at work still finish, which can cost a little extra, and the rest waits until the week begins anew${resetsAt === null ? '' : ` on ${momentOf(resetsAt, ' at ')}`}. If it goes on, it works until everything is done or the credits are used up.`,
      'What should it do at 100 %? Your answer counts for this session alone.',
    ].join('\n\n'),
  stop: 'Stop at 100 % (Recommended)',
  goOn: 'Go on with extra usage',

  // The reply
  goesOn: "Once the week's allowance is used up, this session goes on with extra usage, as the person has just chosen.",
  stops: 'New agents wait at 100 %, since the person did not choose to go on with extra usage.',
  /** Typed in place of an option. `words` stand on one line. */
  ownWords: (words: string): string =>
    `New agents wait at 100 %. The person answered in their own words: "${words}". If that is a yes to extra usage, have them say "run to the limit" again and choose it.`,
  away: 'New agents wait at 100 %. Extra usage is switched on for your account: once you are back, say "run to the limit" again, and I ask whether to go on with it.',
  unread: 'I could not read whether extra usage is switched on for your account, so new agents wait at 100 %.',
}
