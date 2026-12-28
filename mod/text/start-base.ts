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
  /** The branch the folder stands on, or `branch` where it stands on none. */
  readonly standing: string
  /** Whether the base only lacks commits of the server's, and has none of its own. */
  readonly isBaseBehind: boolean
  /** Whether Git knows a branch of the base's name on the server. */
  readonly isBaseThere: boolean
  /** The last commit of the pull request, where the branch here ends at one that GitHub lacks, or `null`. */
  readonly lacking: string | null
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
    ...(remote === null ? [] : [publishes(base)]),
    state === 'open' ? mergePull(unmerged) : mergeHere(unmerged),
    `Then call begin again, and ask nothing anew that they have answered already. ` +
      `${remote === null ? '' : `Where they would wait, ${wait} `}${build}`,
    `Merge on the first answer alone: a typed start is no yes to it. ${unanswered}, and merge nothing. The same holds while the ` +
      'person is away.',
  ].join(' ')
}

const publishes = (base: string): string =>
  `Before you ask, look whether a push to ${base} publishes the project, as by a workflow in it or a host such as Vercel or ` +
  'Netlify: where it does, or you cannot tell, the first answer says that it can also put this online.'

/** By GitHub, whose own rules for the branch hold then too (https://cli.github.com/manual/gh_pr_merge). */
function mergePull({ branch, base, lacking }: Unmerged): string {
  const [names, pushes] =
    lacking === null
      ? ['', '']
      : [
          `GitHub lacks commits of the branch here: the first answer names those that git log ${lacking}..${branch} shows, and ` +
            'says that you push them first. Where git log does not know that commit, GitHub has commits that are missing ' +
            'here: leave the first answer out and say so. ',
          `push ${branch}, let the checks it had start anew, `,
        ]
  return (
    `Run gh pr checks ${branch} and gh pr view ${branch} --json baseRefName,isDraft too. Where a check has failed, or the pull ` +
    `request goes into another branch than ${base}, leave the first answer out and say which one. No checks reported is no ` +
    `failure. Where it is a draft, the first answer says that you mark it as ready, which gh pr ready does. ${names}On the ` +
    `first ${pushes}wait for each check that still runs, and then run gh pr merge ${branch} with --merge, --squash or ` +
    "--rebase, whichever the project's earlier pull requests were merged by. Where a check fails or GitHub refuses, force " +
    'nothing, open nothing and tell the person what it said.'
  )
}

/**
 * On this computer. A merge that is no fast-forward overwrites an ignored file even with that option. The first switch,
 * where it goes through, shows that none lies where a file of the branch goes. It takes the commit alone, since Git refuses
 * a branch that another worktree has checked out. Behind the server's branch the push would be refused.
 */
function mergeHere({ branch, base, remote, standing, isBaseBehind, isBaseThere }: Unmerged): string {
  const [asks, pushes] =
    remote === null
      ? ['', '']
      : [
          `Run gh pr view ${branch} --json state too. Where it shows a pull request, call begin again and go by that. Where ` +
            'begin still finds none, leave the first answer out and say what gh shows, and where that is a merged one, offer ' +
            `in its place to begin at ${base}, by open without "base". Where gh neither shows one nor says that there is none, ` +
            'do not recommend the first answer, which then says that a pull request may be open or ' +
            `closed there. The first answer says too that ${base} then goes to the server (${remote}), ` +
            (isBaseThere
              ? `and names each commit that git log ${remote}/${base}..${base} shows before you ask, since it goes along. `
              : 'with all that it holds, since Git knows no such branch there yet. '),
          ` Once it is merged, run git push ${remote} ${base}. Where that is refused, force nothing: ${base} holds the finished part on ` +
            'this computer all the same, and the session can begin. Tell the person that the server lacks it, and what Git ' +
            'said.',
        ]
  const raises = isBaseBehind && remote !== null ? `then git merge --ff-only --no-overwrite-ignore ${remote}/${base}, ` : ''
  return (
    `${asks}On the first run these in your own shell, one after the other: git switch --no-overwrite-ignore --detach ` +
    `${branch}, then git switch --no-overwrite-ignore ${base}, ${raises}then git merge ${branch}. Where one refuses, run no ` +
    'other: git merge --abort takes back a merge that stopped at a conflict, git switch --no-overwrite-ignore ' +
    `${standing} takes the folder back to its branch, and you open nothing and tell the person what Git said.${pushes}`
  )
}

const onNo = ({ name }: Level): string =>
  `On a no call open with "base" at ${quoted(name)}, which leaves that branch as it is. Where the request held the yes ` +
  'to the work already, leave the question out, make that call, and say in one sentence that the branch was left as it is.'

export const startBaseTexts = {
  /** For new work. */
  offer: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, ask nothing about it: call open with "base" at ${quoted(level.name)}, so that the ` +
    'work begins on the newest state and that branch stays as it is. Say so in one sentence in the playback or in "Shall I build ' +
    'this?", and that the branch gets those commits too once the work is merged into it.',
  /** The same in a folder where the session works on that branch itself. */
  offerOwn: (level: Level): string =>
    `${isBehind(level)}. For work that builds something, ask in the playback, or beside "Shall I build this?": "Your work goes on in the Git branch ` +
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
