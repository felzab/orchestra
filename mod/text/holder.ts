// What a person reads where another conversation is named in their folder.
import type { Unreadable } from '../core/types.ts'
import { howToMend } from './work.ts'

export const inConversation = (title: string | null): string =>
  title === null ? 'another conversation' : `the conversation '${title}'`

export const moment = (at: string): string => `on ${at.slice(0, 10)} at ${at.slice(11, 16)}`

const when = (at: string | null): string => (at === null ? 'at a time that cannot be read' : moment(at))

/** What Claude Code said of the other conversation, or `unknown` where it gave no answer. */
export type Stand = 'busy' | 'waiting' | 'unknown'

const stands: Readonly<Record<Stand, string>> = {
  busy: 'Claude is at work there right now.',
  waiting: 'Claude waits there for an answer from you.',
  unknown: 'Whether Claude is still at work there is not known.',
}

const checkAgain = 'A check they had begun is made again when that work goes on.'

export interface AtWork {
  readonly work: string
  readonly title: string | null
  readonly stand: Stand
  /** The agents at work there. */
  readonly helpers: readonly string[]
  /** Whether something new is to begin here. */
  readonly isNew: boolean
}

export interface LastWork {
  readonly work: string
  readonly title: string | null
  /** The `at` of its last log line, or `null` where none can be read. */
  readonly at: string | null
  /** The agents that had not reported. */
  readonly helpers: readonly string[]
}

/** Nothing is known of whether its window is open, and it hears of this at its next message or turn. */
const thenStops = 'If that conversation is still open, it finishes what it is doing now and then stops.'

export const holderStrings = {
  goOnHere: 'Go on here',
  leaveIt: 'Leave it there',

  question: ({ work, title, stand, helpers, isNew }: AtWork): string =>
    [
      `'${work}' was last worked on in ${inConversation(title)}. ${stands[stand]}`,
      'If you go on here, that conversation finishes what it is doing now and then stops. Nothing it has saved is lost.',
      ...(helpers.length === 0 ? [] : [`Its agents stop too: ${helpers.join(', ')}. ${checkAgain}`]),
      isNew ? `${holderStrings.ownFolder} Go on here all the same?` : 'Go on here?',
    ].join(' '),

  goesOnThere: (work: string, title: string | null): string =>
    `'${work}' stays with ${inConversation(title)}. Nothing was changed.`,
  ownFolder:
    'For a different piece of work, open a conversation with a folder of its own: switch on Worktree in ' +
    "Claude Code's app, or start `claude --worktree <name>` in a terminal.",
  yourWords: (words: string): string => `You answered: "${words}". Type /orchestra:start to be asked again.`,

  lastWorkedOn: ({ work, title, at, helpers }: LastWork): string =>
    `'${work}' was last worked on in ${inConversation(title)} ${when(at)}. ${thenStops}` +
    (helpers.length === 0
      ? ''
      : ` These agents had not reported: ${helpers.join(', ')}.`),
  /** After a `/clear`, for new work too: nothing is left to close, and the agents are named elsewhere. */
  cleared: (work: string, at: string | null): string =>
    `'${work}' was last worked on ${when(at)}, in the conversation you cleared here.`,

  declined: (title: string | null): string =>
    `The work in this folder was last worked on in ${inConversation(title)}. ` +
    'Type /orchestra:start there or here to go on.',
  /** For a conversation that was replaced, where the session of the other one has ended. */
  gaveUp: (work: string, title: string | null): string =>
    `This conversation gave up the folder when '${work}' went on in ${inConversation(title)}. ` +
    'Type /orchestra:start to go on here.',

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
