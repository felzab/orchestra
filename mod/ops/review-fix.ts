// Prepares the reading of a fix by the reader who found the fault: what the fix changed as one file, the tree to read it in,
// and the message the coordinator sends.
import type { EngineInterface } from 'claude-code'
import { isAccepted, isLetStand, isOfReader } from '../core/covered.ts'
import { isOffice, isReaderText } from '../core/file-kinds.ts'
import { type Job, typeOf } from '../core/jobs.ts'
import { lineOf, readFacts } from '../core/order.ts'
import { logFolder, reportFile, workFile } from '../core/paths.ts'
import { needsShell } from '../core/readers.ts'
import {
  asHelper,
  asLogLine,
  asReport,
  asWork,
  isOfKind,
  type LedgerEntry,
  openEntries,
  type SessionStage,
} from '../core/records.ts'
import { fixMessage, fixPage } from '../core/review-message.ts'
import type { Call, Outcome, Passable } from '../core/types.ts'
import { isName, recordFile, runs } from '../io/agents.ts'
import { changedPaths, treeAt } from '../io/changed-count.ts'
import { appliesRule, checklistsOf } from '../io/checklists.ts'
import { changeStage, folderOf, moveTree, nameOf, writeDiff } from '../io/frozen-copy.ts'
import { ask, commitAt, git, isIn } from '../io/git.ts'
import { findLiveSession, type Live } from '../io/holder.ts'
import { FileShut, givenSince, readStand, type Stand } from '../io/readings.ts'
import { inTurn, readJson, readLines, writeText } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, step } from '../io/work.ts'
import { frozenTexts as texts, stageSteps } from '../text/frozen-copy.ts'
import { fixMessageTexts } from '../text/review-message.ts'
import { readerTexts } from '../text/review-orders.ts'
import { checkOrderTexts } from '../text/simple.ts'
import { broughtBetween, mendedBy } from './landing-reading.ts'
import { lookAtReaders } from './review-end.ts'
import { callAgain, isDearToWake, orderFresh, unsentAt } from './review-fresh.ts'
import { turnOf, writeSoFar } from './review-orders.ts'
import { commitsIn } from './settle.ts'
import { isStanding, type Landed, undosIn } from './undo-parts.ts'

/** The fix as it was named. */
interface Fix {
  readonly commit: string
  /** The plan's item it was made for, or `null` where none is known. */
  readonly item: string | null
  /** The agent that made it with its branch's place and the findings it mends, where its order names any, or `null` for the coordinator's own. */
  readonly by: { readonly name: string; readonly tree: string; readonly left: string; readonly mends: readonly string[] | null } | null
  /** The commits it is made of: those of the agent's branch, or the coordinator's for that item that still stand, with this one the last. */
  readonly own: readonly string[]
  /** What the merge of an agent's work brought, the end of its branch first. A finding they closed counts as closed by it. */
  readonly brought: readonly string[]
}

/** A reader of a stage who is asked, and what of its findings the fix mends. */
interface Finder {
  readonly stage: SessionStage
  /** Its name and that of each agent that took its work up, of whom the last is asked. */
  readonly chain: readonly string[]
  readonly entries: readonly string[]
  /** Those of them that somebody gave to the fix's item. */
  readonly given: readonly string[]
  /** Those it has called closed already, by the newest commit that closed any. */
  readonly confirmed: readonly string[]
  /** What of the fix is new to it, or `null` where nothing is. */
  readonly span: Shown | null
}

/** What a reader's file shows, and the commits of the fix among it. */
interface Shown {
  readonly change: Parameters<typeof writeDiff>[3]
  readonly commits: readonly string[]
  /** Whether the reader has read all of it, and is asked for what its item was given since. */
  readonly isSeen?: true
}

/** A finding the fix may mend, with the commit that closed it, or `null` where it is open. */
interface Mended {
  readonly entry: LedgerEntry
  readonly closedBy: string | null
  /** When that commit closed it. */
  readonly closedAt: string | null
  /**
   * Whether the fix's item was given it, for an agent's fix also where a reading that called it open took the item off, or
   * whether this very commit is named as what fixed it.
   */
  readonly isGiven: boolean
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

/** Two calls at once would each move the copy of the project that the readers share. */
export function readFix($: EngineInterface, call: Call): Promise<Outcome | Passable> {
  return inTurn(turnOf(call), () => prepare($, call, false))
}

async function prepare($: EngineInterface, call: Call, isPassed: true): Promise<Outcome>
async function prepare($: EngineInterface, call: Call, isPassed: false): Promise<Outcome | Passable>
async function prepare($: EngineInterface, call: Call, isPassed: boolean): Promise<Outcome | Passable> {
  const { stage: kind, item = null, fix: named } = call.input as {
    readonly stage: string
    readonly item?: string
    readonly fix: string
  }
  const live = await step(stageSteps.look, () => findLiveSession($, call))
  if (live === null) return failed(texts.noSession)
  const stages = (live.session.stages ?? []).filter((one) => one.stage === kind && (item === null || one.item === item))
  if (stages.length === 0) return failed(texts.noStage(kind))
  const fix = await step(stageSteps.findFix, () => findFix($, call, live, named))
  if (typeof fix === 'string') return failed(fix)
  const stand = await step(stageSteps.findFix, () => readStand($, live.folder).catch(shutIn))
  if ('file' in stand) return endUnreadable(stand.file)
  const readers = await whoReads($, call, live, { stages, fix, stand })
  if ('kind' in readers) return readers
  const { asked: finders, elsewhere, spared } = readers
  const others = [
    ...(spared.length === 0 ? [] : [fixMessageTexts.spared(spared)]),
    ...(elsewhere.length === 0 ? [] : [fixMessageTexts.elsewhere(named, elsewhere)]),
  ]
  if (finders.length === 0) return failed(elsewhere.length === 0 ? texts.noFindings(kind) : others.join(' '))
  /** Whoever was ordered for this very fix in place of an earlier reader and has not gone out: the call stands for that one. */
  const isToRead = (name: string): boolean => unsentAt(stand, name, fix.commit) === null
  /** Those who were ordered so for an earlier state of it, as where one more commit came before anybody went out. */
  const unsentOf = (names: readonly string[]): readonly string[] =>
    names.filter((name) => !stand.helpers.some((one) => one.name === name) && stand.orders.some((one) => one.name === name && one.succeeds !== null))
  for (const { stage, out: all } of finders) {
    const out = all.filter(isToRead)
    if (stage.commit === null) return failed(texts.noCommit)
    // Under one who still reads there the files would change.
    if (fix.by === null && out.length > 0) return failed(texts.stillRead(nameOf(stage), out, unsentOf(out)))
  }
  // A message counts from the last report on, so one of two fixes sent within a round would never be read.
  const busy = finders.flatMap(({ chain, out }) => out.filter((name) => chain.includes(name) && isToRead(name)))
  if (busy.length > 0) return failed(texts.finderReads(busy, unsentOf(busy)))
  if (fix.by === null && !isPassed) {
    const asked = [...new Set(finders.filter(({ span }) => span !== null).map((one) => one.stage))]
    const reason = await step(stageSteps.look, () => otherFix($, call, live, { stages: asked, fix, stand }))
    if (typeof reason === 'string') {
      return {
        ...{ kind: 'refused', refusal: { reason, instead: null, isPassable: true }, others: [], work: live.work },
        goOn: () => inTurn(turnOf(call), () => prepare($, call, true)),
      }
    }
    if (reason !== null) return reason
  }

  // A landing may have closed one that is asked about.
  const known = openEntries(stand.ledger.filter(({ event }) => event !== 'close'))
  const mended = itemOf(fix, stand)
  const given = givenWith(fix, stand)
  const factsOf = (chain: readonly string[]) => chain.flatMap((one) => readFacts(stand.orders.find((order) => order.name === one)?.text ?? '', one) ?? [])
  // Of several who read the whole one is enough, and first whoever answers for requirements by its order.
  const asked = finders.filter(({ span }) => span !== null)
  const answering = asked.find(({ chain }) => factsOf(chain).some(({ requirements }) => requirements.length > 0)) ?? asked[0]
  const said: string[] = [...others]
  const moved = new Set<string>()
  for (const finder of finders) {
    const { stage, chain, entries, span } = finder
    const name = chain.at(-1) ?? ''
    const unsent = unsentAt(stand, name, fix.commit)
    if (unsent !== null) {
      said.push(texts.sendYet(name), await step(stageSteps.look, () => callAgain($, call, unsent)))
      continue
    }
    if (span === null) {
      said.push(`${name}: ${fix.by === null ? texts.readBefore(named) : texts.nothingNew(fix.by.name)}`)
      continue
    }
    const folder = folderOf(call, live, stage)
    const written = await step(stageSteps.record, () => noteReading($, call, live, stage, fix.by === null))
    if (typeof written === 'object') return failed(ran([...said, written.text]).text)
    if (fix.by === null && !moved.has(folder)) {
      const why = await step(stageSteps.move, () => moveTree($, call, folder, fix.commit))
      if (why !== null) return failed(ran([...said, why]).text)
      if (stage.endedAt !== undefined) said.push(texts.openAgain(nameOf(stage)))
      moved.add(folder)
    }
    const diff = `${folder}/fix-${String(written)}.diff`
    const why = await step(stageSteps.write, () => writeDiff($, call, diff, span.change))
    if (why !== null) return failed(ran([...said, why]).text)
    const tree = fix.by?.tree ?? `${folder}/tree`
    // Whoever judged the look of the first version judges it in the new one too.
    const orders = factsOf(chain)
    const seesLook = orders.some(({ checklists }) => checklists.some((path) => path.endsWith('/visual.md')))
    const before = await step(stageSteps.findFix, () => beforeFix($, call, span.change))
    const paths = [...before.keys()]
    const { isSeen = false } = span
    const held = isSeen ? null : await step(stageSteps.findFix, () => heldIn($, live, paths, seesLook))
    if (typeof held === 'string') return failed(ran([...said, held]).text)
    const commits = [...span.commits, ...fix.brought]
    const soFar = await step(stageSteps.write, () => writeSoFar($, call, live, stand, { stage, place: folder, reader: name, asked: entries, commits }))
    if (soFar !== null && typeof soFar !== 'string') return failed(ran([...said, soFar.text]).text)
    // The coordinator types the message, so all that the program does not read back from it stands in a file.
    const page = `${folder}/fix-${String(written)}.md`
    const askedAbout = known.filter(({ id }) => entries.includes(id))
    // Whoever tries something out holds it against what a person expects, and no requirement.
    const isAsked = kind === 'slice' ? stage.item === mended?.id : kind !== 'exercise' && finder === answering
    const requirements = isAsked ? given : []
    const lines = (stand.plan.requirements ?? []).filter(({ id }) => requirements.includes(id))
    const asksUse = (order: string): boolean => [readerTexts.useFirst, checkOrderTexts.all].some((one) => order.includes(one)) || checkOrderTexts.harmIn.test(order)
    const hasUsed = (one: string): boolean => stand.orders.some(({ name: of, text }) => of === one && asksUse(text))
    const isUse = !isSeen && (orders.some(({ job }) => job === 'exercise') || chain.some(hasUsed))
    const item = stand.plan.items?.find(({ id }) => id === stage.item)
    // The page of whoever is asked for a requirement alone speaks to one who has read the item.
    const isForNew = entries.length > 0 && (await step(stageSteps.look, () => isDearToWake($, stand, name)))
    const heir = isForNew && item !== undefined && finder.job !== null ? { item, job: finder.job } : null
    const unseen = [...before].filter(([path]) => needsShell(path)).map(([path, commit]) => ({ path, commit }))
    const unwritten = endUnwritten(await step(stageSteps.write, () => writeText($, call, page, fixPage(askedAbout, { chain: heir === null ? chain : [], given: lines, held, unseen, soFar, isUse: isUse && heir === null, isSeen }))))
    if (unwritten !== null) return failed(ran([...said, unwritten.text]).text)
    // `Read` shows it a PDF.
    const shut = orders.some(({ job }) => typeOf(job) === 'reviewer') ? paths.filter(isOffice) : []
    if (shut.length > 0) said.push(fixMessageTexts.noShell(name, shut))
    const message = `${fixMessageTexts.readFirst(page)}\n\n${fixMessage({ commit: fix.commit, tree, diff, entries, requirements })}`
    if (heir === null) {
      said.push(texts.send(name, message))
      continue
    }
    const asked = { ...heir, stage, name, finder: chain[0] ?? name, isUse, holds: mended?.requirements ?? [], commit: fix.commit, paths, message }
    const fresh = await step(stageSteps.write, () => orderFresh($, call, { live, stand }, asked))
    if (fresh.kind !== 'ran') return fresh.kind === 'failed' ? failed(ran([...said, fresh.text]).text) : fresh
    said.push(texts.sendFresh(name), fresh.text)
  }
  return { ...ran(said), kind: finders.every(({ span }) => span === null) ? 'failed' : 'ran' }
}

/** The item the fix was made for, as the plan has it. */
const itemOf = ({ item }: Fix, { plan }: Stand) => plan.items?.find(({ id }) => id === item)

/** The requirements its item was given since it was read, for which whoever reads the fix answers. */
function givenWith(fix: Fix, stand: Stand): readonly string[] {
  const mended = itemOf(fix, stand)
  // At an older commit of the item a later one is missing that may be what meets the requirement.
  const isNewest = fix.by !== null || mended?.landed === fix.commit
  return mended !== undefined && isNewest ? givenSince(stand, mended) : []
}

/** A reader who is asked, with all of its stage who have not reported. */
interface Asked extends Finder {
  readonly out: readonly string[]
  /** The job of the one the stage was ordered for, `null` where its order cannot be read. */
  readonly job: Job | null
}

/** Whom the fix is for. */
interface Chosen {
  /** Those of the stages that were asked for, also where nothing of it is new to one of them. */
  readonly asked: readonly Asked[]
  /** The stages at which others read it too. */
  readonly elsewhere: readonly { readonly name: string; readonly stage: string }[]
  /** Those who found something in it and for whom another one answers. */
  readonly spared: readonly string[]
}

/** A finding that another reader than its finder may call closed. */
const isSmall = ({ class: weight }: Pick<LedgerEntry, 'class'>): boolean => weight === 'minor' || weight === 'optional'

const mostOf = (some: readonly Asked[]): Asked | undefined =>
  some.reduce<Asked | undefined>((most, one) => (most === undefined || one.entries.length > most.entries.length ? one : most), undefined)

/**
 * Those of the finders who read the fix, each with what it answers for. Whoever found something that is not small always reads.
 * Else one of those who run the program reads and one of those who only read, each time whoever has the most to answer. What
 * the others found goes to whom they gave way to.
 */
function choose(finders: readonly Asked[], isWeighty: (id: string) => boolean): readonly Asked[] {
  const isRunner = ({ job }: Asked): boolean => job !== null && typeOf(job) === 'runner'
  return [finders.filter(isRunner), finders.filter((one) => !isRunner(one))].flatMap((group) => {
    const own = group.filter(({ entries }) => entries.some(isWeighty))
    const taker = mostOf(own.length > 0 ? own : group)
    const reads = own.length > 0 ? own : group.filter((one) => one === taker)
    const handed = group.filter((one) => !reads.includes(one)).flatMap(({ entries }) => entries)
    return reads.map((one) => (one === taker ? { ...one, entries: [...new Set([...one.entries, ...handed])] } : one))
  })
}

/**
 * The readers that the fix is for, chosen among those of all stages of the session, since one repair can mend what was found at
 * several. What it mends and no reader of this session found is put to the first who reads it, since somebody has to say whether
 * it is gone.
 */
async function whoReads(
  $: EngineInterface,
  call: Call,
  live: Live,
  { stages, fix, stand }: Readonly<{ stages: readonly SessionStage[]; fix: Fix; stand: Stand }>,
): Promise<Chosen | Outcome> {
  const { ledger, orders, helpers } = stand
  // A landing of the coordinator's own closes what it mends before anybody has read it.
  const closerOf = (evidence: string): string | null => {
    const isNamed = (one: string): boolean => commitsIn(evidence).some((named) => one.startsWith(named))
    return fix.own.find(isNamed) ?? (fix.brought.some(isNamed) ? fix.commit : null)
  }
  const once = new Set(ledger.flatMap((line) => (line.event !== 'close' && line.item !== null && line.item === fix.item ? [line.id] : [])))
  const isGiven = ({ id, item }: LedgerEntry): boolean => item !== undefined || (fix.by !== null && once.has(id))
  const mended: readonly Mended[] = [
    ...openEntries(ledger).map((entry) => ({ entry, closedBy: null, closedAt: null, isGiven: isGiven(entry) })),
    ...ledger.flatMap((line, at) => {
      const closedBy = line.event === 'close' ? closerOf(line.evidence) : null
      if (closedBy === null) return []
      // Whoever closes one as fixed by this very commit says that the commit mends it, also where nobody was given it.
      const isFixed = line.event === 'close' && line.how === 'fixed'
      return openEntries(ledger.slice(0, at)).filter(({ id }) => id === line.id).map((entry) => ({ entry, closedBy, closedAt: line.at, isGiven: isFixed || isGiven(entry) }))
    }),
  ]
  const from = new Set(mended.flatMap(({ entry }) => lineOf(orders, entry.from?.split(' ')[0] ?? '')))
  const all = (live.session.stages ?? []).filter((one) => stages.includes(one) || one.readers.some((name) => from.has(name)))
  const looked: { readonly stage: SessionStage; readonly chain: readonly string[]; readonly out: readonly string[]; readonly read: Read }[] = []
  for (const stage of all) {
    const { chains, out, unreadable } = await step(stageSteps.look, () => lookAtReaders($, live, stage))
    const [lost] = unreadable
    if (lost !== undefined) return endUnreadable(lost)
    for (const chain of chains) looked.push({ stage, chain, out, read: await step(stageSteps.findFix, () => readBy($, live, stage, chain)) })
  }
  const found: Asked[] = []
  for (const { stage, chain, out, read } of looked) {
    const others = looked.filter((one) => one.chain !== chain).flatMap((one) => one.read.answers)
    const own = await step(stageSteps.findFix, () => finderOf($, call, { stage, chain, read: read.commits, others }, { fix, mended }))
    const [first = ''] = chain
    const job = readFacts(orders.find(({ name }) => name === first)?.text ?? '', first)?.job ?? null
    found.push({ ...own, out, job })
  }
  const asked = found.filter(({ entries }) => entries.length > 0)
  // One that nobody was given is asked about only where the fix has none of that stage that somebody was.
  const isAimed = ({ stage }: Finder): boolean => asked.some((one) => one.stage.stage === stage.stage && one.given.length > 0)
  const aimed = asked.map((one) => (isAimed(one) ? { ...one, entries: one.given } : one)).filter(({ entries }) => entries.length > 0)
  // Each commit needs a reader, so one that came after all was called closed goes to whoever called it so.
  const again = found.filter(({ span, confirmed }) => span !== null && confirmed.length > 0).map((one) => ({ ...one, entries: one.confirmed }))
  const own = aimed.length > 0 ? aimed : again
  const late = own.some(({ span }) => span !== null) ? null : await step(stageSteps.findFix, () => lateReader($, call, found.map((one, at) => ({ ...one, read: looked[at]?.read.commits ?? [] })), { fix, stand }))
  const due = late === null ? own : [late]
  // Whoever has nothing new to read is told so, and answers for nobody.
  const fresh = due.filter(({ span }) => span !== null)
  const weighty = new Set(mended.flatMap(({ entry }) => (isSmall(entry) ? [] : [entry.id])))
  const reads = choose(fresh, (id) => weighty.has(id))
  const nameOfLast = ({ chain }: Finder): string => chain.at(-1) ?? ''
  const isHere = ({ stage }: Finder): boolean => stages.includes(stage)
  const chosen = [...due.filter(({ span }) => span === null), ...reads]
  const rest = {
    elsewhere: reads.filter((one) => !isHere(one)).map((one) => ({ name: nameOfLast(one), stage: one.stage.stage })),
    spared: fresh.map(nameOfLast).filter((name) => !reads.map(nameOfLast).includes(name)),
  }
  const [first] = reads
  if (first === undefined) return { asked: chosen.filter(isHere), ...rest }
  // One on the branch of an agent that is closed there was answered. The coordinator's own landing closes before anybody has read.
  const isDue = (by: string | null): boolean => by === null || (fix.by === null && first.span?.commits.includes(by) === true)
  const theirs = chosen.flatMap(({ entries }) => entries)
  const others = mended.filter(
    ({ entry, closedBy, isGiven: isItems }) =>
      isItems && !theirs.includes(entry.id) && isDue(closedBy) && isMendedBy(fix, first.stage, entry) && !isOfReader(entry, helpers, live.session.name),
  )
  const entries = [...new Set([...first.entries, ...others.map(({ entry }) => entry.id)])]
  return { asked: chosen.map((one) => (one === first ? { ...one, entries } : one)).filter(isHere), ...rest }
}

/**
 * Whoever read the fix's item by itself last, to answer for the requirements that it was given since, or `null` where it was given
 * none. Of two that is the one whose order asks for requirements. Where nothing is new to that one, it gets all of the fix once more.
 */
async function lateReader(
  $: EngineInterface,
  call: Call,
  readers: readonly (Asked & { readonly read: readonly string[] })[],
  { fix, stand }: Readonly<{ fix: Fix; stand: Stand }>,
): Promise<Asked | null> {
  if (stand.work.kind === 'review' || givenWith(fix, stand).length === 0) return null
  const isRead = ({ stage: { stage, number, item }, chain }: Asked): boolean =>
    stage === 'slice' && item === fix.item &&
    stand.readings.some((one) => one.stage.stage === stage && one.stage.number === number && chain.includes(one.name) && !one.isReread)
  const own = readers.filter(isRead)
  const last = own.filter(({ stage }) => stage.number === own.at(-1)?.stage.number)
  const asksFor = ({ chain }: Asked): boolean => stand.orders.some(({ name, text }) => chain.includes(name) && (readFacts(text, name)?.requirements ?? []).length > 0)
  const reader = last.find(asksFor) ?? last[0]
  if (reader === undefined) return null
  const { read, ...asked } = reader
  const [end = ''] = fix.brought
  const fresh = read.includes(end) ? null : await spanFor($, call, fix, asked.stage, read)
  const all = fresh ?? (await spanFor($, call, fix, asked.stage, []))
  return all === null ? null : { ...asked, entries: [], span: fresh ?? { ...all, isSeen: true } }
}

/**
 * Why the copy of the project that the readers of these stages share may not move on to the fix, or `null`: it stands at
 * another fix, and somebody who was given the message for that one has not reported on it.
 */
async function otherFix(
  $: EngineInterface,
  call: Call,
  live: Live,
  { stages, fix, stand }: Parameters<typeof whoReads>[3],
): Promise<string | Outcome | null> {
  for (const stage of stages) {
    // Without a tree, or before the first fix, there is none that could move on under anybody.
    if (stage.tree === null || stage.endedAt !== undefined || stage.fixes === undefined) continue
    // One that is missing, as where it could not be made, moves on under nobody.
    if (!(await $.fs.exists(`${folderOf(call, live, stage)}/tree/.git`))) continue
    const at = await commitAt($, `${folderOf(call, live, stage)}/tree`, 'HEAD')
    if (at === null || at === stage.commit || at === fix.commit) continue
    const other = await findFix($, call, live, at)
    if (typeof other === 'string') return failed(other)
    const readers = await whoReads($, call, live, { stages: [stage], fix: other, stand })
    if ('kind' in readers) return readers
    const waits = readers.asked.filter(({ span }) => span !== null).map(({ chain }) => chain.at(-1) ?? '')
    if (waits.length > 0) return texts.otherFix(nameOf(stage), at, waits)
  }
  return null
}

/** The fix of this agent, or the one that is this commit, or why it cannot be read. */
async function findFix($: EngineInterface, call: Call, { folder, session }: Live, named: string): Promise<Fix | string> {
  const { workspace } = call.place
  const record = isName(named) ? await readJson($, recordFile(folder, named), asHelper) : null
  if (record?.kind === 'unreadable') return nameFile(record.file)
  if (record?.kind !== 'found') {
    const commit = await commitAt($, workspace, `${named}^{commit}`)
    if (commit === null) return texts.noFix(named)
    const log = await readLines($, logFolder(folder), asLogLine)
    // A damaged line passes, as for `land`.
    const lost = log.unreadable.find(({ cause }) => cause !== 'broken')
    if (lost !== undefined) return nameFile(lost)
    const landed = log.items.filter((line) => isOfKind(line, 'landed'))
    const landing = landed.find((line) => line.commit === commit)
    const item = landing?.item ?? null
    const undos = undosIn(log.items)
    const isPart = (line: Landed): boolean => line.agent === null && line.item === item && isStanding(undos, line.commit)
    const own = item === null ? [] : landed.filter(isPart)
    const tip = typeof landing?.agent === 'string' ? await commitAt($, workspace, `${commit}^2`) : null
    return {
      ...{ commit, item, by: null, own: [...own.map((line) => line.commit).filter((one) => one !== commit), commit] },
      brought: tip === null ? [] : [tip, ...(await commitsBetween($, workspace, `${commit}^1`, tip))],
    }
  }
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const { name, item = null, branch = null, tree = null } = record.value
  if (branch === null || tree === null) return texts.noCommit
  if (await runs($, record.value)) return texts.runs(name)
  const commit = await commitAt($, workspace, `refs/heads/${branch}`)
  if (commit === null || !(await $.fs.exists(`${tree}/.git`))) return texts.treeGone(name)
  const from = await git($, workspace, ['merge-base', session.branch === null ? 'HEAD' : `refs/heads/${session.branch}`, commit])
  if (from === 'missing' || from.exitCode !== 0) return texts.nothingNew(name)
  const left = from.stdout.trim()
  const stand = await readStand($, folder).catch(shutIn)
  if ('file' in stand) return nameFile(stand.file)
  const mends = await mendedBy($, call, stand, record.value, broughtBetween(session.branch, branch))
  return { commit, item, by: { name, tree, left, mends }, own: await commitsBetween($, workspace, left, commit), brought: [] }
}

function shutIn(error: unknown): FileShut {
  if (error instanceof FileShut) return error
  throw error
}

/** The commits that `to` holds and `from` does not. */
async function commitsBetween($: EngineInterface, folder: string, from: string, to: string): Promise<readonly string[]> {
  return (await ask($, folder, ['rev-list', `${from}..${to}`], 'throws')).split('\n').filter((line) => line !== '')
}

/** Whether the fix may mend this finding: one given to the fix's item, or to none so far. */
function isMendedBy({ by, item: on }: Fix, stage: SessionStage, entry: LedgerEntry): boolean {
  // Of another cause its reader could say no more than that it is open. One that this order names belongs to it, also once a
  // reading that called it open took it off its item.
  const mends = by?.mends ?? null
  const { id, kind, item } = entry
  // Nobody mends what the person leaves as it is.
  if (kind !== 'finding' || isLetStand(entry)) return false
  return (mends === null || mends.includes(id)) && (item === undefined ? mends !== null || by === null || on === stage.item : item === on)
}

/** What a reader and those who took its work up have read, in the reports that were not sent back, the newest first. */
interface Read {
  readonly commits: readonly string[]
  /** What they said of the findings of a fix, each with the commit they read and when they reported. */
  readonly answers: readonly { readonly id: string; readonly commit: string | undefined; readonly at: string; readonly isClosed: boolean }[]
}

async function readBy($: EngineInterface, { folder }: Live, stage: SessionStage, chain: readonly string[]): Promise<Read> {
  const { items: log } = await readLines($, logFolder(folder), asLogLine)
  const commits: string[] = []
  const answers: Read['answers'][number][] = []
  for (const name of chain.toReversed()) {
    const record = await readJson($, recordFile(folder, name), asHelper)
    for (let round = record.kind === 'found' ? (record.value.rounds ?? 1) : 0; round > 0; round -= 1) {
      const report = await readJson($, reportFile(folder, name, round), asReport)
      // What was sent back read nothing. One that nobody judged yet did.
      const isJudged = log.some((line) => isOfKind(line, 'judged') && line.agent === name && line.round >= round)
      if ((isJudged && !isAccepted(name, round, log)) || report.kind !== 'found') continue
      const { commit, at } = report.value
      if (commit !== undefined) commits.push(commit)
      const reread = 'unstructured' in report.value ? [] : (report.value.reread ?? [])
      answers.push(...reread.map(({ entry, state }) => ({ id: entry, commit, at, isClosed: state === 'closed' })))
    }
  }
  return { commits: stage.commit === null ? commits : [...commits, stage.commit], answers }
}

/**
 * A reader of the stage with the findings of its own that the fix mends, as `isMendedBy` says, but for those that somebody who
 * read the fix has answered for in its place. One that is closed is asked about where the commit that closed it is new to the
 * reader, so that nobody is asked twice.
 */
async function finderOf(
  $: EngineInterface,
  call: Call,
  { stage, chain, read, others }: { readonly stage: SessionStage; readonly chain: readonly string[]; readonly read: readonly string[]; readonly others: Read['answers'] },
  { fix, mended }: { readonly fix: Fix; readonly mended: readonly Mended[] },
): Promise<Finder> {
  const isAnswered = ({ entry, closedAt }: Mended): boolean =>
    others.some((one) => one.id === entry.id && (closedAt === null ? one.commit === fix.commit : one.isClosed || Date.parse(one.at) > Date.parse(closedAt)))
  const own = mended.filter((one) => isMendedBy(fix, stage, one.entry) && chain.includes(one.entry.from?.split(' ')[0] ?? '') && !isAnswered(one))
  if (own.length === 0) return { stage, chain, entries: [], given: [], confirmed: [], span: null }
  // Whoever read the branch to its end has seen what its merge brought.
  const [end = ''] = fix.brought
  const isAllRead = read.includes(end) && own.every(({ closedBy }) => closedBy !== null)
  const span = isAllRead ? null : await spanFor($, call, fix, stage, read)
  const isAsked = ({ closedBy }: Mended): boolean => closedBy === null || span?.commits.includes(closedBy) === true
  // The ledger holds the closes in their order, and the open ones stand before them.
  const newest = own.at(-1)?.closedBy ?? null
  const idsOf = (some: readonly Mended[]): readonly string[] => some.map(({ entry }) => entry.id)
  const confirmed = own.filter((one) => one.closedBy === newest && !isAsked(one))
  const asked = own.filter(isAsked)
  return { stage, chain, entries: idsOf(asked), given: idsOf(asked.filter((one) => one.isGiven)), confirmed: idsOf(confirmed), span }
}

/**
 * What of the fix is new to a reader of the stage that `read` these commits, the newest first, or `null` where nothing is.
 * Of what it read only the stage's own commit and one of this fix count: the file for another fix showed that one alone.
 *
 * On the branch of an agent that is what came since the commit it last read there, or since the branch left the session's.
 * Where the session's branch was merged into it since, what that brought is none of the fix: it is told apart by the tree
 * git gives a merge of the two.
 */
async function spanFor(
  $: EngineInterface,
  call: Call,
  { commit, by, own }: Fix,
  stage: SessionStage,
  read: readonly string[],
): Promise<Shown | null> {
  const { workspace } = call.place
  const isHeld = (one: string, other: string): Promise<boolean> => isIn($, workspace, one, other, 'no')
  if (by === null) {
    let last: string | null = null
    const seen = read.filter((one) => own.includes(one) || one === stage.commit)
    for (const one of seen) if (last === null && (await isHeld(one, commit))) last = one
    const fresh: string[] = []
    for (const one of own) if ((await isHeld(one, commit)) && (last === null || !(await isHeld(one, last)))) fresh.push(one)
    return fresh.length === 0 ? null : { change: { commits: fresh }, commits: fresh }
  }
  if (by.left === commit) return null
  let base = by.left
  let commits = own
  const one = read.find((seen) => own.includes(seen))
  if (one !== undefined) {
    const merged = (await isHeld(by.left, one)) ? null : await git($, workspace, ['merge-tree', '--write-tree', one, by.left])
    // At a conflict, and from a git before 2.38, the reader gets all that the branch holds.
    if (merged === null) base = one
    else if (merged !== 'missing' && merged.exitCode === 0) base = merged.stdout.trim()
    const before = merged === null ? await treeAt($, workspace, one) : base
    if (before === (await treeAt($, workspace, commit))) return null
    if (base !== by.left) commits = await commitsBetween($, workspace, one, commit)
  }
  return { change: { base, commit }, commits }
}

/** Each path the fix changed, with what holds it as it was before: of several commits that did, the one before the first. */
async function beforeFix($: EngineInterface, call: Call, change: Shown['change']): Promise<ReadonlyMap<string, string>> {
  const { workspace } = call.place
  const spans = 'commits' in change ? change.commits.map((one) => [`${one}^`, one] as const) : [[change.base, change.commit] as const]
  const changed = await Promise.all(
    spans.map(async ([from, to]) => (await changedPaths($, workspace, from, to)).map((path) => [path, from] as const)),
  )
  // Of two entries for one path a map keeps the last.
  return new Map(changed.toReversed().flat())
}

/**
 * The checklists for what the fix changed: for code as whoever reads new code holds them, and with `seesLook` those for a
 * look. It gives `null` where none holds, or why they cannot be told.
 */
async function heldIn($: EngineInterface, { folder }: Live, paths: readonly string[], seesLook: boolean) {
  const isCode = !paths.every(isReaderText)
  if (!isCode && !seesLook) return null
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind !== 'found') return work.kind === 'unreadable' ? nameFile(work.file) : texts.noSession
  const item = { id: '', title: '', paths, requirements: [], premises: [] }
  const names = [...(isCode ? ['logic', 'data'] : []), ...(seesLook ? ['visual', 'accessibility'] : [])]
  const perspectives = [...(isCode ? (['code'] as const) : []), ...(seesLook ? (['exercise'] as const) : [])]
  const facts = { item, job: 'review-code', work: work.value, isFace: seesLook, checklists: names, perspectives }
  const { items, unreadable } = await checklistsOf([appliesRule($)], facts)
  const [shut] = unreadable
  return shut === undefined ? { checklists: items, isCode } : nameFile(shut)
}

/** Counts one more reading of a fix, whose number it gives. A tree the reading needs opens a closed stage again. */
async function noteReading($: EngineInterface, call: Call, live: Live, stage: SessionStage, needsTree: boolean) {
  const count = { number: 0 }
  const written = await changeStage($, call, live, stage, (old) => {
    count.number = (old.fixes ?? 0) + 1
    if (!needsTree) return { ...old, fixes: count.number }
    // JSON leaves out a field that is `undefined`.
    return { ...old, fixes: count.number, tree: 'worktree', endedAt: undefined }
  })
  return endUnwritten(written) ?? count.number
}
