// What the view of a session about to begin says of the requirements that have to hold before it.
import { asOneLine } from '../core/order.ts'
import type { RequirementState } from '../core/requirement-table.ts'

/** The name of the part, as the answer gives it where it breaks. */
export const needsStep = 'the requirements that have to hold first'

export const startNeedsTexts = {
  heading: (session: string): string => `Requirements that have to be proven before "${session}" begins:`,
  /** `state` is `null` where the plan does not hold the requirement. */
  need: (id: string, text: string, state: RequirementState | null): string => {
    const found = state ?? 'not in the plan'
    return `- ${asOneLine(id)}: ${found}${state === 'proven' ? '' : ', so this check failed'} (${asOneLine(text)})`
  },
}
