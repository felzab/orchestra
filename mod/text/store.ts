/** What is said of orchestra's own files. */
export const storeTexts = {
  // Each of these five stands behind "<path> cannot be read:".
  empty: 'the file is empty',
  // It stands behind a file or behind one line of it.
  noJson: (fault: string): string => `this is not valid JSON (${fault})`,
  heldOrBarred: (code: string): string => `another program holds it, or this account may not open it (${code})`,
  refused: (code: string): string => `Claude Code could not open it${code === '' ? '' : ` (${code})`}`,
  slow: 'it did not open within 20 seconds; try again in some minutes',

  held: (path: string): string =>
    `Orchestra could not change ${path}: another program holds it, or this account may not change it. ` +
    'Nothing was changed in it. Run the command again once the file is free.',
  passedOver: (variable: string): string =>
    `Orchestra cannot use the folder in ${variable} and takes the usual one. ` +
    'The variable needs a full path, on Windows one with its drive, such as C:/data.',
}
