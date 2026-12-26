/** So many findings or statements stand one by one in what the person reads. Of more, the first few and their number do. */
export const namedAtMost = 5

/** What `end` says of the entries a work leaves for the project. */
export const endWaitingTexts = {
  /** Of what is still to be done alone, in a work without a plan, which has no handback to hold the `lines`. */
  left: (lines: readonly string[]): string =>
    `${lines.length === 1 ? 'One thing is' : `${String(lines.length)} things are`} still open:\n${lines.join('\n')}\n\nEvery /orchestra:start shows that list. ` +
    endWaitingTexts.once(lines.length),
  /** How so many things that are the person's leave the project's list. */
  once: (count: number): string =>
    `When you have taken care of ${count === 1 ? 'it' : 'one'} yourself, tell Claude here, or in a new conversation type ` +
    '`/orchestra:start` and say so.',
  /** In front of the sentence on each file that could not be written. */
  notLeft: (names: readonly string[]): string =>
    `Still open too, and not in this project's list yet: ${names.join(', ')}.`,
  /** Behind the text of an entry, in the handback. */
  named: (name: string): string => `It is in this project's list as \`${name}\`.`,
  /** Between a question to the person and its name. */
  answer: 'Tell Claude your answer here, or in a new conversation type `/orchestra:start` and say it.',
}

/** The name of the step, as the stored report of a fault gives it. */
export const endWaitingStep = "put what is still open into the project's list"
