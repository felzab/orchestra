// What `end` says.
import { changed, listed } from './words.ts'

export const endTexts = {
  noWork: 'This conversation holds no open work, so nothing ends.',
  stillChecking:
    'An agent is still checking this work, or waits for a command of its own. Wait for its answer, then call end again. A server that it left running is stopped with TaskStop, and so is the agent itself where they give the work up.',
  takenOver: 'Another conversation went on with this work, so nothing ends here.',
  noStage: (name: string): string => `No work "${name}" with a next stage waits in this folder, so nothing changed.`,
  stageDropped: (name: string): string => `The next stage of "${name}" is taken away, and no later start names it. What was built before stays.`,

  // For the closing message
  ended: (name: string): string => `The work "${name}" has ended. For the closing message:`,
  notChecked: 'Nobody has checked it: say so in its first line.',
  /** Behind what nobody has read of a review. */
  saysUnread: 'Say in the first line of the closing message that nobody read it, unless somebody has by an order in other words.',
  /** `harms` is how many of them tried one harm alone. */
  checked: (count: number, harms: number): string =>
    `${count === 1 ? 'One fresh agent' : `${String(count)} fresh agents`} checked it` +
    `${harms === 0 ? '' : `, and ${harms === 1 ? 'one more' : `${String(harms)} more`} tried to make one harm happen`}.`,
  /** `isBuilt` is `false` for a review. One that answered in another conversation is named nowhere before. */
  reports: (paths: readonly string[], isBuilt: boolean): string =>
    `What they found stands in ${paths.join(', ')}. Read each that you have not read before you ` +
    (isBuilt
      ? 'bring the work in: where a fault in it still stands that the person does not know of, open the work again and correct that first.'
      : 'give the answer.') +
    ' Hold the closing message against all of them: it names each point that you neither corrected nor told the person of.',
  nothingSince: 'No commit changed anything since.',
  /** `count` is `null` where Git counts no lines in a file that changed. */
  since: (count: number | null, files: number, isChecked: boolean): string =>
    `Since ${isChecked ? 'then' : 'the start'} ${changed(count, files)}, which nobody has looked at. Say so.`,
  page: (title: string, at: string): string => `the page "${title}" at ${at}, unless they have answered it in the chat`,
  /** What they have not answered yet. */
  waiting: (asked: readonly string[]): string => `Still waiting for an answer of theirs, so name it: ${asked.join('; ')}`,
  /** For the next `begin`. */
  unanswered: (asked: readonly string[]): string => `An answer, unless they have given it since: ${asked.join('; ')}`,
  loose: (files: readonly string[]): string => `In no commit, and looked at by nobody: ${listed(files)}.`,
  /** `share` is in points of the week. */
  ofWeek: (share: number): string =>
    `Only where they ask, now or in their standing instructions: since this work began, ${share < 1 ? 'less than 1' : `about ${String(Math.round(share))}`} % of their week was used, with all else they used Claude for.`,

  stage: (name: string): string =>
    `The next stage is written down. Begin it now by open with "${name}" in work, once this one is brought in or left on its branch for a pull request. Where it has to wait, /orchestra:start names it later.`,
}
