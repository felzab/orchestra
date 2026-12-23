// The lines of the requirement table, which `status` and `plan-show` print.
import { asOneLine, onOneLine } from '../core/order.ts'
import type { RequirementState, TableRow } from '../core/requirement-table.ts'

/** As many characters of a statement as a line shows, so that a hundred lines stay readable. */
const shown = 80

const shortened = (words: string): string => onOneLine(words.length > shown ? `${words.slice(0, shown)}...` : words)

const states: Readonly<Record<RequirementState, string>> = {
  open: 'open',
  built: 'built, not proven',
  proven: 'proven',
  amended: 'amended, not built',
  carried: 'carried',
  dropped: 'dropped',
}

export const tableTexts = {
  counts: (counted: readonly (readonly [RequirementState, number])[]): string =>
    `The requirements: ${counted.map(([state, number]) => `${String(number)} ${states[state]}`).join('; ')}.`,
  row: ({ requirement, state, item, session, proof }: TableRow): string => {
    const { id, statement, carried } = requirement
    const parts = [
      state === 'carried' && carried !== undefined ? `carried to ${onOneLine(carried.holder)}` : states[state],
      item ?? 'on no item',
      session === null ? 'in no session' : asOneLine(session),
      ...(proof === undefined ? [] : [tableTexts.proof(proof)]),
    ]
    return `- ${id} ${shortened(statement)}: ${parts.join(' · ')}`
  },
  proof: ({ kind, what, result, commit }: NonNullable<TableRow['proof']>): string =>
    `${kind}: ${asOneLine(what)}, result ${shortened(result)}${commit === null ? '' : `, on ${commit.slice(0, 12)}`}`,
}
