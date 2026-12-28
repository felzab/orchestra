// What the person and Claude read while the person is away: as they leave, where something is held for them, on their
// phone, and as they are back.
import { momentOf } from './week-stop.ts'

const counted = (count: number, one: string, many: string): string =>
  count === 1 ? `1 ${one}` : `${String(count)} ${many}`

/** On one line, and no longer than a line of a phone can hold twice. What tells two calls apart stands at their end. */
const short = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 29)}…${line.slice(-50)}` : line
}

const toAuto = 'Switch to auto mode now, and then type `/orchestra:away` once more: Claude then takes up what was refused meanwhile.'
const asksForAll = `In this mode agents can change no file and run almost no command until you are back. ${toAuto}`

/** Typed a second time, that command ends the connection again. No built-in command ends being away. */
const toHear =
  'To hear on your phone when nothing goes on without you takes two steps. First type `/remote-control`, unless this conversation is on your phone already.'
/** Else they find out only once they are back that nothing went on. */
const needs =
  'Keep this computer on and awake, and this conversation open: otherwise Claude and its agents stop, and nothing goes on until you are back.'
const inTerminal = 'in a terminal, type `/config` and switch on "Push when Claude decides"'
/** This message ends being away, so it says itself that they stay. */
const byClaude =
  'say to Claude: "Let Claude send messages to my phone. I stay away." Claude then sets `agentPushNotifEnabled` to `true` in your Claude Code settings.'

/** Nothing says that it holds in the desktop app: https://code.claude.com/docs/en/interactive-mode, "Start a wait yourself" */
const afterLimit =
  'Outside the desktop app Claude Code does not go on by itself after your five-hour limit while `/remote-control` is on: a message of yours after the reset lets it go on.'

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
  // The call
  state: 'on where the person said that they go or stay away. off where they are here after all.',
  words: 'With on: the words by which the person said so, as they wrote them. "/orchestra:away" where they typed that alone.',
  /** Clauses in lower case without a full stop. */
  noWords: '"words" is missing: with "on" it holds the person\'s own words, since nothing else makes them away',

  // The reply to a call with `on`, written for the person but for the two sentences to Claude
  tell: 'Tell the person this in your reply:',
  goesOn: `You count as away now. The work goes on, and what is finished is kept in Git. ${needs}`,
  /** In a session without a Git branch, such as one that plans or researches. */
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
  endsBy: 'Your next message ends this, unless it says that you stay away or good night.',
  /** By the permission mode, for each in which Claude Code asks about what an agent does all the time. */
  modes: {
    default: asksForAll,
    plan: asksForAll,
    acceptEdits: `In this mode agents can change files, but a command you have not allowed, such as the project's tests, is refused until you are back. ${toAuto}`,
  } as Readonly<Partial<Record<string, string>>>,
  /** By where the person changes that setting of Claude Code's, since nothing says that the app's `/config` holds it. */
  phone: {
    terminal: `${toHear} Second, ${inTerminal}. ${afterLimit}`,
    app: `${toHear} Second, ${byClaude}`,
    /** Where Claude Code does not say which of the two it is. */
    either: `${toHear} Second, ${inTerminal}; in the desktop app, ${byClaude} ${afterLimit}`,
  },
  stillHere:
    'For you, Claude: where a message the person sent before this call shows that they are still here, call away with "off".',

  noWork: 'Orchestra works on nothing in this folder, so there is nothing to hold while you are away.',
  /** Behind `noWork`: a yes to the playback can say good night too, and the work is opened only then. */
  onceOpen:
    'For you, Claude: where their words also begin a work or say yes to one, make the same call again right after open, and tell them what it answers then.',
  notAway: 'Nobody counted as away, so nothing changed.',

  // While they are away, for Claude or an agent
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
  /** `asksLater` where no turn of Claude's follows, so that nobody waits for a dialog. */
  back: (found: {
    readonly questions: number
    readonly asksLater: boolean
    readonly prompts: readonly RefusedPrompt[]
    readonly morePrompts: number
    readonly landed: readonly string[]
    /** Whether a file that may hold more of it could not be read. */
    readonly isCut: boolean
  }): string => {
    const { questions, asksLater, prompts, morePrompts, landed, isCut } = found
    return [
      asksLater
        ? 'You count as back, so questions and permission prompts wait for you again. If you are still away, type /orchestra:away.'
        : 'You count as back.',
      ...(questions === 0
        ? []
        : [
            `${counted(questions, 'question waits', 'questions wait')} for you${asksLater ? '; Claude asks once you write to it' : ''}.`,
          ]),
      ...(prompts.length === 0 ? [] : [
            `These needed your permission and were not run: ${refused(prompts, morePrompts)}. Tell Claude which of them may run.`,
          ]),
      ...(landed.length === 0 ? [] : [`Finished meanwhile: ${landed.join(', ')}.`]),
      ...(isCut ? ['Part of what waited could not be read; /orchestra:status full names the file.'] : []),
    ].join(' ')
  },
  /** The same in front of the person's message, for the model. */
  forClaude: (back: string): string =>
    'The person was away until this message, and counts as back now. Where the message shows that they stay away, call ' +
    '`away` with `state` at `on` and their words before anything else, and tell them that they still count as away and ' +
    'the rest of this. Otherwise open your reply by telling them the text below. Where the message does not say that they are ' +
    'back, such as a question on how far the work is, say behind that text that questions and permission prompts wait for ' +
    `them again, and that they can tell you that they stay away. The text: ${back}`,
}

/** The steps, as a fault names the one that broke. */
export const awaySteps = {
  readWork: 'read the work this conversation holds',
  write: 'write into work.json whether the person is away',
  endAway: 'count the person as back',
  keep: "keep the person's question in the ledger",
}
