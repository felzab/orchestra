/** Why a file was not read, where its schema alone does not say it. */
export const recordSentences = {
  /** `version` is `null` where the file names none. */
  newer: (version: string | null) =>
    `This work was written by ${version === null ? 'a later orchestra' : `orchestra ${version}`}. Update orchestra to go on with it.`,
  /** A clause without a full stop, as the schema's own are. */
  bare: (field: string) => `"${field}" needs a "command" or a "requirement"`,
}
