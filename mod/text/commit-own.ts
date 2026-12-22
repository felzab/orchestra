// What is said where git does not do one of the steps up to a folder's first commit.
import { workTexts } from './work.ts'

export const commitOwnTexts = {
  refused: (words: string): string => `Git refused. It said:\n${workTexts.quote(words)}`,
  tooLong: 'Git took more than ten minutes for one step, which is the most it is given, and was stopped.',
  notStarted: 'Git could not be started.',
  /** Claude Code hands on the first 4 MiB of a list, and a file behind that would be committed unseen. */
  tooMany:
    'This folder holds so many files that Git cannot list them all to me, so I cannot see which of them must stay out ' +
    'of a Git commit. Name the folders that need not be kept, such as one of installed packages, in a file named ' +
    '.gitignore in this folder.',
}
