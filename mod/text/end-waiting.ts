/** So many findings or statements stand one by one in what the person reads. Of more, the first few and their number do. */
export const namedAtMost = 5

/** What `end` says of the entries a work leaves for the project. */
export const endWaitingTexts = {
  /** The handback behind it holds each with its name, where they are few. */
  left: (count: number): string =>
    `${count === 1 ? 'One thing is' : `${String(count)} things are`} still open. ` +
    (count > namedAtMost
      ? "They stand in this project's list, which `/orchestra:status full` shows whole"
      : `${count === 1 ? 'It stands' : 'Each stands'} below with its name in this project's list, which every /orchestra:start shows`) +
    `. When ${count === 1 ? 'it' : 'one'} is done, tell Claude here, or in a new conversation type ` +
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
