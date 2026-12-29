/** What the person sees of a secret that was taken out of their words. */
export const secretStrings = {
  /** Stands in the file in the secret's place. */
  removed: '[removed: looked like a secret]',
  /** Said once by the operation that was about to write the words down. */
  notKept:
    'Part of what you wrote looked like a secret, such as a key or a password. Wherever orchestra keeps these words, "[removed: looked like a secret]" stands in its place. The conversation it was written in still holds it, so if it was real, replace it with a new one. Please do not send secrets in chat.',
  /** Behind it, the fields it was taken out of. */
  maskedIn: (fields: readonly string[]): string => `It was taken out of ${fields.map((field) => `"${field}"`).join(', ')}.`,
}
