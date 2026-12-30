// What the person and Claude read while the person is away: as they leave, where something is held for them, on their phone,
// and as they are back.
import type { WeekHold } from '../core/week-stop.ts'
import { howHeldGoesOn, momentOf } from './week.ts'
import { counted } from './words.ts'

/** On one line, and no longer than a line of a phone can hold twice. What tells two calls apart stands at their end. */
const short = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 29)}…${line.slice(-50)}` : line
}

/** The first says what a press does, since one by mistake holds back every question. Phones draw the label alone. */
const button = { leave: "I'm leaving, keep working without me", back: "I'm back" } as const
/** A clause for the middle of a sentence. The command is named too, since not every surface draws the button. */
const howBack = `press "${button.back}" above the message box or type /orchestra:back`

/** The button calls `back` by now, so it cannot say so once more. */
const toAuto = 'Switch to auto mode now, and then type /orchestra:away once more: Claude then takes up what did not run meanwhile.'
const asksForAll = `In this mode Claude can change no file until you are back, so hardly anything goes on. ${toAuto}`

/** Typed a second time, that command ends the connection again. */
const toHear =
  'To hear on your phone when nothing goes on without you takes two steps. First type /remote-control, unless this conversation is on your phone already.'
const inTerminal = 'in a terminal, type /config and switch on "Push when Claude decides"'
const byClaude =
  'say to Claude: "Let Claude send messages to my phone." Claude then sets agentPushNotifEnabled to true in your Claude Code settings.'

/** How many different refused prompts are named as the person is back. The rest is a number. */
const named = 10

/** For Claude. */
const isBack = 'The person is back, so dialogs open for them again.'

export const awayTexts = {
  button,

  // The answer as they leave. The button shows each paragraph as a line, which shows the signs of Markdown as they are.
  /** Else they find out only once they are back that nothing went on. */
  goesOn:
    'You count as away now. The work goes on, and what is finished is kept for you. Keep this computer on and awake, and this conversation open: otherwise Claude and its agents stop, and nothing goes on until you are back.',
  /** At the weekly stop. */
  goesOnHeld: (hold: WeekHold): string =>
    `You count as away now. Agents at work now finish, and the rest waits, since your weekly stop is reached. ${howHeldGoesOn(hold)}`,
  goesOnStopped: 'You count as away now. Your stop still stands, so nothing new starts until you go on.',
  held: 'Two things are held until you are back: every question to you is kept, and every permission prompt is refused and listed for you. Where it can be undone, Claude builds on by what it recommends and tells you.',
  /** Where Claude Code brings no permission prompt to orchestra, as on a Team or Enterprise sign-in. */
  heldQuestions:
    "Every question to you is kept until you are back, and where it can be undone Claude builds on by what it recommends. A permission prompt still waits for you here, because your organisation's settings keep orchestra from answering it; auto mode leaves the fewest.",
  endsBy: `To come back, ${howBack}. A message of yours is answered and does not end this.`,
  /** By the permission mode, for each in which Claude Code asks about the work all the time. */
  modes: {
    default: asksForAll,
    plan: asksForAll,
    acceptEdits: `In this mode Claude can change files, but a command you have not allowed, such as the project's tests, does not run until you are back. ${toAuto}`,
  } as Readonly<Partial<Record<string, string>>>,
  /** By where the person changes that setting of Claude Code's, since nothing says that the app's `/config` holds it. */
  phone: {
    terminal: `${toHear} Second, ${inTerminal}.`,
    app: `${toHear} Second, ${byClaude}`,
    /** Where Claude Code does not say which of the two it is. */
    either: `${toHear} Second, ${inTerminal}; in the desktop app, ${byClaude}`,
  },

  /** Of `/orchestra:status`, which ends no absence. */
  stillAway: (since: string): string => `You still count as away, since ${momentOf(since, ' at ')}. To come back, ${howBack}.`,

  // The answer where nothing changed
  noWork: 'This conversation holds no open work of orchestra, so nothing changed.',
  notAway: 'You did not count as away, so nothing changed.',
  /** Behind `noWork`, where something stood behind the command. */
  unread: 'Claude has not read what you typed behind the command: send it as a message.',

  // For Claude, while they are away
  hasLeft:
    'The person has left and counts as away from now on, so no dialog opens. Put what only they can decide to the ask tool all the same, which keeps it for them, and where it can be undone, go by what you recommend.',
  /** Where nothing runs whose end would wake the conversation. */
  alone:
    'The person is away, and this work has not ended: go on with it now to its end, without a word of theirs. Run a command that takes ' +
    'minutes in the foreground, with a `timeout` of up to 600000, since they are told that nothing runs once your turn ends. ' +
    'Where all that is left waits for them, end the turn.',
  /** Behind any of these, with what they typed behind the command. */
  typed: (words: string): string =>
    `They typed this behind the command. It is a message of their own to you, so answer it or do it:\n${words}`,
  /** Beside each message of theirs. */
  forClaude: (since: string): string =>
    `The person counts as away since ${momentOf(since, ' at ')}, whatever they have written since, so no dialog opens: ` +
    'answer them, and where you have not told them so in this absence yet, say that they stay away until they ' +
    `${howBack}.`,
  noDialog: 'The person is away, so this dialog did not open.',
  /** A question Claude asked with the ask tool. */
  kept: 'What it asks is kept as an open question for them. Go on with what does not wait for it, or by what you recommend where that can be undone, and ask it in the same words once they are back.',
  notKept: 'What it asks could not be written down, so ask it yourself once they are back.',
  noPrompt: (isListed: boolean): string =>
    'The person is away and nobody else can allow this call, so it was refused. ' +
    (isListed ? 'It is listed for them. ' : 'It could not be listed for them, so name it in your report or reply. ') +
    'Go on with what does not need it, and look for no other way to the same end. What orchestra keeps of the work, ' +
    'such as answers.jsonl, opens with Read, which needs no permission.',

  // On their phone
  waits: (work: string, questions: number): string =>
    questions === 0
      ? `Nothing runs in "${work}" now, and Claude waits for you.`
      : `Nothing runs in "${work}" now: ${counted(questions, 'question waits', 'questions wait')} for you.`,
  ended: (work: string): string => `The work "${work}" has ended. Claude's last message says what came of it and what is yours to do.`,
  /**
   * Without the time of the reset nothing waits for it, as also once they are back. What waits lives in this run of Claude Code
   * alone, which the desktop app can end (docs/platform.md, D74).
   */
  atLimit: (work: string, resetsAt: string | undefined): string =>
    `Nothing runs in "${work}" now: your five-hour limit is reached. ` +
    (resetsAt === undefined
      ? 'After the reset a message of yours lets it go on.'
      : `It goes on by itself after the reset on ${momentOf(resetsAt, ' at ')}. If it does not, write a message: the computer was off, or the desktop app has paused the conversation.`),

  // As they are back
  back: 'You count as back, and questions and permission prompts open for you again.',
  nothingRuns: 'Nothing runs now: a message of yours lets the work go on.',
  questions: (count: number): string => `${counted(count, 'question waits', 'questions wait')} for you, and Claude asks ${count === 1 ? 'it' : 'them'} again.`,
  page: (title: string, count: number, at: string): string =>
    `The page "${title}" waits for ${counted(count, 'answer')} of yours: ${at}`,
  refused: (prompts: readonly { readonly tool: string; readonly about: string; readonly count: number }[]): string => {
    const list = prompts
      .slice(0, named)
      .map(({ tool, about, count }) => `${tool} (${short(about)})${count === 1 ? '' : `, ${String(count)} times`}`)
    const more = prompts.length - list.length
    const all = [...list, ...(more === 0 ? [] : [`and ${counted(more, 'other')}`])].join('; ')
    return `These needed your permission and were not run: ${all}. Tell Claude which of them may run.`
  },
  isBack,
  /** With what no dialog could ask meanwhile, each question with what it offered. */
  asksAgain: (questions: readonly { readonly question: string | null; readonly options?: readonly string[] }[]): string =>
    [
      `${isBack} Put to them now what waited, with the ask tool and in the same words, but for what has settled itself since; say which that is:`,
      ...questions.map(({ question, options = [] }) => `- ${JSON.stringify({ question, options })}`),
    ].join('\n'),
}
