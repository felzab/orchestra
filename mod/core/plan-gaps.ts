// What a plan leaves out: `plan-show` names it before the first agent goes out, and `end` asks for it again.
import { laterNeeds } from './plan-change.ts'
import type { PlannedRequirement } from './records.ts'
import { type TableFacts, tableOf } from './requirement-table.ts'
import { readSource, standingRulings } from './sources.ts'

export interface GapFacts extends TableFacts {
  /** The number of each sentence of the request. */
  readonly sentences: readonly number[]
}

export interface PlanGaps {
  /** The sentences no requirement cites and nobody marked as context. */
  readonly sentences: readonly number[]
  /** The same of the rulings that hold for the whole work, each by its newest number. */
  readonly rulings: readonly number[]
  /** The requirements whose source names rulings alone, none of which stands any more. */
  readonly baseless: readonly string[]
  /** Those of a session that has begun which are on no item. */
  readonly unplaced: readonly string[]
  /** Those that belong to no session. */
  readonly unowned: readonly string[]
  /** The items that hold no requirement of the plan, each with the ids it names that the plan lacks. */
  readonly bare: readonly { readonly id: string; readonly unknown: readonly string[] }[]
  /** Each requirement with one it needs that belongs to a later session. */
  readonly early: readonly (readonly [string, string])[]
}

export function findGaps(facts: GapFacts): PlanGaps {
  const { plan, work, sentences, rulings, amendments } = facts
  const { requirements = [], context = [] } = plan
  const items = (plan.items ?? []).filter(({ dropped }) => dropped === undefined)
  const standing = standingRulings(rulings)
  const stands = (number: number): boolean => standing.some(({ numbers }) => numbers.includes(number))
  /** Whether the person's word that let it be left out counts no more, so that what it cites is asked for again. */
  const isWantedAgain = ({ dropped, notBuilt }: PlannedRequirement): boolean => {
    const ruling = dropped?.ruling ?? amendments.find(({ id }) => id === notBuilt)?.ruling ?? null
    return ruling !== null && !stands(ruling)
  }
  const sources = requirements.filter((one) => !isWantedAgain(one)).map(({ source }) => readSource(source))
  const citedSentences = new Set<number | string>([...context, ...sources.flatMap((source) => source?.sentences ?? [])])
  // The ruling that let a requirement be passed on has had its effect too.
  const citedRulings = new Set([
    ...sources.flatMap((source) => source?.rulings ?? []),
    ...requirements.map(({ carried }) => carried?.ruling),
    ...amendments.map(({ ruling }) => ruling),
  ])
  const isCited = (number: number): boolean => citedRulings.has(number) || context.includes(`ruling ${String(number)}`)

  const left = tableOf(facts).filter(
    ({ state }) => state !== 'dropped' && state !== 'amended' && state !== 'carried',
  )
  const idsOf = (rows: typeof left): readonly string[] => rows.map(({ requirement }) => requirement.id)
  const unproven = new Set(idsOf(left.filter(({ state }) => state !== 'proven')))
  const placed = new Set(items.flatMap((item) => item.requirements))
  const known = new Set(requirements.map(({ id }) => id))
  return {
    sentences: sentences.filter((number) => !citedSentences.has(number)),
    rulings: standing
      // The program acts on a value it sets and on a withdrawal by itself.
      .filter(({ ruling: { reach, sets, withdraws } }) => reach === 'work' && sets === null && withdraws === null)
      .filter(({ numbers }) => !numbers.some(isCited))
      .map(({ ruling }) => ruling.number),
    baseless: idsOf(
      left.filter(({ requirement }) => {
        const source = readSource(requirement.source)
        if (source === null || source.sentences.length > 0 || source.derived !== null) return false
        return !source.rulings.some(stands)
      }),
    ),
    unplaced: idsOf(
      left.filter(
        ({ requirement, session }) =>
          !placed.has(requirement.id) && work.sessions.some(({ name }) => name === session),
      ),
    ),
    unowned: idsOf(left.filter(({ session }) => session === null)),
    bare: items
      .filter((item) => !item.requirements.some((id) => known.has(id)))
      .map((item) => ({ id: item.id, unknown: item.requirements })),
    // One that is proven or passed on needs nothing any more.
    early: laterNeeds(requirements, work).filter(([id]) => unproven.has(id)),
  }
}
