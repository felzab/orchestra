// The page a session leaves for the next, `notes/<session>.md`, and what `end` says where it is too long.
import type { LogFields } from '../core/records.ts'
import type { DetailField } from './note.ts'

/** An entry and the bytes it takes on the page. */
interface Sized {
  readonly number: number
  readonly size: number
}

const bytes = (size: number): string => `${String(size)} bytes`

export const endNoteTexts = {
  // The page
  title: (session: string): string => `# What ${session} leaves for the next session`,
  /**
   * The headings in the order of the page. What was done unasked is for the person and stands in the handback alone, and
   * what became of a proposed saving is for the next reading of the plan for savings.
   */
  headings: [
    ['most-important', '## Most important'],
    ['mishap', '## What went wrong'],
    ['rejected', '## Ways not taken'],
    ['by-hand', '## Done by hand'],
  ] satisfies readonly (readonly [LogFields<'noted'>['note'], string])[],
  entry: (number: number, text: string): string => `- Entry ${String(number)}: ${text}`,
  details: {
    mechanism: 'How it came about',
    cost: 'What it cost',
    rule: 'The rule it leaves',
    reason: 'Why',
    reopenedBy: 'What would reopen it',
    fate: 'What became of it',
  } satisfies Readonly<Record<DetailField, string>>,
  detail: (label: string, text: string): string => `  - ${label}: ${text}`,
  /** True too where only what stands under no heading was noted. */
  nothing: 'Nothing was noted for the next session.',

  // Why the session goes on
  tooLong: (session: string, size: number, most: number, longest: readonly Sized[]): string =>
    `The session ${session} goes on, since its note for the next session would take ${bytes(size)} and may take ` +
    `${bytes(most)} at most. The longest: ${longest.map((one) => `entry ${String(one.number)} with ${bytes(one.size)}`).join(', ')}. ` +
    'Each of these has to be filed again in fewer words, by note with the old entry\'s number in "replaces"; Claude can ' +
    'do that. Then end the session again.',
}

/** The name of the step, as the answer gives it where it breaks. */
export const writePage = 'write the note for the next session'
