/** Why one of the two merges of a landing stopped, how everything was left, and what to do. */
import { workTexts } from './work.ts'

const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

const again = 'Then make the same call again.'

export const mergeTexts = {
  // What stopped it
  conflict: (paths: readonly string[]): string =>
    `Git cannot join what both branches changed in these files:\n${listed(paths)}`,
  /** For a hook of the project, a change that is staged and every other reason git gives. */
  refused: (words: string): string => `Git did not make the merge:\n${workTexts.quote(words)}`,
  late:
    'The merge took longer than ten minutes, so it was stopped. The project probably has a check that Git runs at each ' +
    'commit (a hook), and it did not finish.',
  /** It stands where git's own words would. */
  noGit: 'Git could not be started.',
  nothingNew: (branch: string): string =>
    `The session's branch holds all of "${branch}" already, so there was nothing to merge and nothing landed.`,

  // What to do about it
  settle: (session: string, agent: string, tree: string): string =>
    `Have ${agent} merge "${session}" into its own branch in ${tree}, settle these files there and commit them. ${again}`,
  held: (path: string): string => `Another program holds ${path} open. Close it there. ${again}`,
  halfStaged: (paths: readonly string[]): string =>
    'Git holds a version of these files that was marked for the next commit (staged), and the file on the disk has ' +
    `changed since. Commit the marked version first, since unmarking it would lose it:\n${listed(paths)}`,

  // How it was left
  kept: (agent: string, tree: string): string => `Nothing landed. The work of ${agent} is kept in ${tree}.`,
  notPutBack: (folder: string, words: string): string =>
    `Git stopped half way in ${folder} and could not undo it, so files of this landing still stand there:\n` +
    `${workTexts.quote(words)}\nClose the programs that have these files open. ${again}`,
  leftStaged: (folder: string, paths: readonly string[]): string =>
    `The merge was cut off in ${folder}, and other changes were marked for the next commit (staged) there meanwhile. ` +
    `So nothing was undone. These files are marked:\n${listed(paths)}`,
  /** It stands beside a merge that was taken back, in this call or in a later one. */
  changedMeanwhile: (patch: string, paths: readonly string[]): string =>
    'While the merge ran, these files were changed, probably by a check that Git runs at each commit (a hook). That ' +
    `change was taken out of them, so that the merge could be undone. It is kept in ${patch}, and git apply brings it ` +
    `back:\n${listed(paths)}`,
  lying: (paths: readonly string[]): string =>
    'These files stand where the landing puts new ones. Look at each, and move or delete it before the next try:\n' +
    listed(paths),
  unnoted: (reason: string): string =>
    "Orchestra could not write down the merge it made in the agent's copy, so it took that merge back. " + reason,

  /** Beside a merge that went through. */
  stillThere: (paths: readonly string[]): string =>
    'Another program held these files open, so they are still there, though they are no longer part of the project. ' +
    `Close them and delete them:\n${listed(paths)}`,
}
