/** What `end` says of the entries a work leaves for the project. */
export const endWaitingTexts = {
  left: (names: readonly string[]): string =>
    `${names.length === 1 ? 'One thing is' : `${String(names.length)} things are`} still open. This project's list holds ` +
    'what is left from now on, and every /orchestra:start shows it. Tell Claude when something there is done. ' +
    `In the list: ${names.join(', ')}.`,
  /** In front of the sentence on each file that could not be written. */
  notLeft: (names: readonly string[]): string =>
    `Still open too, and not in this project's list yet: ${names.join(', ')}.`,
}

/** The name of the step, as the stored report of a fault gives it. */
export const endWaitingStep = "put what is still open into the project's list"
