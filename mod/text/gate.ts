// What `gate` answers.
import type { Approval } from '../core/types.ts'
import { workTexts } from './work.ts'

export const gateTexts = {
  notSet:
    'This project has no check of its own set, so none was run. The setting `gate` in the file .claude/orchestra/config.json names one.',
  /** `told` holds a sentence on each file. */
  unsure: (told: readonly string[]): string =>
    ["What this project's check is cannot be told, so none was run.", ...told].join('\n'),
  nothingDue:
    "None of the project's checks had to run: nothing that their paths cover has landed or was taken back since each of them last passed.",

  ranOn: (commit: string): string => `The project's check ran on the Git commit ${commit}.`,
  /** `exitCode` is `null` where the command was ended before it gave one. */
  result: (command: string, exitCode: number | null, seconds: number, output: string): string =>
    `- \`${command}\` ` +
    (exitCode === null
      ? 'was ended before it gave an exit code'
      : `${exitCode === 0 ? 'passed' : 'failed'} with exit code ${String(exitCode)}`) +
    ` after ${String(seconds)} seconds. What it printed: ${output}`,
  lastLines: (tail: string): string => `Its last lines:\n${workTexts.quote(tail)}`,
  notRun: (command: string, why: Exclude<Approval, 'allowed'>): string =>
    `- \`${command}\` was not allowed to run: ` +
    (why === 'refused'
      ? 'the person said no to it. The next conversation asks again, and so does this one once the command is changed.'
      : 'the person has not said yes to it yet. The next call of "gate" asks again.'),
  /** `told` is the sentence on why the line was not written. */
  unlogged: (told: string): string =>
    `This result could not be noted in the log of the work, so it does not count for the next call of "gate". ${told}`,
}

/** The names of the steps, as the answer gives them where one breaks. */
export const gateSteps = {
  askBars: "compare the conversation and the branch with the session's",
  readSettings: "read the project's settings",
  findDue: 'look for what has landed since each check passed',
  run: "run the project's check",
  record: "note the result of the project's check",
}
