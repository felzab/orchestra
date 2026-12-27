// Whether a piece of work was read, what is open on it, and how often it was mended.
//
// The landing, the end, the line at a turn's end and the handback all ask here, so that none of them lets pass what another
// one names. How many readers a piece of work needs says `planReaders` alone.
import { isDeclared } from './declared.ts'
import { isPlanPoint } from './plan-reading.ts'
import { isForFinding, isStage } from './readers.ts'
import { hasNothingLeft, isOfSession } from './ready.ts'
import {
  type Helper,
  isOfKind,
  type LedgerEntry,
  type LedgerLine,
  type LogLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type Session,
  type SessionStage,
  type Stage,
  type Work,
} from './records.ts'
import { isSavingsProposal } from './savings.ts'

/** An accepted report on something that was read. */
export interface Reading {
  readonly stage: SessionStage
  /** The reader the stage was ordered for, also where the report is from an agent that took its work up. */
  readonly reader: string
  readonly name: string
  readonly round: number
  /** Whether it answers for a fix, and not for all the stage was ordered for. */
  readonly isReread: boolean
  /** The items it is about: the stage's own, or those whose findings the fix was to mend. */
  readonly items: readonly string[]
  readonly commit: string | null
  /** When it was filed. */
  readonly at: string
  /** The ids of the findings it calls open, of which `judge` takes the item off. */
  readonly open: readonly string[]
  /** Those of a fix that it calls closed, its own and what others found. Left out, there are none. */
  readonly closed?: readonly string[]
}

/** A stage with who reads at it. */
export interface Ordered {
  readonly stage: SessionStage
  readonly readers: readonly {
    readonly reader: string
    readonly job: string
    /** The agent that holds its work now: itself, or the last one that took it up. */
    readonly last: string
  }[]
}

export interface Readings {
  readonly readings: readonly Reading[]
  /** In the order in which they were ordered. */
  readonly ordered: readonly Ordered[]
}

/** What is asked of one item. */
export interface ItemAsked {
  readonly item: string
  /** The parts of a review that hold its files, since what repairs the reviewed change is read as such a part. */
  readonly parts?: readonly string[]
  /** Git's id of all that each commit of `tipsOf` holds, of which one is to be read, `null` where any reading counts. */
  readonly tips: readonly string[] | null
  /** The same of each commit somebody read, by that commit. One that git does not know any more is missing. */
  readonly trees: ReadonlyMap<string, string>
  /** Whether it mends what landed before, or what belongs to no item, so that whoever found the fault reads it alone. */
  readonly isRepair: boolean
  /** How many read it, each on its own. */
  readonly needed: number
  /** Whether somebody also has to use it by itself. */
  readonly isUsed: boolean
}

/** What a call of `review` names in a review: a range of commits, and the paths of a part where it is not all of it. */
interface Span {
  readonly range: string
  readonly paths?: readonly string[]
}

/**
 * What is still missing of the reading of an item, or of a stage over all of the session where `item` is `null`. In a
 * review `span` is what the call that brings it has to name.
 */
export type Gap = { readonly span?: Span } & (
  /** Fewer were ordered than the level asks for, or nobody. */
  | { readonly kind: 'unread'; readonly item: string | null; readonly stage: Stage }
  /** It was read, and since then given these requirements, or other words for them, for which no reader has answered. */
  | { readonly kind: 'unread'; readonly item: string; readonly stage: 'slice'; readonly given: readonly string[] }
  /** They were ordered, and of these no report was accepted. */
  | { readonly kind: 'waits'; readonly item: string | null; readonly stage: Stage; readonly names: readonly string[] }
  /** It was changed since it was read, or, where `ids` names findings, whoever found those has not read what mends them. */
  | { readonly kind: 'changed'; readonly item: string; readonly isInNoCommit?: true; readonly ids?: readonly string[] }
)

/**
 * The commits of these, the newest first, that each hold all somebody has to read: the last one of whoever made the change,
 * and those `land` made on top, by its merge and the project's steps, which nobody has to read.
 */
export const tipsOf = (commits: readonly string[], landCommits: readonly string[]): readonly string[] =>
  commits.slice(0, commits.findIndex((id) => !landCommits.includes(id)) + 1)

/** The first thing that is missing before this item counts as read, or `null`. */
export function findGap(asked: ItemAsked, { readings, ordered }: Readings): Gap | null {
  const { item, parts = [], tips, trees, isRepair, needed, isUsed } = asked
  if (needed === 0) return null
  const isOfTip = ({ commit }: Reading): boolean => tips?.includes(trees.get(commit ?? '') ?? '') === true
  const isReadAgain = readings.some(
    (one) => one.isReread && (tips === null ? one.items.includes(item) : isOfTip(one)),
  )
  if (isRepair && isReadAgain) return null

  const slices = ordered.filter(({ stage }) => stage.stage === 'slice' && [item, ...parts].includes(stage.item))
  const read = slices.filter((one) => isReadBy(needed, one, readings))
  const newest = slices.at(-1)
  if (read.length === 0 && !(tips === null && isReadAgain)) {
    // Whoever found the fault reads the repair, so nobody new is ordered for it but where a reading of it has begun.
    const isBegun =
      newest !== undefined &&
      (isWaiting(newest, readings) || readings.some((one) => one.stage === newest.stage && isOfTip(one)))
    if (isRepair && !isBegun) return { kind: 'changed', item }
    return gapOf(newest, needed, readings, { item, stage: 'slice' })
  }
  const isAsItIs =
    tips === null || isReadAgain || readings.some((one) => !one.isReread && read.some(({ stage }) => stage === one.stage) && isOfTip(one))
  if (!isAsItIs) {
    return newest !== undefined && isWaiting(newest, readings)
      ? gapOf(newest, needed, readings, { item, stage: 'slice' })
      : { kind: 'changed', item }
  }
  if (!isUsed) return null
  const uses = ordered.filter(({ stage }) => stage.stage === 'exercise' && stage.item === item)
  return uses.some((one) => lacking(one, readings).length === 0) ? null : gapOf(uses.at(-1), 1, readings, { item, stage: 'exercise' })
}

/** Whether as many of its readers as this have read all of it. */
export const isReadBy = (needed: number, one: Ordered, readings: readonly Reading[]): boolean =>
  one.readers.length - lacking(one, readings).length >= needed

/**
 * Whether a report of one of its readers is still to come. A stage that was closed gets none any more, and nor does one of
 * whose first report was sent back and who has read a fix since.
 */
const isWaiting = (one: Ordered, readings: readonly Reading[]): boolean =>
  one.stage.endedAt === undefined &&
  lacking(one, readings).some(({ reader }) => !readings.some(({ stage, reader: name }) => stage === one.stage && name === reader))

/** The readers of a stage of whom no report on all of it was accepted. */
const lacking = ({ stage, readers }: Ordered, readings: readonly Reading[]): Ordered['readers'] =>
  readers.filter(({ reader }) => !readings.some((one) => one.stage === stage && one.reader === reader && !one.isReread))

function gapOf(
  newest: Ordered | undefined,
  needed: number,
  readings: readonly Reading[],
  of: { readonly item: string | null; readonly stage: Stage },
): Gap {
  if (newest === undefined || newest.readers.length < needed || !isWaiting(newest, readings)) return { kind: 'unread', ...of }
  return { kind: 'waits', ...of, names: lacking(newest, readings).map(({ last }) => last) }
}

/**
 * The newest of these stages that was read whole, or what is missing of one. `needs` are the jobs that the level orders: one
 * that ran at a lower level had no Intent reader, and runs again.
 */
export function findStage(
  stage: Stage,
  needs: readonly string[],
  { readings, ordered }: Readings,
): { readonly read: SessionStage } | { readonly gap: Gap } {
  const intent = 'review-intent'
  const fit = ordered.filter(({ readers }) => !needs.includes(intent) || readers.some(({ job }) => job === intent))
  const read = fit.findLast((one) => lacking(one, readings).length === 0)
  return read === undefined ? { gap: gapOf(fit.at(-1), 1, readings, { item: null, stage }) } : { read: read.stage }
}

/** Whether the report of a round was accepted. A judgement takes in the rounds before it, and the last one on a round counts. */
export function isAccepted(name: string, round: number, log: readonly LogLine[]): boolean {
  const own = log.filter((line) => isOfKind(line, 'judged')).filter((line) => line.agent === name && line.round >= round)
  const first = Math.min(...own.map((line) => line.round))
  return own.findLast((line) => line.round === first)?.verdict === 'accepted'
}

/** When this round of the agent began: a message that started it again has a line in the log, and its record knows the first. */
export const begunAt = (log: readonly LogLine[], { name, dispatchedAt = '' }: Helper, round: number): number =>
  Date.parse(log.findLast((line) => line.kind === 'messaged' && line.agent === name && line.round === round)?.at ?? dispatchedAt)

/** Whether the person let the finding stand, or Claude what lies outside the request. One that only waits for their answer is as open as before. */
export const isLetStand = (entry: LedgerEntry): boolean =>
  (entry.holder === 'person' && entry.ruling !== undefined) || (entry.holder === nobody && isMetBeside(entry))

/** The holder of what Claude leaves as it is by itself, without a question to the person. */
export const nobody = 'nobody'

/** Whether an agent met it beside its task, by its place in the report, and nobody has given it a class since. */
export const isMetBeside = ({ kind, class: weight, from = '', requirement }: LedgerEntry): boolean =>
  kind === 'finding' && weight === undefined && requirement === undefined && / B[1-9]\d*$/.test(from)

/**
 * How often what is small is mended together before the end. Whoever found it reads the repair, and what that brings goes into
 * the next one. Nobody reads the last, so that a session ends on a repair and not on a reading.
 */
export const lastRepair = 2

/**
 * From this many changed lines on somebody reads what the coordinator repaired itself, however small what it mends. Below it,
 * at `simple` in a work of one part, the project's own checks are enough for what is small.
 */
export const linesToRead = 50

/** The changed lines of a work, without its repairs, up to which such a repair goes unread: no larger one was tried. */
export const mostLinesUnread = 200

/** Where the numbers of the repairs stand, and the session they count for. */
interface Numbered {
  readonly ledger: readonly LedgerLine[]
  readonly session: Pick<Session, 'start'>
}

/** Whether nobody reads the repair of this finding. One that nobody has weighed may matter, so it is read. */
export const isReadByNone = (stand: Numbered, entry: LedgerEntry): boolean =>
  (entry.class === 'minor' || entry.class === 'optional') && repairOf(stand, entry) === lastRepair

/**
 * In which repair of this session a finding is mended, `null` before one was named: what an earlier session named it for says
 * nothing of how often this one has mended. What was opened in place of others goes with those.
 */
export function repairOf(stand: Numbered, entry: LedgerEntry): number | null {
  const { ledger, session } = stand
  const named = ledger.findLast((line) => line.event !== 'close' && line.id === entry.id && line.repair !== undefined)
  if (named !== undefined) return Date.parse(named.at) >= Date.parse(session.start) ? (entry.repair ?? null) : null
  return Math.max(0, ...replacedBy(ledger, entry).map((one) => repairOf(stand, one) ?? 0)) || null
}

/** Whether a text names this entry of the ledger. */
export const isNamedIn = (text: string, id: string): boolean => new RegExp(`\\b${id}\\b`).test(text)

/**
 * What the coordinator put together as this finding of its own: each that was open then and was closed as moot, where one of
 * the two names the other. None for what an agent found, and none where something important is among them, so that what
 * stands in its place counts as new and is read.
 */
export function replacedBy(lines: readonly LedgerLine[], { id, from }: LedgerEntry): readonly LedgerEntry[] {
  const at = lines.findIndex((line) => line.event === 'open' && line.id === id)
  const own = lines[at]
  if (from !== undefined || own?.event !== 'open') return []
  const gone = lines.flatMap((line) => (line.event === 'close' && line.how === 'moot' && (isNamedIn(line.evidence, id) || isNamedIn(own.text, line.id)) ? [line.id] : []))
  const replaced = openEntries(lines.slice(0, at)).filter((one) => one.kind === 'finding' && gone.includes(one.id))
  return replaced.some((one) => one.class === 'important') ? [] : replaced
}

/** The commits a close names as its evidence, each by its whole name or its first digits, of which git shows seven. */
export const commitsIn = (evidence: string): readonly string[] => evidence.match(/\b[0-9a-f]{7,64}\b/g) ?? []

/** The findings that were closed as fixed by one of these commits, by a landing or by hand, each as it stood then. */
export const closedBy = (lines: readonly LedgerLine[], commits: readonly string[]): readonly LedgerEntry[] =>
  lines.flatMap((line, at) =>
    line.event === 'close' && line.how === 'fixed' && commitsIn(line.evidence).some((named) => commits.some((one) => one.startsWith(named)))
      ? openEntries(lines.slice(0, at)).filter(({ id }) => id === line.id)
      : [],
  )

/** Whether all that these commits mend is mended a last time. */
export function isLastRepair(stand: Numbered, commits: readonly string[]): boolean {
  const closed = closedBy(stand.ledger, commits)
  return closed.length > 0 && closed.every((entry) => isReadByNone(stand, entry))
}

/**
 * The entries of one work that wait, those the person let stand, and those about orchestra itself. One of these
 * says so in its text, as `guide/ending.md` has it, and may name others by their ids in brackets. One of those that is the
 * person's or important waits all the same, since a text can name an entry for another reason too.
 */
export function sortEntries<T extends LedgerEntry>(items: readonly T[]) {
  const reports = items.filter(({ kind, text }) => kind === 'finding' && /\bto report\b.*\borchestra's own\b/is.test(text))
  const isMinor = ({ kind, holder, class: weight }: LedgerEntry): boolean =>
    kind === 'finding' && holder === 'coordinator' && weight !== 'important'
  const isOwnFault = (entry: LedgerEntry): boolean =>
    reports.some((one) => one === entry || (isMinor(entry) && one.text.includes(`(${entry.id})`)))
  const others = items.filter((entry) => !isOwnFault(entry))
  return {
    waiting: others.filter((entry) => !isLetStand(entry)),
    letStand: others.filter(isLetStand),
    ownFaults: items.filter(isOwnFault),
  }
}

/** What says whether somebody is still to mend a finding. */
export interface MendFacts {
  readonly work: Pick<Work, 'kind'>
  readonly plan: Pick<Plan, 'items'>
  readonly session: Pick<Session, 'name'>
  readonly helpers: readonly Helper[]
  readonly log: readonly LogLine[]
  readonly ledger: readonly LedgerLine[]
  /** The open entries of the ledger. */
  readonly entries: readonly LedgerEntry[]
}

/**
 * The open findings that the session does not end before they are mended, what is important and what is small. In a review the
 * findings are the result. A proposal to save is over with its plan, and what was found of the requirements before anybody built
 * is no fault of anything built. What the coordinator opened itself for later work, as a lesson, and a fault of orchestra's own
 * are meant to outlive this one. What a review found and the person did not choose stays too.
 */
export function toMend(facts: MendFacts): readonly LedgerEntry[] {
  if (facts.work.kind === 'review') return []
  const { waiting } = sortEntries(facts.entries)
  const isSmall = (entry: LedgerEntry): boolean =>
    waiting.includes(entry) && entry.kind === 'finding' && !isSavingsProposal(entry) && (entry.from !== undefined || entry.item !== undefined) && !isPassedOver(facts, entry)
  return facts.entries.filter((entry) => !isPlanPoint(entry) && (entry.class === 'important' ? !isLetStand(entry) : isSmall(entry)))
}

/**
 * Whether a review found it that went on to repairs since, and nobody ever gave it to an item, as is done with what the person
 * chooses. Whatever was found before anything was built is the review's.
 */
function isPassedOver({ plan, session, helpers, log, ledger }: MendFacts, { id, at }: LedgerEntry): boolean {
  if (plan.items?.some(({ stage }) => stage === 'slice') !== true) return false
  const built = [
    ...helpers.flatMap((one) => (one.type === 'orchestra:writer' && one.session === session.name ? [Date.parse(one.dispatchedAt ?? '')] : [])),
    ...log.flatMap((line) => (isOfKind(line, 'landed') && line.session === session.name ? [Date.parse(line.at)] : [])),
  ]
  return !built.some((time) => time <= Date.parse(at)) && !ledger.some((line) => line.id === id && line.event !== 'close' && typeof line.item === 'string')
}

/** What is known of the findings. */
export interface FindingFacts extends Pick<Readings, 'readings'> {
  /** The open entries of the ledger. */
  readonly entries: readonly LedgerEntry[]
  readonly helpers: readonly Helper[]
}

/**
 * The open findings on an item that the person did not let stand, one they are asked about among them: those given to it,
 * and those given to none so far, but for what an agent met beside its task, which has no class, that an agent of the item reported, or that a reading of the item found or calls open.
 */
export function findingsOn(item: string, { entries, helpers, readings }: FindingFacts): readonly LedgerEntry[] {
  const isFrom = (from: string): boolean => {
    const [name = '', round = ''] = from.split(' ')
    return (
      helpers.some((one) => one.name === name && one.item === item) ||
      readings.some((one) => one.name === name && one.round === Number(round) && one.items.includes(item))
    )
  }
  const isCalledOpen = (id: string): boolean => readings.some(({ items, open }) => items.includes(item) && open.includes(id))
  return entries.filter(
    (entry) =>
      (entry.kind === 'finding' || entry.class !== undefined) &&
      !isLetStand(entry) &&
      (entry.item === undefined
        ? entry.class !== undefined && (isFrom(entry.from ?? '') || isCalledOpen(entry.id))
        : entry.item === item),
  )
}

/** The landing that is asked about. */
export interface Landing {
  readonly item: string
  /** When the last round of the work began. */
  readonly begun: number
  /** The ids of the findings that another fix of the item mends. */
  readonly elsewhere: readonly string[]
  readonly way: Session['way']
  /** The name of the open session. */
  readonly session: string
  /** What was read of the work as it is now since the finding was to be mended: all of the item by itself, a repair in it, or `null`. */
  readonly read: 'item' | 'repair' | null
}

/** Whether a reader of this session found it, who then says whether it is gone. */
export const isOfReader = ({ stage, from }: LedgerEntry, helpers: readonly Helper[], session: string): boolean =>
  stage !== undefined && helpers.some((one) => one.name === from?.split(' ')[0] && one.session === session)

/**
 * The findings on an item that its landing would leave open, of which the important ones keep it from landing. One of
 * another cause, which another fix mends, is none of them. Any other that was given to the item before the round
 * began is closed by the landing where the item was read by itself since, as where its finder could not go on. Without that its
 * finder is asked, and where it has none in this session, as what a writer met or the coordinator opened, whoever read a
 * repair in the item.
 */
export function findLeftOpen(
  { item, begun, elsewhere, way, session, read }: Landing,
  facts: FindingFacts & { readonly given: ReadonlyMap<string, { readonly item: string; readonly at: string }> },
): readonly LedgerEntry[] {
  return findingsOn(item, facts).filter((entry) => {
    if (elsewhere.includes(entry.id)) return false
    if (entry.item !== item) return true
    const isAsked = way !== 'quick' && read !== 'item' && (read === 'repair' || isOfReader(entry, facts.helpers, session))
    return isAsked || !(Date.parse(facts.given.get(entry.id)?.at ?? '') < begun)
  })
}

/**
 * The parts of this session that nobody has begun and that change this file themselves, so that they would build on what is
 * wrong in it. A part that only comes behind the item may rest on the file too, which no plan says. What repairs a finding
 * is no such part.
 */
export function buildersOn(
  path: string,
  { plan, helpers, session }: { readonly plan: Plan; readonly helpers: readonly Helper[]; readonly session: Pick<Session, 'name'> },
): readonly string[] {
  const isBegun = (id: string): boolean => helpers.some(({ item, type }) => item === id && type === 'orchestra:writer')
  return (plan.items ?? [])
    .filter((one) => !isStage(one) && one.landed === undefined && one.dropped === undefined && !isBegun(one.id))
    .filter((one) => isOfSession(plan, one, session.name) && !hasNothingLeft(one, plan, [session.name]))
    .filter((one) => !isForFinding(one, plan))
    .filter((one) => isDeclared(one, path))
    .map(({ id }) => id)
}

/** Findings that one agent mends, on the item it is sent out for. `item` is `null` where they belong to none. */
export interface Group {
  readonly item: string | null
  readonly ids: readonly string[]
  /** Those of them that nobody has weighed, where there are any. */
  readonly unweighed?: readonly string[]
  /** Those of them that may be an idea nobody asked for, by `ideasIn`, where there are any. */
  readonly optional?: readonly string[]
  /** Whether nobody reads what mends them. */
  readonly isLast?: true
  /** Whether nobody reads it where the coordinator mends them itself in fewer lines than `linesToRead`. */
  readonly isOwnUnread?: true
}

/** The findings of the class `optional`, which claim no fault and may be an idea nobody asked for, but those that the person holds already. */
export const ideasIn = (entries: readonly (Pick<LedgerEntry, 'id' | 'class'> & Partial<Pick<LedgerEntry, 'holder'>>)[]): readonly string[] =>
  entries.filter((entry) => entry.class === 'optional' && entry.holder !== 'person').map(({ id }) => id)

/** A finding with the file it is about, `null` where it names none. */
interface Placed {
  readonly entry: Pick<LedgerEntry, 'id' | 'item' | 'class'> & Partial<Pick<LedgerEntry, 'holder'>>
  readonly path: string | null
}

/**
 * The findings that are mended together, in as few groups as their files allow: the item that holds the files of most of them
 * takes those, and of two alike the later one, which knows what the other made. One whose file no item holds stays with the item
 * it was given to. Only an item that `brief` takes an order for holds any. One that is still to be built gets none by a file
 * alone, since the landing of the repair would mark it as built.
 */
export function groupFindings(
  open: readonly Placed[],
  { plan, sessions, session }: { readonly plan: Plan; readonly sessions: readonly Pick<Session, 'name'>[]; readonly session: Pick<Session, 'name' | 'branch'> },
): readonly Group[] {
  const begun = sessions.map(({ name }) => name)
  const isHere = (one: PlannedItem): boolean => one.landed !== undefined || isOfSession(plan, one, session.name)
  const real = (plan.items ?? []).filter((one) => !isStage(one) && one.dropped === undefined && isHere(one) && !hasNothingLeft(one, plan, begun))
  // Where the session has no branch nothing ever lands.
  const isBuilt = (one: PlannedItem): boolean => one.landed !== undefined || session.branch === null || isForFinding(one, plan)
  const holdersOf = ({ entry, path }: Placed): readonly string[] => {
    const holders = path === null ? [] : real.filter((one) => isBuilt(one) && isDeclared(one, path))
    return (holders.length > 0 ? holders : real.filter(({ id }) => id === entry.item)).map(({ id }) => id)
  }
  let left = open.map((one) => ({ id: one.entry.id, holders: holdersOf(one) }))
  const groups: Group[] = []
  while (left.some(({ holders }) => holders.length > 0)) {
    const held = real.map(({ id }) => ({ item: id, ids: left.filter(({ holders }) => holders.includes(id)).map((one) => one.id) }))
    const most = held.reduce((best, one) => (one.ids.length >= best.ids.length ? one : best))
    groups.push(most)
    left = left.filter(({ id }) => !most.ids.includes(id))
  }
  const all = left.length === 0 ? groups : [...groups, { item: null, ids: left.map(({ id }) => id) }]
  return all.map((group) => {
    const unweighed = open.flatMap(({ entry }) => (entry.class === undefined && group.ids.includes(entry.id) ? [entry.id] : []))
    const optional = ideasIn(open.map(({ entry }) => entry).filter(({ id }) => group.ids.includes(id)))
    return { ...group, ...(unweighed.length === 0 ? {} : { unweighed }), ...(optional.length === 0 ? {} : { optional }) }
  })
}

/** Whose rounds of fixes are counted: those of the part by itself, or those of what was found with everything together. */
export type Rounds = 'part' | 'whole'

/** Whether who was sent out for this item had one part before them. An item that stands for a stage of the whole is none. */
const isPart = (id: string | null | undefined, { items = [] }: Pick<Plan, 'items'>): boolean =>
  items.some((one) => one.id === id && (!isStage(one) || one.stage === 'slice'))

/** Which rounds count against a finding: whoever had one part before them, also another than it lies in, found none of the whole. */
export const roundsOf = ({ stage, from }: LedgerEntry, helpers: readonly Helper[], plan: Pick<Plan, 'items'>): Rounds =>
  stage === undefined || stage === 'slice' || isPart(helpers.find(({ name }) => name === from?.split(' ')[0])?.item, plan) ? 'part' : 'whole'

/** Whether a reading answers for what a reader found. One that answers for later requirements alone looks at no repair. */
export const isOfFindings = ({ isReread, open, closed = [] }: Reading): boolean => isReread && open.length + closed.length > 0

/** How many of these rounds an item has had: each is one fix and its reading, whoever and however many read it. */
export const countRounds = (item: string, { readings, plan }: Pick<Readings, 'readings'> & { readonly plan: Pick<Plan, 'items'> }, of: Rounds): number => {
  const isOf = ({ stage }: Reading): boolean => (stage.stage === 'slice' || isPart(stage.item, plan)) === (of === 'part')
  return new Set(readings.filter((one) => isOfFindings(one) && isOf(one) && one.items.includes(item)).map(({ commit }) => commit)).size
}
