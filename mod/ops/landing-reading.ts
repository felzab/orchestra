// What a landing asks of the reading of its work.
import type { EngineInterface } from 'claude-code'
import {
  begunAt,
  closedBy,
  findGap,
  findingsOn,
  findLeftOpen,
  type Gap,
  ideasIn,
  isLastRepair,
  isNamedIn,
  isOfFindings,
  isReadBy,
  isOfReader,
  isReadByNone,
  linesToRead,
  mostLinesUnread,
  tipsOf,
} from '../core/covered.ts'
import { goesIntoGit } from '../core/declared.ts'
import type { BuiltOn, DueFacts, LandingStand } from '../core/due.ts'
import { lineOf, readFacts } from '../core/order.ts'
import { reportFile } from '../core/paths.ts'
import { isForFinding, isOneOfOnePart, isStage, partsOf } from '../core/readers.ts'
import { acceptedOf, hasNothingLeft, isOfSession } from '../core/ready.ts'
import { asReport, type Helper, isOfKind, type LedgerEntry, type LogLine, type PlannedItem, type SessionStage } from '../core/records.ts'
import type { LandingCheck, LandingFacts, Scope } from '../core/types.ts'
import { changedPaths, countAll, countCommit } from '../io/changed-count.ts'
import { ask, commitAt, git, isIn } from '../io/git.ts'
import { givenItems } from '../io/ledger.ts'
import {
  FileShut,
  gapOfBranch,
  givenSince,
  isRepair,
  neededFor,
  notReadAsNow,
  partsAround,
  readingsOn,
  type Range,
  readStand,
  type Stand,
  treeOf,
  treesOf,
  withSpan,
} from '../io/readings.ts'
import { findLiveSession } from '../io/holder.ts'
import { readJson } from '../io/store.ts'
import { nameFile } from '../io/work.ts'
import { coveredTexts as texts, type SmallLeft } from '../text/covered.ts'
import { landTexts } from '../text/land.ts'
import { isOfLarge, isOfPiece, readerTexts } from '../text/review-orders.ts'
import { findHolding, type Holding, letStand, mayGoOn } from './fix-rounds.ts'
import { carriedCheck } from './landing-carried.ts'
import { askChecks } from './landing-checks.ts'
import { deniedCheck } from './landing-denied.ts'
import { isStanding, type Landed, landingsIn, newestFirst, undosIn } from './undo-parts.ts'

/** Refuses work that nobody read as it is now, where the level asks for a reader. */
export function unreadCheck($: EngineInterface): LandingCheck {
  return checkOf($, 'whether anybody read this work', async ({ scope, agent, item, branch }, stand) => {
    if (stand.session.way === 'quick') return null
    if (item === null) return texts.noItem(agent.name)
    const gap = await gapOf($, scope, stand, { item, agent, branch })
    return gap === null ? null : texts.gap(gap, { by: agent.name, isReview: stand.work.kind === 'review' })
  })
}

/** Refuses work while a finding on it is open that holds it, and that the person did not let stand. */
export function openFindingCheck($: EngineInterface): LandingCheck {
  return checkOf($, 'whether something in it that matters is still open', async ({ scope, agent, item, branch }, before) => {
    if (item === null) return null
    const stand = await letStand($, scope, before)
    const holding = await findHolding($, stand, await leftOpenOn($, scope, stand, { item, agent, branch }))
    const ids = holding.filter(({ parts }) => parts.length === 0).map(({ entry }) => entry.id)
    const built = builtOn(holding)
    const unmended = await sayUnmended($, scope, stand, { item, agent, branch })
    const why = [
      ...(ids.length === 0 ? [] : [texts.open(item.id, ids)]),
      ...(built === null ? [] : [texts.openBelow(item.id, built)]),
      ...(unmended === null ? [] : [unmended]),
    ]
    return why.length === 0 ? null : why.join(' ')
  })
}

/** The work of an agent that is to land. */
interface Work {
  readonly item: PlannedItem
  readonly agent: Helper
  readonly branch: string
}

/** The small findings that hold an item, with the parts that build on what they are about, or `null` where there are none. */
function builtOn(holding: readonly Holding[]): BuiltOn | null {
  const small = holding.filter(({ parts }) => parts.length > 0)
  if (small.length === 0) return null
  const optional = ideasIn(small.map(({ entry }) => entry))
  return { ids: small.map(({ entry }) => entry.id), parts: [...new Set(small.flatMap(({ parts }) => parts))], ...(optional.length === 0 ? {} : { optional }) }
}

/**
 * Whether the repair behind the item's first reading is over: a round of the agent began behind a finding that the item had, or
 * somebody has read a repair in it, which a message can have asked for without a word to the ledger. What the item was given
 * before anybody built it is mended as it is built, and no repair of that.
 */
function isMended({ id, landed }: PlannedItem, agent: Helper, { helpers, ledger, log, readings }: Stand): boolean {
  const begun = begunAt(log, agent, agent.rounds ?? 1)
  const builders = helpers.filter((one) => one.item === id && one.type === 'orchestra:writer' && one.job !== 'fix')
  const built = builders.length === 0 ? 0 : Math.min(...builders.map((one) => begunAt(log, one, 1)))
  const findings = new Set(ledger.flatMap((line) => (line.event === 'open' && line.kind === 'finding' ? [line.id] : [])))
  const isRepairRead = readings.some((one) => isOfFindings(one) && one.items.includes(id))
  return landed !== undefined || isRepairRead || ledger.some((line) => findings.has(line.id) && line.event !== 'close' && line.item === id && Date.parse(line.at) >= built && Date.parse(line.at) < begun)
}

/** What is missing before the landing of this work counts as read: by the item's readers, or by whoever found what it mends. */
async function gapOf($: EngineInterface, scope: Scope, stand: Stand, { item, agent, branch }: Work): Promise<Gap | null> {
  if (await isLastOf($, scope, stand, { item, agent, branch })) return null
  const missed = await gapOfBranch($, scope, stand, { item, branch, landCommits: agent.landCommits ?? [] })
  if (missed !== null || stand.session.way === 'quick') return missed
  // The landing closes what the item was given before its agent began, so each finder of one says before that it is gone,
  // whatever class it gave the finding.
  const closes = await closedOn($, scope, stand, { item, agent, branch })
  const unread = await unreadOf($, stand, agent, closes)
  const left = await leftOpenOn($, scope, stand, { item, agent, branch })
  const readOf = await whatIsRead($, scope, stand, { item, agent, branch })
  // Where a round changed nothing the branch counts as read, and nobody has looked at what that round was to mend.
  const ids = closes.filter((entry) => !unread.includes(entry) && (left.includes(entry) || readOf(entry) === null)).map(({ id }) => id)
  return ids.length === 0 ? null : { kind: 'changed', item: item.id, ids }
}

/** The open findings that the landing of this work closes: those the item was given before the agent's last round began. */
async function closedOn($: EngineInterface, scope: Scope, stand: Stand, { item, agent, branch }: Work): Promise<readonly LedgerEntry[]> {
  const own = await mendedBy($, scope, stand, agent, broughtBetween(stand.session.branch, branch))
  const given = givenItems(stand.ledger)
  const begun = begunAt(stand.log, agent, agent.rounds ?? 1)
  return stand.entries.filter(({ id, item: on }) => on === item.id && (own === null || own.includes(id)) && Date.parse(given.get(id)?.at ?? '') < begun)
}

/** Whether nobody has read for one of these requirements as it stands now, so that the person asked for it, or for that of it, since. */
export const isAskedSince = (stand: Stand, ids: readonly string[]): boolean =>
  notReadAsNow(stand, stand.readings.filter(({ stage }) => stage.stage !== 'exercise'), ids).length > 0

/** Whether what an agent of this name did is a repair and nothing else, by its job and by the requirements `ids` of its work. */
const isMendOnly = (stand: Stand, name: string, ids: readonly string[]): boolean =>
  stand.helpers.find((one) => one.name === name)?.job === 'fix' && !isAskedSince(stand, ids)

/** Whether all that this agent did on the item is mended a last time. It goes in once its checks pass, and nobody reads it. */
async function isLastOf($: EngineInterface, scope: Scope, stand: Stand, { item, agent, branch }: Work): Promise<boolean> {
  if (!isRepair(item, stand) || !isMendOnly(stand, agent.name, item.requirements)) return false
  const open = await closedOn($, scope, stand, { item, agent, branch })
  const unread = await unreadOf($, stand, agent, open)
  // One that was closed by hand, with a commit of this branch, is mended by it too.
  const closed = closedBy(stand.ledger, await commitsOn($, scope, stand, branch))
  return open.length + closed.length > 0 && open.every((entry) => unread.includes(entry)) && closed.every((entry) => isReadByNone(stand, entry))
}

/**
 * Those of these findings that nobody reads the repair of. One that a report of the agent says it did not mend is none of
 * them, and none is where its last round left no report, since nobody can say then what was mended.
 */
async function unreadOf($: EngineInterface, stand: Stand, agent: Helper, closes: readonly LedgerEntry[]): Promise<readonly LedgerEntry[]> {
  const last = closes.filter((entry) => isReadByNone(stand, entry))
  if (last.length === 0) return []
  const rounds = await Promise.all(Array.from({ length: agent.rounds ?? 1 }, (_, index) => unmendedIn($, stand, agent, index + 1)))
  if (rounds.at(-1) === null) return []
  const said = rounds.flatMap((one) => one ?? [])
  return last.filter(({ id }) => !names(said, id))
}

/**
 * What a report of the agent has where a finding goes that it did not mend: under what its order has wrong and what it could
 * not check, and in its last round under its questions, which nobody has answered. `null` where it filed none.
 */
async function unmendedIn($: EngineInterface, { folder }: Stand, { name, rounds = 1 }: Helper, round: number): Promise<readonly string[] | null> {
  const report = await readJson($, reportFile(folder, name, round), asReport)
  if (report.kind === 'unreadable') throw new FileShut(report.file)
  if (report.kind === 'missing' || 'unstructured' in report.value) return null
  const { wrongInBrief, notVerified, questions } = report.value
  return [...wrongInBrief, ...notVerified, ...(round === rounds ? questions : [])]
}
const names = (texts: readonly string[], id: string): boolean => texts.some((text) => isNamedIn(text, id))

/**
 * Why the landing would close as fixed what was not mended, by the agent's own last report, or `null`. One that a reader
 * answers for is none of these, since that reader is asked.
 */
async function sayUnmended($: EngineInterface, scope: Scope, stand: Stand, { item, agent, branch }: Work): Promise<string | null> {
  const closes = await closedOn($, scope, stand, { item, agent, branch })
  if (closes.length === 0) return null
  const [said, left] = [(await unmendedIn($, stand, agent, agent.rounds ?? 1)) ?? [], await leftOpenOn($, scope, stand, { item, agent, branch })]
  const ids = closes.filter((entry) => names(said, entry.id) && !left.includes(entry)).map(({ id }) => id)
  return ids.length === 0 ? null : texts.unmended(item.id, agent.name, ids)
}

/** The findings that the landing of what this agent made of the item would leave open. */
async function leftOpenOn(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  { item, agent, branch }: Work,
): Promise<readonly LedgerEntry[]> {
  const given = givenItems(stand.ledger)
  const begun = begunAt(stand.log, agent, agent.rounds ?? 1)
  const elsewhere = isRepair(item, stand) ? await mendedElsewhere($, scope, stand, { item, agent, branch }) : []
  const readOf = await whatIsRead($, scope, stand, { item, agent, branch })
  const landing = { item: item.id, begun, elsewhere, way: stand.session.way, session: stand.session.name }
  const left = (['item', 'repair', null] as const).flatMap((read) =>
    findLeftOpen({ ...landing, read }, { ...stand, given }).filter((entry) => readOf(entry) === read),
  )
  // The findings of a review are its result, but for what this item was given to mend.
  const isCalledOpen = (id: string): boolean => stand.readings.some(({ items, open }) => items.includes(item.id) && open.includes(id))
  const isToMend = ({ id, item: on }: LedgerEntry): boolean => stand.work.kind !== 'review' || on === item.id || isCalledOpen(id)
  return stand.entries.filter((entry) => left.includes(entry) && isToMend(entry))
}

/**
 * What was read of what this branch holds now, as `Landing` has it, for a finding of the item: by the readings since the first
 * round of the agent that began behind the finding. A round after that one can have changed nothing.
 */
async function whatIsRead($: EngineInterface, scope: Scope, stand: Stand, { item, agent, branch }: Work): Promise<(entry: LedgerEntry) => 'item' | 'repair' | null> {
  const given = givenItems(stand.ledger)
  const rounds = Array.from({ length: agent.rounds ?? 1 }, (_, index) => begunAt(stand.log, agent, index + 1))
  const sinceOf = ({ id }: LedgerEntry): number => Math.min(...rounds.filter((begun) => begun > Date.parse(given.get(id)?.at ?? '')))
  const first = Math.min(...stand.entries.filter((entry) => entry.item === item.id).map(sinceOf))
  const own = readingsOn(stand, item).filter(({ at }) => Date.parse(at) >= first)
  if (own.length === 0) return () => null
  const ends = tipsOf(await commitsOn($, scope, stand, branch), agent.landCommits ?? [])
  const tips = await Promise.all(ends.map((end) => treeOf($, scope, end)))
  const trees = await treesOf($, scope, own)
  const read = own.filter(({ commit }) => tips.includes(trees.get(commit ?? '') ?? ''))
  return (entry) => {
    const since = read.filter(({ at }) => Date.parse(at) >= sinceOf(entry))
    if (since.some(({ isReread, stage }) => !isReread && stage.stage === 'slice')) return 'item'
    return since.some(({ isReread }) => isReread) ? 'repair' : null
  }
}

/** The commits of an agent's branch that the session's does not hold, the newest first. */
async function commitsOn($: EngineInterface, scope: Scope, { session }: Stand, branch: string): Promise<readonly string[]> {
  const listed = await ask($, scope.place.workspace, ['rev-list', broughtBetween(session.branch, branch)], 'throws')
  return listed.split('\n').filter((id) => id !== '')
}

/** What the branch of an agent brings, as git names a range. A session without a branch stands where the project's folder does. */
export const broughtBetween = (session: string | null, branch: string): string =>
  `${session === null ? 'HEAD' : `refs/heads/${session}`}..refs/heads/${branch}`

/** The findings that each order names. */
const namedIn = ({ orders }: Pick<Stand, 'orders'>) => orders.map(({ name, text }) => ({ name, ids: readFacts(text, name)?.findings ?? [] }))

/**
 * What an agent mends whose order names the findings of one cause, or `null` where it names none: those, with what an agent
 * named before it whose work it took up, what whoever read this very branch found, and what its item was given since it was
 * sent out, which reaches it by a message, unless another order names that. `brought` is the range of commits its branch
 * brings, or that its landing brought.
 */
export async function mendedBy(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  stand: Stand,
  agent: Helper,
  brought: string,
): Promise<readonly string[] | null> {
  const line = lineOf(stand.orders, agent.name)
  const own = namedIn(stand).filter(({ name }) => line.includes(name)).flatMap(({ ids }) => ids)
  if (own.length === 0) return null
  const listed = await git($, workspace, ['rev-list', brought])
  const commits = new Set(listed === 'missing' || listed.exitCode !== 0 ? [] : listed.stdout.split('\n'))
  const here = new Set(stand.readings.flatMap(({ name, round, commit }) => (commit !== null && commits.has(commit) ? [`${name} ${String(round)}`] : [])))
  const opened = stand.ledger.flatMap((entry) => (entry.event === 'open' && entry.from !== undefined ? [{ id: entry.id, from: entry.from }] : []))
  // One that was closed and is open again has another id.
  const theirs = opened.flatMap(({ id, from }) => (own.includes(id) ? [from] : []))
  const isFound = ({ from }: { readonly from: string }): boolean => theirs.includes(from) || here.has(from.split(' ').slice(0, 2).join(' '))
  const sent = Date.parse(agent.dispatchedAt ?? '')
  const others = namedIn(stand).filter(({ name }) => !line.includes(name)).flatMap(({ ids }) => ids)
  const since = [...givenItems(stand.ledger)].flatMap(([id, { item, at }]) => (item === agent.item && Date.parse(at) >= sent && !others.includes(id) ? [id] : []))
  return [...own, ...opened.filter(isFound).map(({ id }) => id), ...since]
}

/**
 * Where the agent's order names the findings of one cause, those of another: each that another order names, also where the
 * reader of that fix called it open, and each that was known when the agent was sent out.
 */
async function mendedElsewhere($: EngineInterface, scope: Scope, stand: Stand, work: Work): Promise<readonly string[]> {
  const { agent } = work
  const own = await mendedBy($, scope, stand, agent, broughtBetween(stand.session.branch, work.branch))
  if (own === null) return []
  const line = lineOf(stand.orders, agent.name)
  const others = namedIn(stand).filter(({ name }) => !line.includes(name)).flatMap(({ ids }) => ids)
  const sent = Date.parse(agent.dispatchedAt ?? '')
  const before = stand.ledger.flatMap(({ id, event, at }) => (event === 'open' && Date.parse(at) < sent ? [id] : []))
  return [...others, ...before].filter((id) => !own.includes(id))
}

/**
 * What the landing of each accepted work would be refused for, which changes of the coordinator's own nobody read yet, and
 * which messages may go that waited for the person's word on another round of fixes, as the hold of a message has it.
 * Behind a file that cannot be read no landing is known to be free, and `status` names the file.
 */
export async function lookAhead(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  accepted: readonly { readonly item: string; readonly name: string }[],
  isOwnAsked: boolean,
): Promise<Pick<DueFacts, 'landings' | 'own' | 'rounds'>> {
  try {
    const stand = await letStand($, scope, await readStand($, folder))
    const landings = new Map<string, LandingStand>()
    for (const { item: id, name } of accepted) {
      const item = stand.plan.items?.find((one) => one.id === id)
      const agent = stand.helpers.find((one) => one.name === name)
      if (item === undefined || typeof agent?.branch !== 'string') continue
      landings.set(id, await lookAtLanding($, scope, stand, { item, agent, branch: agent.branch }))
    }
    const own = isOwnAsked ? await findUnreadItems($, scope, stand, true) : []
    const rounds: string[] = []
    for (const { id, trigger, agent, at } of stand.entries) {
      const item = trigger === 'rounds' ? stand.helpers.find(({ name }) => name === agent)?.item : undefined
      // One that comes behind the message is none it was to mend.
      const isLeft = typeof item === 'string' && findingsOn(item, stand).some((one) => Date.parse(one.at) <= Date.parse(at))
      if (isLeft && (await mayGoOn($, scope, stand, item))) rounds.push(id)
    }
    return { landings, own: own.flatMap(({ gap, by }) => (gap === null ? [] : [{ gap, by }])), rounds }
  } catch (error) {
    if (error instanceof FileShut) return { landings: null }
    throw error
  }
}

async function lookAtLanding($: EngineInterface, scope: Scope, stand: Stand, work: Work): Promise<LandingStand> {
  const { item, agent } = work
  const gap = await gapOf($, scope, stand, work)
  const left = await leftOpenOn($, scope, stand, work)
  const held = await findHolding($, stand, left)
  const holding = held.map(({ entry }) => entry)
  // The landing closes what is mended a last time, though nobody has read that.
  const unread = await unreadOf($, stand, agent, await closedOn($, scope, stand, work))
  const others = left.filter((entry) => !holding.includes(entry) && !unread.includes(entry) && entry.holder === 'coordinator')
  // Only what somebody has weighed waits for the repair before the end, so behind the first one the rest is named alone.
  const unweighed = isMended(item, agent, stand) ? others.filter((entry) => entry.class === undefined) : []
  const lesser = unweighed.length > 0 && item.face !== true ? unweighed : others
  // A review ends with no repair of all that is small, so what this one was to mend is mended here.
  const isWaiting = stand.work.kind !== 'review' && isMended(item, agent, stand) && unweighed.length === 0
  const reason = gap === null && holding.length === 0 ? ((await sayUnmended($, scope, stand, work)) ?? (await otherReason($, scope, stand, work))) : null
  return { gap, holding, builtOn: builtOn(held), lesser, isMended: isWaiting, isSeen: item.face === true, reason }
}

/** What is small and waits for the repair before the end. `isHeld` is whether something else on the part is open that does not wait. */
type Waiting = SmallLeft & { readonly isHeld: boolean }

/** The same on the work of this item that is accepted, or `null`. `gap` is what is missing of its reading, where nothing else keeps it from landing. */
export async function smallOnWork($: EngineInterface, scope: Scope, stand: Stand, id: string): Promise<(Waiting & { readonly gap: Gap | null }) | null> {
  const item = stand.plan.items?.find((one) => one.id === id)
  const agent = acceptedOf(id, stand)?.agent
  if (item === undefined || typeof agent?.branch !== 'string') return null
  const work = { item, agent, branch: agent.branch }
  const { gap, holding, lesser, isMended: isOver, reason } = await lookAtLanding($, scope, stand, work)
  if (!isOver || lesser.length === 0) return null
  const isHeld = holding.length > 0
  const isAlone = gap !== null && !isHeld && (await otherReason($, scope, stand, work)) === null
  return { item: id, ids: lesser.map((entry) => entry.id), agent: gap === null && !isHeld && reason === null ? agent.name : null, gap: isAlone ? gap : null, isHeld }
}

/** The same on each part that this accepted report has read, also where the part has landed and no work on it waits. */
export async function smallAfter($: EngineInterface, scope: Scope, folder: string, name: string, round: number): Promise<readonly Waiting[]> {
  const stand = await letStand($, scope, await readStand($, folder))
  const reading = stand.readings.find((one) => one.name === name && one.round === round)
  const left: Waiting[] = []
  for (const id of reading?.items ?? []) {
    const own = await smallOnWork($, scope, stand, id)
    if (own !== null) left.push(own)
    const isLanded = stand.plan.items?.find((one) => one.id === id)?.landed !== undefined
    if (acceptedOf(id, stand) !== null || !isLanded || reading?.isReread !== true || stand.work.kind === 'review') continue
    const open = findingsOn(id, stand)
    if (open.some((entry) => entry.class === undefined)) continue
    const holding = (await findHolding($, stand, open)).map(({ entry }) => entry)
    const ids = open.filter((entry) => entry.holder === 'coordinator' && !holding.includes(entry)).map((entry) => entry.id)
    if (ids.length > 0) left.push({ item: id, ids, agent: null, isHeld: holding.length > 0 })
  }
  return left
}

/** The sentence of the first other check that would refuse the landing, or `null`. */
async function otherReason(
  $: EngineInterface,
  scope: Scope,
  { session }: Stand,
  { agent, item, branch }: Pick<LandingFacts, 'agent' | 'item' | 'branch'>,
): Promise<string | null> {
  const { workspace } = scope.place
  const tip = `refs/heads/${branch}`
  const base = (await ask($, workspace, ['merge-base', `refs/heads/${session.branch ?? ''}`, tip])).trim()
  const paths = await changedPaths($, workspace, base, tip)
  const facts: LandingFacts = { scope, agent, item, branch, commits: [], paths, stepPaths: [] }
  const [refusal] = await askChecks($, [deniedCheck($), carriedCheck($)], facts, [])
  return refusal?.reason ?? null
}

/** Behind a file that cannot be read nothing lands, since that may say what keeps it. Any other fault passes the check over. */
function checkOf(
  $: EngineInterface,
  name: string,
  look: (facts: LandingFacts, stand: Stand) => Promise<string | null>,
): LandingCheck {
  return {
    name,
    isPassable: true,
    ask: async (facts) => {
      try {
        const live = await findLiveSession($, facts.scope)
        if (live === null) throw new Error('no session is open')
        return await look(facts, await readStand($, live.folder))
      } catch (error) {
        if (error instanceof FileShut) return texts.unreadable(nameFile(error.file))
        throw error
      }
    },
  }
}

// What was read of what has landed

/** What is missing, with who made the last change of it. `gap` is `null` where no part of a review was read. */
export interface Missing {
  readonly gap: Gap | null
  readonly by: string
  /** Whether the person let it land unread, so that the handback alone names it. */
  readonly isLetThrough?: boolean
}

type Own = Landed & { readonly item: string }

/** The landings of this session that stand, each of an item. */
export const landedHere = ({ log, session }: Pick<Stand, 'log' | 'session'>): readonly Own[] => {
  const undos = undosIn(log)
  return landingsIn(log).flatMap((one) =>
    one.item !== null && one.session === session.name && isStanding(undos, one.commit) ? [{ ...one, item: one.item }] : [],
  )
}

/** The landings of its item that a stage had before it: in what it read, or on the branch that landed since. */
export async function landingsAt(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  stand: Pick<Stand, 'log' | 'session'>,
  { item, commit, base }: SessionStage,
): Promise<readonly Own[]> {
  const found: Own[] = []
  for (const one of landedHere(stand)) {
    if (one.item !== item || commit === null) continue
    const isBranch = one.agent !== null && (await isIn($, workspace, commit, one.commit, 'no')) && !(await isIn($, workspace, commit, `${one.commit}^1`, 'no'))
    const isHeld = (await isIn($, workspace, one.commit, commit, 'no')) && (base === null || !(await isIn($, workspace, one.commit, base, 'no')))
    if (isBranch || isHeld) found.push(one)
  }
  return found
}

/**
 * What the answer of a landing says where somebody was sent to try the item out before this change was made, or `null`. At
 * the end such a reading counts for the whole session, since nothing here can tell which flow a change touches.
 */
export async function askToTryAgain($: EngineInterface, scope: Scope, folder: string, id: string, change: string): Promise<string | null> {
  const stand = await readStand($, folder).catch((error: unknown) => {
    // The landing stands by now, and the next landing or the end names the file.
    if (error instanceof FileShut) return null
    throw error
  })
  const items = stand?.plan.items ?? []
  const hasFlows = (items.find((one) => one.id === id)?.flows ?? []).length > 0
  if (stand === null || !hasFlows || stand.session.way !== 'thorough' || stand.work.kind !== 'build') return null
  const { workspace } = scope.place
  const holds = async (stage: SessionStage, commit: string): Promise<boolean> =>
    stage.commit !== null && (await isIn($, workspace, commit, stage.commit, 'no'))
  // A commit whose message alone was changed is another one with the same files.
  const isAlike = async ({ commit }: SessionStage): Promise<boolean> =>
    commit !== null && (await treeOf($, scope, commit).catch(() => null)) === (await treeOf($, scope, change))
  let isTried = false
  for (const { stage, readers } of stand.ordered) {
    const isHere = stage.stage === 'exercise' && stand.session.stages?.includes(stage) === true
    if (!isHere || !readers.some(({ reader }) => stand.helpers.some(({ name }) => name === reader))) continue
    if ((await holds(stage, change)) || (await isAlike(stage))) return null
    if (stage.item === id) isTried = true
    if (items.some((one) => one.id === stage.item && !isStage(one))) continue
    for (const one of landedHere(stand)) if (one.item === id && (await holds(stage, one.commit))) isTried = true
  }
  return isTried ? landTexts.tryAgain(id) : null
}

/**
 * The files of a part of a review that the range still changes and that changed behind the commit the part was last given to
 * readers at. One that repairs alone have changed since is none: their landings ask about them.
 */
export async function movedSince(
  $: EngineInterface,
  { place }: Scope,
  stand: Stand,
  { part, cut }: { readonly part: PlannedItem; readonly cut: { readonly commit: string | null } | undefined },
  { base, commit }: Pick<Range, 'base' | 'commit'>,
): Promise<readonly string[]> {
  const { workspace } = place
  const seen = cut?.commit ?? commit
  if (seen === commit) return []
  const moved: string[] = []
  for (const path of await changedPaths($, workspace, seen, commit, part.paths)) {
    const isSame = async (from: string, to: string): Promise<boolean> => (await changedPaths($, workspace, from, to, [path])).length === 0
    if (await isSame(base, commit)) continue
    const repairs: string[] = []
    for (const one of landedHere(stand)) {
      const isSince = one.paths.includes(path) && (await isIn($, workspace, one.commit, commit, 'no')) && !(await isIn($, workspace, one.commit, seen, 'no'))
      if (isSince) repairs.push(one.commit)
    }
    // Between two of them, and before the first and behind the last, the file has to have stayed as it was.
    let last = seen
    let isRepaired = repairs.length > 0
    for (const repair of (await newestFirst($, workspace, repairs)).toReversed()) {
      isRepaired &&= await isSame(last, `${repair}^1`)
      last = repair
    }
    if (!isRepaired || !(await isSame(last, commit))) moved.push(path)
  }
  return moved
}

/**
 * The landings of an item that nobody has read yet, each with what is missing: those of the coordinator's own as one change,
 * and each of an agent's by itself, since a later one that was read says nothing of one before it.
 */
export async function unreadLandings(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  item: PlannedItem,
  isOwnAlone = false,
): Promise<readonly { readonly landings: readonly Own[]; readonly missing: Missing & { readonly gap: Gap } }[]> {
  const landings = landedHere(stand).filter((one) => one.item === item.id)
  const own = landings.filter(({ agent }) => agent === null)
  const written = landings.filter(({ agent }) => agent !== null)
  const missed = own.length === 0 ? null : await missedOfOwn($, scope, stand, item, own, written.length > 0 || stand.work.kind === 'review')
  const found: { landings: readonly Own[]; missing: Missing & { gap: Gap } }[] = missed === null ? [] : [{ landings: own, missing: missed }]
  for (const one of isOwnAlone ? [] : written) {
    const missing = await missedOfWritten($, scope, stand, item, one)
    if (missing !== null) found.push({ landings: [one], missing })
  }
  if (found.length > 0 || landings.length === 0 || (isOwnAlone && written.length > 0)) return found
  // Asked behind that, since whoever found something answers for it with the repair.
  const given = await owedOf($, scope, stand, item)
  const last = landings.find(({ commit }) => commit === item.landed) ?? landings.at(-1)
  if (given.length === 0 || last === undefined) return found
  const gap = { kind: 'unread', item: item.id, stage: 'slice', given } as const
  return [{ landings, missing: { gap, by: last.commit, isLetThrough: last.agent !== null && isLetThrough(stand, item, last.commit) } }]
}

/**
 * The requirements an item was given since it was read, that whoever read it, or found what was mended in it, has not
 * answered for. In a work of several parts whoever reads the whole gets them, so it owes none before that is over.
 */
export async function owedOf($: EngineInterface, scope: Scope, stand: Stand, item: PlannedItem): Promise<readonly string[]> {
  const { work, plan, session, readings } = stand
  // Of one that nobody has read by itself, as where it repairs what a review found, no reading has been asked for either.
  const isRead = readings.some(({ stage, isReread, items }) => stage.stage === 'slice' && !isReread && items.includes(item.id))
  if (!isRead || work.kind === 'review' || session.way === 'quick') return []
  const given = givenSince(stand, item)
  if (given.length === 0 || isOneOfOnePart(plan, item, work.kind)) return given
  return (await isWholeRead($, scope, stand)) ? given : []
}

/** Whether somebody has read all of the session, with each part it has, so that no such reading is still to come. */
async function isWholeRead($: EngineInterface, scope: Scope, stand: Stand): Promise<boolean> {
  const { work, plan, session, readings } = stand
  const parts = partsOf(plan, work.kind).filter(goesIntoGit)
  if (parts.some((one) => one.landed === undefined && isOfSession(plan, one, session.name) && !hasNothingLeft(one, plan, [session.name]))) return false
  if (!readings.some(({ stage, isReread }) => stage.stage === 'whole' && !isReread && session.stages?.includes(stage) === true)) return false
  for (const one of parts) {
    const first = broughtBy(stand, one)
    if (first !== null && !(await isReadInAll($, scope, stand, first.commit))) return false
  }
  return true
}

/** The items of the session that landed and lack a reading, each with the first thing that is missing. */
export async function findUnreadItems(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  isOwnAlone = false,
): Promise<readonly Missing[]> {
  const missing: Missing[] = []
  for (const item of stand.plan.items ?? []) {
    const all = await unreadLandings($, scope, stand, item, isOwnAlone)
    const first = all.find((one) => one.missing.isLetThrough !== true) ?? all[0]
    if (first !== undefined) missing.push(first.missing)
  }
  return missing
}

/**
 * A change of the coordinator's own has to have been read, each commit of it, by as many as its own files ask for, and by each
 * finder of what it closed, since its landing closes that before anybody has read it.
 */
async function missedOfOwn(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  item: PlannedItem,
  own: readonly Own[],
  isRepair: boolean,
): Promise<{ readonly gap: Gap; readonly by: string } | null> {
  const { workspace } = scope.place
  const spared = await ownUnread($, scope, stand)
  const commits = await newestFirst($, workspace, own.flatMap((one) => (isLastLanding(stand, one, [one.commit]) || spared.includes(one.commit) ? [] : [one.commit])))
  const [tip] = commits
  if (tip === undefined) return null
  const needs = await neededFor($, scope, stand, item, async () => ({
    paths: [...new Set(own.flatMap(({ paths }) => paths))],
    changedLines: (await Promise.all(commits.map((one) => countCommit($, workspace, one)))).reduce((sum, count) => sum + count, 0),
  }))
  const parts = partsAround(stand, item)
  const missed = async (gap: Gap, by: string) => ({ gap: await withSpan($, scope, stand, { gap, item, commit: by }), by })
  for (const commit of commits) {
    // Whoever read all of the session had what is mended since before them.
    if (commit !== tip && (await isReadInAll($, scope, stand, commit))) continue
    const trees = await readersOf($, scope, stand, item, commit, true)
    const gap = findGap({ item: item.id, parts, tips: [commit], trees, isRepair, ...needs }, stand)
    if (gap !== null) return missed(gap, commit)
  }
  if (needs.needed === 0) return null
  const ids = await unseenByFinder($, scope, stand, item, commits)
  return ids.length === 0 ? null : missed({ kind: 'changed', item: item.id, ids }, tip)
}

/** Whether a stage was read in pieces, and one of its own readers has not reported: what that one has nobody else read. */
function isPieceLeft({ ordered, orders, readings }: Stand, stage: SessionStage): boolean {
  if (!orders.some(({ name, text }) => stage.readers.includes(name) && isOfLarge(text))) return false
  const isOwn = ({ reader }: { readonly reader: string }): boolean => stage.further?.some(({ name }) => name === reader) !== true
  return ordered.some((one) => {
    const readers = one.readers.filter(isOwn)
    return one.stage === stage && !isReadBy(readers.length, { stage, readers }, readings)
  })
}

/**
 * Whether an accepted report on all of the session, or on a range of a review, takes in this commit, but for readings of which `isOf`
 * says no. Of a stage in pieces the first report says nothing of what the others have.
 */
async function isReadInAll(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  stand: Stand,
  commit: string,
  isOf: (one: Stand['readings'][number]) => boolean = () => true,
): Promise<boolean> {
  for (const one of stand.readings) {
    const { stage, isReread, commit: read } = one
    if (isReread || read === null || !['whole', 'final'].includes(stage.stage) || isPieceLeft(stand, stage) || !isOf(one)) continue
    if ((await isIn($, workspace, commit, read, 'no')) && (stage.base === null || !(await isIn($, workspace, commit, stage.base, 'no')))) return true
  }
  return false
}

/**
 * What these commits closed and whoever found it has not read yet, where that is a reader of this session. Whoever was asked
 * about it in that one's place, or read the item from the start since then, stands for that one. Each other finding was put to whoever read the commit that closed it,
 * by `review` with `fix`.
 */
async function unseenByFinder(
  $: EngineInterface,
  { place: { workspace } }: Scope,
  stand: Stand,
  { id }: PlannedItem,
  commits: readonly string[],
): Promise<readonly string[]> {
  const { ledger, helpers, orders, readings, session } = stand
  const landed = landedHere(stand).flatMap((one) => (one.item === id ? [one.commit] : []))
  const firstOf = (name: string): string => lineOf(orders, name).at(-1) ?? name
  const unseen: string[] = []
  const closed = commits.flatMap((by) => closedBy(ledger, [by]).map((entry) => ({ by, entry })))
  for (const { by, entry } of closed) {
    if (entry.kind !== 'finding' || isReadByNone(stand, entry) || !isOfReader(entry, helpers, session.name)) continue
    const [name = ''] = (entry.from ?? '').split(' ')
    const closedAt = Date.parse(ledger.findLast((line) => line.event === 'close' && line.id === entry.id)?.at ?? '')
    let isSeen = false
    for (const { isReread, reader, commit, stage, items, at, open, closed: called = [] } of readings) {
      if (commit === null) continue
      const isAnswered = [...open, ...called].includes(entry.id)
      const isHis = isReread && landed.includes(commit) && (isAnswered || firstOf(reader) === firstOf(name))
      const isAnew = !isReread && stage.stage === 'slice' && items.includes(id) && Date.parse(at) > closedAt
      isSeen ||= (isHis || isAnew) && (await isIn($, workspace, by, commit, 'no'))
    }
    if (!isSeen) unseen.push(entry.id)
  }
  return unseen
}

/** The commits a landing brought, that of the landing first, and the end of the agent's branch, `null` for a change of the coordinator's own. */
async function broughtWith($: EngineInterface, { place: { workspace } }: Scope, { commit, agent }: Landed): Promise<{ readonly commits: readonly string[]; readonly end: string | null }> {
  const end = agent === null ? null : await commitAt($, workspace, `${commit}^2`)
  const listed = end === null ? '' : await ask($, workspace, ['rev-list', `${commit}^1..${end}`], 'throws')
  return { commits: [commit, ...listed.split('\n').filter((id) => id !== '')], end }
}

/**
 * Whether what landed with these commits is a last repair and nothing else, so that no reading of it is asked for. What an
 * agent was asked for stands in its order.
 */
function isLastLanding(stand: Stand, { agent, item }: Own, commits: readonly string[]): boolean {
  if (!isLastRepair(stand, commits)) return false
  if (agent === null) return !isAskedSince(stand, stand.plan.items?.find(({ id }) => id === item)?.requirements ?? [])
  const order = stand.orders.find(({ name }) => name === agent)
  return isMendOnly(stand, agent, (order === undefined ? null : readFacts(order.text, agent))?.requirements ?? [])
}

/**
 * Whether what the coordinator repairs itself of what is small is read by nobody, as long as it stays short: at `simple`, in a
 * work of one part that is small itself. What mended a finding is none of the work's own change.
 */
export async function mayBeUnread($: EngineInterface, { place: { workspace } }: Scope, stand: Stand): Promise<boolean> {
  const { session, work, plan, ledger } = stand
  const isOnePart = partsOf(plan, work.kind).some((one) => isOneOfOnePart(plan, one, work.kind))
  if (session.way !== 'simple' || work.kind !== 'build' || session.branch === null || !isOnePart) return false
  const built = landedHere(stand).filter(({ commit }) => closedBy(ledger, [commit]).length === 0)
  const lines = await countAll($, workspace, built.map(({ commit }) => commit))
  return lines !== null && lines <= mostLinesUnread
}

/**
 * The repairs of the coordinator's own that nobody has to read though they are not the last: each closed what is small and
 * nothing else, and all of them together are short. Where git counts no lines of one, nobody can say that it is.
 */
async function ownUnread($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  if (!(await mayBeUnread($, scope, stand))) return []
  const isSmall = ({ commit, item, agent }: Own): boolean => {
    const closed = closedBy(stand.ledger, [commit])
    const isMend = agent === null && closed.length > 0 && closed.every((entry) => entry.class === 'minor' || entry.class === 'optional')
    return isMend && !isAskedSince(stand, stand.plan.items?.find(({ id }) => id === item)?.requirements ?? [])
  }
  const small = landedHere(stand).filter((one) => isSmall(one) && !isLastLanding(stand, one, [one.commit])).map(({ commit }) => commit)
  const lines = await countAll($, scope.place.workspace, small)
  return lines !== null && lines < linesToRead ? small : []
}

/** Whether each check of the project ran behind this landing and passed. The log names one that the person has not allowed. */
function isTested({ log }: Stand, { commit }: Landed): boolean {
  const at = log.findIndex((line) => isOfKind(line, 'landed') && line.commit === commit)
  return log.slice(at + 1).some((line) => isOfKind(line, 'gateRan') && (line.notRun ?? []).length === 0 && line.commands.every(({ exitCode }) => exitCode === 0))
}

/** The files that the order of whoever read the whole gives them beside the items. */
function givenBeside({ orders }: Stand, reader: string): readonly string[] {
  const [opening = ''] = readerTexts.files(['\0']).split('`')
  const line = orders.find(({ name }) => name === reader)?.text.split('\n').find((one) => one.includes(opening))
  return [...(line?.matchAll(/`([^`]*)`/g) ?? [])].map(([, path = '']) => path)
}

/** The files that the readers of the pieces of a stage went through line by line, taken together. */
const givenInPieces = ({ orders }: Stand, { readers }: SessionStage): readonly string[] =>
  orders.flatMap(({ name, text }) => (readers.includes(name) && isOfPiece(text) ? (readFacts(text, name)?.reads ?? []) : []))

/**
 * Whether a repair landed in this session that nobody had to read and nobody has read since either, by itself or with all of the work, and
 * whether the project's checks have run on each. Whoever reads the whole passes over each part that was read by itself, as the
 * order says, but for the files that it gives them because a commit outside every item changed those too, and for those of a piece.
 */
export async function lastUnread($: EngineInterface, scope: Scope, stand: Stand): Promise<'tested' | 'untested' | null> {
  let found: 'tested' | null = null
  const spared = await ownUnread($, scope, stand)
  for (const one of landedHere(stand)) {
    const { commits } = await broughtWith($, scope, one)
    if (!isLastLanding(stand, one, commits) && !spared.includes(one.commit)) continue
    const { landCommits = [] } = stand.helpers.find(({ name }) => name === one.agent) ?? {}
    const ends = tipsOf(commits.slice(1), landCommits)
    const item = stand.plan.items?.find(({ id }) => id === one.item)
    const isReadAlone = stand.readings.some(({ stage, isReread }) => !isReread && stage.stage === 'slice' && stage.item === one.item)
    const isRead =
      stand.readings.some(({ commit }) => commit !== null && ends.includes(commit)) ||
      (item !== undefined && (await readersOf($, scope, stand, item, one.commit, one.agent === null)).size > 0) ||
      (await isReadInAll($, scope, stand, one.commit, ({ stage, reader }) => stage.stage === 'final' || !isReadAlone || one.paths.every((path) => [...givenBeside(stand, reader), ...givenInPieces(stand, stage)].includes(path))))
    if (!isRead && !isTested(stand, one)) return 'untested'
    if (!isRead) found = 'tested'
  }
  return found
}

/**
 * What an agent wrote was asked for before it landed, so a reading of it as it was then counts, and one of the session's
 * branch since. It has none where it landed at `quick` or was let through. One reader is enough, and whoever uses all of the
 * session uses it too.
 */
async function missedOfWritten(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  item: PlannedItem,
  landing: Own,
): Promise<{ readonly gap: Gap; readonly by: string; readonly isLetThrough: boolean } | null> {
  const { commit, agent } = landing
  const { commits, end } = await broughtWith($, scope, landing)
  if (isLastLanding(stand, landing, commits)) return null
  const { landCommits = [] } = stand.helpers.find(({ name }) => name === agent) ?? {}
  const ends = tipsOf(commits.slice(1), landCommits)
  const tips = end === null ? null : await Promise.all((ends.length === 0 ? [end] : ends).map((id) => treeOf($, scope, id)))
  const trees = new Map(await treesOf($, scope, readingsOn(stand, item)))
  // Read on the session's branch, where it stands among all else.
  for (const reader of (await readersOf($, scope, stand, item, commit)).keys()) trees.set(reader, tips?.[0] ?? '')
  const before = landingsIn(stand.log)
  const isLater = before.findIndex((one) => one.item === item.id) < before.findIndex((one) => one.commit === commit)
  const { needed } = await neededFor($, scope, stand, item, () => Promise.resolve({ paths: [], changedLines: 0 }))
  const asked = { item: item.id, parts: partsAround(stand, item), tips, trees, isRepair: isLater || isRepair({ id: item.id }, stand), needed: Math.min(needed, 1), isUsed: false }
  const gap = findGap(asked, stand)
  if (gap === null) return null
  return { gap: await withSpan($, scope, stand, { gap, item, commit }), by: commit, isLetThrough: isLetThrough(stand, item, commit) }
}

/**
 * The commits read at which this one was read too: any that holds it behind the one where its reading begins, and for a fix
 * that very one. Each stands for it. Of the coordinator's own, `isOwn`, whoever reads a later fix is given each commit before
 * it too that was not on the branch yet when the reader first read there.
 */
async function readersOf(
  $: EngineInterface,
  { place }: Scope,
  stand: Stand,
  item: PlannedItem,
  commit: string,
  isOwn = false,
): Promise<ReadonlyMap<string, string>> {
  const { workspace } = place
  const found = new Map<string, string>()
  const landed = isOwn ? landedHere(stand).flatMap((one) => (one.item === item.id ? [one.commit] : [])) : []
  for (const { commit: read, isReread, stage } of readingsOn(stand, item)) {
    if (read === null) continue
    const isHeld = async (): Promise<boolean> =>
      (await isIn($, workspace, commit, read, 'no')) && (stage.base === null || !(await isIn($, workspace, commit, stage.base, 'no')))
    const isGiven = async (): Promise<boolean> =>
      landed.includes(read) && (await isIn($, workspace, commit, read, 'no')) && (stage.commit === null || !(await isIn($, workspace, commit, stage.commit, 'no')))
    if (isReread ? read === commit || (await isGiven()) : await isHeld()) found.set(read, commit)
  }
  return found
}

/** Whether the person passed the refusal to land it unread: its line stands between this landing and the one before. */
const isLetThrough = ({ log }: Stand, { id }: PlannedItem, commit: string): boolean => isPassed(log, commit, texts.of(id))

/** The same by how the sentence of the refusal begins. */
export function isPassed(log: readonly LogLine[], commit: string, opening: string): boolean {
  const at = log.findIndex((line) => isOfKind(line, 'landed') && line.commit === commit)
  const since = log.slice(0, at)
  return since
    .slice(since.findLastIndex((line) => line.kind === 'landed') + 1)
    .some(
      ({ kind, refusal }: LogLine & { readonly refusal?: unknown }) =>
        (kind === 'overridden' || kind === 'unchecked') && typeof refusal === 'string' && refusal.startsWith(opening),
    )
}

/** Whether only repairs were ever ordered on the item, or all it is to meet comes from findings. */
function isMadeForRepair({ helpers, plan }: Pick<Stand, 'helpers' | 'plan'>, item: PlannedItem): boolean {
  const writers = helpers.filter((one) => one.item === item.id && one.type === 'orchestra:writer')
  return (writers.length > 0 && writers.every(({ job }) => job === 'fix')) || isForFinding(item, plan)
}

/**
 * The landing by which an item came into this session, which whoever reads the whole has to have before them, or `null`
 * where nothing but repairs came to it here: whoever found the fault reads those.
 */
export function broughtBy(stand: Pick<Stand, 'log' | 'session' | 'helpers' | 'plan'>, item: PlannedItem): Landed | null {
  if (isMadeForRepair(stand, item)) return null
  const undos = undosIn(stand.log)
  const first = landingsIn(stand.log).find((one) => one.item === item.id && isStanding(undos, one.commit))
  const isBuilt = ({ agent }: Landed): boolean => agent !== null && stand.helpers.find(({ name }) => name === agent)?.job !== 'fix'
  return landedHere(stand).find((one) => one.item === item.id && (one.commit === first?.commit || isBuilt(one))) ?? null
}
