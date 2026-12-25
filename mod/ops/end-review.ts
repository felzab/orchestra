// What has to be read before a session ends, and what nobody read.
import type { EngineInterface } from 'claude-code'
import { findGap, findStage, type Gap, type Group, groupFindings, isLetStand, isReadBy, type Ordered, type Reading } from '../core/covered.ts'
import { isDeclared } from '../core/declared.ts'
import { asOneLine } from '../core/order.ts'
import { briefFile } from '../core/paths.ts'
import { isAskedPoint } from '../core/plan-reading.ts'
import { isOneOfOnePart, isStage, partsOf, planReaders, type ReadersAsked } from '../core/readers.ts'
import { hasNothingLeft, isOfSession } from '../core/ready.ts'
import type { Helper, LedgerEntry, PlannedItem, SessionStage, Stage } from '../core/records.ts'
import { isSavingsProposal } from '../core/savings.ts'
import type { EndFacts, EndPart, Scope } from '../core/types.ts'
import { changedPaths } from '../io/changed-count.ts'
import { settingsPath } from '../io/config.ts'
import { spanOf } from '../io/frozen-copy.ts'
import { ask, commitAt, isIn } from '../io/git.ts'
import {
  FileShut,
  findRanges,
  findResults,
  isOfRange,
  neededFor,
  partsAround,
  rangeOf,
  readRange,
  readsOf,
  readStand,
  type Stand,
} from '../io/readings.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { nameFile } from '../io/work.ts'
import { askAboutReading, coveredTexts as texts } from '../text/covered.ts'
import { sortEntries } from './end-waiting.ts'
import { letStand, placeOf } from './fix-rounds.ts'
import { gateStand } from './gate-stand.ts'
import { readMade } from './land-direct.ts'
import { broughtBy, findUnreadItems, isPassed, landedHere, type Missing, movedSince } from './landing-reading.ts'
import { landingsIn, undosIn } from './undo-parts.ts'

export function reviewParts($: EngineInterface): readonly EndPart[] {
  return [{ kind: 'bar', name: askAboutReading, ask: (facts) => askReview($, facts) }]
}

/** Behind a recorded end nobody can read or mend any more, so then it keeps nothing open. */
async function askReview($: EngineInterface, { call, folder, session }: EndFacts): Promise<string | null> {
  if (session.end !== null) return null
  try {
    const stand = await letStand($, call, await readStand($, folder))
    const whys = [...(await whysOfReading($, call, stand)), ...(await whysOfFindings($, call, stand))]
    // What is small waits until nothing of weight is left to be read or mended, so that one repair takes in all of it.
    if (whys.length === 0) whys.push(...(await whysOfSmall($, stand)))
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
  const asked = gaps.filter(({ isLetThrough }) => isLetThrough !== true)
  // The whole of a range is read once its last part was, and a part that is read anew can end the range at another commit.
  const parts = isReview ? asked.filter(({ gap }) => gap !== null && gap.item !== null) : []
  return [
    ...(parts.length > 0 ? parts : asked).map(({ gap, by }) => (gap === null ? texts.noPart : texts.gap(gap, { by, isReview }))),
    ...(outside.length === 0 ? [] : [texts.outside(outside)]),
  ]
}

async function whysOfFindings($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly string[]> {
  // In a review the findings are the result, and all that is written repairs one of them.
  const isReview = stand.work.kind === 'review'
  // One of the requirements that the person was asked about is no fault of anything built, and nobody can mend it.
  const isOpen = (entry: LedgerEntry): boolean => entry.class === 'important' && !isLetStand(entry) && !isAskedPoint(entry)
  const open = isReview ? [] : stand.entries.filter(isOpen).map(({ id }) => id)
  const isFixer = ({ job, type }: Helper): boolean => job === 'fix' || (isReview && type === 'orchestra:writer')
  const fixers = stand.helpers.filter(isFixer).map(({ name }) => name)
  const unlanded = fixers.length === 0 ? [] : await unlandedWork($, scope, stand.work.name)
  const left = unlanded.filter(({ agent, commit }) => commit !== null && fixers.includes(agent)).map(({ agent }) => agent)
  return [
    ...(open.length === 0 ? [] : [texts.openAtEnd(open)]),
    ...(left.length === 0 ? [] : [texts.notLanded(left)]),
  ]
}

/**
 * The findings of agents that are small, open and to be mended or decided on before the end. A proposal to save is over with
 * its plan. What the coordinator opened itself for later work, as a lesson, and a fault of orchestra's own are meant to
 * outlive this one.
 */
const smallOf = ({ work, entries }: Stand): readonly LedgerEntry[] =>
  work.kind === 'review'
    ? []
    : sortEntries(entries)
        .waiting.filter((entry) => entry.kind === 'finding' && entry.class !== 'important' && !isSavingsProposal(entry))
        .filter(({ from, item }) => from !== undefined || item !== undefined)

async function groupsOf($: EngineInterface, stand: Stand): Promise<readonly Group[]> {
  const placed = await Promise.all(smallOf(stand).map(async (entry) => ({ entry, path: await placeOf($, stand.folder, entry) })))
  return groupFindings(placed, stand.plan)
}

async function whysOfSmall($: EngineInterface, stand: Stand): Promise<readonly string[]> {
  const groups = await groupsOf($, stand)
  return groups.length === 0 ? [] : [texts.together(groups, stand.session.way !== 'quick')]
}

/**
 * What is left to be mended together, once every part of the session has landed and all of it was read, for the line at a
 * turn's end. None behind a file that cannot be read, which `status` names.
 */
export async function findTogether($: EngineInterface, scope: Scope, folder: string): Promise<readonly Group[]> {
  try {
    const stand = await letStand($, scope, await readStand($, folder))
    const { work, plan, session } = stand
    const isLeft = (one: PlannedItem): boolean =>
      one.landed === undefined && one.paths.length > 0 && isOfSession(plan, one, session.name) && !hasNothingLeft(one, plan, [session.name])
    if (work.kind !== 'build' || session.branch === null || partsOf(plan, work.kind).some(isLeft) || smallOf(stand).length === 0) return []
    const whys = [...(await whysOfReading($, scope, stand)), ...(await whysOfFindings($, scope, stand))]
    return whys.length > 0 ? [] : await groupsOf($, stand)
  } catch (error) {
    if (error instanceof FileShut) return []
    throw error
  }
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

/** What nobody read. `outside` are the files that belong to no item, and `passed` those the person let through. */
interface Unread {
  readonly gaps: readonly Missing[]
  readonly outside: readonly string[]
  readonly passed: readonly string[]
}

/** What of the session its level asks to be read and nobody read. */
async function findUnread($: EngineInterface, scope: Scope, stand: Stand): Promise<Unread> {
  const { work, session, plan } = stand
  if (session.way === 'quick' || work.kind === 'plan') return { gaps: [], outside: [], passed: [] }
  if (work.kind === 'review') {
    const parts = await findUnreadParts($, scope, stand)
    return { gaps: [...parts.missing, ...(await findUnreadItems($, scope, stand)), ...parts.stages], outside: [], passed: [] }
  }
  const parts = partsOf(plan, work.kind)
  // A part of a review that went on to repairs is none of the work, and a repair can stand on it all the same.
  const hasFiles = plan.items?.some(({ dropped, paths }) => dropped === undefined && paths.length > 0) === true
  if (work.kind !== 'build' || session.branch === null || !hasFiles) {
    return { gaps: await findUnreadResults($, scope, stand), outside: [], passed: [] }
  }

  const items = await findUnreadItems($, scope, stand)
  const landed = landedHere(stand).map(({ item }) => item)
  const own = parts.filter(({ id }) => landed.includes(id))
  const { missing, read } = await findUnreadStages(stand, {
    ...{ items: own, outside: [], changed: [], isInCommit: true, item: null },
    isOnePart: parts.some((one) => isOneOfOnePart(plan, one, work.kind)),
    isHeld: async (stage) => {
      for (const item of own) if (!(await isHeldBy($, scope, stand, item, stage.commit))) return false
      return true
    },
  })
  const { beganAt } = session
  // A review that went on to repairs was read as a whole before the session began its branch.
  const isBefore = read !== null && read.commit !== null && beganAt !== undefined && !(await isIn($, scope.place.workspace, beganAt, read.commit, 'no'))
  const since = isBefore ? beganAt : (read?.commit ?? beganAt)
  const tip = await commitAt($, scope.place.workspace, `refs/heads/${session.branch}`)
  // Once the branch was merged and went nobody can be sent to read there. Whoever reads the whole reads these files too.
  const isAsked = since !== undefined && tip !== null && !missing.some(({ gap }) => gap?.kind !== 'changed' && gap?.stage === 'whole')
  const { outside, passed } = isAsked ? await findOutside($, scope, stand, since, tip) : { outside: [], passed: [] }
  return { gaps: [...items, ...missing], outside, passed }
}

/** Whether whoever read this commit had before them what brought the item into the session. */
export async function isHeldBy(
  $: EngineInterface,
  { place }: Scope,
  stand: Parameters<typeof broughtBy>[0],
  item: PlannedItem,
  commit: string | null,
): Promise<boolean> {
  const first = broughtBy(stand, item)
  return first === null || (commit !== null && (await isIn($, place.workspace, first.commit, commit, 'no')))
}

/** What is read and used together: all that a session built, a range of a review, or a result in no commit. */
interface Together extends Pick<ReadersAsked, 'items' | 'item' | 'changed' | 'outside' | 'isInCommit' | 'isOnePart'> {
  /** Whether a stage over the session had all of it before it. */
  readonly isHeld: (stage: SessionStage) => Promise<boolean>
}

/** The readings of all this together that are missing, and the newest one of the whole. */
async function findUnreadStages(
  { work, session, plan, ordered, readings }: Stand,
  { isHeld, ...together }: Together,
): Promise<{ readonly missing: readonly Missing[]; readonly read: SessionStage | null }> {
  // One that is about a single item of the plan is no reading of the session.
  const isOverAll = ({ stage }: Ordered): boolean =>
    session.stages?.includes(stage) === true && !plan.items?.some((one) => one.id === stage.item && !isStage(one))
  const overAll: Ordered[] = []
  for (const one of ordered) if (isOverAll(one) && (await isHeld(one.stage))) overAll.push(one)
  const at = (kind: Stage) => ({ readings, ordered: overAll.filter((one) => one.stage.stage === kind) })
  const asked: ReadersAsked = {
    ...{ way: session.way, kind: work.kind, changedLines: 0, isHighByPath: false, hasRemote: work.remote !== null, left: [] },
    ...{ ...together, stage: 'whole', item: null },
  }
  const needs = planReaders(asked)
  const whole = findStage('whole', needs.map(({ job }) => job), at('whole'))
  const users = planReaders({ ...asked, stage: 'exercise', item: together.item })
  const used = users.length === 0 ? null : findStage('exercise', [], at('exercise'))
  const gaps = [...(needs.length > 0 && 'gap' in whole ? [whole.gap] : []), ...(used !== null && 'gap' in used ? [used.gap] : [])]
  return { missing: gaps.map((gap) => ({ gap, by: '' })), read: 'read' in whole ? whole.read : null }
}

/** The parts of a review nobody read, and what is missing of each range as a whole. */
async function findUnreadParts(
  $: EngineInterface,
  scope: Scope,
  stand: Stand,
): Promise<{ readonly missing: readonly Missing[]; readonly stages: readonly Missing[] }> {
  const { plan, session, ordered, readings, orders } = stand
  const missing: Missing[] = []
  const stages: Missing[] = []
  const ranges = await findRanges($, scope, stand)
  for (const range of ranges) {
    const { changed, outside, isOnePart } = await readRange($, scope, range)
    const span = { range: rangeOf(range) }
    for (const part of range.parts) {
      const paths = changed.filter((path) => part.paths.includes(path))
      const needs = await neededFor($, scope, stand, part, () => spanOf($, scope.place.workspace, { ...range, paths }), isOnePart)
      // Whether one tried it out is asked over all of it.
      const missed = findGap({ item: part.id, tips: null, trees: new Map(), isRepair: false, ...needs, isUsed: false }, stand)
      const own = { ...span, ...(isOnePart || paths.length === 0 ? {} : { paths }) }
      const isReadOf = (one: Ordered): boolean => one.stage.stage === 'slice' && one.stage.item === part.id && isReadBy(needs.needed, one, readings)
      const read = ordered.findLast(isReadOf)?.stage
      const moved = await movedSince($, scope, stand, { part, cut: read }, range)
      // A part that was cut anew can hold more files than whoever read it was given.
      const given = read === undefined ? [] : readsOf(read, orders)
      const gap = moved.length > 0 || (given.length > 0 && paths.some((path) => !given.includes(path))) ? ({ kind: 'unread', item: part.id, stage: 'slice' } as const) : missed
      if (gap !== null && !missing.some((one) => one.gap?.item === part.id)) missing.push({ gap: { ...gap, span: own }, by: '' })
    }
    const isHeld = async (stage: SessionStage): Promise<boolean> => {
      const { stages: all = [] } = session
      const isCutBefore = ({ id }: PlannedItem): boolean => all.findIndex((one) => one.stage === 'slice' && one.item === id) < all.indexOf(stage)
      if (!range.parts.every(isCutBefore) || !(await isOfRange($, scope.place.workspace, stage, range))) return false
      return outside.length === 0 || (await changedPaths($, scope.place.workspace, stage.commit ?? '', range.commit, outside)).length === 0
    }
    const [part = null] = range.parts
    // The one part is tried out over all of it, since it never lands.
    const together = { items: range.parts, item: isOnePart ? part : null, changed, outside, isInCommit: true, isOnePart, isHeld }
    const found = await findUnreadStages(stand, together)
    stages.push(...found.missing.map(({ gap, by }) => ({ gap: gap === null ? null : { ...gap, span }, by })))
  }
  // What the plan named beforehand and nobody has cut yet, where a range changes it. What repairs the change is no part of it.
  const [newest] = ranges
  const changed = newest === undefined ? [] : (await readRange($, scope, newest)).changed
  const landed = landedHere(stand).map(({ item }) => item)
  for (const item of partsOf(plan, 'review')) {
    const paths = changed.filter((path) => isDeclared(item, path))
    if (newest === undefined || isStage(item) || landed.includes(item.id) || paths.length === 0 || partsAround(stand, item).length > 0) continue
    missing.push({ gap: { kind: 'unread', item: item.id, stage: 'slice', span: { range: rangeOf(newest), paths } }, by: '' })
  }
  return ranges.length === 0 ? { missing: [{ gap: null, by: '' }], stages: [] } : { missing, stages }
}

/** What is missing of the reading of a result that is in no commit. */
async function findUnreadResults($: EngineInterface, scope: Scope, stand: Stand): Promise<readonly Missing[]> {
  const { plan, work, folder, readings, helpers } = stand
  const results = await findResults($, scope, stand)
  // What a reader gets was copied as its order was written, whenever it began.
  const copiedAt = async ({ readers }: SessionStage): Promise<number> =>
    Math.min(...(await Promise.all(readers.map(async (name) => (await $.fs.stat(briefFile(folder, name)).catch(() => null))?.mtimeMs ?? 0))))
  const { missing, read } = await findUnreadStages(stand, {
    ...{ items: results.map(({ item }) => item), item: null, changed: [], outside: [], isInCommit: false },
    isOnePart: partsOf(plan, work.kind).some((one) => isOneOfOnePart(plan, one, work.kind)),
    isHeld: async (stage) => {
      const at = await copiedAt(stage)
      return results.every(({ first }) => first <= at)
    },
  })
  if (read === null) return missing
  const at = await copiedAt(read)
  // Whoever found a fault reads its repair, which the coordinator asks for by a message of its own. A finding that was given
  // to no item says nothing of which result was mended where several have changed.
  const later = results.filter(({ last }) => last > at)
  const isAbout = (one: Reading, id: string): boolean => one.items.includes(id) || (later.length === 1 && one.items.includes(one.stage.item))
  const isReadSince = (id: string, last: number): boolean =>
    readings.some((one) => one.isReread && Date.parse(one.at) >= last && isAbout(one, id))
  const changed = later.filter(({ item, last }) => !isReadSince(item.id, last))
  const byOf = (id: string): string => helpers.findLast(({ item }) => item === id)?.name ?? ''
  return [...missing, ...changed.map(({ item: { id } }): Missing => ({ gap: { kind: 'changed', item: id, isInNoCommit: true }, by: byOf(id) }))]
}

/**
 * The files changed between two commits of the session's branch that no item's landing changed, as those of a commit nobody
 * recorded. `passed` are those of work without an item that the person let land.
 */
export async function findOutside(
  $: EngineInterface,
  scope: Scope,
  { session, log }: Pick<Stand, 'session' | 'log'>,
  since: string,
  commit: string,
): Promise<{ readonly outside: readonly string[]; readonly passed: readonly string[] }> {
  const { workspace } = scope.place
  const landings = landingsIn(log)
  const held = landings.filter(({ item }) => item !== null).flatMap(({ paths }) => paths)
  const undos = undosIn(log)
  const { unrecorded } = await readMade($, scope, { beganAt: since, branch: session.branch ?? '', landings, undos })
  // A merge made by hand, which no landing's check ever saw, is among the commits nobody recorded too.
  const listed = await ask($, workspace, ['log', '-z', '--first-parent', '--merges', '--format=%H', `${since}..${commit}`], 'throws')
  const named = [...landings.map((one) => one.commit), ...undos.map(({ revert }) => revert)]
  const merges = listed.split('\0').filter((id) => id !== '' && !named.includes(id))
  const strays: string[] = []
  for (const id of [...unrecorded.map((one) => one.id), ...merges]) {
    if (await isIn($, workspace, id, commit)) strays.push(...(await changedPaths($, workspace, `${id}^`, id)))
  }
  // Work without an item is held by none, whoever's files it changed.
  const through: string[] = []
  for (const { item, agent, commit: id, paths } of landings) {
    if (item !== null || agent === null || !(await isIn($, workspace, id, commit)) || (await isIn($, workspace, id, since))) continue
    const own = isPassed(log, id, texts.ofNobody(agent)) ? through : strays
    own.push(...paths)
  }
  // The program itself writes the project's settings, on the person's word.
  const settings = settingsPath(scope, 'project').slice(workspace.length + 1)
  const changed = await changedPaths($, workspace, since, commit)
  const outside = changed.filter((path) => path !== settings && (strays.includes(path) || through.includes(path) || !held.includes(path)))
  const passed = outside.filter((path) => through.includes(path) && !strays.includes(path))
  return { outside: outside.filter((path) => !passed.includes(path)), passed }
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
  const { gaps, outside, passed } = await findUnread($, call, stand)
  const files = [...outside, ...passed]
  return [
    ...gaps.map(({ gap }) => sayGap(gap, plan?.items ?? [])),
    ...(files.length === 0 ? [] : [texts.outsideNotRead(files)]),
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
