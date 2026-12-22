// What stops an agent's uncommitted files from being kept on a branch.
import { workTexts } from './work.ts'

const stays = (name: string, tree: string): string =>
  `The work of ${name} could not be kept in Git, so nothing was given up and its copy of the project stands as it is: ${tree}.`

export const keepWorkTexts = {
  message: (name: string): string => `Unfinished work of ${name}`,
  /** `words` is what git printed. */
  notKept: (name: string, tree: string, words: string): string =>
    `${stays(name, tree)} Git said:\n${workTexts.quote(words)}\nOnce that is repaired, make the same call again.`,
  /** `folder` is the way to it from the tree. */
  holdsRepository: (name: string, tree: string, folder: string): string =>
    `${stays(name, tree)} The folder ${tree}/${folder} is a Git repository of its own, and no commit of the project would hold its files. ` +
    'Move it out of there or delete it, and make the same call again.',
}
