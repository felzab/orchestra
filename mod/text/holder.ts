// What a person reads where another conversation is named in their folder.
import type { Unreadable } from '../core/types.ts'
import { howToMend } from './work.ts'

export const inConversation = (title: string | null): string => (title === null ? 'another conversation' : `'${title}'`)

export const moment = (at: string): string => `on ${at.slice(0, 10)} at ${at.slice(11, 16)}`

const ago = (minutes: number): string => {
  if (minutes === 0) return 'less than a minute ago'
  return minutes === 1 ? '1 minute ago' : `${String(minutes)} minutes ago`
}

const helpersAtWork = (names: readonly string[]): string =>
  `${String(names.length)} of its helpers ${names.length === 1 ? 'is' : 'are'} still at work: ${names.join(', ')}. ` +
  'What they have not saved in git stays in their own copies and is not part of the work.'

export interface LastWork {
  readonly work: string
  readonly title: string | null
  /** The `at` of its last log line, or `null` where none can be read. */
  readonly at: string | null
  /** The helpers that had not reported. */
  readonly helpers: readonly string[]
  /** Whether another work is begun in its folder. */
  readonly staysUnfinished: boolean
}

/** Nothing is known of whether its window is open, and it hears of this at its next message or turn. */
const thenStops = 'If that conversation is still open, it finishes what it is doing now and then stops.'

export const holderStrings = {
  goOnHere: 'Go on here',
  leaveIt: 'Leave it there',

  question: (work: string, title: string | null, minutes: number, helpers: readonly string[]): string =>
    `'${work}' was last worked on in ${inConversation(title)}, ${ago(minutes)}. Go on here instead? ` +
    `${thenStops} Nothing it has saved is lost.` +
    (helpers.length === 0 ? '' : ` ${helpersAtWork(helpers)}`),

  goesOnThere: (work: string, title: string | null): string =>
    `'${work}' stays with ${inConversation(title)}. Nothing was changed.`,
  ownFolder: "For a different piece of work, the Worktree switch in Claude Code's app gives it a folder of its own.",
  yourWords: (words: string): string => `You answered: "${words}". Type /orchestra:start to be asked again.`,
  /** Stands behind the question itself, which nobody may have seen. */
  noAnswer:
    "The question got no answer, so nothing was changed. Type /orchestra:start to be asked again. If you saw no question, Claude Code is in don't-ask mode, so choose another mode first.",

  lastWorkedOn: ({ work, title, at, helpers, staysUnfinished }: LastWork): string => {
    const when = at === null ? 'at a time that cannot be read' : moment(at)
    return (
      `'${work}' was last worked on in ${inConversation(title)} ${when}. ${thenStops}` +
      (staysUnfinished ? ' That work stays as it is, unfinished.' : '') +
      (helpers.length === 0 ? '' : ` These helpers had not reported: ${helpers.join(', ')}.`)
    )
  },

  declined: (title: string | null): string =>
    `The work in this folder was last worked on in ${inConversation(title)}. ` +
    'Type /orchestra:start there or here to go on.',
  /** For a conversation that was replaced, where the session of the other one has ended. */
  gaveUp: (work: string, title: string | null): string =>
    `This conversation gave up the folder when '${work}' went on in ${inConversation(title)}. ` +
    'Type /orchestra:start to go on here.',
  oneConversation:
    'If that is an earlier call of the same script, pass --resume <session-id> with the id of that call, since a script makes all its calls in one conversation.',

  /** For a file a later orchestra wrote, `reason` is the whole sentence. */
  shut: ({ path, cause, reason }: Unreadable): string =>
    cause === 'newer'
      ? reason
      : `Whether another conversation works in this folder is not known, since ${path} cannot be read: ${reason}. ` +
        `Nothing was changed.${cause === 'held' ? ' Try again in some minutes.' : ''}`,
  brokenWork: (work: string, { path, reason }: Unreadable): string =>
    `Nobody can go on with '${work}', since ${path} cannot be read: ${reason}. ` + `Nothing was changed. ${howToMend}.`,
  damaged: ({ path, reason }: Unreadable): string =>
    `Which conversation works in this folder is not known, since ${path} cannot be read: ${reason}. ` +
    'Nothing was changed. Type /orchestra:start to go on here.',
}
