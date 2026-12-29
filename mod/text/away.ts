// What the person and Claude read while the person is away: as they leave, where something is held for them, on their
// phone, and as they are back.
import { inConversation } from './holder.ts'
import { momentOf } from './week-stop.ts'

const counted = (count: number, one: string, many: string): string =>
  count === 1 ? `1 ${one}` : `${String(count)} ${many}`

/** On one line, and no longer than a line of a phone can hold twice. What tells two calls apart stands at their end. */
const short = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 29)}…${line.slice(-50)}` : line
}

/** By the operation that the button calls, and in the words that stand on it. */
const button = { away: "I'm leaving", back: "I'm back" } as const
/** A clause for the middle of a sentence. The command is named too, since not every surface draws the button. */
const howBack = `press "${button.back}" above the message box or type /orchestra:back`

/** The button calls `back` by now, so it cannot say so once more. */
const toAuto = 'Switch to auto mode now, and then type /orchestra:away once more: Claude then takes up what did not run meanwhile.'
const asksForAll = `In this mode Claude can change no file until you are back, so hardly anything goes on. ${toAuto}`

/** Typed a second time, that command ends the connection again. */
const toHear =
  'To hear on your phone when nothing goes on without you takes two steps. First type /remote-control, unless this conversation is on your phone already.'
/** Else they find out only once they are back that nothing went on. */
const needs =
  'Keep this computer on and awake, and this conversation open: otherwise Claude and its agents stop, and nothing goes on until you are back.'
const inTerminal = 'in a terminal, type /config and switch on "Push when Claude decides"'
const byClaude =
  'say to Claude: "Let Claude send messages to my phone." Claude then sets agentPushNotifEnabled to true in your Claude Code settings.'

/** Nothing says that it holds in the desktop app: https://code.claude.com/docs/en/interactive-mode, "Start a wait yourself" */
const afterLimit =
  'Outside the desktop app Claude Code does not go on by itself after your five-hour limit while /remote-control is on: a message of yours after the reset lets it go on.'

/** A permission prompt that was refused, with how often it came. */
export interface RefusedPrompt {
  readonly tool: string
  readonly about: string
  readonly count: number
}

const refused = (prompts: readonly RefusedPrompt[], more: number): string =>
  [
    ...prompts.map(({ tool, about, count }) => `${tool} (${short(about)})${count === 1 ? '' : `, ${String(count)} times`}`),
    ...(more === 0 ? [] : [`and ${counted(more, 'other', 'others')}`]),
  ].join('; ')

export const awayTexts = {
  button,
  /** Behind the answer to words typed after one of the two commands. */
  howToType: (command: keyof typeof button): string =>
    `Type /orchestra:${command} alone, and write what you want to say besides as a message.`,

  // The answer as they leave. The button shows each paragraph as a line, which shows the signs of Markdown as they are.
  goesOn: `You count as away now. The work goes on, and what is finished is kept in Git. ${needs}`,
  /** In a session without a Git branch, such as one that researches. */
  goesOnKept: `You count as away now. The work goes on, and what is finished is kept for you. ${needs}`,
  goesOnBetween: 'You count as away now. No session is open, so nothing runs until you are back.',
  /** At the weekly stop. `isByItself` says that the session goes on after the reset without a message of theirs. */
  goesOnHeld: (resetsAt: string | null, isByItself: boolean): string => {
    const once = `once the week has begun anew${resetsAt === null ? '' : `, on ${momentOf(resetsAt, ' at ')}`}`
    const follows = isByItself
      ? `It goes on by itself ${once}, if this computer is on and this conversation still open then.`
      : `It waits for a message of yours ${once}.`
    return `You count as away now. Agents at work now finish, and your weekly stop holds the rest back. ${follows}`
  },
  goesOnStopped: 'You count as away now. Your stop still stands, so nothing new starts until you go on.',
  /** Where Claude Code brings no permission prompt to orchestra, as on a Team or Enterprise sign-in. */
  heldQuestions:
    "Every question to you is kept until you are back, and where it can be undone Claude builds on by what it recommends. A permission prompt still waits for you here, because your organisation's settings keep orchestra from answering it; auto mode leaves the fewest.",
  held: 'Two things are held until you are back: every question to you is kept, and every permission prompt is refused and listed for you. Where it can be undone, Claude builds on by what it recommends and tells you.',
  endsBy: `To come back, ${howBack}. A message of yours is answered and does not end this.`,
  /** By the permission mode, for each in which Claude Code asks about the work all the time. */
  modes: {
    default: asksForAll,
    plan: asksForAll,
    acceptEdits: `In this mode Claude can change files, but a command you have not allowed, such as the project's tests, does not run until you are back. ${toAuto}`,
  } as Readonly<Partial<Record<string, string>>>,
  /** By where the person changes that setting of Claude Code's, since nothing says that the app's `/config` holds it. */
  phone: {
    terminal: `${toHear} Second, ${inTerminal}. ${afterLimit}`,
    app: `${toHear} Second, ${byClaude}`,
    /** Where Claude Code does not say which of the two it is. */
    either: `${toHear} Second, ${inTerminal}; in the desktop app, ${byClaude} ${afterLimit}`,
  },

  // The answer where nothing changed
  noWork: 'Orchestra works on nothing in this folder, so nothing changed.',
  elsewhere: (work: string, title: string | null): string =>
    `'${work}' is worked on in ${inConversation(title)}, so nothing changed here: type the command there, or first type /orchestra:start to go on here.`,
  notAway: 'You did not count as away, so nothing changed.',

  // While they are away
  /** Behind the answer to any other command they type. */
  stillAway: (since: string): string => `You still count as away, since ${momentOf(since, ' at ')}. To be asked again, ${howBack}.`,
  /** The same for Claude, beside each message of theirs and where a conversation takes their work up. */
  forClaude: (since: string): string =>
    `The person counts as away since ${momentOf(since, ' at ')}, whatever they have written since, so no dialog opens: ` +
    'answer them, and where you have not told them so in this absence yet, say that they stay away until they ' +
    `${howBack}.`,
  /** For Claude, which is told of neither by a button or a command. */
  hasLeft:
    'The person has left and counts as away from now on, so no dialog opens. Keep what only they can decide ' +
    'as an open question, and where it can be undone, go by what you recommend.',
  isBack: 'The person is back, so dialogs open for them again.',
  noDialog: 'The person is away, so this dialog did not open.',
  /** A question Claude asked with the ask tool. `ids` names the entries. */
  kept: (ids: readonly string[]): string =>
    `It is kept as an open question for them in the ledger: ${ids.join(', ')}. Go on with what does not wait for it, or by what you recommend where that can be undone, and ask once they are back.`,
  notKept: (questions: readonly string[]): string =>
    `This could not be written into the ledger, so ask it yourself once they are back: ${questions.map((one) => JSON.stringify(one)).join(', ')}.`,
  noPrompt: (isListed: boolean): string =>
    'The person is away and nobody else can allow this call, so it was refused. ' +
    (isListed ? 'It is listed for them. ' : 'It could not be listed for them, so name it in your report or reply. ') +
    'Go on with what does not need it, and look for no other way to the same end. What orchestra keeps of the work, ' +
    'such as request.md, opens with Read, which needs no permission.',

  // On their phone
  waits: (work: string, questions: number): string =>
    questions === 0
      ? `Nothing runs in "${work}" now, and Claude waits for you.`
      : `Nothing runs in "${work}" now: ${counted(questions, 'question waits', 'questions wait')} for you.`,
  /**
   * Whether Claude Code goes on by itself after the reset hangs on what no mod can read, such as a tick in the desktop app:
   * https://code.claude.com/docs/en/interactive-mode, "Wait for a usage limit to reset"
   */
  atLimit: (work: string, resetsAt: string | null): string =>
    `Nothing runs in "${work}" now: your five-hour limit is reached. If it does not go on by itself ` +
    `${resetsAt === null ? 'after the reset' : `on ${momentOf(resetsAt, ' at ')}`}, a message of yours lets it go on.`,

  // As they are back
  back: (found: {
    readonly questions: number
    readonly prompts: readonly RefusedPrompt[]
    readonly morePrompts: number
    /** Whether a file that may hold more of it could not be read. */
    readonly isCut: boolean
  }): string => {
    const { questions, prompts, morePrompts, isCut } = found
    return [
      'You count as back, and questions and permission prompts open for you again.',
      ...(questions === 0 ? [] : [`${counted(questions, 'question waits', 'questions wait')} for you; /orchestra:status names them.`]),
      ...(prompts.length === 0 ? [] : [
            `These needed your permission and were not run: ${refused(prompts, morePrompts)}. Tell Claude which of them may run.`,
          ]),
      ...(isCut ? ['Part of what waited could not be read; /orchestra:status full names the file.'] : []),
    ].join(' ')
  },
}

/** The steps, as a fault names the one that broke. */
export const awaySteps = {
  readWork: 'read the work this conversation holds',
  write: 'write into work.json whether the person is away',
  endAway: 'count the person as back',
  keep: "keep the person's question in the ledger",
  tellClaude: 'tell Claude whether the person is away',
  read: 'read whether the person is away',
  sendDue: 'let Claude go on',
}
