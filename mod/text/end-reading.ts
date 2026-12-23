// What the coordinator reads of the one reader of what a session leaves for the next, and the notes of that reader's order.
import { asOneLine } from '../core/order.ts'
import type { LedgerEntry } from '../core/records.ts'

const thenAgain = 'Then call `end` again.'

export const readingTexts = {
  /** The title of the order's item, which stands in no plan. */
  title: 'The note and the changed lines of the next specification',
  /** `specification` is where the next session's requirements stand, and `ids` those that nobody has read since they changed. */
  notes: (note: string, specification: string, ids: readonly string[]): string =>
    [
      `Read the note this session leaves for the next one: ${note}`,
      ids.length === 0
        ? `No line of ${specification} has changed since it was last read, so the note is all you judge.`
        : `Of ${specification} read these lines, which changed after they were last read: ${ids.join(', ')}`,
    ].join('\n'),

  // Why the session stays open
  /** The `Agent` call follows it. */
  goesOut:
    'The session stays open until one reviewer has read what it leaves for the next one. Make the call below, judge the ' +
    `report with \`judge\`, and close each of its findings with \`settle\` once it is dealt with. ${thenAgain}`,
  notJudged: (name: string): string =>
    `The session stays open, since the report of ${name} on what it leaves for the next one is not accepted yet: call \`judge\` on it. ${thenAgain}`,
  sentBack: (name: string): string =>
    `The session stays open, since the report of ${name} on what it leaves for the next one was sent back: tell ${name} by ` +
    `\`SendMessage\` what its next report has to mend, and judge that report with \`judge\`. ${thenAgain}`,
  openFindings: (findings: readonly LedgerEntry[]): string =>
    [
      'The session stays open, since these findings on what it leaves for the next one are open:',
      ...findings.map(({ id, text }) => `- ${id}: ${asOneLine(text)}`),
      `Close each with \`settle\` once it is dealt with. ${thenAgain}`,
    ].join('\n'),
}

/** The name of the step, as the answer gives it where it breaks. */
export const readingStep = 'have a reviewer read what the session leaves for the next one'
