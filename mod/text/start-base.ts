// What `begin` says of the branch the next session begins at, and of the work of the session before. It is for the model.
import { isBehind, type Level } from './base-level.ts'

/** The branch of the session before, whose work is not in the base. */
export interface Unmerged {
  readonly session: string
  readonly branch: string
  readonly base: string
  /**
   * What became of its pull request: `ahead` where it is merged, and the branch here ends at a commit that is not of it;
   * `unknown` where none was found or GitHub could not be asked; `noRemote` where the project has no server at all.
   */
  readonly state: 'open' | 'closed' | 'ahead' | 'unknown' | 'noRemote'
}

const quoted = (text: string): string => `"${text}"`

function describeUnmerged({ session, branch, base, state }: Unmerged): string {
  const isNot = `The work of the session before, "${session}", is not merged: `
  switch (state) {
    case 'open':
      return `${isNot}the pull request of its Git branch ${branch} is still open.`
    case 'closed':
      return `${isNot}the pull request of its Git branch ${branch} was closed without a merge.`
    case 'ahead':
      return (
        `The pull request of the Git branch ${branch}, of the session before, is merged, but the branch on this computer ` +
        'ends at another commit, so it may hold work that was not merged.'
      )
    case 'unknown':
      return (
        `${isNot}no merged pull request of its Git branch ${branch} was found, or GitHub could not be asked, and ${base} ` +
        'does not hold all its commits.'
      )
    case 'noRemote':
      return `The work of the session before, "${session}", is only on its own Git branch ${branch} and not yet in ${base}.`
  }
}

/** The two answers to the question on that work, and what each of them does. */
function answersOn({ branch, base, state }: Unmerged): string {
  const build = `On "build" call open with "base" at ${quoted(branch)}.`
  const unanswered = 'Where the question is closed without an answer, open nothing and set nothing for later'
  if (state === 'noRemote') {
    // A merge that is no fast-forward overwrites an ignored file even with that option. The first switch, where it goes
    // through, shows that none lies where a file of the branch goes. It takes the commit alone, since Git refuses a branch
    // that another worktree has checked out.
    return (
      'Give two answers: to have you merge it now, or to build on the branch that is not merged. On the first run these in ' +
      `your own shell, one after the other, and stop where one refuses: git switch --no-overwrite-ignore --detach ` +
      `${branch}, then git switch --no-overwrite-ignore ${base}, then git merge ${branch}. Then call begin again. Where the ` +
      'second refuses, git switch - takes the folder back to its branch. Where one refuses, or the merge stops at a ' +
      'conflict, which git merge --abort takes back, open nothing and tell the person what Git said. ' +
      `${build} ${unanswered}, and merge nothing.`
    )
  }
  if (state === 'ahead') {
    return (
      `Give two answers: to begin at ${base}, which holds the merged work, or to build on ${branch}. On the first call ` +
      `open without "base". ${build} ${unanswered}.`
    )
  }
  const wait = {
    open: 'to wait for the merge',
    closed: 'to wait until the pull request is opened again and merged',
    unknown: 'to wait for the merge',
  }[state]
  return (
    `Give two answers: ${wait}, or to build on the branch that is not merged. On the first open nothing, set nothing for ` +
    `later, and tell the person to type /orchestra:start after the merge. ${build} ${unanswered}: it counts as the first.`
  )
}

const onNo = ({ name }: Level): string =>
  `On a no call open with "base" at ${quoted(name)}, which leaves that branch as it is. Where the request held the yes ` +
  'to the work already, leave the question out, make that call, and say in one sentence that the branch was left as it is.'

export const startBaseTexts = {
  /** For new work. */
  offer: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, ask in the playback: "Your work begins on the newest state ` +
    `either way. Shall I also bring your own Git branch ${level.name} up to it?" On a yes open does it. ${onNo(level)}`,
  /** The same in a folder where the session works on that branch itself. */
  offerOwn: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, ask in the playback: "Your work goes on in the Git branch ` +
    `${level.name} itself. Shall I bring it up to the newest state first?" On a yes open does it. ${onNo(level)}`,
  /** For new work whose base could not be fetched and is behind what was fetched before. */
  leave: (name: string): string =>
    `For work that builds something, call open with "base" at ${quoted(name)}, which leaves that branch as it is.`,
  /** For a planned session whose start was not typed. */
  later: (level: Level): string => `${isBehind(level)}. open brings it up before the session begins.`,
  /** In a linked worktree. */
  stays: (level: Level): string =>
    `${isBehind(level)}. This folder has a Git branch of its own, so it was left alone.`,
  /** The checks that failed, and the session before where its work is not merged. */
  failed: (checks: readonly string[], unmerged: Unmerged | null): string =>
    [
      'This was checked for the planned session, and failed:',
      ...[...checks, ...(unmerged === null ? [] : [describeUnmerged(unmerged)])].map((check) => `- ${check}`),
      'Tell the person each of these before the playback, and ask them once, through the ask tool, what to do. Open the ' +
        'session only on their answer.',
      ...(unmerged === null ? [] : [answersOn(unmerged)]),
    ].join('\n'),
}
