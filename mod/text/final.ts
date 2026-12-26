/** What is said at the end of a work of several sessions, and the line of figures at each ending. */
import { momentOf } from './week-stop.ts'

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const dayOf = (at: string): string => {
  const date = new Date(at)
  return `${String(date.getDate())} ${months[date.getMonth()] ?? ''}`
}

const nobody = 'Nobody reads the whole of this work once more, so no order was written:'

export const finalTexts = {
  // Why there is no last reading, for the coordinator
  oneSession: `${nobody} it was built in one session.`,
  noneThorough: `${nobody} none of its sessions went at the level "thorough".`,
  notLast:
    'Another session of this work is still planned, and whether the whole is read once more is settled at the end of the last ' +
    'one. No order was written.',
  lowered: `${nobody} the person set the level of its last session lower.`,
  proofsFirst: (count: number): string =>
    `${count === 1 ? 'One requirement of an earlier session has a command as its proof' : `${String(count)} requirements of earlier sessions have a command as their proof`}, ` +
    'and no accepted report says what running it on the final result gave. No order was written. Give the plan an item with ' +
    'a title, the field "stage" as "final", and "paths", "requirements" and "premises" each as an empty list, and call `brief` ' +
    'for it with the job `proof`, which writes these proofs into the order itself. Once that report is judged, make this call again.',

  /** Why the session stays open. */
  unread:
    'The whole work was not read once more by agents that built none of it. Call `review` with the stage `final`, which ' +
    'names what has to come before.',

  // In the order of its readers, who hold all of the work and not one session
  amendments: 'The amendments of the work:',
  noAmendment: 'No amendment was made in this work.',
  elsewhere: (paths: readonly string[]): string =>
    'No recorded change of this work touched these files. They come from other work, or from a change of this work that nobody ' +
    'recorded. Read each: what serves the request you judge like the rest, and what plainly belongs to other work you do not ' +
    `report as needless: ${paths.map((path) => `\`${path}\``).join(', ')}.`,

  // In the handback, for the person
  wishes: 'Everything you asked for',
  wish: (number: number, sentence: string, endings: readonly string[]): string =>
    `${String(number)}. "${sentence}": ${endings.join('; ')}.`,
  /** With `statements` where a sentence asked for things that ended differently. */
  ending: (ending: string, statements: readonly string[]): string =>
    statements.length === 0 ? ending : `${ending} (${statements.map((one) => one.replace(/\.$/, '')).join('; ')})`,
  /** Of a wish and of a complaint alike: behind a fault they told of, another word can read as if it still stood. */
  settled: 'settled',
  /** All but a last step was shown, which stands with what is the person's to do. */
  forLook: 'built, and waits for your own look, see below',
  unshown: 'built, but nobody could show yet that it works',
  changedSince: 'built, but changed in the plan since, and nobody could show yet that it does what was last agreed',
  unmet: 'not met as planned, see below',
  studied: 'looked into, but nobody has checked the answer yet',
  leftOut: (at: string): string => `left out, as you decided on ${dayOf(at)}`,
  leftOutFor: (reason: string): string => `left out: ${reason.replace(/\.$/, '')}`,
  passedOn: (holder: string): string => `left out here and passed on to ${holder === 'person' ? 'you' : holder}`,
  unbuilt: 'left out, since the work ended before it was built',
  /** For the coordinator, who alone knows where a person finds it. */
  sayWhere:
    'Claude: write behind each "settled" in a few plain words where the person sees it, keep every line and its order, and leave ' +
    'this line out.',

  figures: 'Figures',
  /**
   * `points` is `null` where either end was not read, or another week began in between. Claude Code gives whole percentages,
   * so a difference of none can be anything under one, and one of a single point anything under two.
   */
  share: (points: number | null): string =>
    points === null
      ? "Share of the week's Claude allowance used while this session ran: not measured."
      : `While this session ran, ${points < 2 ? `less than ${String(points + 1)}` : `about ${String(points)}`} % of the week's Claude allowance was used, by this session and by everything ` +
        'else you used Claude for meanwhile.',
  /** `isPaused` is whether a pause at the weekly stop lay ahead, which the end told did not count. */
  end: (told: string, ended: string, isPaused: boolean): string => {
    // From there on a weekday alone could be that of another week.
    const isFar = Math.abs(Date.parse(ended) - Date.parse(told)) >= 6 * 86_400_000
    const [forecast, real] = [told, ended].map((at) => momentOf(at, isFar ? `, ${dayOf(at)}, at ` : ' at '))
    return `The first time named for its end${isPaused ? ', without the pause at your weekly stop,' : ''} was ${String(forecast)}; it ended on ${String(real)}.`
  },
}

/** Each step, as the log and the stored report of a fault name it. */
export const askAboutFinal = 'see whether the whole work was read once more'
