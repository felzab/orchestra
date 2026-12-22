// What `land` says of the project's own steps.
import type { Approval } from '../core/types.ts'
import { quoteShort } from './gate.ts'

/** How many paths the answer of `land` names in one list, since a step can make thousands of files. */
export const mostNamed = 20

const listed = (paths: readonly string[]): string => {
  const left = paths.length - mostNamed
  const named = paths.slice(0, mostNamed).map((path) => `\`${path}\``)
  return `${named.join(', ')}${left > 0 ? ` and ${String(left)} more` : ''}`
}

const notMerged = "Nothing was merged into the session's branch."

export const landStepsTexts = {
  /** `told` holds a sentence on each file. */
  unsure: (told: readonly string[]): string =>
    ["Which steps the project's `land.steps` asks for cannot be told, so none was run.", ...told, notMerged].join('\n'),
  changed: (paths: readonly string[]): string =>
    `The project's steps changed these files of the landing: ${listed(paths)}.`,

  failed: (command: string, exitCode: number | null): string =>
    `The step \`${command}\` of the project's \`land.steps\` ended with exit code ${String(exitCode)}. ` +
    `${notMerged} Once the step is repaired, the same call runs the steps again.`,
  lastLines: (tail: string, output: string): string =>
    tail === '' ? 'It printed nothing.' : `Its last lines, of all it printed in ${output}:\n${quoteShort(tail)}`,
  notSetUp:
    "The steps run in the agent's fresh copy of the project, and `tree.setup`, which prepares such a copy, is not set. Where the step needs installed packages, set it.",
  notRun: (command: string, why: Exclude<Approval, 'allowed'>, branch: string): string =>
    `The step \`${command}\` of the project's \`land.steps\` was not allowed to run: ` +
    (why === 'refused'
      ? 'the person said no to it. The next conversation asks again, and so does this one once the command is changed. '
      : 'the person has not said yes to it: the question was closed or answered otherwise, or nobody could be asked. The same call asks again. ') +
    `${notMerged} The agent's work is kept on its branch ${branch}.`,

  /** The commits that a step made by itself before a later one failed. */
  leftBehind: (commits: readonly string[], branch: string): string =>
    `One of the steps made a commit of its own in Git. It stays on the agent's branch ${branch}: ${commits.join(', ')}.`,
  /** `reason` is git's own, or that of the file that could not be removed. */
  notPutBack: (tree: string, reason: string): string =>
    `What the steps changed in ${tree} could not all be put back:\n${quoteShort(reason)}`,

  /** `words` is what git and the project's hook printed. */
  notCommitted: (tree: string, words: string): string =>
    `Git or a hook of the project's did not take the commit of what the steps changed. ${notMerged} ` +
    `The changed files stay uncommitted in ${tree}. Call land again: it names each of them and says how they are cleared, and after that the landing can go on. ` +
    `This was said:\n${quoteShort(words)}`,
}
