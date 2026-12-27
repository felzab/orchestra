// Who reads what in a review.
//
// One function says it for the operation that writes the orders, for the landing and the end that wait for the reports, and
// for the forecast, so that none of them counts another reader than the rest do.
import { isDeclared, isDrafts } from './declared.ts'
import type { Job } from './jobs.ts'
import { isReaderText } from './pages.ts'
import { cutInPieces, type Joint, jointsOf, mostInPiece, type Piece } from './pieces.ts'
import { hasNothingLeft } from './ready.ts'
import type { Plan, PlannedItem, PlannedRequirement, Session, Stage, Work } from './records.ts'
import { readSource } from './sources.ts'

/** Whether an item is a stage of the review and so no work. The one function that says so. */
export const isStage = ({ stage }: Pick<PlannedItem, 'stage'>): boolean => stage !== undefined

/**
 * The items that are the parts of the work: those that are no stage and were not cut. An item was cut where those behind it,
 * which `review` added for the stage `slice`, name all of its paths together, and in a review they stand for it. A work that
 * repairs what its review found holds them all still, and none is to be built. The repair names the same files and stands
 * behind them, so it counts. Of the items without a path a review leaves out as many as it cut parts that name no item's.
 * One that names a folder is cut only by a part that names the folder too, since the plan does not say which files it holds.
 */
export function partsOf({ items = [] }: Pick<Plan, 'items'>, kind: Work['kind']): readonly PlannedItem[] {
  const standing = items.filter(({ dropped }) => dropped === undefined)
  const cut = standing.filter(({ stage }) => stage === 'slice')
  /** The parts that hold the item, or none where one of its paths is in none of them. */
  const cutAs = (one: PlannedItem): readonly PlannedItem[] => {
    const behind = cut.filter((part) => standing.indexOf(part) > standing.indexOf(one))
    const isHeld = one.paths.every((path) => behind.some((part) => isDeclared(part, path)))
    return isHeld ? behind.filter((part) => one.paths.some((path) => isDeclared(part, path))) : []
  }
  const planned = standing.filter((one) => !isStage(one))
  const left = planned.filter((one) => cutAs(one).length === 0)
  if (kind !== 'review') return left
  const others = cut.filter((part) => !planned.some((one) => cutAs(one).includes(part)))
  const counted = left.filter(({ paths }) => paths.length === 0).slice(0, others.length)
  return [...cut, ...left.filter((one) => !counted.includes(one))]
}

/**
 * Whether the item is the only part of its work. One that only repairs what belongs to no item is no part, and neither is
 * one of which nothing is left to build here: what goes to a later session stays with the work. Drafts beside a part that goes
 * into Git are none either: the person approves them, and no reader of the work is asked about them. In a review the plan holds
 * the parts cut so far, so where it named no part beforehand only the caller knows whether another follows.
 */
export function isOneOfOnePart(plan: Plan, item: PlannedItem, kind: Work['kind']): boolean {
  const planned = plan.sessions.map(({ name }) => name)
  const parts = partsOf(plan, kind).filter((one) => !isForFinding(one, plan) && !hasNothingLeft(one, plan, planned))
  const built = parts.filter((one) => !isDrafts(one))
  const [only, ...others] = built.length > 0 ? built : parts
  return others.length === 0 && only?.id === item.id
}

/** Whether all that the item is to meet comes from findings, so that it is no part of the work but repairs one. */
export function isForFinding({ requirements }: PlannedItem, plan: Plan): boolean {
  const known = new Map((plan.requirements ?? []).map((one) => [one.id, one]))
  return requirements.length > 0 && requirements.every((id) => comesFromLedger(known.get(id)))
}

/** Whether its source names an entry of the ledger alone, as `derived: L-7` does. */
export function comesFromLedger(requirement: PlannedRequirement | undefined): boolean {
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
  /** The items and the flows it follows, and the files outside every item that are left to it. */
  readonly items: readonly string[]
  readonly flows: readonly string[]
  readonly files: readonly string[]
  /** The ids of the requirements it answers, and of those its order holds as text alone. */
  readonly asks: readonly string[]
  readonly holds: readonly string[]
  /**
   * `shown` is whether each sentence a person is shown is true wherever it shows, `misuse` what stands when the change is
   * used wrongly, and `ways` to follow each thing somebody does with the result through its parts. `intent` are the Intent
   * reader's three questions, for one who does not hold the checklist that asks them, and `use` has a reader use the result
   * first, as one with the job `exercise` does. Each reader of a large work has one of `piece` to `request` alone, and of the
   * two who check a work of one part at `thorough` one has `all` alone and the other `harm`.
   */
  readonly questions: readonly (
    | ('use' | 'statements' | 'evidence' | 'spareTest' | 'shown' | 'misuse' | 'ways' | 'intent' | 'unmentioned')
    | ('piece' | 'joints' | 'record' | 'path' | 'request' | 'all' | 'harm')
  )[]
  /** The one harm that this reader tries to make happen. */
  readonly harm?: string
  /**
   * What its order holds besides, a block each. `disclosure` is the look for passwords and private names over the lines it
   * reads, and `messages` the same over the messages of the commits.
   */
  readonly carries: readonly ('words' | 'messages' | 'disclosure' | 'intent' | 'proof' | 'exercise' | 'projectRules')[]
  /** Which piece of a large work is its own, counted from 1. */
  readonly piece?: { readonly number: number; readonly count: number }
  /**
   * For the one who reads where they meet: all pieces, and each place where two of them do. `areRead` where the pieces are the
   * parts of a review, which somebody has read before.
   */
  readonly cut?: { readonly pieces: readonly Piece[]; readonly joints: readonly Joint[]; readonly areRead: boolean }
  /** The paths a reader of a large work reads. Left out, its job and its items say them. */
  readonly reads?: readonly string[]
}

/**
 * Whether it reads a piece of a large work, where the pieces meet, its records or a path through them. The one function that
 * says so: such a reader has a page of its own, `jobs/review-large.md`, and holds of each requirement a short line.
 */
export const readsLarge = ({ job, reads }: Pick<ReaderPlan, 'job' | 'reads'>): boolean => job === 'review-proof' && reads !== undefined

export interface ReadersAsked {
  readonly stage: Stage
  readonly way: Session['way']
  readonly kind: Work['kind']
  /** What is read together: the landed items, or the parts of a review. */
  readonly items: readonly PlannedItem[]
  /** The one item that is read or used alone. */
  readonly item: PlannedItem | null
  /**
   * The paths the span changes, or of a result in no commit its files, or none where they are not known, as before the work
   * is done.
   */
  readonly changed: readonly string[]
  /**
   * Those of them no reader of an item saw: what a commit outside every item's landing changed, or in a review what no part
   * holds.
   */
  readonly outside: readonly string[]
  readonly changedLines: number
  /**
   * What each item changed, by its id, and the lines of each changed path that count for the size of the work. A path is left out
   * that a merge of another branch brought. Without the two no work is cut into pieces.
   */
  readonly pathsOf?: ReadonlyMap<string, readonly string[]>
  readonly linesOf?: ReadonlyMap<string, number>
  /** Whether one of them lies where the project says that its data is written. */
  readonly isHighByPath: boolean
  readonly isInCommit: boolean
  readonly hasRemote: boolean
  /** Whether the work is one of one part, as `isOneOfOnePart` says. */
  readonly isOnePart: boolean
  /** The one harm that the second reader of such a work tries to make happen at `thorough`, as the coordinator named it. */
  readonly harm?: string
  /** What one earlier reader, whose job each entry names, said it did not read. Where there is any, only that is given out. */
  readonly left: readonly { readonly job: Job; readonly item: string | null; readonly what: string }[]
  /**
   * Which of the `count` first readers of the stage left it, counted from 0, and the paths of its order. Only where that order
   * was one of a large work, whatever the size of the work is by now.
   */
  readonly leftBy?: { readonly index: number; readonly count: number; readonly reads: readonly string[] }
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
  // Who reads the one part of a work uses it too.
  const isUsed = asked.isInCommit && asked.isOnePart
  if (stage === 'exercise') return isUsed ? [] : way === 'thorough' ? usersOf(asked) : isTriedOnce(asked) ? oneUserOf(asked) : []
  // The stage `final` has its orders from `mod/ops/review-final.ts`.
  return []
}

/**
 * Whether the item is also used by itself, which its landing waits for, or the end where the coordinator made it. A fix is
 * used again too, which nothing here tells.
 */
export const isUsedAlone = (asked: ReadersAsked): boolean =>
  asked.isInCommit && !asked.isOnePart && isHighTier(asked)

/** Whether one agent uses all that a work of several parts built, once and before its end. At `thorough` more do. */
export const isTriedOnce = ({ way, kind, item, isOnePart }: Pick<ReadersAsked, 'way' | 'kind' | 'item' | 'isOnePart'>): boolean =>
  way === 'simple' && kind === 'build' && item === null && !isOnePart

/** Whether one agent alone looks at all that a work built, so that it reads the result and uses it. */
const isOneHand = ({ way, kind, isOnePart }: ReadersAsked): boolean => way === 'simple' && kind === 'build' && isOnePart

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

/** What is read: what changed, or as long as that is not known what the items name. */
const pathsOf = ({ changed }: ReadersAsked, items: readonly PlannedItem[]): readonly string[] =>
  changed.length > 0 ? changed : items.flatMap(({ paths }) => paths)
const areTexts = (paths: readonly string[]): boolean => paths.length > 0 && paths.every(isReaderText)
const isCode = (path: string): boolean => !isReaderText(path)
/**
 * Whether a shell is needed to see what the file holds. The tool `Read` refuses a file of an office program, and of a PDF
 * it gives a range of pages, which it asks for above ten, only with a program that Windows and macOS lack
 * (https://code.claude.com/docs/en/tools-reference, "Read").
 */
export const needsShell = (path: string): boolean => isOffice(path) || isPdf(path)
/** Whether the file holds tests, by the names that their runners look for, such as `tests/till.ts`, `till.test.js`, `test_till.py` or `TillTest.java`. */
export const isTest = (path: string): boolean => isCode(path) && /(?:^|[/._-])(?:tests?|specs?|__tests__)[/._-]|[a-z](?:Tests?|Spec)\.\w+$/.test(path)
export const isPdf = (path: string): boolean => /\.pdf$/i.test(path)
export const isOffice = (path: string): boolean => /\.(docx?|docm|odt|xlsx?|xlsm|ods|pptx?|pptm|odp)$/i.test(path)

/**
 * One reader, or two who are not told of each other. Over a change that holds code the two share the questions out, so that
 * nobody is asked the same twice: the first answers for each requirement, and the second looks at what a person is shown and
 * at wrong use, with the requirements as text. Over texts alone there is nothing to share out, and both have one order.
 *
 * A reader has no shell and takes no picture. So where the files need one to be opened, or a person sees what the item
 * changes, the same order goes to the job that has both.
 *
 * In a work of one part at `thorough` one is told to check all of it and the other to make one harm happen, in the words of a
 * work without a plan and with no checklist of the plugin's. Told so, one agent found 5 of six faults that were known, and
 * three who shared out questions and checklists 3.5, for four times the tokens.
 * At `simple` nobody else comes to a work of one part, however long it is, so whoever reads its code uses it as well.
 */
function readersOfItem(asked: ReadersAsked, item: PlannedItem): readonly ReaderPlan[] {
  const { way, changedLines, hasRemote, isOnePart } = asked
  const isThorough = way === 'thorough'
  const read = pathsOf(asked, [item])
  const isText = areTexts(read)
  const seesLook = item.face === true
  const holdsCode = read.some(isCode)
  const isUser = holdsCode && isOneHand(asked)
  const job = seesLook || isUser || read.some(needsShell) ? 'review-proof' : isText ? 'review-words' : 'review-code'
  const spareTest = holdsCode ? (['spareTest'] as const) : []
  const shown = holdsCode ? (['shown'] as const) : []
  const misuse = holdsCode ? (['misuse'] as const) : []
  const disclosure = hasRemote ? (['disclosure'] as const) : []
  const own = { asks: item.requirements, holds: [] }

  if (isThorough && isOnePart) {
    return [
      // By these it holds every list of the project's own, since nobody else goes out who would.
      orderOver([item], 'review-proof', ['code', 'words', 'intent', 'proof', 'exercise'], {
        ...{ ...own, checklists: [], questions: ['all'] },
        carries: ['projectRules', 'intent', ...disclosure, 'messages'],
      }),
      orderOver([item], 'review-proof', [], {
        ...{ checklists: [], questions: ['harm'], carries: ['intent'] },
        ...(asked.harm === undefined ? {} : { harm: asked.harm }),
      }),
    ]
  }

  const isLast = !isThorough && isOnePart
  const isTwice = isHighTier(asked) || (isThorough && changedLines > mostLinesForOne)
  const holdsText = read.some(isReaderText)
  // What a person sees holds words, in a page too. Whoever judges its look has the lists of whoever uses the result.
  const perspectives: readonly Perspective[] = [
    ...(isText ? [] : (['code'] as const)),
    ...(holdsText || seesLook ? (['words'] as const) : []),
    ...(seesLook || isUser ? (['exercise'] as const) : []),
  ]
  const reader = orderOver([item], job, perspectives, {
    ...own,
    questions: [
      ...(isUser ? (['use'] as const) : []),
      ...(['statements', 'evidence'] as const),
      ...spareTest,
      ...(isTwice ? [] : [...shown, ...misuse]),
      ...(isLast ? (['intent'] as const) : []),
      'unmentioned',
    ],
    carries: [
      'projectRules',
      ...(isLast ? (['intent'] as const) : []),
      ...disclosure,
      ...(isLast && hasRemote ? (['messages'] as const) : []),
    ],
  })
  if (!isTwice) return [reader]
  if (!holdsCode) return [reader, reader]
  return [reader, { ...reader, asks: [], holds: item.requirements, questions: [...shown, ...misuse, 'unmentioned'] }]
}

function readersOfWhole(asked: ReadersAsked, isLarge = isLargeWork(asked)): readonly ReaderPlan[] {
  const { way, items, outside, isInCommit, hasRemote, isOnePart } = asked
  // The readers of the one part saw all of it but what stands outside.
  const isRead = isInCommit && isOnePart
  if (outside.length === 0 && (items.length === 0 || isRead)) return []
  const read = isRead ? outside : pathsOf(asked, items)
  // A result in no commit that names no file is an answer in words.
  const isText = areTexts(read) || (!isInCommit && read.length === 0)
  // A reader of an item has looked at its logic, and nobody at that of these files.
  const lists = [...(outside.some(isCode) ? ['logic'] : []), 'contract', 'data', 'security']
  const disclosure = hasRemote && outside.length > 0 ? (['disclosure'] as const) : []
  if (way !== 'thorough' || isRead) {
    const intent = ['intent', 'unmentioned'] as const
    if (!isInCommit) {
      // A part of such a result is always a report, which is words.
      const isUser = !isText && isOneHand(asked)
      const perspectives = ['proof', 'words', ...(isUser || items.some(({ face }) => face === true) ? (['exercise'] as const) : [])] as const
      return [orderOver(items, 'review-proof', perspectives, { questions: isUser ? ['use', ...intent] : intent, carries: ['projectRules', 'intent', 'proof'] })]
    }
    const questions = items.length > 1 ? (['ways', ...intent] as const) : intent
    const carries: ReaderPlan['carries'] = [
      ...(['projectRules', 'intent'] as const),
      ...disclosure,
      ...(hasRemote ? (['messages'] as const) : []),
    ]
    const given = { files: outside, questions, carries }
    if (isText) return [orderOver(items, read.some(needsShell) ? 'review-proof' : 'review-words', ['words'], given)]
    // No other reader sees a text among these files, and what this one finds in a workbook comes back to it for its repair.
    const job = read.some(needsShell) ? 'review-proof' : 'review-code'
    return outside.some(isReaderText)
      ? [orderOver(items, job, ['code', 'words'], { ...given, checklists: [...lists, 'words'] })]
      : [orderOver(items, job, ['code'], { ...given, checklists: lists })]
  }

  if (isLarge) return readersOfPieces(asked)

  // Where nothing but texts and files of an office program was made, there is no test to break and no program to try.
  const holdsProgram = !isInCommit || read.some((path) => isCode(path) && !needsShell(path))
  const { followed, rest } = divide(asked)
  const [first, ...others] = followed
  // No agent goes out for such a file alone.
  const groups: readonly Group[] =
    first === undefined || rest.items.length > 0
      ? [...followed, { ...rest, files: outside }]
      : [{ ...first, files: outside }, ...others]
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
    ...(isText ? [] : [orderOver(items, read.some(needsShell) ? 'review-proof' : 'review-code', ['code'], { checklists: holdsProgram ? lists : [...lists, 'operations'], files: outside, carries: disclosure })]),
    orderOver(items, read.some(needsShell) ? 'review-proof' : 'review-words', ['words'], {
      carries: isInCommit ? ['words', 'messages'] : ['words'],
    }),
    ...(holdsProgram ? [orderOver(items, 'review-proof', ['proof'], { carries: ['proof'] })] : []),
  ]
}

/**
 * The pieces a large work is read in, each with whether somebody has read it already. In a review these are the parts it was cut
 * into, and beside them come pieces of the files that no part holds.
 */
function piecesOf({ kind, items, pathsOf, linesOf = new Map<string, number>(), outside }: ReadersAsked): readonly (Piece & { readonly isRead: boolean })[] {
  if (pathsOf === undefined) return []
  if (kind !== 'review') return cutInPieces({ items, pathsOf, linesOf }).map((piece) => ({ ...piece, isRead: false }))
  const beside = cutInPieces({ items: [], pathsOf, linesOf: new Map(outside.map((path) => [path, linesOf.get(path) ?? 0])) }, 1)
  return [
    ...items.map(({ id }) => ({ items: [id], files: pathsOf.get(id) ?? [], isRead: true })),
    ...beside.map((piece) => ({ ...piece, isRead: false })),
  ]
}

/** Whether the work is read in pieces: it is as large as one piece at least, and two or more come of it. */
function isLargeWork(asked: ReadersAsked): boolean {
  const { isInCommit, linesOf } = asked
  const lines = linesOf === undefined ? 0 : [...linesOf.values()].reduce((sum, count) => sum + count, 0)
  return isInCommit && lines >= mostInPiece && piecesOf(asked).length > 1
}

/** How many readers of a large work have no piece of their own. They go last. */
const acrossPieces = 4

/**
 * One reader for each piece, one for where they meet, and three who follow something through all of them. Each has one question
 * and no checklist of the plugin's. On 39,000 lines orders of a dozen plain lines, without a page of a job, found 16
 * important faults in one run for 13.2 million weighed tokens. As built here they found 8 there for 14.4 million, and 13 with
 * those that their readers called minor, also in one run. Its stricter judges upheld five of eight of the 16. With
 * `jobs/review-proof.md` as the page and a piece that named only the items lying in it, they had found 3 and 6.
 */
function readersOfPieces(asked: ReadersAsked): readonly ReaderPlan[] {
  const { kind, items, pathsOf = new Map<string, readonly string[]>(), linesOf } = asked
  const pieces = piecesOf(asked)
  const changed = linesOf === undefined ? asked.changed : asked.changed.filter((path) => linesOf.has(path))
  const across = (question: 'joints' | 'record' | 'path', given: Partial<ReaderPlan> = {}): ReaderPlan =>
    orderOver(items, 'review-proof', [], { checklists: [], questions: [question], reads: changed, ...given })
  const lengthOf = (flow: string): number => items.filter(({ flows = [] }) => flows.includes(flow)).length
  const [longest = ''] = flowsOf(items).toSorted((one, other) => lengthOf(other) - lengthOf(one))
  const cut = { pieces: pieces.map(({ items: own, files }) => ({ items: own, files })), joints: jointsOf(pieces, { items, pathsOf }), areRead: kind === 'review' }
  return [
    ...pieces.flatMap((piece, index) => (piece.isRead ? [] : [readerOfPiece(asked, piece, { number: index + 1, count: pieces.length })])),
    across('joints', { cut }),
    across('record'),
    across('path', { flows: lengthOf(longest) > 1 ? [longest] : [] }),
    orderOver(items, 'review-intent', ['intent'], {
      ...{ checklists: [], asks: requirementsOf(items), holds: [], questions: ['request'], reads: changed },
      carries: ['projectRules', 'intent', 'messages'],
    }),
  ]
}

/** A file goes with the first of its items, so the order names each other item too that changed one here. */
function readerOfPiece({ items, pathsOf, outside, hasRemote }: ReadersAsked, { items: ids, files }: Piece, piece: NonNullable<ReaderPlan['piece']>): ReaderPlan {
  const beside = outside.filter((path) => files.includes(path))
  const isOn = ({ id }: PlannedItem): boolean => ids.includes(id) || pathsOf?.get(id)?.some((path) => files.includes(path)) === true
  // By these it holds every list of the project's own for whoever reads, since nobody else goes out who would.
  return orderOver(items.filter(isOn), 'review-proof', ['code', 'words', 'proof'], {
    ...{ checklists: [], questions: ['piece'], piece, reads: files, files: beside },
    carries: hasRemote && beside.length > 0 ? ['disclosure'] : [],
  })
}

/**
 * The one reader of a large work that left something, or `null` where its order was none of such a work. Of a piece that order says
 * what it read, since the cut can be another by now, as once a landing was undone.
 */
function readerWhoLeft(asked: ReadersAsked): ReaderPlan | null {
  const { kind, items, leftBy } = asked
  if (leftBy === undefined) return null
  const { index, count, reads } = leftBy
  if (index >= count - acrossPieces) return readersOfPieces(asked).at(index - count) ?? null
  // The parts of a review stand in front, without a reader here.
  const before = kind === 'review' ? items.length : 0
  return readerOfPiece(asked, { items: [], files: reads }, { number: before + index + 1, count: before + count - acrossPieces })
}

/** The checklists of a reader of the whole, by name where its perspectives alone choose them. */
const listsOf = ({ checklists, perspectives }: ReaderPlan): readonly string[] =>
  checklists ?? [...(perspectives.includes('words') ? ['words'] : []), ...(perspectives.includes('proof') ? ['operations', 'tests'] : [])]

/** One more reader of the same job for what an earlier one did not read. At `simple` that goes to nobody. */
function readersOfRest(asked: ReadersAsked): readonly ReaderPlan[] {
  const { way, items, changed, left } = asked
  if (way !== 'thorough') return []
  // Where two of them had one job, nothing here tells which left it, so its reader holds the lists of both.
  const one = readerWhoLeft(asked)
  const same = one === null ? readersOfWhole(asked, false).filter(({ job }) => left.some((entry) => entry.job === job)) : [one]
  const [first] = same
  if (first === undefined) return []
  const perspectives = [...new Set(same.flatMap((one) => one.perspectives))]
  const own = items.filter(({ id }) => left.some(({ item }) => item === id))
  const files = changed.filter((path) => left.some(({ what }) => what === path))
  const ids = requirementsOf(own)
  const answers = first.job === 'review-intent' ? { asks: ids, holds: [] } : { asks: [], holds: ids }
  const areMessagesLeft = left.some(({ what }) => what.includes('messages.txt'))
  const carries = [...new Set(same.flatMap((one) => one.carries))].filter((one) => one !== 'messages' || areMessagesLeft)
  const checklists = same.every((one) => one.checklists === null) ? null : [...new Set(same.flatMap(listsOf))]
  return [{ ...first, perspectives, checklists, items: idsOf(own), flows: one?.flows ?? [], files, ...answers, carries }]
}

const orderOfUse = ({ items, flows }: Group, checklists: ReaderPlan['checklists'] = null): readonly ReaderPlan[] =>
  items.length === 0 ? [] : [orderOver(items, 'exercise', ['exercise'], { checklists, flows, carries: ['exercise'] })]

function usersOf(asked: ReadersAsked): readonly ReaderPlan[] {
  const { item } = asked
  const { followed, rest } = divide(item === null ? asked : { ...asked, items: [item] })
  return [...followed, rest].flatMap((group) => orderOfUse(group, item === null ? ['accessibility'] : null))
}

const oneUserOf = ({ items }: ReadersAsked): readonly ReaderPlan[] => orderOfUse({ items, flows: flowsOf(items) })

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
