// What is said of orchestra's own files and of the names in them.

export const storeTexts = {
  // Each stands behind the path and a colon.
  slow: 'it did not open within 20 seconds, so try again in some minutes',
  noObject: 'the file holds no JSON object',
  otherFormat: 'another version of orchestra wrote it',
  damaged: 'a field is missing or damaged',
  notUtf8: 'it is not saved as UTF-8, and writing it anew would lose letters',
  /** The error of a write that was given up. */
  held: (path: string): string => `another program holds ${path}, or this account may not change it`,
}

export const nameTexts = {
  form: 'This cannot be a work\'s name. A name is one to three words in lower-case letters and digits, joined by hyphens, such as "booking-page".',
}

/** What in a file of settings does not count, each a whole sentence. */
export const settingTexts = {
  unreadable: (why: string): string => `${why}. None of its settings counts, and orchestra does not write over it.`,
  /** `misfit` names the entry and what it takes. */
  refused: (path: string, misfit: string): string => `A value in ${path} does not count: ${misfit}. This stops no other setting from counting.`,
  misplaced: (path: string, name: string, isPersons: boolean): string =>
    `"${name}" in ${path} changes nothing: it is ${isPersons ? 'yours' : "the project's"} and counts in the other file alone.`,
}

export const gitTexts = {
  missing: 'Git could not be started: this computer has none, or the folder is gone.',
}
