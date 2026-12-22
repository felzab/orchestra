// What is answered where a session does not come to stand on its branch, or not with all that the folder held before.
import { workTexts } from './work.ts'

/** Git itself proposes to stash or remove a file that is in its way, which orchestra never does with the person's. */
const spareFiles =
  'If Git names files of yours here, commit them to Git or move them to another place first. Do not stash or delete ' +
  'them, even where Git proposes it.'

const stillThere = 'so this folder is still on the branch it was on. Git said:'

export const sessionCutTexts = {
  spareFiles,
  notCut: (branch: string, words: string): string =>
    `Git could not make the branch "${branch}" for this session, ${stillThere}\n${workTexts.quote(words)}\n\n${spareFiles}`,
  notSwitched: (branch: string, words: string): string =>
    `Git could not check out this session's branch "${branch}", ${stillThere}\n${workTexts.quote(words)}\n\n${spareFiles}`,
  /** The next call finds the branch checked out and says nothing, so the way back stands here. */
  filesHeld: (words: string): string =>
    'Git checked out the branch, but could not replace these files, since another program holds them open:\n' +
    `${workTexts.quote(words)}\n\nThey still hold the version of the branch before. Close that program, then bring each ` +
    'file back by git checkout -- <its path>.',
  onNoBranch:
    'The last Git commits in this folder are on no Git branch, so nothing would lead back to them after a switch. ' +
    'Keep them first by git switch -c <a new name>.',
  /** `standing` is the branch that was checked out before the session's was cut from `base`. */
  leftBehind: (standing: string, branch: string, base: string): string =>
    `This folder stood on the Git branch "${standing}". This session's branch "${branch}" begins at "${base}", so what ` +
    `only "${standing}" holds is not in this folder now; "${standing}" keeps it. If this work builds on it, merge ` +
    `"${standing}" into "${branch}" before the first agent is sent out.`,
  /** For a folder whose own branch stays checked out, where `open` was given another one to build on. */
  notIn: (wanted: string, standing: string): string =>
    `This session works on the Git branch "${standing}" that this folder stands on, and that one does not hold all of ` +
    `"${wanted}", on which this work is to build. Merge "${wanted}" into "${standing}" first.`,
}
