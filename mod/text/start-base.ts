// What `begin` says of the branch a new work begins at. It is for the model.
import { isBehind, type Level } from './base-level.ts'

const quoted = (text: string): string => `"${text}"`

const onNo = ({ name }: Level): string =>
  `On a no call open with "base" at ${quoted(name)}, which leaves that branch as it is. Where the request held the yes ` +
  'to the work already, leave the question out, make that call, and say in one sentence that the branch was left as it is.'

export const startBaseTexts = {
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
