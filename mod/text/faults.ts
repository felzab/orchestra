// What a person reads of a fault of orchestra's own. None of it holds the text of an error: that may be anybody's, and a
// model would read it as well.
import { storeTexts } from './store.ts'

const broke = (operation: string | null, isAnswered = false): string => {
  if (operation !== null) {
    return `Orchestra had a fault of its own in "${operation}". Your project is not the cause, and you need do nothing unless Claude asks you.`
  }
  return isAnswered
    ? 'Orchestra had a fault of its own and could not answer this command.'
    : 'Orchestra had a fault of its own and left one step out; your work goes on.'
}

export const faultTexts = {
  /** Alone it opens the line that offers the report. */
  broke,
  /** `isAnswered` says that the sentence is the answer to a typed command. */
  recorded: (operation: string | null, signature: string, isAnswered = false) =>
    `${broke(operation, isAnswered)} To report it, type /orchestra:issue (fault ${signature}).`,
  unsaved: (operation: string | null, isAnswered = false) =>
    `${broke(operation, isAnswered)} What a report needs could not be saved. Type /orchestra:do doctor to test orchestra's files.`,
  /** Claude reads it too, so it asks nobody to free space: Claude could delete files for that. */
  full: (operation: string | null) =>
    operation === null
      ? 'The disk is full, so orchestra could not save something. It saves again once there is space.'
      : `The disk is full, so "${operation}" did not finish. The same call works once there is space.`,
  /** `call` is Claude Code's own name for it, such as `$.env.set`. */
  refused: (call: string) => `Claude Code did not carry out ${call} for orchestra.`,
  held: (file: string) => `${storeTexts.notChanged(`"${file}"`)} Try again soon.`,
  stopped: 'Orchestra was stopped before it was done.',
}
