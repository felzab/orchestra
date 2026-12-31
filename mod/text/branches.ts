// The Git commands of a work, exact for its folder. Claude runs them; the program only looks.
import { olderLine } from '../core/check.ts'
import { counted } from './words.ts'

/** Without the option git writes over a file of the person's that it ignores, and says nothing: git-switch, "--no-overwrite-ignore". */
const switchTo = 'git switch --no-overwrite-ignore'
const commands = (some: readonly string[]): string => some.map((one) => `\`${one}\``).join(', then ')

/** A command that brings the newest state of the server, or none where there is no server. */
const fetched = (remote: string | null): readonly string[] => (remote === null ? [] : [`git fetch ${remote}`])

/** To the main version, which may lack here what the server merged. */
const leaving = (main: string, remote: string | null): readonly string[] => [
  `${switchTo} ${main}`,
  ...(remote === null ? [] : [`git pull --ff-only ${remote} ${main}`]),
]

export const branchTexts = {
  // What `open` says
  /** `start` is the ref it begins at, or `null` for the commit the folder stands on. `isAnew` is whether a merged branch of the name is there. */
  begins: (branch: string, start: string | null, isAnew: boolean): string =>
    `Begin on a Git branch of its own, unless this project names its branches another way: ${commands([
      `${switchTo} --no-track ${isAnew ? '-C' : '-c'} ${branch}${start === null ? '' : ` ${start}`}`,
    ])}. Where Git refuses since files of theirs are in the way, leave those files as they are and ask them.`,
  /** Behind it where the folder stands on a branch of theirs that holds more than the main version. */
  goesBack: (own: string): string => `The work goes back into "${own}".`,
  /** Behind the call that has all of a work checked which began with commits that are not merged. `before` is the commit at which those begin. */
  beginsBehind: (main: string, before: string): string =>
    `The work begins with commits that "${main}" lacks, and its check looks only at what follows them. Where nobody has checked those yet, put this line behind the prompt of that call: ` +
    `"${olderLine(before)}"`,
  /** In a linked worktree, or on a branch that is the work's already. */
  staysOn: (branch: string): string => `Work on the Git branch "${branch}", which this folder stands on, and make no other.`,
  buildsOn: (branch: string, isHere: boolean, main: string): string =>
    `What was built before stands on the Git branch "${branch}" and is not merged into "${main}", so build on it${isHere ? ', where this folder stands' : `: ${commands([`${switchTo} ${branch}`])}`}.`,
  /** For a work that goes on in a folder that stands elsewhere by now. */
  returns: (branch: string, here: string | null): string =>
    `This work's Git branch is "${branch}", and this folder stands on ${here === null ? 'no branch' : `"${here}"`}: ${commands([`${switchTo} ${branch}`])} first.`,
  /** Behind it before a check and at the end, since commits may have gone elsewhere meanwhile. */
  andBringOver: 'Bring over by `git cherry-pick` what of this work was committed elsewhere since, and make the same call again.',
  /** What brings in what is new before the check. */
  bringsIn: (from: string, remote: string | null): string =>
    `Before the check, bring in what is new, and run all again: ${commands([...fetched(remote), `git merge ${from}`])}.`,

  // What `begin` says
  notMerged: (branch: string, base: string, isElsewhere: boolean): string =>
    `The Git branch "${branch}" of the last work is not merged into "${base}". A new work begins without it. ` +
    (isElsewhere
      ? ''
      : `To merge it first, before open: ${commands([`${switchTo} ${base}`, `git merge ${branch}`, `git branch -d ${branch}`])}. `) +
    `To build on it, before open: ${commands([`${switchTo} --detach ${branch}`])}.`,
  /** `leaveFor` is the main version where the folder still stands on the branch. */
  isIn: (branch: string, leaveFor: string | null, remote: string | null): string =>
    `The Git branch "${branch}" of the last work is merged, so take it away before open: ${commands([
      ...(leaveFor === null ? [] : leaving(leaveFor, remote)),
      `git branch -D ${branch}`,
    ])}. Where Git refuses one, leave the rest.`,
  /** Behind it. Somebody may have added to the branch there since. */
  goesThere: (branch: string, tip: string, remote: string): string =>
    `Where \`git ls-remote ${remote} refs/heads/${branch}\` prints ${tip}, take it away there too: \`git push ${remote} --delete ${branch}\`.`,
  /** For a branch that the project names its own way and that may have been there before the work. */
  leaves: (branch: string, main: string, remote: string | null): string =>
    `The Git branch "${branch}" of the last work is merged, so leave it before open: ${commands(leaving(main, remote))}.`,
  ownBranch: (own: string, count: number, main: string): string =>
    `This folder stands on the Git branch "${own}", which holds ${counted(count, 'commit')} that "${main}" lacks. ` +
    'A work begins with them and goes back into that branch: say so in "Shall I build this?", and that it can begin at ' +
    `"${main}" instead, by ${commands([`${switchTo} ${main}`])} before open. Where nothing is asked, the closing message says so.`,

  // What `end` says
  /** `isStaying` is whether the folder is a Git worktree with a branch of its own, which goes back there. */
  merges: (branch: string, base: string, remote: string | null, isPushed: boolean, isStaying: boolean): string =>
    `To bring it into "${base}": ${commands([
      `${switchTo} ${base}`,
      `git merge ${branch}`,
      isStaying ? `${switchTo} ${branch}` : `git branch -d ${branch}`,
    ])}. ` +
    (isPushed && remote !== null ? `Once "${base}" is pushed, the branch goes there too: \`git push ${remote} --delete ${branch}\`. ` : '') +
    `Where Git refuses the merge, take it back by \`git merge --abort\`, go back to "${branch}", bring in what is new by \`git merge ${base}\`, run all, and try again.`,
  /** The branch it goes into is checked out in another folder, where alone git merges into it. */
  mergesElsewhere: (branch: string, base: string, path: string): string =>
    `"${base}" is checked out in ${path}, so this folder cannot merge into it. Tell them to write there, before they close this conversation: "Merge the Git branch ${branch}."`,
  /** Git does not see that GitHub merged a branch as one commit, and `gh` names an earlier pull request of the branch too. */
  byPull: (branch: string, base: string, remote: string, isStaying: boolean): string =>
    `With a pull request the branch stays until \`gh pr view ${branch} --json state,headRefOid\` says MERGED and names the commit that \`git rev-parse ${branch}\` prints${
      isStaying
        ? '.'
        : `. Then: ${commands([`${switchTo} ${base}`, `git pull --ff-only ${remote} ${base}`, `git branch -D ${branch}`, `git push ${remote} --delete ${branch}`])}, the last one only where the server still has it.`
    }`,
  /** Behind `givesUp`, with what is said of a work that was not given up. */
  goodEnough: (brings: string): string => `Where they call it good enough: ${brings}`,
  /**
   * `back` is where the folder stood, or `null` where the work stands on that very branch. `before` is the last commit of what the
   * branch held already and is not merged, or `null` for none.
   */
  givesUp: (branch: string | null, back: string | null, before: string | null): string =>
    'Where their words give the work up, merge nothing. Commit what is still open of yours, and put their folder back by ' +
    (back === null
      ? '`git revert --no-edit <your first commit>^..HEAD`; where they made commits of their own since, revert yours alone. The earlier commits keep what was built.'
      : `\`${switchTo} ${back}\`. The Git branch "${branch ?? ''}" keeps what was built.` +
        (before === null ? '' : ` What it held before ends at commit ${before} and is not merged yet: say so, since a merge or a pull request of the whole branch brings in what they gave up too.`)),
}
