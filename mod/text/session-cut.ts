// What is answered where a session does not come to stand on its branch, or not with every file.
import { workTexts } from './work.ts'

/** Git itself proposes to stash or remove a file that is in its way, which orchestra never does with one of the person's. */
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
    'Keep them first by git switch -c <a new name>, then make this call again.',
}
