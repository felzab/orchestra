// What an order says of the folder's git, and why there is none for it.
import { workTexts } from './work.ts'

const nobody = 'Nobody can change this folder here:'

export const briefGitTexts = {
  /** Claude Code looks at a folder once, at the start of a session, and tells every agent what it found. */
  gitSince: 'This folder has git since a moment ago; the line that says otherwise is out of date.',

  // Why no order is written
  noGit:
    'This folder has no git yet, so nobody can change it here: call `open` with `kind` at `build` after the ' +
    "person's yes.",
  gitMissing: `${nobody} Git is missing on this computer. \`begin\` says how to install it.`,
  /** The last sentence keeps the dispatch from setting a full stop behind a command that git names. */
  gitUnreadable: (words: string): string =>
    `${nobody} ${workTexts.gitRefusal(words)}\n\nOnce Git reads the folder, order the agent again.`,
  newSessionNeeded:
    'Another Git repository further up ignores this folder, and this conversation still looks at that one, so an ' +
    'agent here would get a copy of the wrong project. Start a new session of Claude Code in this folder, type ' +
    '/orchestra:start there and order the agent in it.',
}
