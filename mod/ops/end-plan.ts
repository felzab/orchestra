// The look at the plan that keeps a session open: for what the plan leaves out, and then for what nobody has shown to hold.
import type { EngineInterface } from 'claude-code'
import { owedIn } from '../core/requirement-table.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { endPlanStep, endPlanTexts } from '../text/end-plan.ts'
import { tableTexts } from '../text/requirement-table.ts'
import { judgePlan, nameGaps } from './plan-show.ts'

export function planParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: endPlanStep, ask: (facts) => askPlan($, facts) }]
}

async function askPlan($: EngineInterface, { folder, work, session, plan }: EndFacts): Promise<string | null> {
  const judged = await judgePlan($, folder, work, plan)
  const gaps = await nameGaps($, folder, judged)
  if (gaps.length > 0) {
    const later = (plan?.sessions ?? []).filter(({ state }) => state === 'planned').map(({ name }) => name)
    return endPlanTexts.gaps(session.name, gaps, later)
  }
  // An earlier session's counts too, since an undo or an amendment may have opened it again.
  const owed = owedIn(judged.rows, work)
  return owed.length === 0 ? null : endPlanTexts.owed(session.name, owed.map(tableTexts.row))
}
