// What `begin` says of the branch the next session begins at, and of the work of the session before. It is for the model.
import { isBehind, type Level, thereOf } from './base-level.ts'

/** The branch of the session before, whose work is not in the base. */
export interface Unmerged {
  readonly session: string
  readonly branch: string
  readonly base: string
  /** Whether GitHub names a pull request of it that is not merged. */
  readonly hasPull: boolean
}

export const startBaseTexts = {
  /** For new work. */
  offer: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, offer in the playback to bring it up to ${thereOf(level)}: after ` +
    "the yes of the person open does it before it makes the session's branch. Where they want that branch left alone, " +
    `call open with "base" at "${level.name}": the session then begins at ${thereOf(level)} all the same.`,
  /** For a planned session whose start was not typed. */
  later: (level: Level): string => `${isBehind(level)}. open brings it up before it makes the session's branch.`,
  /** Where sessions stay on the branch that is checked out. */
  stays: (level: Level): string =>
    `${isBehind(level)}. It stays as it is, since open makes no branch in this folder.`,
  unmerged: ({ session, branch, base, hasPull }: Unmerged): string =>
    `The work of the session before, "${session}", is not merged: ` +
    (hasPull
      ? `the pull request of its Git branch ${branch} is open, or was closed without a merge.`
      : `no merged pull request of its Git branch ${branch} was found, or GitHub could not be asked, and ${base} does ` +
        'not hold all its commits.'),
  /** `branch` is that of the session before where its work is not merged. */
  failed: (checks: readonly string[], branch: string | null): string =>
    [
      'This was checked for the planned session, and failed:',
      ...checks.map((check) => `- ${check}`),
      'Tell the person each of these before the playback, and ask them once, through the ask tool, what to do. Open the ' +
        'session only on their answer.',
      ...(branch === null
        ? []
        : [
            'Give two answers: to wait for the merge, or to build on the branch that is not merged. On "wait", and where ' +
              'the question is closed without an answer, open nothing, set nothing for later, and tell the person to type ' +
              `/orchestra:start after the merge. On "build" call open with "base" at "${branch}".`,
          ]),
    ].join('\n'),
}
