// What the coordinator reads once its conversation was compacted, and the step that compacts it.
export const seamTexts = {
  compact: 'compact the conversation at a seam',
  /** `pages` are the four of the guide, by their whole paths. */
  readAgain: (pages: readonly string[], rulings: string, ledger: string): string =>
    "This conversation was compacted, so orchestra's rules are not in it any more. Before anything else, read these " +
    `pages again, each whole:\n${pages.map((page) => `- ${page}`).join('\n')}\n` +
    'Before you decide or ask again, look in the rulings and the ledger. ' +
    `The rulings are the file ${rulings}, and the ledger is the folder ${ledger}.`,
}
