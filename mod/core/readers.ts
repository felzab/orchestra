// Who reads what in a review.
//
// One function says it for the operation that writes the orders, for the landing and the end that wait for the reports, and
// for the forecast, so that none of them counts another reader than the rest do.
import { isDeclared } from './declared.ts'
import type { Job } from './jobs.ts'
import { isReaderText } from './pages.ts'
import { hasNothingLeft } from './ready.ts'
import type { Plan, PlannedItem, PlannedRequirement, Session, Stage, Work } from './records.ts'
import { readSource } from './sources.ts'

/** Whether an item is a stage of the review and so no work. The one function that says so. */
export const isStage = ({ stage }: Pick<PlannedItem, 'stage'>): boolean => stage !== undefined

/**
 * The items that are the parts of the work: those that are no stage, or in a review the parts `review` cut for the stage
 * `slice`, once one stands. In work that builds a slice is read on the plan's own item, so there none bears that stage.
 */
export function partsOf({ items = [] }: Pick<Plan, 'items'>): readonly PlannedItem[] {
  const standing = items.filter(({ dropped }) => dropped === undefined)
  const cut = standing.filter(({ stage }) => stage === 'slice')
  return cut.length > 0 ? cut : standing.filter((one) => !isStage(one))
}

/**
 * Whether the item is the only part of its work. One that only repairs what belongs to no item is no part, and neither is
 * one of which nothing is left to build here: what goes to a later session stays with the work. In a review the plan holds
 * the parts cut so far, so before the last one is cut only the caller knows whether another follows.
 */
export function isOneOfOnePart(plan: Plan, item: PlannedItem): boolean {
  const known = new Map((plan.requirements ?? []).map((one) => [one.id, one]))
  const isRepair = ({ requirements }: PlannedItem): boolean =>
    requirements.length > 0 && requirements.every((id) => comesFromLedger(known.get(id)))
  const planned = plan.sessions.map(({ name }) => name)
  const parts = partsOf(plan).filter((one) => !isRepair(one) && !hasNothingLeft(one, plan, planned))
  return parts.length === 1 && parts[0]?.id === item.id
}

/** Whether its source names an entry of the ledger alone, as `derived: L-7` does. */
function comesFromLedger(requirement: PlannedRequirement | undefined): boolean {
  const source = readSource(requirement?.source ?? '')
  return source !== null && source.sentences.length + source.rulings.length === 0 && /^L-\d+\b/u.test(source.derived ?? '')
}

/** Whom a checklist is for, as its header names it. */
type Perspective = 'code' | 'words' | 'intent' | 'proof' | 'exercise'

/** What one agent of a stage is ordered to do. */
export interface ReaderPlan {
  readonly job: Job
  readonly perspectives: readonly Perspective[]
  /**
   * The checklists it may hold, by name, and beside them the project's own of its perspectives, or `null` for every one of
   * these. Of either, only those whose `applies` holds stand in its order.
   */
  readonly checklists: readonly string[] | null
  /** The items and the flows it follows, and the files no item changed that are left to it. */
  readonly items: readonly string[]
  readonly flows: readonly string[]
  readonly files: readonly string[]
  /** The ids of the requirements it answers, and of those its order holds as text alone. */
  readonly asks: readonly string[]
  readonly holds: readonly string[]
  /** `intent` are the Intent reader's three questions, for one who does not hold the checklist that asks them. */
  readonly questions: readonly ('statements' | 'evidence' | 'spareTest' | 'intent' | 'unmentioned')[]
  /**
   * What its order holds besides, a block each. `disclosure` is the look for passwords and private names over the lines it
   * reads, and `messages` the same over the messages of the commits.
   */
  readonly carries: readonly ('words' | 'messages' | 'disclosure' | 'intent' | 'proof' | 'exercise' | 'projectRules')[]
}

export interface ReadersAsked {
  readonly stage: Stage
  readonly way: Session['way']
  readonly kind: Work['kind']
  /** What is read together: the landed items, or the parts of a review. */
  readonly items: readonly PlannedItem[]
  /** The one item that is read or used alone. */
  readonly item: PlannedItem | null
  /** The paths the span changes. */
  readonly changed: readonly string[]
  readonly changedLines: number
  /** Whether one of them lies where the project says that its data is written. */
  readonly isHighByPath: boolean
  readonly isInCommit: boolean
  readonly hasRemote: boolean
  /** Whether the work is one of one part, as `isOneOfOnePart` says. */
  readonly isOnePart: boolean
  /** What one earlier reader, whose job each entry names, said it did not read. Where there is any, only that is given out. */
  readonly left: readonly { readonly job: Job; readonly item: string | null; readonly what: string }[]
}

/** A finished change of more lines gets a second reader. */
const mostLinesForOne = 1000

/** The orders of a stage, one for each agent. */
export function planReaders(asked: ReadersAsked): readonly ReaderPlan[] {
  const { stage, way, kind, item, left } = asked
  // A plan has readers of its own.
  if (way === 'quick' || kind === 'plan') return []
  if (stage === 'slice') return item === null || !asked.isInCommit ? [] : readersOfItem(asked, item)
  if (stage === 'whole') return left.length > 0 ? readersOfRest(asked) : readersOfWhole(asked)
  if (stage === 'exercise') return way === 'thorough' ? usersOf(asked) : []
  // The stage `final` has its orders from `mod/ops/review-final.ts`.
  return []
}

/**
 * Whether the item is also used by itself, which its landing waits for, or the end where the coordinator made it. A fix is
 * used again too, which nothing here tells.
 */
export const isUsedAlone = (asked: ReadersAsked): boolean =>
  asked.way === 'thorough' && asked.isInCommit && (asked.isOnePart || isHighTier(asked))

const isHighTier = ({ way, kind, item, isHighByPath }: ReadersAsked): boolean =>
  way === 'thorough' && kind !== 'review' && (item?.tier === 'high' || isHighByPath)

const idsOf = (items: readonly PlannedItem[]): readonly string[] => items.map(({ id }) => id)
const flowsOf = (items: readonly PlannedItem[]): readonly string[] => [...new Set(items.flatMap(({ flows = [] }) => flows))]
const requirementsOf = (items: readonly PlannedItem[]): readonly string[] => items.flatMap(({ requirements }) => requirements)

/** An order over these items, whose requirements it holds as text. */
const orderOver = (
  items: readonly PlannedItem[],
  job: Job,
  perspectives: readonly Perspective[],
  given: Partial<ReaderPlan> = {},
): ReaderPlan => ({
  ...{ job, perspectives, checklists: null, items: idsOf(items), flows: flowsOf(items), files: [] },
  ...{ asks: [], holds: requirementsOf(items), questions: [], carries: [] },
  ...given,
})

/** The files the span changes that no item names, as where a commit stands outside every item. */
const unclaimed = ({ isInCommit, changed, items }: ReadersAsked): readonly string[] =>
  isInCommit ? changed.filter((path) => !items.some((one) => isDeclared(one, path))) : []

function readersOfItem(asked: ReadersAsked, item: PlannedItem): readonly ReaderPlan[] {
  const { way, changed, changedLines, hasRemote, isOnePart } = asked
  const isThorough = way === 'thorough'
  const isText = item.paths.length > 0 && item.paths.every(isReaderText)
  const holdsText = item.paths.some(isReaderText)
  const job = isText ? 'review-words' : 'review-code'
  const spareTest = changed.every(isReaderText) ? [] : (['spareTest'] as const)
  const own = { asks: item.requirements, holds: [] }
  // With no reader of the whole behind them, what no item names is theirs.
  const files = unclaimed({ ...asked, items: [item] })

  if (isThorough && isOnePart) {
    return [
      orderOver([item], job, ['code', 'words'], {
        ...own,
        checklists: ['logic', 'contract', 'data', 'security', 'words'],
        questions: ['statements', 'evidence', ...spareTest, 'unmentioned'],
        carries: ['projectRules', 'words', 'messages'],
      }),
      orderOver([item], 'review-proof', ['intent', 'proof'], {
        ...own,
        files,
        checklists: [
          ...['logic', 'data', 'security', 'conformance', 'essential', 'practice'],
          ...['tests', 'operations', 'accessibility', 'sources', 'cost'],
        ],
        questions: ['statements', 'evidence', 'unmentioned'],
        carries: ['projectRules', 'intent', 'proof'],
      }),
    ]
  }

  const isLast = !isThorough && isOnePart
  const reader = orderOver([item], job, isText ? ['words'] : holdsText ? ['code', 'words'] : ['code'], {
    ...own,
    ...(isLast ? { files } : {}),
    questions: ['statements', 'evidence', ...spareTest, ...(isLast ? (['intent'] as const) : []), 'unmentioned'],
    carries: [
      'projectRules',
      ...(isLast ? (['intent'] as const) : []),
      ...(!isThorough && hasRemote ? (['disclosure'] as const) : []),
      ...(isLast && hasRemote ? (['messages'] as const) : []),
    ],
  })
  const isTwice = isHighTier(asked) || (isThorough && changedLines > mostLinesForOne)
  return isTwice ? [reader, reader] : [reader]
}

function readersOfWhole(asked: ReadersAsked): readonly ReaderPlan[] {
  const { way, items, isInCommit, hasRemote, isOnePart } = asked
  if (items.length === 0 || (isInCommit && isOnePart)) return []
  const code = { checklists: ['contract', 'data', 'security'] }
  if (way !== 'thorough') {
    const questions = ['intent', 'unmentioned'] as const
    if (!isInCommit) {
      return [orderOver(items, 'review-proof', ['proof'], { questions, carries: ['projectRules', 'intent', 'proof'] })]
    }
    const carries = ['projectRules', 'intent', ...(hasRemote ? (['messages'] as const) : [])] as const
    return [orderOver(items, 'review-code', ['code'], { ...code, files: unclaimed(asked), questions, carries })]
  }

  const { followed, rest } = divide(asked)
  const files = unclaimed(asked)
  const groups = rest.items.length + files.length === 0 ? followed : [...followed, { ...rest, files }]
  return [
    ...groups.map(({ items: own, flows, files: left = [] }, index) => {
      // Of an item on several flows the first of its readers answers.
      const answered = new Set(groups.slice(0, index).flatMap((one) => idsOf(one.items)))
      const [asks, holds] = [own.filter(({ id }) => !answered.has(id)), own.filter(({ id }) => answered.has(id))]
      return orderOver(own, 'review-intent', ['intent'], {
        ...{ flows, files: left, asks: requirementsOf(asks), holds: requirementsOf(holds) },
        ...{ questions: ['unmentioned'], carries: ['projectRules', 'intent'] },
      })
    }),
    orderOver(items, 'review-code', ['code'], code),
    orderOver(items, 'review-words', ['words'], { carries: isInCommit ? ['words', 'messages'] : ['words'] }),
    orderOver(items, 'review-proof', ['proof'], { carries: ['proof'] }),
  ]
}

/** One more reader of the same job for what an earlier one did not read. At `normal` that goes to nobody. */
function readersOfRest(asked: ReadersAsked): readonly ReaderPlan[] {
  const { way, items, changed, left } = asked
  if (way !== 'thorough') return []
  const first = readersOfWhole(asked).find(({ job }) => left.some((one) => one.job === job))
  if (first === undefined) return []
  const own = items.filter(({ id }) => left.some(({ item }) => item === id))
  const files = changed.filter((path) => left.some(({ what }) => what === path))
  const ids = requirementsOf(own)
  const answers = first.job === 'review-intent' ? { asks: ids, holds: [] } : { asks: [], holds: ids }
  return [{ ...first, items: idsOf(own), flows: [], files, ...answers }]
}

function usersOf(asked: ReadersAsked): readonly ReaderPlan[] {
  const { item } = asked
  const { followed, rest } = divide(item === null ? asked : { ...asked, items: [item] })
  return [...followed, rest]
    .filter(({ items }) => items.length > 0)
    .map(({ items, flows }) => orderOver(items, 'exercise', ['exercise'], { flows, carries: ['exercise'] }))
}

/** Items that one agent follows. */
interface Group {
  readonly items: readonly PlannedItem[]
  readonly flows: readonly string[]
  readonly files?: readonly string[]
}

/**
 * The items by the flows that run through two or more of them, and the rest. A flow whose items all lie on another one goes
 * with that one, and of several with the same items the first named leads. What is in no commit is read as one.
 */
function divide({ items, isInCommit }: ReadersAsked): { readonly followed: readonly Group[]; readonly rest: Group } {
  if (!isInCommit) return { followed: [], rest: { items, flows: flowsOf(items) } }
  const named = flowsOf(items).map((flow) => ({ flow, on: items.filter(({ flows = [] }) => flows.includes(flow)) }))
  type Named = (typeof named)[number]
  const isWithin = (one: Named, other: Named): boolean => one.on.every((item) => other.on.includes(item))
  const leading = named.filter(
    (one, index) =>
      one.on.length > 1 &&
      !named.some((other, place) => place !== index && isWithin(one, other) && (place < index || !isWithin(other, one))),
  )
  const leaderOf = (one: Named): Named | undefined => leading.find((other) => isWithin(one, other))
  const flowsWith = (leader: Named | undefined): readonly string[] =>
    named.filter((one) => leaderOf(one) === leader).map(({ flow }) => flow)
  return {
    followed: leading.map((one) => ({ items: one.on, flows: flowsWith(one) })),
    rest: { items: items.filter((item) => !leading.some(({ on }) => on.includes(item))), flows: flowsWith(undefined) },
  }
}
