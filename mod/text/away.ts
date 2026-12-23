// What the person and Claude read while the person is away: as they leave, where something is held for them, on their
// phone, and as they are back.

const counted = (count: number, one: string, many: string): string =>
  count === 1 ? `1 ${one}` : `${String(count)} ${many}`

/** On one line, and no longer than a line of a phone can hold twice. */
const short = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 79)}…` : line
}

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
  goesOn: 'You count as away now. The approved plan goes on: agents keep working, and what they finish is merged.',
  goesOnStopped: 'You count as away now. Your stop still stands, so nothing new starts until you go on.',
  held: 'Two things are held until you are back: every question to you is kept, and every permission prompt is refused and listed for you.',
  endsBy: 'Any message of yours ends this, but one that says you stay away or wishes a good night.',
  noChanges:
    'In this mode agents cannot change files until you are back. Switch to accept-edits or auto mode before you go if they should.',
  phone:
    'To hear on your phone when nothing goes on without you, connect Remote Control and switch on "Push when Claude decides" in Claude Code\'s /config.',
  stillHere:
    'For you, Claude: where a message the person sent before this call shows that they are still here, call away with "off".',

  noWork: 'Orchestra works on nothing in this folder, so there is nothing to hold while you are away.',
  notAway: 'Nobody counted as away, so nothing changed.',

  // While they are away, for Claude or an agent
  noDialog: 'The person is away, so this dialog did not open.',
  /** A question Claude asked with the ask tool. `ids` names the entries. */
  kept: (ids: readonly string[]): string =>
    `It is kept as an open question for them in the ledger: ${ids.join(', ')}. Go on with what does not wait for it, and ask once they are back.`,
  notKept: (questions: readonly string[]): string =>
    `This could not be written into the ledger, so ask it yourself once they are back: ${questions.map((one) => JSON.stringify(one)).join(', ')}.`,
  noPrompt: (isListed: boolean): string =>
    'The person is away and nobody else can allow this call, so it was refused. ' +
    (isListed ? 'It is listed for them. ' : 'It could not be listed for them, so name it in your report or reply. ') +
    'Go on with what does not need it, and look for no other way to the same end.',

  // On their phone
  waits: (work: string, questions: number): string =>
    questions === 0
      ? `Nothing runs in "${work}" now, and Claude waits for you.`
      : `Nothing runs in "${work}" now: ${counted(questions, 'question waits', 'questions wait')} for you.`,

  // As they are back
  /** `asksLater` where no turn of Claude's follows, so that nobody waits for a dialog. */
  back: (found: {
    readonly questions: number
    readonly asksLater: boolean
    readonly prompts: readonly RefusedPrompt[]
    readonly morePrompts: number
    readonly landed: readonly string[]
  }): string => {
    const { questions, asksLater, prompts, morePrompts, landed } = found
    return [
      'You count as back.',
      ...(questions === 0
        ? []
        : [
            `${counted(questions, 'question waits', 'questions wait')} for you${asksLater ? '; Claude asks once you write to it' : ''}.`,
          ]),
      ...(prompts.length === 0 ? [] : [`Permission prompts refused meanwhile: ${refused(prompts, morePrompts)}.`]),
      ...(landed.length === 0 ? [] : [`Finished and merged meanwhile: ${landed.join(', ')}.`]),
    ].join(' ')
  },
  /** The same in front of the person's message, for the model. */
  forClaude: (back: string): string =>
    `The person was away until this message. Open your reply by telling them this, or, where the message shows that they stay away, that they still count as away and the rest of it: ${back}`,
}

/** The steps, as a fault names the one that broke. */
export const awaySteps = {
  readWork: 'read the work this conversation holds',
  maskWords: "take secrets out of the person's words",
  write: 'write into work.json whether the person is away',
  endAway: 'count the person as back',
  keep: "keep the person's question in the ledger",
}
