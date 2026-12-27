// What `plan-show` answers beside the table and the gaps.
import { noteByHand } from './work.ts'

export const planShowTexts = {
  gapsHeading: 'This is missing in the plan:',
  noRequest: (path: string): string =>
    `The request of this work, ${path}, is missing, so nobody can tell which wish was left out. Put the file back, or ` +
    'write its sentences there again, numbered as before.',
  noGaps: 'Nothing is missing in the plan: each sentence, decision, requirement and item has its place.',
}

/** The name of the step, as the answer gives it where it breaks. */
export const planShowStep = 'compare the plan with the request and the decisions'

export const planShowByHand: readonly string[] = [
  "Read request.md, rulings.jsonl, amendments.jsonl and plan.json in the work's folder.",
  'Name each sentence that no requirement and no amendment cites and that "context" does not hold, and each such ruling whose ' +
    'reach is "work", that closed a finding, or that asks on a page for something else than was recommended there. ' +
    'Leave out a ruling that a later one withdraws or replaces, and one that sets a value.',
  'Name each requirement on no item, each item without a requirement, each requirement in no session, each requirement ' +
    'whose source names a withdrawn or replaced ruling and not the one that counts now, and each that needs one of a later ' +
    'session. Leave out what was dropped, carried or amended as not built, and what belongs to a session that has not begun.',
  noteByHand,
]
