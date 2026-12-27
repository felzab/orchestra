// What a plan leaves out: `plan-show` names it before the first agent goes out, and `end` asks for it again.
import { findOpenSession } from './holder.ts'
import { isPlanning } from './names.ts'
import { laterNeeds } from './plan-change.ts'
import { isFinding } from './questions.ts'
import { isStage } from './readers.ts'
import type { LedgerLine, PlannedRequirement, Ruling } from './records.ts'
import type { TableFacts, TableRow } from './requirement-table.ts'
import { readSource, standingRulings } from './sources.ts'
import { endedEntries } from './standing-answers.ts'

export interface GapFacts extends TableFacts {
  /** The requirement table of these facts. */
  readonly rows: readonly TableRow[]
  /** The number of each sentence of the request. */
  readonly sentences: readonly number[]
  /** Every line of the ledger. */
  readonly ledger: readonly LedgerLine[]
}

export interface PlanGaps {
  /** The sentences no requirement cites and nobody marked as context. */
  readonly sentences: readonly number[]
  /**
   * The same of the rulings that hold for the whole work, answer a finding or, in a session that builds, ask on a page for
   * something else than was recommended there, each by its newest number, but for one of the whole work that an entry of the
   * ledger ended with or was left by.
   */
  readonly rulings: readonly number[]
  /** In a session that plans, the same of what the person answered in a dialog or on a page, which holds for its question alone. */
  readonly answers: readonly number[]
  /**
   * The requirements that were left out or passed on by a ruling that counts no more, each with the ruling that said the last
   * word on it, while nothing cites that one.
   */
  readonly again: readonly (readonly [id: string, ruling: number])[]
  /** The requirements whose source names rulings alone, none of which stands any more. */
  readonly baseless: readonly string[]
  /**
   * The requirements that a sentence asks for too and whose source names a ruling that counts no more, each with the ruling
   * that said the last word on it, while neither the source nor the context names that one.
   */
  readonly outdated: readonly (readonly [id: string, ruling: number])[]
  /** Those of a session that has begun which are on no item. */
  readonly unplaced: readonly string[]
  /** Those that belong to no session. */
  readonly unowned: readonly string[]
  /** The items of work that hold no requirement of the plan, each with the ids it names that the plan lacks. */
  readonly bare: readonly { readonly id: string; readonly unknown: readonly string[] }[]
  /** Each requirement with one it needs that belongs to a later session. */
  readonly early: readonly (readonly [string, string])[]
  /**
   * Each mark the readers are chosen by, with this session's items on which it was never said: at the level thorough every
   * mark, and at simple `face` alone.
   */
  readonly unsaid: readonly (readonly [mark: (typeof marks)[number], ids: readonly string[]])[]
}

const marks = ['tier', 'face', 'flows'] as const

/**
 * The rulings that ended a finding, whether or not the program had asked the person about it, and those that took their
 * place. The answer closed the finding's entry, so nothing else holds what a yes asks for.
 */
function onFindings(ledger: readonly LedgerLine[], rulings: readonly Ruling[]): ReadonlySet<number> {
  // One that an earlier answer left was a finding again.
  const asked = endedEntries(ledger).filter(({ entry, how }) => isFinding(entry) && (entry.kind === 'question' || entry.leaves !== undefined || how === 'ruled'))
  const numbers = new Set(asked.flatMap(({ by }) => by ?? []))
  for (const { number, replaces } of rulings) if (replaces !== null && numbers.has(replaces)) numbers.add(number)
  return numbers
}

/** The number of the ruling that replaced or took back this one, or the one that took its place since, last of all. */
function lastWordOn(number: number, rulings: readonly Ruling[]): number {
  const next = rulings.find((one) => one.number > number && (one.replaces === number || one.withdraws === number))
  return next === undefined ? number : lastWordOn(next.number, rulings)
}

export function findGaps(facts: GapFacts): PlanGaps {
  const { plan, work, rows, sentences, ledger, rulings, amendments } = facts
  const { requirements = [], context = [] } = plan
  const all = (plan.items ?? []).filter(({ dropped }) => dropped === undefined)
  const items = all.filter((item) => !isStage(item))
  const standing = standingRulings(rulings)
  const stands = (number: number): boolean => standing.some(({ numbers }) => numbers.includes(number))
  /** The person's word that let it be left out, where that counts no more, so that what it cites is asked for again. */
  const leftOutBy = ({ dropped, notBuilt }: PlannedRequirement): number | null =>
    dropped?.ruling ?? amendments.find(({ id }) => id === notBuilt)?.ruling ?? null
  const isWantedAgain = (one: PlannedRequirement): boolean => {
    const ruling = leftOutBy(one)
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
  // By such an answer a finding that was asked stays as it is, so its entry says what came of it, but of no note beside it.
  const holding = new Set(ledger.flatMap((line) => (line.event === 'change' && line.kind === 'finding' ? (line.ruling ?? []) : [])))
  // A ruling that ended an entry, or by which one was left, has had its effect there.
  const settling = new Set([
    ...endedEntries(ledger).map(({ by }) => by),
    ...ledger.flatMap((line) => (line.event === 'change' && line.kind === undefined ? (line.ruling ?? []) : [])),
  ])
  const isCited = (number: number): boolean => citedRulings.has(number) || context.includes(`ruling ${String(number)}`)

  const left = rows.filter(({ state }) => state !== 'dropped' && state !== 'amended' && state !== 'carried')
  const idsOf = (some: typeof left): readonly string[] => some.map(({ requirement }) => requirement.id)
  const ofFindings = onFindings(ledger, rulings)
  const open = findOpenSession(work)
  const isPlanSession = open !== null && isPlanning(work, open.name)
  const uncited = standing
    // The program acts on a value it sets and on a withdrawal by itself.
    .filter(({ ruling: { sets, withdraws } }) => sets === null && withdraws === null)
    .filter(({ ruling, numbers }) => !(holding.has(ruling.number) && ruling.note === null) && !numbers.some(isCited))
    .filter(({ ruling: { number, reach }, numbers }) => reach !== 'work' || ofFindings.has(number) || holding.has(number) || !numbers.some((one) => settling.has(one)))
    .map(({ ruling }) => ruling)
  // At its end a session that plans would be barred by the very answer that approves the plan. A page without a
  // recommendation has "fits" for the answer that asks for nothing.
  const isWish = ({ source, answer, recommended, note }: Ruling): boolean =>
    !isPlanSession && source === 'page' && (answer !== (recommended ?? 'fits') || note !== null)
  const isAsked = (one: Ruling): boolean => one.reach === 'work' || ofFindings.has(one.number) || holding.has(one.number) || isWish(one)
  const own = new Set(idsOf(rows.filter(({ session }) => session === open?.name)))
  const isThorough = open?.way === 'thorough'
  // At simple the one reader looks only at what a person sees. The parts of a review are given out with their mark.
  const isChosenBy = isThorough || (open?.way === 'simple' && work.kind !== 'review')
  // One without a path changes nothing that would be read, and in a session that plans no reader is chosen by a mark.
  const read = items.filter(
    ({ paths, requirements: held }) =>
      isChosenBy &&
      !isPlanSession &&
      paths.length > 0 &&
      (held.length === 0 || held.some((id) => own.has(id))),
  )
  const unproven = new Set(idsOf(left.filter(({ state }) => state !== 'proven')))
  const placed = new Set(items.flatMap((item) => item.requirements))
  // The parts of a review are stages. Once the work builds, only what was proven there needs no item that builds it.
  const onStage = new Set(all.filter(isStage).flatMap((item) => item.requirements))
  const isPlaced = (id: string): boolean =>
    placed.has(id) || (onStage.has(id) && (work.kind === 'review' || !unproven.has(id)))
  const known = new Set(requirements.map(({ id }) => id))
  const again = rows.flatMap(({ requirement, state }) => {
    const ruling = state === 'carried' ? (requirement.carried?.ruling ?? null) : leftOutBy(requirement)
    if (ruling === null || stands(ruling)) return []
    const last = lastWordOn(ruling, rulings)
    return isCited(last) ? [] : [[requirement.id, last] as const]
  })
  const outdated = left.flatMap(({ requirement: { id, source } }) => {
    const { sentences: asked = [], rulings: cited = [] } = readSource(source) ?? {}
    const last = cited.filter((number) => asked.length > 0 && !stands(number)).map((number) => lastWordOn(number, rulings))
    return last
      .filter((number, at) => last.indexOf(number) === at && !cited.includes(number) && !context.includes(`ruling ${String(number)}`))
      .map((number) => [id, number] as const)
  })
  return {
    again,
    outdated,
    sentences: sentences.filter((number) => !citedSentences.has(number)),
    rulings: uncited.filter(isAsked).map(({ number }) => number),
    // In chat the coordinator gives the reach itself.
    answers: uncited
      .filter((one) => isPlanSession && one.reach === 'question' && one.source !== 'chat' && !isAsked(one))
      .map(({ number }) => number),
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
          !isPlaced(requirement.id) && work.sessions.some(({ name }) => name === session),
      ),
    ),
    unowned: idsOf(left.filter(({ session }) => session === null)),
    bare: items
      .filter((item) => !item.requirements.some((id) => known.has(id)))
      .map((item) => ({ id: item.id, unknown: item.requirements })),
    // One that is proven or passed on needs nothing any more.
    early: laterNeeds(requirements, work).filter(([id]) => unproven.has(id)),
    // In a review nobody reads by the tier.
    unsaid: marks
      .filter((mark) => (isThorough ? mark !== 'tier' || work.kind !== 'review' : mark === 'face'))
      .map((mark) => [mark, read.filter((item) => item[mark] === undefined).map(({ id }) => id)] as const)
      .filter(([, ids]) => ids.length > 0),
  }
}
