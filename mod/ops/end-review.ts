// What has to be read before a session ends, and what nobody read.
import type { EngineInterface } from 'claude-code'
import { findGap, findStage, type Gap, isLetStand, type Ordered, tipsOf } from '../core/covered.ts'
import { asOneLine } from '../core/order.ts'
import { comesFromLedger, isOneOfOnePart, isStage, partsOf, planReaders, type ReadersAsked } from '../core/readers.ts'
import { isOfKind, type LogLine, type PlannedItem, type SessionStage, type Stage } from '../core/records.ts'
import type { EndFacts, EndPart, Scope } from '../core/types.ts'
import { changedPaths, countCommit, treeAt } from '../io/changed-count.ts'
import { settingsPath } from '../io/config.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { ask, commitAt, isIn } from '../io/git.ts'
import { FileShut, isRepair as mends, neededFor, partsAround, readingsOn, readStand, type Stand, treesOf } from '../io/readings.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { nameFile } from '../io/work.ts'
import { askAboutReading, coveredTexts as texts } from '../text/covered.ts'
import { letStand } from './fix-rounds.ts'
import { gateStand } from './gate-stand.ts'
import { readMade } from './land-direct.ts'
import { isStanding, type Landed, landingsIn, newestFirst, undosIn } from './undo-parts.ts'

export function reviewParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutReading, ask: (facts) => askReview($, facts) }]
}

/** Behind a recorded end nobody can read or mend any more, so then it keeps nothing open. */
async function askReview($: EngineInterface, { call, folder, session }: EndFacts): Promise<string | null> {
  if (session.end !== null) return null
  try {
    const stand = await letStand($, call, await readStand($, folder))
    const whys = [...(await whysOfReading($, call, stand)), ...(await whysOfFindings($, call, stand))]
    // A repair makes a commit of its own, so the project's check is asked for once all else is done.
    if (whys.length === 0) whys.push(...(await whysOfGate($, call, stand)))
    return whys.length === 0 ? null : texts.stays(session.name, whys)
  } catch (error) {
    if (error instanceof FileShut) return texts.stays(session.name, [nameFile(error.file)])
    throw error
  }
}

async function whysOfReading($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  const isReview = stand.work.kind === 'review'
  const { gaps, outside } = await findUnread($, scope, stand)
  return [
    ...gaps.filter(({ isLetThrough }) => isLetThrough !== true).map(({ gap, by }) => (gap === null ? texts.noPart : texts.gap(gap, { by, isReview }))),
    ...(outside.length === 0 ? [] : [texts.outside(outside)]),
  ]
}

/** In a review the findings are the result. */
async function whysOfFindings($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  if (stand.work.kind === 'review') return []
  const open = stand.entries.filter((entry) => entry.class === 'important' && !isLetStand(entry)).map(({ id }) => id)
  const fixers = stand.helpers.filter(({ job }) => job === 'fix').map(({ name }) => name)
  const unlanded = fixers.length === 0 ? [] : await unlandedWork($, scope, stand.work.name)
  const left = unlanded.filter(({ agent, commit }) => commit !== null && fixers.includes(agent)).map(({ agent }) => agent)
  return [
    ...(open.length === 0 ? [] : [texts.openAtEnd(open)]),
    ...(left.length === 0 ? [] : [texts.notLanded(left)]),
  ]
}

async function whysOfGate($: EngineInterface, scope: Scope, { folder, work, session }: Stand): Promise<readonly string[]> {
  if (work.kind !== 'build' || session.branch === null) return []
  const commit = await commitAt($, scope.place.workspace, `refs/heads/${session.branch}`)
  const stand = commit === null ? null : await gateStand($, scope, { folder, kind: work.kind, commit })
  switch (stand?.kind) {
    case 'failed':
      return [texts.gateFailed(stand.command, stand.exitCode)]
    case 'due':
      return [texts.gateDue(stand.commands)]
    case 'unsure':
      return [texts.gateUnsure(stand.told)]
    default:
      return []
  }
}

/** What is missing, with who made the last change of it. `gap` is `null` where no part of a review was read. */
interface Missing {
  readonly gap: Gap | null
  readonly by: string
  /** Whether the person let it land unread, so that the handback alone names it. */
  readonly isLetThrough?: boolean
}

/** What of the session its level asks to be read and nobody read, and the files that belong to no item. */
async function findUnread(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
): Promise<{ readonly gaps: readonly Missing[]; readonly outside: readonly string[] }> {
  const { work, session } = stand
  if (session.way === 'quick' || work.kind === 'plan') return { gaps: [], outside: [] }
  const parts = work.kind === 'review' ? await findUnreadParts($, scope, stand) : []
  const items = await findUnreadItems($, scope, stand)
  const stages = await findUnreadStages($, scope, stand)
  return { gaps: [...parts, ...items, ...stages.gaps], outside: stages.outside }
}

/** The landings of this session that stand, each of an item. */
const landedHere = ({ log, session }: Stand) => {
  const undos = undosIn(log)
  return landingsIn(log).filter((one) => one.item !== null && one.session === session.name && isStanding(undos, one.commit))
}

/** The items of the session that landed and lack a reading: of the coordinator's own change, or of what an agent wrote. */
export async function findUnreadItems(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  isOwnAlone = false,
): Promise<readonly Missing[]> {
  const landings = landedHere(stand)
  const missing: Missing[] = []
  for (const item of stand.plan.items ?? []) {
    const own = landings.filter((one) => one.item === item.id && one.agent === null)
    const written = landings.filter((one) => one.item === item.id && one.agent !== null)
    if (own.length + (isOwnAlone ? 0 : written.length) === 0) continue
    const missed =
      (await missedOfOwn($, scope, stand, item, own, written.length > 0 || stand.work.kind === 'review')) ??
      (isOwnAlone ? null : await missedOfWritten($, scope, stand, item, written))
    if (missed !== null) missing.push(missed)
  }
  return missing
}

/** A change of the coordinator's own has to have been read up to its last commit, by as many as its own files ask for. */
async function missedOfOwn(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  item: PlannedItem,
  own: readonly Landed[],
  isRepair: boolean,
): Promise<Missing | null> {
  const { workspace } = scope.place
  const commits = await newestFirst($, workspace, own.map(({ commit }) => commit))
  const [tip] = commits
  if (tip === undefined) return null
  const needs = await neededFor($, scope, stand, item, async () => ({
    paths: [...new Set(own.flatMap(({ paths }) => paths))],
    changedLines: (await Promise.all(commits.map((one) => countCommit($, workspace, one)))).reduce((sum, count) => sum + count, 0),
  }))
  const parts = partsAround(stand, item)
  const gap = findGap({ item: item.id, parts, tips: [tip], trees: await readersOf($, scope, stand, item, tip), isRepair, ...needs }, stand)
  return gap === null ? null : { gap, by: tip }
}

/**
 * What an agent wrote was asked for before it landed, so a reading of it as it was then counts, and one of the session's
 * branch since. It has none where it landed at `quick` or was let through. One reader is enough, and whoever uses all of the
 * session uses it too, but in a work of one part.
 */
async function missedOfWritten(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  item: PlannedItem,
  written: readonly Landed[],
): Promise<Missing | null> {
  const { workspace } = scope.place
  const [commit] = await newestFirst($, workspace, written.map((one) => one.commit))
  const landed = written.find((one) => one.commit === commit)
  if (commit === undefined || landed === undefined) return null
  const end = await commitAt($, workspace, `${commit}^2`)
  const { landCommits = [] } = stand.helpers.find(({ name }) => name === landed.agent) ?? {}
  const listed = end === null ? '' : await ask($, workspace, ['rev-list', `${commit}^1..${end}`], 'throws')
  const ends = tipsOf(listed.split('\n').filter((id) => id !== ''), landCommits)
  const tips = end === null ? null : await Promise.all((ends.length === 0 ? [end] : ends).map((id) => treeAt($, workspace, id)))
  const trees = new Map(await treesOf($, scope, readingsOn(stand, item)))
  // Read on the session's branch, where it stands among all else.
  for (const reader of (await readersOf($, scope, stand, item, commit)).keys()) trees.set(reader, tips?.[0] ?? '')
  const before = landingsIn(stand.log)
  const isLater = before.findIndex((one) => one.item === item.id) < before.findIndex((one) => one.commit === commit)
  const { needed, isUsed } = await neededFor($, scope, stand, item, () => Promise.resolve({ paths: [], changedLines: 0 }))
  const isOnePart = isOneOfOnePart(stand.plan, item, stand.work.kind)
  const asked = { item: item.id, parts: partsAround(stand, item), tips, trees, isRepair: isLater || mends({ id: item.id }, stand), needed: Math.min(needed, 1), isUsed: isUsed && isOnePart }
  const gap = findGap(asked, stand)
  return gap === null ? null : { gap, by: commit, isLetThrough: isLetThrough(stand, item, commit) }
}

/** The commits read at which this one was read too: any that holds it, and for a fix that very one. Each stands for it. */
async function readersOf(
  $: EngineInterface,
  { place }: Scope,
  stand: Stand,
  item: PlannedItem,
  commit: string,
): Promise<ReadonlyMap<string, string>> {
  const found = new Map<string, string>()
  for (const one of readingsOn(stand, item)) {
    if (one.commit === null) continue
    if (one.isReread ? one.commit === commit : await isIn($, place.workspace, commit, one.commit, 'no')) found.set(one.commit, commit)
  }
  return found
}

/** Whether the person passed the refusal to land it unread: its line stands between this landing and the one before. */
function isLetThrough({ log }: Stand, { id }: PlannedItem, commit: string): boolean {
  const at = log.findIndex((line) => isOfKind(line, 'landed') && line.commit === commit)
  const since = log.slice(0, at)
  return since
    .slice(since.findLastIndex((line) => line.kind === 'landed') + 1)
    .some(
      ({ kind, refusal }: LogLine & { readonly refusal?: unknown }) =>
        (kind === 'overridden' || kind === 'unchecked') && typeof refusal === 'string' && refusal.startsWith(texts.of(id)),
    )
}

/** The parts of a review nobody read. */
async function findUnreadParts($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly Missing[]> {
  const parts = partsOf(stand.plan, 'review')
  if (parts.length === 0) return [{ gap: null, by: '' }]
  const missing: Missing[] = []
  const landed = landedHere(stand).map(({ item }) => item)
  // What repairs the reviewed change is no part of it, and is asked about by what landed.
  for (const item of parts.filter((one) => isStage(one) || !landed.includes(one.id))) {
    const span = lastStage(stand, item)
    const needs = await neededFor($, scope, stand, item, () =>
      span === null
        ? Promise.resolve({ paths: item.paths, changedLines: 0 })
        : spanOf($, scope.place.workspace, { ...span, paths: item.paths }),
    )
    // Whether one tried it out is asked over all of it.
    const gap = findGap({ item: item.id, tips: null, trees: new Map(), isRepair: false, ...needs, isUsed: false }, stand)
    if (gap !== null) missing.push({ gap, by: '' })
  }
  return missing
}

/** The span that the newest reading of a part of a review was ordered for. */
function lastStage({ session }: Stand, { id }: PlannedItem): { readonly base: string; readonly commit: string } | null {
  const stage = session.stages?.findLast((one) => one.stage === 'slice' && one.item === id)
  return typeof stage?.base === 'string' && stage.commit !== null ? { base: stage.base, commit: stage.commit } : null
}

/** The readings over the whole session that are missing, and what changed outside every item since the last of them. */
async function findUnreadStages(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
): Promise<{ readonly gaps: readonly Missing[]; readonly outside: readonly string[] }> {
  const { work, session, plan, ordered, readings } = stand
  const parts = partsOf(plan, work.kind)
  const isInCommit =
    work.kind === 'review' || (work.kind === 'build' && session.branch !== null && parts.some(({ paths }) => paths.length > 0))
  const landed = landedHere(stand).map(({ item }) => item)
  // A part of a review is there once it was cut, and what is in no commit once a report on it was accepted.
  const isDone = (item: PlannedItem): boolean => {
    if (work.kind === 'review') return isStage(item)
    return isInCommit ? landed.includes(item.id) : firstResult(stand, item) !== null
  }
  const asked: ReadersAsked = {
    ...{ stage: 'whole', way: session.way, kind: work.kind, items: parts.filter(isDone), item: null, changed: [], outside: [] },
    ...{ changedLines: 0, isHighByPath: false, isInCommit, hasRemote: work.remote !== null, left: [] },
    isOnePart: parts.some((one) => isOneOfOnePart(plan, one, work.kind)),
  }
  // One that is about a single item of the plan is no reading of the session.
  const isOverAll = ({ stage }: Ordered): boolean =>
    session.stages?.includes(stage) === true && !plan.items?.some((one) => one.id === stage.item && !isStage(one))
  const overAll: Ordered[] = []
  for (const one of ordered) {
    if (isOverAll(one) && (await holdsAll($, scope, stand, { stage: one.stage, items: asked.items, isInCommit }))) overAll.push(one)
  }
  const at = (kind: Stage) => ({ readings, ordered: overAll.filter((one) => one.stage.stage === kind) })

  const gaps: Gap[] = []
  const whole = findStage('whole', planReaders(asked).map(({ job }) => job), at('whole'))
  const read = 'read' in whole ? whole.read : null
  const isWholeDue = planReaders(asked).length > 0 && 'gap' in whole
  // Whoever reads the whole reads these files too.
  const outside = isInCommit && !isWholeDue ? await findOutside($, scope, stand, read) : []
  if ('gap' in whole && (isWholeDue || (work.kind === 'review' && outside.length > 0))) gaps.push(whole.gap)

  // The one part of a review is tried out over all of it, since it never lands.
  const [first] = parts
  const item = work.kind === 'review' && asked.isOnePart ? (first ?? null) : null
  const users = planReaders({ ...asked, stage: 'exercise', item })
  const used = users.length === 0 ? null : findStage('exercise', [], at('exercise'))
  if (used !== null && 'gap' in used) gaps.push(used.gap)
  return { gaps: gaps.map((gap) => ({ gap, by: '' })), outside: work.kind === 'review' ? [] : outside }
}

/**
 * Whether each of these items was there when the stage was ordered: its first landing, its cut or its first result. What
 * came to an item later is a repair, as an item made for one is, and whoever found the fault reads that.
 */
async function holdsAll(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  { stage, items, isInCommit }: { readonly stage: SessionStage; readonly items: readonly PlannedItem[]; readonly isInCommit: boolean },
): Promise<boolean> {
  const { work, session, helpers } = stand
  const built = items.filter((item) => !isMadeForRepair(stand, item))
  if (work.kind === 'review') {
    const { stages = [] } = session
    return built.every(({ id }) => stages.findIndex((one) => one.stage === 'slice' && one.item === id) < stages.indexOf(stage))
  }
  if (!isInCommit) {
    const sent = helpers.filter(({ name }) => stage.readers.includes(name)).map(({ dispatchedAt = '' }) => Date.parse(dispatchedAt))
    return built.every((item) => Date.parse(firstResult(stand, item) ?? '') <= Math.min(...sent))
  }
  for (const { id } of built) {
    const first = landedHere(stand).find(({ item }) => item === id)
    const isHeld = first === undefined || (stage.commit !== null && (await isIn($, scope.place.workspace, first.commit, stage.commit, 'no')))
    if (!isHeld) return false
  }
  return true
}

/** Whether only repairs were ever ordered on the item, or all it is to meet comes from findings. */
function isMadeForRepair({ helpers, plan }: Stand, { id, requirements }: PlannedItem): boolean {
  const writers = helpers.filter(({ item, type }) => item === id && type === 'orchestra:writer')
  const known = new Map((plan.requirements ?? []).map((one) => [one.id, one]))
  return (
    (writers.length > 0 && writers.every(({ job }) => job === 'fix')) ||
    (requirements.length > 0 && requirements.every((one) => comesFromLedger(known.get(one))))
  )
}

/** When a report on the item by an agent of the session was accepted first, `null` where none stands accepted. */
function firstResult({ helpers, session, log }: Stand, { id }: PlannedItem): string | null {
  const names = helpers.filter((one) => one.item === id && one.session === session.name).map(({ name }) => name)
  const judged = log.filter((line) => isOfKind(line, 'judged')).filter(({ agent }) => names.includes(agent))
  const isStanding = names.some((name) => judged.findLast(({ agent }) => agent === name)?.verdict === 'accepted')
  return isStanding ? (judged.find(({ verdict }) => verdict === 'accepted')?.at ?? null) : null
}

/**
 * The files that no item's landing changed and nobody read, as those of a commit nobody recorded: since the last reading of
 * the whole, or since the session began. In a review they are those of its range that no part holds.
 */
async function findOutside(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
  whole: SessionStage | null,
): Promise<readonly string[]> {
  const { workspace } = scope.place
  const { work, session, plan, log } = stand
  if (work.kind === 'review') {
    const parts = partsOf(plan, 'review')
    const span = parts.map((one) => lastStage(stand, one)).findLast((one) => one !== null) ?? null
    if (span === null || whole !== null) return []
    const changed = await changedPaths($, workspace, span.base, span.commit)
    return changed.filter((path) => !parts.some(({ paths }) => paths.includes(path)))
  }
  const { branch, beganAt } = session
  const since = whole?.commit ?? beganAt
  const tip = branch === null ? null : await commitAt($, workspace, `refs/heads/${branch}`)
  // Once the branch was merged and went nobody can be sent to read there.
  if (branch === null || tip === null || since === undefined) return []
  const landings = landingsIn(log)
  const held = landings.filter(({ item }) => item !== null).flatMap(({ paths }) => paths)
  const undos = undosIn(log)
  const { unrecorded } = await readMade($, scope, { beganAt: since, branch, landings, undos })
  // A merge made by hand, which no landing's check ever saw, is among the commits nobody recorded too.
  const listed = await ask($, workspace, ['log', '-z', '--first-parent', '--merges', '--format=%H', `${since}..${tip}`], 'throws')
  const named = [...landings.map(({ commit }) => commit), ...undos.map(({ revert }) => revert)]
  const merges = listed.split('\0').filter((id) => id !== '' && !named.includes(id))
  const byHand = [...unrecorded.map(({ id }) => id), ...merges]
  const strays = (await Promise.all(byHand.map((id) => changedPaths($, workspace, `${id}^`, id)))).flat()
  // The program itself writes the project's settings, on the person's word.
  const settings = settingsPath(scope, 'project').slice(workspace.length + 1)
  const changed = await changedPaths($, workspace, since, tip)
  return changed.filter((path) => path !== settings && (strays.includes(path) || !held.includes(path)))
}

/** The part of the handback on what nobody read, or `null` where all was. */
export async function describeUnread($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const lines = await linesOf($, facts).catch((error: unknown) => {
    if (error instanceof FileShut) return [nameFile(error.file)]
    throw error
  })
  return lines.length === 0 ? null : [`## ${texts.heading}`, '', ...lines.map((line) => `- ${asOneLine(line)}`)].join('\n')
}

async function linesOf($: EngineInterface, { call, folder, plan }: EndFacts): Promise<readonly string[]> {
  const stand = await readStand($, folder)
  const { gaps, outside } = await findUnread($, call, stand)
  return [
    ...gaps.map(({ gap }) => sayGap(gap, plan?.items ?? [])),
    ...(outside.length === 0 ? [] : [texts.outsideNotRead(outside)]),
    // A reader names an item it left by its id.
    ...stand.left.map(({ what, left }) => texts.notToItsEnd(plan?.items?.find(({ id }) => id === what)?.title ?? what, left)),
  ]
}

function sayGap(gap: Gap | null, items: readonly PlannedItem[]): string {
  if (gap === null) return texts.wholeNotRead
  const isUse = gap.kind !== 'changed' && gap.stage === 'exercise'
  if (gap.item === null) return isUse ? texts.wholeNotTried : texts.wholeNotRead
  const title = items.find(({ id }) => id === gap.item)?.title ?? gap.item
  if (gap.kind === 'changed') return texts.notReadLast(title)
  return isUse ? texts.notTried(title) : texts.notRead(title)
}
