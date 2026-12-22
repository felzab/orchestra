/** What `end` says of the entries a work leaves for the project. */
export const endWaitingTexts = {
  left: (names: readonly string[]): string =>
    `Still open, and from now on in the project's list, which every start shows: ${names.join(', ')}. ` +
    'settle closes each by that name.',
}

/** The name of the step, as the stored report of a fault gives it. */
export const endWaitingStep = "put what is still open into the project's list"
