// What a person reads of a fault of orchestra's own. None of it holds the text of an error: that may be anybody's, and a
// model would read it as well.

const broke = (operation: string | null): string =>
  operation === null
    ? 'Orchestra had a fault of its own and left one step out; your work goes on.'
    : `Orchestra had a fault of its own in "${operation}".`

export const faultTexts = {
  recorded: (operation: string | null, signature: string) =>
    `${broke(operation)} To report it, type /orchestra:issue (fault ${signature}).`,
  unsaved: (operation: string | null) =>
    `${broke(operation)} What a report needs could not be saved. Type /orchestra:do doctor to test orchestra's files.`,
  /** `call` is Claude Code's own name for it, such as `$.env.set`. */
  refused: (call: string) =>
    `Claude Code or your organization's settings do not let orchestra use ${call} here, so that step was left out.`,
  held: (file: string) =>
    `Another program holds the file "${file}", so orchestra could not change it. Close that program, or try again soon.`,
  stopped: 'Orchestra was stopped before it was done.',
}
