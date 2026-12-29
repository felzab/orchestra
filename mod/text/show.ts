// What `show` answers.
export const showTexts = {
  noSession:
    'No session of a work is open in this conversation, so nothing was built. Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.',
  /** `faults` name each picture and each entry that is wrong, by its place in the input. */
  faulty: (faults: readonly string[]): string =>
    `No page was built:\n${faults.map((fault) => `- ${fault}`).join('\n')}`,
  /** `why` is a clause of mod/text/page-file.ts. */
  picture: (place: string, why: string): string => `"${place}.file": ${why}`,
  notOpen: (place: string, entry: string): string => `"${place}.entry": ${entry} is no open question to the person`,
  namedTwice: (place: string, entry: string): string => `"${place}.entry": an item before it names ${entry} already`,

  away:
    'The person is away, so no page was built: ask nothing now. Once they are back, call show with the same ' +
    'title and items, and do what it answers.',

  noPageNeeded: 'These need no page; ask them in the dialog, at most four at a time.',

  built: (page: string, round: number): string => `Round ${String(round)} of the page "${page}" is built.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const showSteps = {
  findSession: 'find the open session',
  readEntries: 'look for the open questions',
  maskTexts: 'take secrets out of the texts',
  readPictures: 'read the pictures',
  readAway: 'read whether the person is away',
  readAsked: 'read what this session asked before',
  build: 'build the page',
  write: "write the page's file",
  keepRound: 'keep what the page asks',
  markAsked: 'note when the open questions were put',
  publish: 'publish the page',
}
