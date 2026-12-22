// Why a shell command could not be taken apart.

export const shellTexts = {
  /** `opener` is what opens it, such as a quote or `$(`. */
  unclosed: (opener: string): string => `No end was found for ${opener} in the command.`,
  unexpected: (found: string): string => `The command has ${found} where the shell takes none.`,
  unfinished: 'The command ends where more has to follow.',
  tooDeep: 'The command is nested too deeply to be read.',
}
