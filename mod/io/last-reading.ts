// Whether a session ends with a reading of the whole work once more, by agents that built none of it.
import type { EngineInterface } from 'claude-code'
import { settingOf } from '../core/config.ts'
import type { Stand as Counted } from '../core/forecast.ts'
import { isPlanning } from '../core/names.ts'
import { earlierProofs } from '../core/order.ts'
import type { Plan, Session, Work } from '../core/records.ts'
import type { Scope } from '../core/types.ts'
import { finalTexts as texts } from '../text/final.ts'
import { readSettings } from './config.ts'
import type { Stand } from './readings.ts'

/** The sessions of a work without the one that only planned it. */
export const builtIn = (work: Work): readonly Session[] =>
  // The kind says it no more once the first of the others began. A plan session that built after all has a branch.
  work.sessions.filter(({ name, branch }) => !isPlanning({ ...work, kind: 'plan' }, name) || branch !== null)

/** Why nobody is to read the whole of the work at this end, or `null`. */
export async function whyNoFinal(
  $: EngineInterface,
  scope: Scope,
  { work, session, plan }: Pick<Stand, 'work' | 'session' | 'plan'>,
): Promise<string | null> {
  const sessions = builtIn(work)
  if (plan.sessions.some(({ name, state }) => state === 'planned' && name !== session.name)) return texts.notLast
  if (sessions.length < 2) return texts.oneSession
  if (!sessions.some(({ way }) => way === 'thorough')) return texts.noneThorough
  if (session.way === 'thorough') return null
  // With `auto` the lower level was orchestra's own choice for this session, which says nothing of the whole.
  const { layers } = await readSettings($, scope, work.name)
  // A work that is named has no session there, and what the person said for this one alone counts too.
  const { value } = settingOf('thoroughness', { ...layers, session: session.name })
  return value === 'quick' || value === 'normal' ? texts.lowered : null
}

/** What a count of the agents to come has to know of this reading: `null` where the session ends without one. */
export async function finalOf(
  $: EngineInterface,
  scope: Scope,
  { work, session, plan }: { readonly work: Work; readonly session: Session; readonly plan: Plan | null },
): Promise<NonNullable<Counted['final']> | null> {
  if (plan === null || (await whyNoFinal($, scope, { work, session, plan })) !== null) return null
  const begun = work.sessions.map(({ name }) => name)
  return { hasProofs: earlierProofs(plan.requirements ?? [], begun, session.name).length > 0 }
}
