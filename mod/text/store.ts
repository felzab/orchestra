/** What is said of orchestra's own files. A `reason` stands behind "<path> cannot be read:". */
export const storeTexts = {
  empty: 'the file is empty',
  noJson: (fault: string): string => `the file is no valid JSON (${fault})`,
  refused: (code: string): string =>
    code === ''
      ? 'it could not be opened'
      : `it could not be opened (${code}), most likely because another program holds it`,
  slow: 'it did not open within 20 seconds; try again in some minutes',
}
