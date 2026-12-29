// What is said of a typed command that the program answers itself.

export const commandTexts = {
  /** `command` is written as it is typed, without its slash. */
  noWords: (command: string): string => `/${command} takes no words, so nothing was done. Type it alone.`,
  finishAlone: '/orchestra:stop takes only the word finish, so nothing was done. Type /orchestra:stop, or /orchestra:stop finish.',
}
