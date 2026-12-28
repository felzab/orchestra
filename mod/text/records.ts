/** Why a file was not read, where its schema alone does not say it. `version` is `null` where the file names none. */
export const newerRecord = (version: string | null): string =>
  `This work was written by ${version === null ? 'a later orchestra' : `orchestra ${version}`}. Update orchestra to go on with it.`
