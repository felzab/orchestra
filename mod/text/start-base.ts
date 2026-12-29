// What `begin` says of the branch a new work begins at. It is for the model.
import { isBehind, type Level } from './base-level.ts'

const quoted = (text: string): string => `"${text}"`

const onNo = ({ name }: Level): string =>
  `On a no call open with "base" at ${quoted(name)}, which leaves that branch as it is. Where the request held the yes ` +
  'to the work already, leave the question out, make that call, and say in one sentence that the branch was left as it is.'

export const startBaseTexts = {
  /** Where the person stands on a branch of their own, with commits that the base, `main`, lacks. */
  beginsThere: ({ branch, main }: { readonly branch: string; readonly main: string }): string =>
    `This folder stands on the Git branch ${quoted(branch)}, which holds commits that ${quoted(main)} lacks. For work that builds ` +
    `something, call open with "base" at ${quoted(branch)}, so that it begins with them, unless the request says otherwise. ` +
    'Say in "Shall I build this?" what stands there that the work starts from, that the result goes back into that branch ' +
    `and not into ${quoted(main)}, and that it can begin at ${quoted(main)} instead. Where nothing is asked, say so in one ` +
    'sentence before you build.',
  /** Behind it. `level` says how `main` stands to the remote's. */
  instead: (main: string, level: string): string => `Only where the work is to begin at ${quoted(main)} after all: ${level}`,
  offer: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, ask nothing about it: call open with "base" at ${quoted(level.name)}, so that the ` +
    'work begins on the newest state and that branch stays as it is. Say so in one sentence in "Shall I build ' +
    'this?", and that the branch gets those commits too once the work is merged into it.',
  /** The same in a folder where the session works on that branch itself. */
  offerOwn: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, ask beside "Shall I build this?": "Your work goes on in the Git branch ` +
    `${level.name} itself. Shall I bring it up to the newest state first?" On a yes open does it. ${onNo(level)}`,
  /** Where the base could not be fetched and is behind what was fetched before. */
  leave: (name: string): string =>
    `For work that builds something, call open with "base" at ${quoted(name)}, which leaves that branch as it is.`,
  /** In a linked worktree. */
  stays: (level: Level): string =>
    `${isBehind(level)}. This folder has a Git branch of its own, so it was left alone.`,
}
