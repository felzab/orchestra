// What is said where git does not do one of the steps up to a folder's first commit.
import { workTexts } from './work.ts'

export const commitOwnTexts = {
  refused: (words: string): string => `Git refused. It said:\n${workTexts.quote(words)}`,
  tooLong:
    'Git took more than ten minutes for one step, which is the most it is given, and was stopped. This happens in a ' +
    'very large folder. Move large files that this work does not need, such as videos, to another folder.',
  notStarted: 'Git could not be started.',
  /** Claude Code hands on the first 4 MiB of a list, and a file behind that would be committed unseen. */
  tooMany:
    'This folder holds so many files that Git cannot list them all to me, so I cannot see which of them must stay out ' +
    'of a Git commit. Tell me which folders need not be kept, such as one of installed packages, and I will write them ' +
    'into a file named .gitignore, which tells Git to leave them out.',
}
