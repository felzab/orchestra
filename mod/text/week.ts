// What is said of the person's stop for the week.
import type { PersonSettings } from '../core/settings.ts'
import { hasRoomForCheck, type WeekStand } from '../core/week-stop.ts'
import { raised } from './words.ts'

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The day and the time of a moment on this computer's clock, to the nearest minute, with `between` in the middle. */
export function momentOf(moment: string, between = ' '): string {
  const at = new Date(Math.round(Date.parse(moment) / 60_000) * 60_000)
  return `${days[at.getDay()] ?? ''}${between}${at.toTimeString().slice(0, 5)}`
}

/** In front of each prompt the program submits, which the person sees in the conversation. */
export const opening = 'Orchestra wrote this for Claude, not the person, who need do nothing.'

/** Whether it holds is settled before anything is said. */
type Stand = Omit<WeekStand, 'isHeld'>

export const onceAnew = (resetsAt: string | null): string =>
  `once the week has begun anew${resetsAt === null ? '' : `, on ${momentOf(resetsAt, ' at ')}`}`

/** For Claude, on words the person is offered. */
const forThisWork = (words: string, set: Partial<PersonSettings>): string =>
  `Where the person says ${words}, first call config with "set" as ${JSON.stringify(set)} and "forThisWork" as true: it holds for this work alone.`

/** Wherever the person is offered to run to the limit. */
export const onToLimit = forThisWork('"run to the limit"', { usageStopPercent: 100 })

/**
 * On what a going on by itself hangs, in the middle of a sentence: what waits for a reset lives in this run of Claude Code
 * alone, which the desktop app can end (docs/platform.md, D74).
 */
export const whileItRuns = 'if this computer is on and Claude Code still runs in this conversation; the desktop app can end it in a quiet one'
/** Behind the same on their phone, where what they can do has to come first. */
export const ifNot = 'If it does not, write a message: the computer was off, or the desktop app has ended Claude Code in the quiet conversation.'

/** What happens at the reset, in the words the person reads. */
function whatFollows({ resetsAt, continueAfterReset }: Stand): string {
  const write = `${raised(onceAnew(resetsAt))}, write me a message here and I go on`
  const closed = 'If this conversation is closed by then, type `/orchestra:start` in a new one.'
  if (resetsAt === null) return `${write}. ${closed}`
  return continueAfterReset
    ? `I go on by myself ${onceAnew(resetsAt)}, ${whileItRuns}. If nothing goes on then, write me a message here, or type \`/orchestra:start\` in a new conversation. Say "wait for me" if you do not want that.`
    : `${write}, or say now that I should go on by myself then, ${whileItRuns}. ${closed}`
}

/** What the person reads at the stop, and behind it what Claude does on each of the words it offers them. */
function message(work: string, stand: Stand): string {
  const { share, stop, resetsAt, continueAfterReset } = stand
  const isBelowLimit = share < 100
  const words = [
    `${String(share)} % of your weekly limit is used, and orchestra stops at ${String(stop)} %. So no new agent starts, and what is left of "${work}" waits.`,
    ...(isBelowLimit ? ['To go on now all the same, say "run to the limit".'] : []),
    whatFollows(stand),
  ].join(' ')
  const wait = continueAfterReset ? '"wait for me"' : 'that you should go on by yourself then'
  return [
    `"${words}"`,
    ...(isBelowLimit ? [onToLimit] : []),
    ...(resetsAt === null ? [] : [forThisWork(wait, { continueAfterReset: !continueAfterReset })]),
  ].join(' ')
}

/** For Claude. The check needs a commit, and the work that it finds undone waits. */
const checkFirst = (stand: Stand): readonly string[] =>
  hasRoomForCheck(stand) ? ['Where the work is built to its end, send its check first: that one still goes out.'] : []

export const weekTexts = {
  /**
   * For the conversation while its turn runs. Where the reply that brought the figure was the turn's last, it is read in the
   * next one, which may begin with the person's word or after the reset.
   */
  stopBuilding: (work: string, stand: Stand): string =>
    [
      `Unless the person has just said "run to the limit" or the week has begun anew since, commit what stands, end this turn, and tell them, in these words: ${message(work, stand)}`,
      ...checkFirst(stand),
    ].join(' '),
  /** The refusal of an agent, for a conversation that had no message on the stop yet. */
  held: (work: string, stand: Stand): string =>
    [
      `The week holds new agents, so this one did not start. Commit what stands, end this turn, and tell the person, in these words: ${message(work, stand)}`,
      ...checkFirst(stand),
    ].join(' '),
  /** The same for one that had it. */
  stillHeld: (stand: Stand): string =>
    [
      `The week still holds new agents, so this one did not start: ${String(stand.share)} % is used and the person's stop is ${String(stand.stop)} %. Say so in this reply, and that it starts ${onceAnew(stand.resetsAt)}${stand.share < 100 ? ', or now where they say "run to the limit"' : ''}.`,
      ...(stand.share < 100 ? [onToLimit] : []),
      ...checkFirst(stand),
    ].join(' '),
  /** Below the stop, once the week has begun anew. */
  waits:
    'The week has begun anew, and new agents start once the person has written a message, so this one did not. End this turn and tell them so.',

  /** On the phone of a person who is away, where a longer one is cut off before what they can do. */
  phone: (work: string, { share, stop, resetsAt, continueAfterReset }: Stand): string => {
    if (share < stop) return 'The week has begun anew, and what is left waits for you: write a message and I go on.'
    const nothing = `Nothing new starts in "${work}"`
    const reached = share < 100 ? `your weekly stop of ${String(stop)} % is reached` : 'your weekly limit is reached'
    if (continueAfterReset && resetsAt !== null)
      return `${nothing}: ${reached}. It goes on by itself ${onceAnew(resetsAt)}. ${ifNot}`
    return share < 100
      ? `${nothing}: ${reached}. Open the conversation to say how it goes on.`
      : `${nothing}: ${reached}. ${raised(onceAnew(resetsAt))}, a message of yours lets it go on.`
  },

  /** The prompt after the reset, where the work goes on by itself. */
  begun: "The week has begun anew, and by the person's setting the work goes on by itself. It has not ended: go on with it now to its end, unless the person has said otherwise since. Where all that is left waits for them, end the turn.",
}

/** What the person reads of paid use above the weekly limit, which Claude Code calls usage credits, or extra usage. */
export const creditTexts = {
  question: (resetsAt: string | null): string =>
    [
      'Extra usage. Usage credits, also called extra usage, are switched on for your account. Once your weekly limit is reached, Claude can go on with them, and that is billed on top of your plan.',
      `An example: the limit is reached at 2 in the morning with much still to do. If orchestra stops there, an agent already at work still finishes, which can cost a little extra, and the rest waits until the week begins anew${resetsAt === null ? '' : ` on ${momentOf(resetsAt, ' at ')}`}. If it goes on, it works until everything is done or the credits are used up.`,
      'What should it do at 100 %? Your answer counts for this work alone.',
    ].join('\n\n'),
  stop: 'Stop at 100 % (Recommended)',
  goOn: 'Go on with extra usage',

  // The reply
  goesOn: 'Once the weekly limit is reached, this work goes on with extra usage, as the person has just chosen.',
  stops: 'The work stops at 100 %, since the person did not choose to go on with extra usage.',
  /** Typed in place of an option. `words` stand on one line. */
  ownWords: (words: string): string =>
    `The work stops at 100 %. The person answered in their own words: "${words}". If that is a yes to extra usage, have them say "run to the limit" again and choose it.`,
  away: 'The work stops at 100 %. Extra usage is switched on for your account: once you are back, say "run to the limit" again, and I ask whether to go on with it.',
  unread: 'I could not read whether extra usage is switched on for your account, so the work stops at 100 %.',
}
