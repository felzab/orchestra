// The lines of the requirement table, which `status` and `plan-show` print.
import { asOneLine, onOneLine } from '../core/one-line.ts'
import type { RequirementState, TableRow } from '../core/requirement-table.ts'

/** What became of a requirement. The table says it of one, and the handback behind their number. */
export const became: Readonly<Record<RequirementState, string>> = {
  proven: 'shown to hold',
  built: 'built and not shown to hold',
  open: 'still open',
  carried: 'passed on',
  amended: 'left out by a change of the plan',
  dropped: 'given up on your word',
}

/** As many characters of a statement as a line shows, so that a hundred lines stay readable. */
const shown = 80

export const shortened = (words: string): string => onOneLine(words.length > shown ? `${words.slice(0, shown)}...` : words)

type Proof = NonNullable<TableRow['proof']>
const shownBy: Readonly<Record<Proof['kind'], string>> = {
  test: 'the test',
  command: 'the command',
  driven: 'trying out',
  evaluation: 'the evaluation',
  reading: 'the reader',
  look: 'your own look,',
}

/** `isSession` is whether the holder is a session of the work's plan. */
const passedOn = (holder: string, isSession: boolean): string =>
  holder === 'person' ? 'passed on to you' : `passed on to ${isSession ? 'the session ' : ''}${asOneLine(holder)}`

export const tableTexts = {
  counts: (counted: readonly (readonly [RequirementState, number])[]): string =>
    `The requirements: ${counted.map(([state, number]) => `${String(number)} ${became[state]}`).join('; ')}.`,
  row: ({ requirement, state, item, session, proof, isAhead, isToSession }: TableRow): string => {
    const { id, statement, carried } = requirement
    // Nobody has to place what was given up, left out or passed on.
    const isOver = state === 'dropped' || state === 'amended' || state === 'carried'
    const parts = [
      state === 'carried' && carried !== undefined ? passedOn(carried.holder, isToSession) : became[state],
      ...(item === null && (isAhead || isOver) ? [] : [item ?? 'not yet given to any part of the plan']),
      session === null ? 'in no session' : `${isAhead ? 'for the session ' : ''}${asOneLine(session)}`,
      ...(proof === undefined ? [] : [tableTexts.proof(proof)]),
    ]
    return `- ${id} ${shortened(statement)}: ${parts.join(' · ')}`
  },
  proof: ({ kind, what, result, commit }: Proof): string => {
    // What ran is kept as its exit code, which is 0, with what it answered behind it where that was given.
    const [code, words = ''] = kind === 'reading' || kind === 'look' ? [] : (/^0(?:: (.*))?$/s.exec(result) ?? [])
    const answered = code === undefined ? result : words
    return (
      `shown by ${shownBy[kind]} ${asOneLine(what)}` +
      (code === undefined ? '' : ', which ended with exit code 0') +
      (answered === '' ? '' : `, with the result ${shortened(answered)}`) +
      (commit === null ? '' : `, at the Git commit ${commit.slice(0, 12)}`)
    )
  },
}
