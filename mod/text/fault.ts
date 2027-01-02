// What a person reads of a fault of orchestra's own. None of it holds the text of an error: that may be anybody's, and a
// model would read it as well.

const broke = (tool: string | null): string =>
  tool === null
    ? 'Orchestra had a fault of its own and left one step out; your work goes on.'
    : `Orchestra had a fault of its own in "${tool}". Your project is not the cause, and you do not need to do anything unless Claude asks you.`

export const faultTexts = {
  recorded: (tool: string | null, signature: string, mayOffer: boolean): string =>
    `${broke(tool)}${mayOffer ? ` To report it, type /orchestra:issue (fault ${signature}).` : ''}`,
  unsaved: (tool: string | null): string => `${broke(tool)} What a report needs could not be saved.`,
  /** The answer to a typed command that the program could not give. */
  noAnswer: 'Orchestra could not answer this command.',
  /** Claude reads it too, so it asks nobody to free space: Claude could delete files for that. */
  full: 'The disk is full, so orchestra could not save something. It saves again once there is space.',
  /** `call` is Claude Code's own name for it, such as `$.process.run`. */
  refused: (call: string): string => `Claude Code did not carry out ${call} for orchestra.`,
  /** `trouble` names the file and what is wrong with it. */
  file: (trouble: string): string => `Orchestra could not use a file, which stays as it is: ${trouble}. Where another program holds it, try again soon.`,
  stopped: 'Orchestra was stopped before it was done.',
}
