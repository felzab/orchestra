// The two looks at the plan that keep a session open: what the plan leaves out, and what nobody has shown to hold.
import type { EngineInterface } from 'claude-code'
import { owedIn, tableOf } from '../core/requirement-table.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { endPlanSteps, endPlanTexts } from '../text/end-plan.ts'
import { tableTexts } from '../text/requirement-table.ts'
import { nameGaps, readAmendments } from './plan-show.ts'

export function planParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'bar', name: endPlanSteps.gaps, ask: (facts) => askGaps($, facts) },
    { kind: 'bar', name: endPlanSteps.owed, ask: (facts) => askOwed($, facts) },
  ]
}

async function askGaps($: EngineInterface, { folder, work, session, plan }: EndFacts): Promise<string | null> {
  const gaps = await nameGaps($, folder, work, plan)
  return gaps.length === 0 ? null : endPlanTexts.gaps(session.name, gaps)
}

/** An earlier session's counts too, since an undo or an amendment may have opened it again. */
async function askOwed($: EngineInterface, { folder, work, session, plan }: EndFacts): Promise<string | null> {
  if (plan === null) return null
  const { items } = await readAmendments($, folder)
  const owed = owedIn(tableOf(plan, work, items), work)
  return owed.length === 0 ? null : endPlanTexts.owed(session.name, owed.map(tableTexts.row))
}
