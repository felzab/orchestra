/** The beginning of each sentence on a file that could not be written. What follows from it is said behind. */
const notChanged = (path: string): string =>
  `Orchestra could not change ${path}: another program holds it, or this account may not change it.`

/** What is said of orchestra's own files. */
export const storeTexts = {
  // Each of these five stands behind "<path> cannot be read:".
  empty: 'the file is empty',
  // It stands behind a file or behind one line of it.
  noJson: (fault: string): string => `this is not valid JSON (${fault})`,
  heldOrBarred: (code: string): string => `another program holds it, or this account may not open it (${code})`,
  refused: (code: string): string => `Claude Code could not open it${code === '' ? '' : ` (${code})`}`,
  slow: 'it did not open within 20 seconds; try again in some minutes',

  notChanged,
  held: (path: string): string => `${notChanged(path)} This change was not made. Run the command again once the file is free.`,
}
