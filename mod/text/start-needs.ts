// What the view of a session about to begin says of the requirements that have to hold before it.
import { asOneLine } from '../core/one-line.ts'
import type { RequirementState } from '../core/requirement-table.ts'
import { became } from './requirement-table.ts'

/** The name of the part, as the answer gives it where it breaks. */
export const needsStep = 'the requirements that have to hold first'

export const startNeedsTexts = {
  heading: (session: string): string => `Requirements that have to be proven before "${session}" begins:`,
  /** `state` is `missing` where the plan does not hold the requirement. */
  need: (id: string, text: string, state: RequirementState | 'missing'): string => {
    const found = `${state === 'missing' ? 'not in the plan' : became[state]}${state === 'proven' ? '' : ', so this check failed'}`
    return `- ${asOneLine(id)}: ${found} (${asOneLine(text)})`
  },
}
