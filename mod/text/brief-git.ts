// What an order says of the folder's git, and why there is none for it.
import { workTexts } from './work.ts'

const nobody = 'Nobody can change this folder here:'

export const briefGitTexts = {
  // Why no order is written
  noGit:
    'This folder has no Git commit yet, so nobody can change it here: call `open` with `kind` at `build` after the ' +
    "person's yes.",
  /** On Windows a program that runs already does not see one that was installed since. */
  gitMissing:
    `${nobody} Git is missing on this computer, or it was installed after Claude Code was started. \`begin\` says ` +
    'how to install it. Then close Claude Code, start it again in this folder and type /orchestra:start.',
  /** The last sentence keeps the dispatch from setting a full stop behind a command that git names. */
  gitUnreadable: (words: string): string =>
    `${nobody} ${workTexts.gitRefusal(words)}\n\nOnce Git reads the folder, order the agent again.`,
}
