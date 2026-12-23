// What `show` answers.
export const showTexts = {
  noSession:
    'No session of a work is open in this conversation, so no page was built. Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.',
  /** `faults` name each picture and each entry that is wrong, by its place in the input. */
  faulty: (faults: readonly string[]): string =>
    `No page was built:\n${faults.map((fault) => `- ${fault}`).join('\n')}`,
  /** `why` is a clause of mod/text/page-file.ts. */
  picture: (place: string, why: string): string => `"${place}.file": ${why}`,
  notOpen: (place: string, entry: string): string => `"${place}.entry": ${entry} is no open question to the person`,
  namedTwice: (place: string, entry: string): string => `"${place}.entry": an item before it names ${entry} already`,

  noPageNeeded: 'These need no page; ask them in the dialog, at most four at a time.',

  built: (page: string, round: number, path: string): string =>
    `Round ${String(round)} of the page "${page}" is built: ${path}`,
  /** `what` is the one word of `publishWay`. */
  toDo: (what: string): string => `What is to be done with it: ${what}.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const showSteps = {
  findSession: 'find the open session',
  readEntries: 'look for the open questions',
  readPictures: 'read the pictures',
  build: 'build the page',
  write: "write the page's file",
  publish: 'find out what is to be done with the page',
}
