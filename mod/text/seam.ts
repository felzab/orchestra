// What the coordinator reads once its conversation was compacted, and the step that compacts it.
export const seamTexts = {
  compact: 'compact the conversation at a seam',
  /**
   * `page` is the start's, by its whole path, and `request` the file with the person's own words. Claude Code puts the page of
   * a typed command back behind the summary by itself, up to 5,000 tokens of it (https://code.claude.com/docs/en/skills), and
   * marks one it cut, as a transcript showed.
   */
  goOnBy: (page: string, request: string, rulings: string, ledger: string): string =>
    'This conversation was compacted. Where the page of `/orchestra:start` stands whole above, go on by it; where it is missing or cut short, ' +
    `read it: ${page}. Before anything else, read again what the person asked for:\n- ${request}\n` +
    'Before you decide or ask again, look in the rulings and the ledger. ' +
    `The rulings are the file ${rulings}, and the ledger is the folder ${ledger}.`,
}
