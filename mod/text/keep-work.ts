// What stops an agent's uncommitted files from being kept on a branch.
import { workTexts } from './work.ts'

export const keepWorkTexts = {
  message: (name: string): string => `Unfinished work of ${name}`,
  /** `words` is what git and a hook of the project's printed. */
  notKept: (name: string, tree: string, words: string): string =>
    `The work of ${name} could not be kept in Git, so nothing was given up and its tree stands as it is: ${tree}. ` +
    `Git or a hook of the project's said:\n${workTexts.quote(words)}`,
}
