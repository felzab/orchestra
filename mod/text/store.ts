/** What is said of orchestra's own files. */
export const storeTexts = {
  // Each of these four stands behind "<path> cannot be read:".
  empty: 'the file is empty',
  noJson: (fault: string): string => `the file is no valid JSON (${fault})`,
  refused: (code: string): string =>
    code === ''
      ? 'it could not be opened'
      : `it could not be opened (${code}), most likely because another program holds it`,
  slow: 'it did not open within 20 seconds; try again in some minutes',

  held: (path: string): string =>
    `Another program holds ${path} open, so this change is not saved yet. ` +
    'Orchestra tries again at its next change, and if Claude Code is closed before that, this one is lost.',
  passedOver: (variable: string): string =>
    `The variable ${variable} holds no absolute path, so orchestra passes it over and uses the usual folder.`,
}
