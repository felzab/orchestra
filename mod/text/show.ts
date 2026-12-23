// What `show` answers.
export const showTexts = {
  noSession:
    'No session of a work is open in this conversation, so nothing was built or kept. Call "begin": it goes on with a session that is open, or says how the operation "open" begins one.',
  /** `faults` name each picture and each entry that is wrong, by its place in the input. */
  faulty: (faults: readonly string[]): string =>
    `No page was built:\n${faults.map((fault) => `- ${fault}`).join('\n')}`,
  /** `why` is a clause of mod/text/page-file.ts. */
  picture: (place: string, why: string): string => `"${place}.file": ${why}`,
  notOpen: (place: string, entry: string): string => `"${place}.entry": ${entry} is no open question to the person`,
  namedTwice: (place: string, entry: string): string => `"${place}.entry": an item before it names ${entry} already`,

  away:
    'The person is away, so no page was built: ask nothing now. Once they have written again, call show with the same ' +
    'title and items, and do what it answers.',

  noPageNeeded: 'These need no page; ask them in the dialog, at most four at a time.',

  /** With `page` and `link`. */
  otherPage: (page: string): string =>
    `"${page}" is not the page of this session, so its link was not kept. The answer to show with "items" names the page.`,
  linkKept: (page: string): string => `The link is kept. Each later round of the page "${page}" comes with it.`,

  built: (page: string, round: number, path: string): string =>
    `Round ${String(round)} of the page "${page}" is built: ${path}`,
  /** `what` is the one word of `publishWay`. */
  toDo: (what: string): string => `What is to be done with it: ${what}.`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const showSteps = {
  findSession: 'find the open session',
  readEntries: 'look for the open questions',
  maskTexts: 'take secrets out of the texts',
  readPictures: 'read the pictures',
  readAway: 'read whether the person is away',
  keepLink: 'keep the link of the page',
  readAsked: 'read what this session asked before',
  build: 'build the page',
  write: "write the page's file",
  keepRound: 'keep what the page asks',
  markAsked: 'note when the open questions were put',
  publish: 'find out what is to be done with the page',
}
