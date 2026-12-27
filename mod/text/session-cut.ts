// What is answered where a session does not come to stand on its branch, or not with all that the folder held before.
import { workTexts } from './work.ts'

/** Git itself proposes `--quit`, by which it forgets the merge, and the next commit is an ordinary one. */
const spareMerge =
  'If Git says that a merge, a rebase or the like is open, finish it or take it back with the person first, and never ' +
  'end it by --quit.'

/** Git itself also proposes to stash or remove a file that is in its way, which orchestra never does with the person's. */
const spareFiles =
  'If Git names files of yours here, commit them to Git or move them to another place first. Do not stash or delete ' +
  `them, even where Git proposes it. ${spareMerge}`

const stillThere = 'so this folder is still on the branch it was on. Git said:'

export const sessionCutTexts = {
  spareFiles,
  notCut: (branch: string, words: string): string =>
    `Git could not make the branch "${branch}" for this session, ${stillThere}\n${workTexts.quote(words)}\n\n${spareFiles} ` +
    'If Git says that the branch exists already, rename or delete that one only after the yes of the person, since it ' +
    'may hold work of theirs.',
  notSwitched: (branch: string, words: string): string =>
    `Git could not check out this session's branch "${branch}", ${stillThere}\n${workTexts.quote(words)}\n\n${spareFiles}`,
  /** The next call finds the branch checked out and says nothing, so the way back stands here. */
  filesHeld: (words: string): string =>
    'Git checked out the branch, but could not replace these files, since another program holds them open:\n' +
    `${workTexts.quote(words)}\n\nThey still hold the version of the branch before, and what the ` +
    'person changed or saved since. Close that program, then look at each file with git diff -- <its path>, which shows ' +
    'that beside what the two branches differ in. Only where nothing in it is the person\'s, bring the file back by ' +
    'git checkout -- <its path>. Else leave it as it is and ask them.',
  onNoBranch:
    'The last Git commits in this folder are on no Git branch, so nothing would lead back to them after a switch. ' +
    `Keep them first by git switch -c <a new name>. ${spareMerge}`,
  /** `standing` is `null` where no branch was checked out before. */
  isCut: (standing: string | null, branch: string): string =>
    `This folder is on the new Git branch "${branch}" now` + (standing === null ? '.' : `; "${standing}" is kept beside it.`),
  /**
   * For a folder whose own branch stays checked out. `isMain` is whether the parts of a plan land on it and it is the main
   * version itself.
   */
  stays: (standing: string, isMain: boolean): string =>
    `This session works on the Git branch "${standing}" that this folder stands on. Commit there and make no other branch ` +
    'yourself, since orchestra reads this one alone.' +
    (isMain
      ? ' What lands on it is in the main version at once, so where the person wants to look at something first, let them ' +
        'look before it lands.'
      : ''),
  /** `standing` is the branch that was checked out before the session's was cut from `base`. */
  leftBehind: (standing: string, branch: string, base: string): string =>
    `This folder stood on the Git branch "${standing}". This session's branch "${branch}" begins at "${base}", so what ` +
    `only "${standing}" holds is not in this folder now; "${standing}" keeps it. If this work builds on it, merge ` +
    `"${standing}" into "${branch}" before the first agent is sent out.`,
  /** `branch` is that of the session before a later wish. */
  onUnmerged: (branch: string, base: string): string =>
    `The work so far is not merged into "${base}", so this wish builds on its Git branch "${branch}".`,
  /** For a folder whose own branch stays checked out, where `open` was given another one to build on. */
  notIn: (wanted: string, standing: string): string =>
    `This session works on the Git branch "${standing}" that this folder stands on, and that one does not hold all of ` +
    `"${wanted}", on which this work is to build. Merge "${wanted}" into "${standing}" first.`,
}
