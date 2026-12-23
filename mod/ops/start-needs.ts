// The preconditions of the session about to begin that name a requirement. The program checks these itself, by the table.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { planFile, workFolder } from '../core/paths.ts'
import { asPlan } from '../core/records.ts'
import type { Scope, Section } from '../core/types.ts'
import { readJson } from '../io/store.ts'
import type { WorkState } from '../io/work.ts'
import { needsStep, startNeedsTexts } from '../text/start-needs.ts'
import { readTable } from './plan-show.ts'
import type { View } from './start-parts.ts'

export function needParts($: EngineInterface, { states, goesOn }: View): readonly Section[] {
  // Of works that only wait here none is about to begin a session.
  if (!goesOn) return []
  return [
    {
      name: needsStep,
      lines: async (scope) => (await Promise.all(states.map((state) => listNeeds($, scope, state)))).flat(),
    },
  ]
}

/** While a session is open the next one does not begin, so nothing has to hold yet. */
async function listNeeds($: EngineInterface, scope: Scope, { work, next }: WorkState): Promise<readonly string[]> {
  const needs = (next?.preconditions ?? []).flatMap(({ text, requirement }) =>
    requirement === undefined ? [] : [{ text, id: requirement }],
  )
  if (next === null || needs.length === 0 || findOpenSession(work) !== null) return []
  const folder = workFolder(scope.place.roots, work.name)
  const plan = await readJson($, planFile(folder), asPlan)
  const rows = plan.kind === 'found' ? await readTable($, folder, work, plan.value) : []
  // `next` came out of the plan a moment ago, so one that cannot be read now is held by another program.
  const without = plan.kind === 'unreadable' ? 'unread' : 'missing'
  return [
    startNeedsTexts.heading(next.name),
    ...needs.map(({ id, text }) =>
      startNeedsTexts.need(id, text, rows.find(({ requirement }) => requirement.id === id)?.state ?? without),
    ),
  ]
}
