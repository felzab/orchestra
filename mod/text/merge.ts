/** Why a merge of a landing or the commit of an undo stopped, how everything was left, and what to do. */
import { workTexts } from './work.ts'

const listed = (paths: readonly string[]): string => paths.map((path) => `- ${path}`).join('\n')

const again = 'Then make the same call again.'

export const mergeTexts = {
  // What stopped it
  conflict: (paths: readonly string[]): string =>
    `Git cannot join what both branches changed in these files:\n${listed(paths)}`,
  /**
   * For a hook of the project, a file of the person's in the way and every other reason git gives. Of a hook that refused
   * without a word git says no more than how to commit the merge, which orchestra takes back.
   */
  refused: (words: string): string =>
    `Git stopped with these words:\n${workTexts.quote(words)}` +
    (words.includes('Not committing merge')
      ? '\n\nA check that Git runs by itself (a hook) refused this merge. Do not run git commit. If it objects to the ' +
        "message: that is the one of orchestra's own merge, which begins with \"Merge branch\", and no agent can change it. " +
        "Ask the person to let such messages pass, and commit that change of the check on the session's branch. Once the " +
        'check lets it through, make the same call again.'
      : ''),
  /** In front of git's words from the agent's copy, which name a bare path that the person's folder can hold too. */
  inCopy: (tree: string): string =>
    `This happened in the agent's copy of the project, ${tree}, not in the person's folder.`,
  late:
    'Git needed longer than ten minutes, so it was stopped. The project probably has a check that Git runs by itself ' +
    '(a hook), and it did not finish.',
  /** It stands where git's own words would. */
  noGit: 'Git could not be started.',

  // What to do about it
  settle: (session: string, agent: string, tree: string): string =>
    `Have ${agent} merge "${session}" into its own branch in ${tree}, settle these files there and commit them. ${again}`,
  held: (path: string): string => `Another program holds ${path} open. Close it there. ${again}`,
  /** Behind git's words where it refused over what the person has in the checkout. */
  ofPerson:
    "The files Git names here hold work of the person's that is in no Git commit yet, and they were left as they are. " +
    "If Git knows the file, commit the person's change in it. If Git does not know it, move or rename it. Do not delete " +
    `it and do not stash it. ${again}\n\n` +
    'If git status shows no change in the file: another program holds it open, or Git was told to pass over the change. ' +
    'Run git update-index --no-assume-unchanged <path>, then git update-index --no-skip-worktree <path>, and git ' +
    'status shows it.',
  /** Beside `ofPerson`: files that were staged and then changed again. */
  halfStaged: (paths: readonly string[]): string =>
    'Of these files Git also holds an earlier version, which was marked for the next commit (staged). Commit that one ' +
    `first, without naming a file. A commit that names the file would lose it:\n${listed(paths)}`,
  moved: (branch: string): string =>
    `The Git branch "${branch}" got another commit meanwhile, so nothing was changed. Make the same call again; it ` +
    'starts from the new commit.',
  /** Git itself refuses beside an open merge and an open cherry-pick. */
  openRevert:
    'A Git revert was begun in this folder and is not finished, so nothing was changed. Finish it with git revert ' +
    `--continue, or, to drop it, git revert --quit, which leaves every file as it is. ${again}`,

  // How it was left
  kept: (agent: string, tree: string): string => `Nothing landed. The work of ${agent} is kept in ${tree}.`,
  notPutBack: (folder: string, words: string): string =>
    `Git stopped half way in ${folder} and could not undo it, so files of this landing still stand there:\n` +
    `${workTexts.quote(words)}\nClose the programs that have these files open. ${again}`,
  offBranch: (tree: string, branch: string, words: string): string =>
    `The agent's copy in ${tree} could not be brought back onto its Git branch "${branch}":\n${workTexts.quote(words)}\n` +
    `The next call tries it again. ${again}`,
  /** In the session's checkout, where another program held one file of several. */
  halfWay: (paths: readonly string[]): string =>
    'Git stopped half way, and these files already hold what the new commit brings. They could not be put back. Run git ' +
    `--literal-pathspecs checkout -- <path> for each before the next try:\n${listed(paths)}`,
  /** Beside `halfWay`: a file that somebody wrote in the same moment. */
  changedByOther: (paths: readonly string[]): string =>
    'These files were changed while Git brought the new commit in, and they hold neither the last commit nor the new ' +
    `one. They were left as they are:\n${listed(paths)}`,
  /** It stands beside a merge that was taken back, in this call or in a later one. */
  changedMeanwhile: (patch: string, paths: readonly string[]): string =>
    'While the merge ran, these files were changed, probably by a check that Git runs at each commit (a hook). That ' +
    "change was taken out of them, so that the agent's copy could go back to its Git branch. It is kept in " +
    `${patch}, and git apply brings it back:\n${listed(paths)}`,
  lying: (paths: readonly string[]): string =>
    'These files stand where Git puts new ones. Look at each, and move or delete it before the next try:\n' +
    listed(paths),
  unnoted: (reason: string): string =>
    "Orchestra could not write down the merge it made in the agent's copy, so it took that merge back. " + reason,

  /** Beside a merge that went through. */
  stillThere: (paths: readonly string[]): string =>
    'Another program held these files open, so they are still there, though they are no longer part of the project. ' +
    `Close them and delete them:\n${listed(paths)}`,
}
