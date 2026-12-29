// What `gate` answers.
import type { Approval } from '../core/types.ts'
import { workTexts } from './work.ts'

/** What a program printed, quoted. A line ends after 300 characters, since minified code can stand in one of a million. */
const quoteShort = (text: string): string =>
  workTexts
    .quote(text)
    .split('\n')
    .map((line) => line.replace(/^(> .{300}).+$/su, '$1 [cut here]'))
    .join('\n')

/** The files by their names. A long list names its first ones. */
const listed = (paths: readonly string[]): string =>
  `${paths.slice(0, 20).map((path) => `\`${path}\``).join(', ')}${paths.length > 20 ? ` and ${String(paths.length - 20)} more` : ''}`

const whyNot: Readonly<Record<Exclude<Approval, 'allowed'>, string>> = {
  refused:
    'the person said no to it, so nothing here waits for it, and the closing message has to say that it did not run. The next conversation asks again, and so does this one once the command is changed.',
  barred:
    "a permission rule of the person's keeps Claude from running it. So nothing here waits for it, and the closing message has to say that it did not run.",
  unasked: 'the person has not said yes to it yet. The next call of "gate" asks them again.',
}

export const gateTexts = {
  notSet:
    'This project has no check of its own set, so none was run. The setting `gate` in the file .claude/orchestra/config.json names one. If the project has tests, run them yourself.',
  /** `told` holds a sentence on each file. */
  unsure: (told: readonly string[]): string =>
    ["What this project's check is cannot be told, so none was run.", ...told].join('\n'),
  nothingDue:
    "None of the project's checks had to run: nothing that their paths cover has changed since each of them last passed.",

  ranOn: (commit: string): string =>
    `The project's check ran in the project's folder as it stands now: at the Git commit ${commit}, together with any change there that is in no commit yet.`,
  /** `before` is how long the last run took in which it passed, where this one took much longer. */
  result: (command: string, exitCode: number | null, seconds: number, output: string, before: number | null = null): string =>
    `- \`${command}\` ${exitCode === 0 ? 'passed' : 'failed'} with exit code ${String(exitCode)}` +
    ` after ${String(seconds)} seconds${before === null ? '' : `, ${String(before)} when it last passed`}. What it printed: ${output}`,
  lastLines: (tail: string): string => `Its last lines:\n${quoteShort(tail)}`,
  notRun: (command: string, why: Exclude<Approval, 'allowed'>): string => `- \`${command}\` was not allowed to run: ${whyNot[why]}`,
  /** Behind `nothingDue`, which goes by commits alone. */
  notCounted: (paths: readonly string[]): string =>
    `These files are in no Git commit, so that says nothing of them: ${listed(paths)}. Commit what belongs to this work, and call "gate" again.`,
  /** Why nothing runs. */
  uncommitted: (paths: readonly string[]): string =>
    'These files are in no Git commit, and the commit may not pass without them: ' +
    `${listed(paths)}. ` +
    'Commit what belongs to this work, have Git ignore what no commit needs, and ask the person about a change of theirs',
  /** In the closing message, for the person. */
  saidNo: (commands: readonly string[]): string =>
    `Not run, since you said no to it or a permission rule of yours bars it: the project's own check ${commands.map((command) => `\`${command}\``).join(', ')}.`,
  // Why `end` keeps the session open
  failed: (command: string, exitCode: number | null): string =>
    `The project's own check \`${command}\` ${exitCode === null ? 'was broken off' : `ended with ${String(exitCode)}`} on the ` +
    'last Git commit. Mend what it names, and call `gate` again.',
  due: (commands: readonly string[]): string =>
    `The project's own ${commands.length === 1 ? 'check has' : 'checks have'} not run on the last Git commit: ` +
    `${commands.map((one) => `\`${one}\``).join(', ')}. Call \`gate\`.`,
  unknown: (told: readonly string[]): string =>
    ["Whether the project's own check passed cannot be told.", ...told].join(' '),

  /** `told` is the sentence on why the line was not written. */
  unlogged: (told: string): string =>
    `This result could not be noted in the log of the work, so it does not count for the next call of "gate". ${told}`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const gateSteps = {
  askBars: "compare the conversation and the branch with the session's",
  readSettings: "read the project's settings",
  findDue: 'look for what has changed since each check passed',
  run: "run the project's check",
  record: "note the result of the project's check",
}
