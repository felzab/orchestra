// What `begin` says of the branch the next session begins at, and of the work of the session before. It is for the model.
import { isBehind, type Level } from './base-level.ts'

/** The branch of the session before, whose work is not in the base. */
export interface Unmerged {
  readonly session: string
  readonly branch: string
  readonly base: string
  /** The server's name in Git, or `null` where the project has none. */
  readonly remote: string | null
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

/** The answers to the question on that work, and what each of them does. */
function answersOn(unmerged: Unmerged): string {
  const { session, branch, base, remote, state } = unmerged
  const build = `On "build" call open with "base" at ${quoted(branch)}.`
  const unanswered = 'Where the question is closed without an answer, open nothing and set nothing for later'
  if (state === 'ahead') {
    return (
      `Give two answers: to begin at ${base}, which holds the merged work, or to build on ${branch}. On the first call ` +
      `open without "base". ${build} ${unanswered}.`
    )
  }
  const wait = 'open nothing, set nothing for later, and tell the person to type /orchestra:start after the merge.'
  // A person decided that, so nobody offers to merge it all the same.
  if (state === 'closed') {
    return (
      'Give two answers: to wait until the pull request is opened again and merged, or to build on the branch that is not ' +
      `merged. On the first ${wait} ${build} ${unanswered}: it counts as the first.`
    )
  }
  const waits = remote === null ? '' : 'to wait until it is merged some other way, '
  return [
    `Ask it in plain words: say what "${session}" finished, that it is not yet in ${base}, the version of the project that ` +
      'everything else builds on, and that nothing of theirs is lost by any answer. Use the word merge only behind that explanation.',
    `Give these answers, in this order: to have you put the finished part into ${base} now and begin, which you recommend, ` +
      `${waits}or to build on the branch that is not merged.`,
    state === 'open' ? mergePull(branch) : mergeHere(unmerged),
    `Then call begin again. ${remote === null ? '' : `On the second ${wait} `}${build}`,
    `Merge on the first answer alone: a typed start is no yes to it. ${unanswered}, and merge nothing. The same holds while the ` +
      'person is away.',
  ].join(' ')
}

/** By GitHub, whose own rules for the branch hold then too (https://cli.github.com/manual/gh_pr_merge). */
const mergePull = (branch: string): string =>
  `Before you ask, run gh pr checks ${branch}: where a check has failed, leave the first answer out and say which one. ` +
  'Where the pull request is a draft, the first answer says that you mark it as ready, which gh pr ready does. On the first ' +
  `wait for each check that still runs, and then run gh pr merge ${branch} with --merge, --squash or --rebase, whichever the ` +
  "project's earlier pull requests were merged by. Where a check fails or GitHub refuses, force nothing, open nothing and " +
  'tell the person what it said.'

/**
 * On this computer. A merge that is no fast-forward overwrites an ignored file even with that option. The first switch,
 * where it goes through, shows that none lies where a file of the branch goes. It takes the commit alone, since Git refuses
 * a branch that another worktree has checked out. Behind the server's branch the push would be refused.
 */
function mergeHere({ branch, base, remote }: Unmerged): string {
  const [asks, raises, pushes] =
    remote === null
      ? ['', '', '']
      : [
          `The first answer says that ${base} then goes to the server (${remote}) too, and names each commit that git log ` +
            `${remote}/${base}..${base} shows before you ask, since it goes along. `,
          `then git merge --ff-only --no-overwrite-ignore ${remote}/${base}, `,
          ` Then run git push ${remote} ${base}. Where that is refused, force nothing: ${base} holds the finished part on ` +
            'this computer all the same, and the session can begin. Tell the person that the server lacks it, and what Git ' +
            'said.',
        ]
  return (
    `${asks}On the first run these in your own shell, one after the other, and stop where one refuses: git switch ` +
    `--no-overwrite-ignore --detach ${branch}, then git switch --no-overwrite-ignore ${base}, ${raises}then git merge ` +
    `${branch}. Where the second refuses, git switch - takes the folder back to its branch. Where one refuses, or the merge ` +
    'stops at a conflict, which git merge --abort takes back, open nothing and tell the person what Git said.' +
    pushes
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
