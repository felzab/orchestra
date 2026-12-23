// Why `end` keeps a session open: the plan has a gap, or a requirement is not shown to hold.

const listed = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n')

export const endPlanTexts = {
  gaps: (session: string, gaps: readonly string[]): string =>
    `The session ${session} goes on, since this is missing in its plan:\n${listed(gaps)}`,
  /** `rows` are lines of the requirement table. */
  owed: (session: string, rows: readonly string[]): string =>
    `The session ${session} goes on, since these requirements are not shown to hold:\n${rows.join('\n')}\n` +
    'Prove each with `prove` once its item has landed. One that the work ends without is passed on with `settle`, or left ' +
    'out with `amend`; what the person asked for only by their decision.',
}

/** The name of the step, as the answer gives it where it breaks. */
export const endPlanStep = 'look for what the plan leaves out or nobody has shown to hold'
