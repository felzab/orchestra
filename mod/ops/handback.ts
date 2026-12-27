// The handback, the reply that closes a session. In the short version, which the person reads, stands what came of it, what is
// theirs to do and what is good to know. The full one, which is kept, has a heading for each kind of thing there is to name.
import type { EngineInterface } from 'claude-code'
import { nobody, sortEntries } from '../core/covered.ts'
import { isPlanning } from '../core/names.ts'
import { standingNotes } from '../core/noted.ts'
import { isPlanPoint } from '../core/plan-reading.ts'
import { agentsFolder, amendmentsFile, handbackFile, ledgerFolder, reportFile, reportPage } from '../core/paths.ts'
import {
  asAmendment,
  asHelper,
  asLedgerLine,
  asReport,
  type Helper,
  isOfKind,
  type LedgerEntry,
  type LedgerLine,
  openEntries,
  type Plan,
  type PlannedItem,
  type Session,
} from '../core/records.ts'
import { isStage } from '../core/readers.ts'
import { stepOfPerson, type TableRow } from '../core/requirement-table.ts'
import { isSavingsProposal } from '../core/savings.ts'
import type { EndFacts, EndPart, Gathered } from '../core/types.ts'
import { findPageFile, findWaiting, stillOpen } from '../io/asked.ts'
import { changedPaths } from '../io/changed-count.ts'
import { listStatus } from '../io/commit-own.ts'
import { commitAt } from '../io/git.ts'
import { builtIn } from '../io/last-reading.ts'
import { readOpen } from '../io/ledger.ts'
import { isInBase } from '../io/merged-branch.ts'
import { FileShut, readStand } from '../io/readings.ts'
import { remoteName } from '../io/remote.ts'
import { readEntries, readJson, readLines, writeText } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { leftName } from '../io/waiting.ts'
import { endUnwritten, nameFile } from '../io/work.ts'
import { findAllWorks } from '../io/works.ts'
import { listBranches } from '../io/workspace.ts'
import { endWaitingTexts, namedAtMost } from '../text/end-waiting.ts'
import { finalTexts } from '../text/final.ts'
import { handbackSteps, handbackTexts, inBrief, listEntries } from '../text/handback.ts'
import { plainText, statusTexts } from '../text/status.ts'
import { agentKinds } from './agents-section.ts'
import { countLastReaders, describeFigures, describeWishes, findMade, findWishes, isStopped } from './end-final.ts'
import { describeUnread } from './end-review.ts'
import { findUnread, outlives } from './end-waiting.ts'
import { untriedIn } from './judge.ts'
import { isByScript } from './open.ts'
import { readTable } from './plan-show.ts'
import { printSections, stepBeside } from './sections.ts'
import { readFiled, weighing } from './settle.ts'
import { isStanding, type Landed, landingsIn, leadOf, undosIn } from './undo-parts.ts'

const { headings, line, part } = handbackTexts

/** The short version, and behind it the line on the full one, which is kept. */
export function handbackParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => sayOutcome($, facts) },
    { kind: 'section', name: handbackSteps.yours, text: (facts) => sayYours($, facts) },
    { kind: 'section', name: handbackSteps.know, text: (facts) => sayKnow($, facts) },
    { kind: 'section', name: handbackSteps.playback, text: (facts) => askPlayback($, facts) },
    { kind: 'section', name: handbackSteps.full, text: (facts) => keepFull($, facts) },
  ]
}

type Part = Extract<EndPart, { readonly kind: 'section' }>

/**
 * Writes the closing message with nothing left out beside the work's other files, since the branch, the trees and the
 * conversation it is made from are gone when somebody asks for it. One that is given again is kept anew, since the branch may
 * be merged by then. A part that breaks costs itself alone.
 */
async function keepFull($: EngineInterface, facts: EndFacts): Promise<string> {
  const { call, folder, session } = facts
  // It is the person who opens the file, so no line in it is Claude's to carry out.
  const theirs = { ...facts, call: { ...call, caller: 'person' as const } }
  const lines = async ({ text }: Part): Promise<readonly string[]> => [(await text(theirs)) ?? '']
  const sections = fullParts($).map((one) => ({ name: one.name, lines: () => lines(one) }))
  const path = handbackFile(folder, session.name)
  const whole = `${await printSections($, call, 'end', sections)}\n`
  const unwritten = endUnwritten(await writeText($, call, path, whole))
  if (unwritten !== null) return handbackTexts.notKept(unwritten.text)
  const way = facts.next === null ? `${handbackTexts.toChange} ${handbackTexts.isShort}` : handbackTexts.isShort
  return [way, ...(call.caller === 'coordinator' ? [handbackTexts.fullAt(path)] : [])].join('\n\n')
}

/** The parts of the full version: five that stand together, what follows them where it has something to name, and last how the next session begins. */
export function fullParts($: EngineInterface): readonly Part[] {
  return [
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => outcomeOf($, facts) },
    { kind: 'section', name: handbackSteps.wishes, text: (facts) => describeWishes($, facts) },
    { kind: 'section', name: handbackSteps.done, text: (facts) => describeDone($, facts) },
    { kind: 'section', name: handbackSteps.checked, text: (facts) => checksOf($, facts) },
    { kind: 'section', name: handbackSteps.yours, text: (facts) => describeYours($, facts) },
    { kind: 'section', name: handbackSteps.left, text: (facts) => describeLeft($, facts) },
    { kind: 'section', name: handbackSteps.unread, text: (facts) => describeUnread($, facts) },
    { kind: 'section', name: handbackSteps.amended, text: (facts) => describeAmended($, facts) },
    { kind: 'section', name: handbackSteps.unasked, text: (facts) => describeUnasked($, facts) },
    { kind: 'section', name: handbackSteps.byHand, text: (facts) => Promise.resolve(listOf(headings.byHand, notesOf(facts, 'by-hand'))) },
    { kind: 'section', name: handbackSteps.figures, text: (facts) => describeFigures($, facts) },
    { kind: 'section', name: handbackSteps.next, text: (facts) => Promise.resolve(nextOf(facts)) },
  ]
}

// The short version

const { short } = handbackTexts

/** The first of these lines and the number of the rest, where they are many. */
const firstFew = (lines: readonly string[]): readonly string[] =>
  lines.length > namedAtMost ? [...lines.slice(0, namedAtMost), short.more(lines.length - namedAtMost)] : lines

/** What came of it, and what they have. */
async function sayOutcome($: EngineInterface, facts: EndFacts): Promise<string> {
  const { work, session, plan, next } = facts
  // What the last of several sessions was for says nothing of the whole work.
  const isLastOfSome = next === null && builtIn(work).length > 1
  const builds = isLastOfSome ? null : (plan?.sessions.find(({ name }) => name === session.name)?.builds ?? null)
  const said = [isStopped(facts) ? handbackTexts.workStopped(work.name) : next === null ? short.workEnded(work.name, builds) : short.sessionEnded(work.name, builds)]
  // The last session was handed back long ago.
  if (isBetween(facts)) return said.join('')
  const own = ofSession(await judge($, facts), session.name)
  if (work.kind === 'review' && own.length > 0) said.push(short.answered(own.filter(({ state }) => state === 'proven').length, own.length))
  const wishes = await findWishes($, facts)
  if (wishes !== null && typeof wishes !== 'string' && wishes.every(({ endings }) => endings.every(({ ending }) => ending === finalTexts.settled))) said.push(short.allDone)
  if (isPlanning(work, session.name)) {
    // Once the work has ended here nobody builds by the plan any more.
    const planned = isStopped(facts) ? 0 : plannedIn(facts).length
    return [...said, ...(planned === 0 ? [] : [short.planned(planned)])].join(' ')
  }
  const { changes } = await findDone($, facts, short)
  const loose = await findLoose($, facts)
  if (changes.length === 0) return [said.join(' '), ...(loose.length > 0 ? loose : [isLastOfSome ? short.lastNothing : handbackTexts.nothingDone])].join('\n\n')
  const into = await findMergedInto($, facts)
  if (into !== null && !isLastOfSome) said.push(short.isIn(into))
  return [said.join(' '), ...(isLastOfSome ? [short.lastMade(into)] : []), firstFew(changes).join('\n'), ...loose].join('\n\n')
}

/**
 * The branch that holds what landed in this session, once the session's own is gone and Git finds it there. `null` too where
 * that is an earlier session's, which the person does not know as their main version.
 */
async function findMergedInto($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { call, work, session } = facts
  const { workspace } = call.place
  // Each landing stands on the one before it.
  const last = changesOf(facts).own.at(-1)
  if (last === undefined || session.base === null || work.sessions.some(({ branch }) => branch === session.base)) return null
  if ((await hasBranch($, facts)) !== false) return null
  const isThere = remoteName($, workspace).then((remote) => isInBase($, workspace, last.commit, session.base ?? '', remote))
  return (await askOrNull(call, isThere)) === true ? session.base : null
}

/** Whether a wish was met, or waits for the person's own look alone, which stands with what is theirs. */
const isGranted = ({ endings }: Exclude<NonNullable<Awaited<ReturnType<typeof findWishes>>>, string>[number]): boolean =>
  endings.every(({ ending }) => ending === finalTexts.settled || ending === finalTexts.forLook)

/** What is theirs to do, in the order they do it: where another session is planned, its beginning comes last. */
async function sayYours($: EngineInterface, facts: EndFacts): Promise<string> {
  const { session, next } = facts
  const { items, unreadable } = await readStanding($, facts)
  const isOver = next === null
  const theirs = sortEntries(items).waiting.filter(({ holder }) => holder === 'person')
  const say = ({ kind, text }: LedgerEntry): string =>
    kind === 'question' ? short.question(text, isOver) : kind === 'finding' ? short.toDecide(text) : short.line(text)
  const lines = [
    ...unreadable.map((file) => short.line(nameFile(file))),
    ...new Set(listEntries(theirs, say, { isOver })),
    ...(await sayPages($, facts)),
    ...(await isToMerge($, facts) ? [short.toMerge(session.branch ?? '', session.base ?? '', !isOver)] : []),
    ...(next === null ? [] : [short.next(next.name, next.builds ?? null, plannedIn(facts).filter(({ name }) => name !== next.name).length)]),
  ]
  // What stays in the project's list is shown by each start until somebody says that it is done.
  const left = isOver ? theirs.filter((entry) => entry.kind !== 'question' && outlives(entry)).length : 0
  return [short.needs, lines.length === 0 ? short.nothing : lines.join('\n'), ...(left === 0 ? [] : ['', endWaitingTexts.once(left)])].join('\n')
}

/**
 * What nobody checked or read, what is left as it is and why, and what was built otherwise than they know. What cannot be
 * found out costs its own lines alone.
 */
async function sayKnow($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const looks: readonly (readonly [string, () => Promise<readonly string[]>])[] = [
    [handbackSteps.checked, () => sayChecks($, facts)],
    [handbackSteps.unread, async () => ((await describeUnread($, facts)) ?? '').split('\n').slice(2)],
    [handbackSteps.wishes, () => sayUnmet($, facts)],
    [handbackSteps.amended, () => sayAmended($, facts)],
    [handbackSteps.unasked, async () => firstFew((await findUnasked($, facts)).map(short.unasked))],
    [handbackSteps.left, () => sayLeft($, facts)],
    [handbackSteps.next, () => Promise.resolve(facts.next === null ? [] : [`- ${handbackTexts.fromPhone(folderOf(facts.call))}`])],
    [handbackSteps.updates, () => findUpdates($, facts)],
  ]
  const orNamed = async (look: () => Promise<readonly string[]>): Promise<readonly string[]> => {
    try {
      return await look()
    } catch (error) {
      if (error instanceof FileShut) return [short.line(nameFile(error.file))]
      throw error
    }
  }
  const found = await Promise.all(looks.map(([name, look]) => stepBeside($, facts.call, 'end', name, () => orNamed(look))))
  // A file of the ledger that cannot be read is named with what is theirs to do.
  const named = (await readStanding($, facts)).unreadable.map((file) => short.line(nameFile(file)))
  const lines = [...new Set(found.flat())].filter((line) => !named.includes(line))
  return lines.length === 0 ? null : [short.know, ...lines].join('\n')
}

/** Who checked it, and what no check has shown. A session that built nothing has nothing to show. */
async function sayChecks($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { folder, work, session } = facts
  if (isBetween(facts)) return []
  if (isPlanning(work, session.name)) return [(await isPlanRead($, folder, session)) ? short.planRead : short.noReader]
  const readers = (await countLastReaders($, facts)) || (await countReaders($, facts))
  const read = readers === 0 ? [] : [short.readBy(readers)]
  const { changes } = await findDone($, facts, short)
  if (changes.length === 0) return read
  const own = ofSession(await judge($, facts), session.name)
  const isShown = work.kind === 'review' || own.some(({ state }) => state === 'proven')
  const found = findGate(facts)
  const notRun = found?.gate.notRun ?? []
  const failed = found === null ? [] : found.gate.commands.filter(({ exitCode }) => exitCode !== 0).map(({ command }) => command)
  return [
    ...read,
    ...(isShown ? [] : [short.noneShown]),
    ...(found === null && session.branch !== null ? [short.noGate] : []),
    ...(failed.length === 0 ? [] : [short.gateFailed(failed)]),
    ...(notRun.length === 0 ? [] : [short.gateNotRun(notRun)]),
    ...(found === null || found.since === 0 ? [] : [short.sinceGate(found.since)]),
  ]
}

/** What they asked for and did not get as they know it: of a work of several sessions by their own sentences. */
async function sayUnmet($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const wishes = await findWishes($, facts)
  if (typeof wishes === 'string') return [short.line(wishes)]
  if (wishes !== null) {
    const open = wishes.filter((wish) => !isGranted(wish))
    return firstFew(open.map(({ sentence, endings }) => short.wish(sentence, endings.map(({ ending, statements }) => finalTexts.ending(ending, statements)))))
  }
  const all = await judge($, facts)
  const inState = (state: Judged['state']): readonly string[] => all.filter((row) => row.state === state).map(({ requirement }) => requirement.statement)
  const [unshown, unmet] = [isPlanning(facts.work, facts.session.name) ? [] : inState('built'), isStopped(facts) ? inState('open') : []]
  return [
    ...(unshown.length === 0 ? [] : [short.some(handbackTexts.unshown, unshown)]),
    ...(unmet.length === 0 ? [] : [short.some(handbackTexts.unmet, unmet)]),
  ]
}

/** What Claude had built otherwise than planned by itself. What the person decided they know. */
async function sayAmended($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { own, unreadable } = await findAmended($, facts)
  const lines = own
    .filter(({ decidedBy }) => decidedBy !== 'person')
    .flatMap(({ changes, reason }) =>
      changes.flatMap(({ planned, built }) => {
        if (built === null) return planned === null ? [] : [short.notBuilt(planned.statement, reason)]
        // The same thing, shown in another way, changes nothing they get.
        return planned?.statement === built.statement ? [] : [short.otherwise(built.statement, reason)]
      }),
    )
  return [...unreadable.map((file) => short.line(nameFile(file))), ...firstFew(lines)]
}

/** What is left as it is and why, and what nobody read or could check. */
async function sayLeft($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { call, next } = facts
  const isOver = next === null
  const { entries, byPerson, byClaude, ownFaults, closed, turnedDown, untried, unread, unlanded, copies, itemOf, unreadable, isSession } = await findAllLeft($, facts)
  const isClaudes = ({ holder }: LedgerEntry): boolean => holder === 'coordinator' || isSession(holder)
  const named = isOver ? entries : entries.filter((entry) => !isClaudes(entry))
  const withClaude = entries.length - named.length
  const stand = [...closed, ...byPerson].toSorted(byWeight).map(({ text }) => text)
  const titles = (unlanded ?? []).flatMap(({ agent }) => itemOf(agent)?.title ?? [])
  return [
    ...unreadable.map((file) => short.line(nameFile(file))),
    ...untried.flatMap(({ shut }) => shut.map(short.line)),
    ...(untried.some(({ lines }) => lines.length > 0)
      ? [handbackTexts.untriedBy(untried.filter(({ lines }) => lines.length > 0).length, call.caller === 'coordinator' ? untried.filter(({ lines }) => lines.length > 0).flatMap(({ pages }) => pages) : null)]
      : []),
    ...(unread.length === 0 ? [] : [short.unread(unread.length)]),
    ...listEntries(named, (entry) => short.open(entry.text, entry.kind === 'step', isClaudes(entry) ? null : entry.holder), { isOver }),
    ...(withClaude === 0 ? [] : [short.withClaude(withClaude)]),
    ...(turnedDown.length === 0 ? [] : [short.turnedDown(turnedDown.length)]),
    ...(byClaude.length === 0 ? [] : [handbackTexts.leftOutside(byClaude.map(({ text }) => `- ${inBrief(text)}`), isOver)]),
    ...(stand.length === 0 ? [] : [short.letStand(stand)]),
    ...(ownFaults.length === 0 ? [] : [handbackTexts.ownFaults(ownFaults.length, [])]),
    ...(unlanded === null ? [handbackTexts.unknownWork] : unlanded.length === 0 ? [] : [short.unmerged([...new Set(titles)], isOver)]),
    ...(copies.length === 0 ? [] : [short.copies(copies.length)]),
  ]
}

// The full version, and what both are made of

type Requirement = NonNullable<Plan['requirements']>[number]
/** `isForLook` is whether all of it was shown but a last step, which the person makes. */
type Judged = TableRow & { readonly isForLook: boolean }

/** The person ended the work between two sessions, when the last one was handed back long ago. */
const isBetween = ({ endsWork, session }: EndFacts): boolean => endsWork !== null && session.end !== null

/**
 * Each requirement with its state. What was passed on to a session of the plan is open again where the person ended the
 * work, since that session never comes.
 */
async function judge($: EngineInterface, facts: EndFacts): Promise<readonly Judged[]> {
  const { call, folder, plan, work } = facts
  if (plan === null) return []
  const { items: open } = await readOpen($, call, work.name)
  const isLost = ({ carried }: Requirement): boolean =>
    isStopped(facts) && plan.sessions.some(({ name }) => name === carried?.holder)
  return (await readTable($, folder, work, plan)).map((row) => ({
    ...row,
    state: row.state === 'carried' && isLost(row.requirement) ? 'open' : row.state,
    isForLook: row.state === 'proven' && stepOfPerson(row.requirement.id, open) !== undefined,
  }))
}

/** Those of one session. A requirement that names none is from a plan that has no sessions, so it is this one's. */
const ofSession = (all: readonly Judged[], session: string): readonly Judged[] =>
  all.filter(({ requirement }) => (requirement.session ?? session) === session)

/** How often each value stands in the list, in the order they first come. */
function count<T>(values: readonly T[]): readonly (readonly [T, number])[] {
  return [...new Set(values)].map((one) => [one, values.filter((value) => value === one).length] as const)
}

async function outcomeOf($: EngineInterface, facts: EndFacts): Promise<string> {
  const { work, session, plan, next } = facts
  const all = await judge($, facts)
  const own = ofSession(all, session.name)
  const lines: string[] = []
  if (!isBetween(facts)) {
    const builds = plan?.sessions.find(({ name }) => name === session.name)?.builds ?? null
    lines.push(handbackTexts.ended(session.name, builds))
    if (own.length > 0) {
      const others = own.filter(({ isForLook }) => !isForLook)
      lines.push(handbackTexts.states(count(others.map(({ state }) => state)), own.length - others.length, work.kind === 'review'))
    }
  }
  if (isStopped(facts)) lines.push(handbackTexts.workStopped(work.name))
  else if (next === null) lines.push(handbackTexts.workDone(work.name))
  // In every other case an open requirement has kept the session open.
  const unmet = isStopped(facts) ? all.filter(({ state }) => state === 'open') : []
  if (unmet.length > 0) lines.push('', handbackTexts.unmet, ...unmet.map(({ requirement }) => line(requirement.statement)))
  return part(headings.outcome, lines)
}

/** What landed in this session and stands, and what of an earlier session it took back. */
function changesOf({ lines, session }: EndFacts): { readonly own: readonly Landed[]; readonly takenBack: readonly Landed[] } {
  const undos = undosIn(lines)
  const landings = landingsIn(lines)
  const mine = lines.filter((one) => one.session === session.name)
  const landed = landingsIn(mine)
  const undone = undosIn(mine).map(({ landing }) => leadOf(landings, undos, landing)?.landed)
  return {
    own: landed.filter(({ commit }) => isStanding(undos, commit)),
    takenBack: landings.filter((one) => undone.includes(one) && !landed.includes(one) && !isStanding(undos, one.commit)),
  }
}

/** What Git says, or `null` where it cannot say it, so that a part still names what needs no Git. */
async function askOrNull<T>({ signal }: EndFacts['call'], asking: Promise<T>): Promise<T | null> {
  try {
    return await asking
  } catch (error) {
    if (signal.aborted) throw error
    return null
  }
}

/**
 * The files that the session's branch changed though the log holds no landing, as where a commit was made without `land`. None
 * where the log holds one, or where Git cannot say.
 */
async function findUnrecorded($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { branch, beganAt } = facts.session
  const { own, takenBack } = changesOf(facts)
  if (branch === null || beganAt === undefined || own.length + takenBack.length > 0) return []
  const { workspace } = facts.call.place
  const listed = commitAt($, workspace, `refs/heads/${branch}`).then((tip) => (tip === null ? [] : changedPaths($, workspace, beganAt, tip)))
  return (await askOrNull(facts.call, listed)) ?? []
}

/** Whether the session's own branch stands, or `null` where it has none and where Git gave no list. The sweep has run by now. */
async function hasBranch($: EngineInterface, { call, session }: EndFacts): Promise<boolean | null> {
  if (session.branch === null) return null
  const listed = await askOrNull(call, listBranches($, call.place.workspace))
  // A repository with a session's work has a branch, so an empty list is none that Git gave.
  if (listed === null || listed.branches.length === 0) return null
  return listed.branches.includes(session.branch)
}

const plannedIn = ({ plan }: EndFacts): Plan['sessions'] => (plan?.sessions ?? []).filter(({ state }) => state === 'planned')

/** The lines on what was done, worded by `say`, and whether the session's branch stands, as `hasBranch` gives it, where any was. */
async function findDone(
  $: EngineInterface,
  facts: EndFacts,
  say: Pick<typeof handbackTexts, 'change' | 'takenBack' | 'unrecorded'> = handbackTexts,
): Promise<{ readonly changes: readonly string[]; readonly stands: boolean | null }> {
  const { folder, work, session, plan } = facts
  const { own, takenBack } = changesOf(facts)
  const items = plan?.items ?? []
  const byItem = (landings: readonly Landed[], sayIt: typeof handbackTexts.change): readonly string[] =>
    [...new Set(landings.map(({ item }) => item))].map((id) =>
      sayIt(items.find((item) => item.id === id)?.title ?? null, [
        ...new Set(landings.filter(({ item }) => item === id).flatMap(({ paths }) => paths)),
      ]),
    )
  const unrecorded = await findUnrecorded($, facts)
  const changes = [
    ...byItem(own, say.change),
    ...byItem(takenBack, say.takenBack),
    ...(unrecorded.length === 0 ? [] : [say.unrecorded(unrecorded)]),
  ]
  if (isPlanning(work, session.name)) {
    for (const { name, builds, specification } of plannedIn(facts)) {
      changes.push(handbackTexts.session(name, builds, specification === null ? null : `${folder}/${specification}`))
    }
  } else if (session.branch === null && changes.length === 0) {
    // Nothing lands where the session has no branch, so what was proven or built by the records says what was made.
    const helpers = (await readEntries($, agentsFolder(folder), asHelper)).items.map(({ value }) => value)
    const isMade = async (row: Judged): Promise<boolean> =>
      row.state === 'proven' || (await findMade($, facts, helpers, row))?.how === 'built'
    const rows = await Promise.all(ofSession(await judge($, facts), session.name).map(async (row) => ((await isMade(row)) ? [row.requirement.id] : [])))
    const made = items.filter(({ requirements }) => requirements.some((id) => rows.flat().includes(id)))
    changes.push(...made.map(({ title, paths }) => say.change(title, paths)))
  }
  return { changes, stands: changes.length === 0 ? null : await hasBranch($, facts) }
}

/** The sentence on the files that changed and are in no commit, but for those the person had changed before the session began. */
async function findLoose($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { branch, carried = [] } = facts.session
  if (branch === null || isBetween(facts)) return []
  const listed = await askOrNull(facts.call, listStatus($, facts.call.place.workspace))
  const loose = (listed?.kind === 'done' ? listed.changes : []).map(({ path }) => path).filter((path) => !carried.includes(path))
  return loose.length === 0 ? [] : [handbackTexts.inNoCommit(loose)]
}

async function describeDone($: EngineInterface, facts: EndFacts): Promise<string> {
  const { folder, work, session } = facts
  const { changes, stands } = await findDone($, facts)
  const loose = await findLoose($, facts)
  const where = changes.length === 0 && loose.length === 0 ? [handbackTexts.nothingDone] : []
  if (stands !== null && session.branch !== null) {
    where.push('', (stands ? handbackTexts.onBranch : handbackTexts.gone)(session.branch))
  }
  return part(headings.done, [...changes, ...where, ...loose.flatMap((one) => (changes.length === 0 ? [one] : ['', one])), '', handbackTexts.files(folder, isPlanning(work, session.name))])
}

/** How each requirement was shown to hold that was, whole. */
const kindsIn = (judged: readonly Judged[]) =>
  judged.flatMap(({ requirement: { kind }, state, isForLook }) => (state === 'proven' && !isForLook ? [kind] : []))

/** What the project's own checks said last in this session, and how many changes came since, or `null` where they did not run. */
function findGate({ lines, session }: EndFacts) {
  const gate = lines.filter((one) => isOfKind(one, 'gateRan')).findLast((one) => one.session === session.name)
  if (gate === undefined) return null
  const later = lines.slice(lines.indexOf(gate) + 1)
  // One undo has a line for each commit it took back.
  return { gate, since: landingsIn(later).length + new Set(undosIn(later).map(({ revert }) => revert)).size }
}

/** The same in words, or nothing in a session without a branch, which builds nothing they could look at. */
function sayGate(facts: EndFacts): readonly string[] {
  const found = findGate(facts)
  if (found === null) return facts.session.branch === null ? [] : [handbackTexts.noGate]
  return [handbackTexts.gate(found.gate) + (found.since === 0 ? '' : ` ${handbackTexts.sinceGate(found.since)}`)]
}

/** Whether another agent has read the plan. The one that reads the note has read none. Its item is the session. */
async function isPlanRead($: EngineInterface, folder: string, session: Session): Promise<boolean> {
  const { items } = await readEntries($, agentsFolder(folder), asHelper)
  return items.some(({ value: { session: own, item, job, report } }) => own === session.name && item !== own && job === 'read-plan' && report !== null)
}

async function checksOf($: EngineInterface, facts: EndFacts): Promise<string> {
  const { folder, work, session } = facts
  if (isPlanning(work, session.name)) {
    return part(headings.checked, [handbackTexts.nothingBuilt, (await isPlanRead($, folder, session)) ? handbackTexts.planRead : handbackTexts.noReader])
  }
  const all = await judge($, facts)
  const own = ofSession(all, session.name)
  const kinds = kindsIn(own)
  const held = own.filter(({ state, isForLook }) => state === 'proven' && !isForLook).map(({ requirement }) => requirement.statement)
  const forLook = own.filter(({ isForLook }) => isForLook).map(({ requirement }) => line(requirement.statement))
  const shown = kinds.length === 0 ? (forLook.length === 0 ? [handbackTexts.noneShown] : []) : [handbackTexts.shown(count(kinds))]
  const said = [...shown, ...held.map(line)]
  if (forLook.length > 0) said.push(...(shown.length === 0 ? [] : ['']), `${handbackTexts.forLook(forLook.length)}:`, ...forLook)
  const unshown = all.filter(({ state }) => state === 'built').map(({ requirement }) => line(requirement.statement))
  if (unshown.length > 0) said.push('', handbackTexts.unshown, ...unshown)
  said.push(...sayGate(facts).flatMap((one) => ['', one]))
  said.push(...(await sayReaders($, facts)).flatMap((one) => ['', one]))
  return part(headings.checked, said)
}

/** Who read the work besides whoever built it, in one sentence, or none where nobody did, which `unread` names. */
async function sayReaders($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const atLast = await countLastReaders($, facts)
  if (atLast > 0) return [handbackTexts.readAtLast(atLast)]
  const readers = await countReaders($, facts)
  return readers > 0 ? [handbackTexts.readBy(readers)] : []
}

/** How many read or tried out something of this session and had their report accepted, or 0 where a file of it cannot be read. */
async function countReaders($: EngineInterface, { folder, session }: EndFacts): Promise<number> {
  if ((session.stages ?? []).length === 0) return 0
  try {
    const { readings, session: read } = await readStand($, folder)
    return new Set(readings.filter(({ stage }) => read.stages?.includes(stage)).map(({ reader }) => reader)).size
  } catch (error) {
    if (error instanceof FileShut) return 0
    throw error
  }
}

async function describeYours($: EngineInterface, facts: EndFacts): Promise<string> {
  const lines = [...(await findYours($, facts)), ...(await findUpdates($, facts))]
  return part(headings.yours, lines.length === 0 ? [handbackTexts.nothingYours] : lines)
}

async function findYours($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { work, session, next } = facts
  const { items, unreadable } = await readStanding($, facts)
  const theirs = sortEntries(items)
    .waiting.filter(({ holder }) => holder === 'person')
    .map((entry) => (next === null && outlives(entry) ? handbackTexts.listedYours(entry.text, entry.kind === 'question', leftName(work.name, entry.id)) : line(entry.text)))
  const lines = [...unreadable.map(nameFile), ...theirs, ...(await sayPages($, facts))]
  if (await isToMerge($, facts)) lines.push(handbackTexts.toMerge(session.branch ?? '', session.base ?? '', next?.name ?? null))
  return lines
}

/** The pages of the work that still wait for the person, each with its questions that are no entry of the ledger, which names every other. */
export async function sayPages($: EngineInterface, { call, folder, work, session, next }: EndFacts): Promise<readonly string[]> {
  const [open, { items, unreadable }] = await Promise.all([readOpen($, call, work.name), findWaiting($, folder, work.sessions.map(({ name }) => name))])
  const pages = await Promise.all(
    items.map(async (page) => {
      const left = (await stillOpen($, folder, page, open)).flatMap(({ entry, question }) => (typeof entry !== 'string' && typeof question === 'string' ? [question] : []))
      if (left.length === 0) return []
      // A later round that was not published leaves the link at an earlier one, and no file says so.
      const file = page.link !== null && page.round === 1 ? null : await findPageFile($, call.place, work.name, page)
      const waits = statusTexts.pageWaits(left.length, page.link, file, { isHere: true, isOfEarlier: page.session !== session.name, isWhole: true, mayBeAnswered: true })
      return [handbackTexts.page(waits, left, next === null)]
    }),
  )
  return [...unreadable.map((file) => short.line(nameFile(file))), ...pages.flat()]
}

/** Whether the session's own branch stands with a change on it, which the person may want in the branch it was cut from. */
async function isToMerge($: EngineInterface, facts: EndFacts): Promise<boolean> {
  const { own, takenBack } = changesOf(facts)
  const { branch, base } = facts.session
  if (branch === null || base === null) return false
  return (own.length + takenBack.length > 0 || (await findUnrecorded($, facts)).length > 0) && (await hasBranch($, facts)) === true
}

/**
 * The open entries of the ledger in the words the person reads. What was proposed to save in a plan is over with the work,
 * also where the person was asked about it.
 */
async function readStanding($: EngineInterface, { call, work, next }: EndFacts): Promise<Gathered<LedgerEntry>> {
  const { items, unreadable } = await readOpen($, call, work.name)
  const standing = items.filter((entry) => next !== null || !isSavingsProposal(entry))
  return { items: standing.map((entry) => ({ ...entry, text: plainText(entry) })), unreadable }
}

/** How updates come by themselves, at the first end on this computer alone, and not where they do already. */
export async function findUpdates($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { call, work, session } = facts
  const { items: works } = await findAllWorks($, call.place.roots)
  const isFirst =
    !isBetween(facts) &&
    works.every((one) =>
      one.sessions.every(({ name, end }) => end === null || (one.name === work.name && name === session.name)),
    )
  return isFirst && !(await areUpdatesOn($)) ? [handbackTexts.updates[await findWay($)]] : []
}

/**
 * Whether new versions come by themselves, as Claude Code decides it: by `autoUpdate` at the marketplace in the settings,
 * else in its own list of marketplaces, else not (https://code.claude.com/docs/en/plugins/loading, "Which marketplaces and
 * plugins auto-update"). Where that cannot be read they are told how, which costs a sentence alone.
 */
async function areUpdatesOn($: EngineInterface): Promise<boolean> {
  try {
    // An installed copy lies in `<plugins>/cache/<marketplace>/<plugin>/<version>`, and one loaded for a session anywhere.
    const [, plugins, marketplace = 'orchestra'] = /^(.*)\/cache\/([^/]+)\/[^/]+\/[^/]+$/.exec($.plugin.root.replaceAll('\\', '/')) ?? []
    const switchIn = (list: unknown): unknown => (list as Partial<Record<string, { readonly autoUpdate?: unknown } | null>> | null | undefined)?.[marketplace]?.autoUpdate
    const set = switchIn(await $.settings.read({ key: 'extraKnownMarketplaces' }))
    if (typeof set === 'boolean' || plugins === undefined) return set === true
    return switchIn(JSON.parse(await $.fs.read(`${plugins}/known_marketplaces.json`))) === true
  } catch {
    return false
  }
}

/** Where the person can change a setting of Claude Code's, by what this session is drawn on. */
export async function findWay($: EngineInterface): Promise<'app' | 'terminal' | 'either'> {
  const surfaces = await $.session.surfaces()
  if (surfaces.includes('desktop')) return 'app'
  return surfaces.includes('terminal') ? 'terminal' : 'either'
}

async function describeLeft($: EngineInterface, facts: EndFacts): Promise<string> {
  const lines = await listLeft($, facts)
  const none = facts.next === null ? handbackTexts.nothingLeft : handbackTexts.nothingBeside
  return part(headings.left, lines.length === 0 ? [none] : lines)
}

/** Whether the item was given up, or nothing of what it was to meet is wanted any more. */
function isLeftOut({ dropped, requirements }: PlannedItem, plan: Plan | null): boolean {
  const isOut = (id: string): boolean =>
    plan?.requirements?.some((one) => one.id === id && (one.dropped !== undefined || one.notBuilt !== undefined)) === true
  return dropped !== undefined || (requirements.length > 0 && requirements.every(isOut))
}

/** All that is left of the work, for either version to word: the entries of the ledger, the reports, and what agents left. */
async function findAllLeft($: EngineInterface, facts: EndFacts) {
  const { call, folder, work, session, plan, next } = facts
  const [ledger, closed, turnedDown, unlanded, agents, unread, untried] = await Promise.all([
    readStanding($, facts),
    findClosedByWord($, facts),
    findTurnedDown($, facts),
    askOrNull(call, unlandedWork($, call, work.name)),
    readEntries($, agentsFolder(folder), asHelper),
    findUnread($, { folder, work: work.name, session }),
    findUntried($, facts),
  ])
  const isSession = (holder: string | undefined): boolean => plan?.sessions.some(({ name }) => name === holder) === true
  const { waiting, letStand, ownFaults } = sortEntries(ledger.items)
  const entries = waiting
    // An agent that waits to start, and a path an agent held, end with the session.
    .filter(({ kind, holder }) => holder !== 'person' && kind !== 'claim' && !agentKinds.includes(kind))
    // Once the work has ended, nobody waits for an action or for an agent's question any more.
    .filter((entry) => next !== null || outlives(entry))
    // A session of a work that has ended comes no more.
    .map((entry) => (next === null && isSession(entry.holder) ? { ...entry, holder: 'coordinator' } : entry))
  const recordOf = (agent: string | null): Helper | undefined => agents.items.find(({ value }) => value.name === agent)?.value
  const itemOf = (agent: string | null): Parameters<typeof handbackTexts.agent>[1] => {
    const item = plan?.items?.find(({ id }) => id === recordOf(agent)?.item)
    if (item === undefined) return null
    return { title: item.title, isLeftOut: isLeftOut(item, plan), hasLanded: item.landed !== undefined }
  }
  return {
    ...{ entries, closed, turnedDown, ownFaults, untried, unlanded, recordOf, itemOf, isSession },
    byPerson: letStand.filter(({ holder }) => holder !== nobody),
    byClaude: letStand.filter(({ holder }) => holder === nobody),
    unread: unread.items,
    copies: (facts.stays ?? []).filter(({ agent }) => unlanded?.some((one) => one.agent === agent) !== true),
    unreadable: [...ledger.unreadable, ...unread.unreadable],
  }
}

async function listLeft($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { folder, work, session, next } = facts
  const { entries, byPerson, byClaude, ownFaults, closed, turnedDown, untried, unread, unlanded, copies, recordOf, itemOf, unreadable, isSession } = await findAllLeft($, facts)
  const lines = entries.map(({ id, text, holder }) =>
    next === null
      ? handbackTexts.listed(text, holder === 'coordinator' ? null : holder, leftName(work.name, id))
      : handbackTexts.held(text, holder, isSession(holder)),
  )
  const nameOf = ({ id, text }: LedgerEntry): string => (next === null ? handbackTexts.listed(text, null, leftName(work.name, id)) : line(text))
  const kept = [
    ...(byPerson.length === 0 ? [] : [handbackTexts.letStand(byPerson.length, byPerson.map(nameOf))]),
    ...(closed.length === 0 ? [] : [handbackTexts.allClosedByWord(closed.map(({ text }) => text))]),
    ...(turnedDown.length === 0 ? [] : [handbackTexts.turnedDown(turnedDown, next === null)]),
    ...(byClaude.length === 0 ? [] : [handbackTexts.leftOutside(byClaude.map(nameOf), next === null)]),
    ...(ownFaults.length === 0 ? [] : [handbackTexts.ownFaults(ownFaults.length, ownFaults.map(nameOf))]),
  ]
  // What the person or somebody outside took over is left for as long as its step in the ledger is open.
  const carried = (await judge($, facts))
    .filter(({ requirement, state }) => state === 'carried' && isSession(requirement.carried?.holder))
    .map(({ requirement: { statement, carried: to } }) => handbackTexts.held(statement, to?.holder ?? '', true))
  const trees = unlanded?.map((one) =>
    [
      handbackTexts.agent(one, itemOf(one.agent)),
      handbackTexts.stays(recordOf(one.agent)?.keptAt !== undefined),
      ...(next === null && one.branch !== null ? [handbackTexts.branch(one.branch, one.commit !== null)] : []),
    ].join(' '),
  )
  // The next one stands under how it goes on, and in a session that only plans each stands under what was done.
  const planned =
    next === null || isPlanning(work, session.name)
      ? []
      : plannedIn(facts)
          .filter(({ name }) => name !== next.name)
          .map(({ name, builds }) => handbackTexts.session(name, builds, null))
  // Orchestra's own sentences, where Git's words or a list may stand on lines below, which belong to the same entry.
  const stays = copies.map(({ agent, text }) => handbackTexts.copy(itemOf(agent), text.replaceAll('\n', '\n  ')))
  const reports = unread.map(({ name, round }) => handbackTexts.notLookedAt(name, reportPage(folder, name, round)))
  const left = [
    ...[...lines, ...kept, ...reports, ...untried.flatMap(({ shut }) => shut), ...untried.flatMap((one) => one.lines)],
    ...[...carried, ...(trees ?? [handbackTexts.unknownWork]), ...stays, ...planned],
  ]
  return [...unreadable.map(nameFile), ...left]
}

/** What matters less stands behind. What nobody weighed may matter, so it stands before what somebody called small. */
const weights: readonly LedgerEntry['class'][] = ['important', undefined, 'minor', 'optional']
const byWeight = (one: LedgerEntry, other: LedgerEntry): number => weights.indexOf(one.class) - weights.indexOf(other.class)

/**
 * The findings that this session closed on the person's word, what matters most first. One that they were asked
 * about by itself is a question by then, and what was found of the plan or proposed to save was never in the result.
 */
async function findClosedByWord($: EngineInterface, { folder, session }: EndFacts): Promise<readonly LedgerEntry[]> {
  const { items } = await readLines($, ledgerFolder(folder), asLedgerLine)
  return closedAs('ruled', items, session)
    .toSorted(byWeight)
    .map((entry) => ({ ...entry, text: plainText(entry) }))
}

/** The findings on the result that this session closed so, as they stood, each with the reason of its close. */
const closedAs = (how: string, lines: readonly LedgerLine[], session: Session): readonly (LedgerEntry & { readonly reason: string })[] => {
  const isInWindow = isWithin(session)
  return lines
    .flatMap((line, at) =>
      line.event === 'close' && line.how === how && isInWindow(line)
        ? openEntries(lines.slice(0, at)).filter(({ id }) => id === line.id).map((entry) => ({ ...entry, reason: line.evidence }))
        : [],
    )
    .filter((entry) => entry.kind === 'finding' && !isPlanPoint(entry) && !isSavingsProposal(entry))
}

/**
 * What agents found in work of the coordinator's own and it closed as no fault on its own word: no accepted check says
 * anything of it. A suggestion claims no fault. What the reader of a part found is about that part, and any other about all.
 */
async function findTurnedDown($: EngineInterface, facts: EndFacts): Promise<Parameters<typeof handbackTexts.turnedDown>[0]> {
  const { folder, session, plan } = facts
  const made = changesOf(facts).own.flatMap(({ agent, item }) => (agent === null ? [item] : []))
  if (made.length === 0) return []
  const { items } = await readLines($, ledgerFolder(folder), asLedgerLine)
  const closed = closedAs('not a defect', items, session).filter((entry) => entry.from !== undefined && entry.class !== 'optional')
  if (closed.length === 0) return []
  const [filed, agents] = await Promise.all([readFiled($, folder), readEntries($, agentsFolder(folder), asHelper)])
  const weigh = weighing({ ...filed, lines: items })
  const isOwn = ({ item, stage, from = '' }: LedgerEntry): boolean => {
    const reader = agents.items.find(({ value }) => value.name === from.split(' ')[0])?.value
    const about = item ?? (stage === undefined ? undefined : reader?.item)
    const part = plan?.items?.find((one) => one.id === about && !isStage(one))
    return part === undefined || made.includes(part.id)
  }
  return closed.filter((entry) => isOwn(entry) && weigh(entry.id).newest === undefined).map((entry) => ({ text: plainText(entry), reason: entry.reason }))
}

/**
 * What the agents of the session could not check, by their accepted reports: a line for what the last one of an agent
 * names, and one for what only those before it do, with the pages that hold it and the files that cannot be read. A
 * judgement takes in the rounds before it that nobody judged.
 */
async function findUntried($: EngineInterface, { folder, session, lines }: EndFacts) {
  // Of a report that was judged twice the later word counts.
  const judged = new Map(
    lines
      .filter((one) => isOfKind(one, 'judged'))
      .filter((one) => one.session === session.name)
      .map((one) => [`${one.agent} ${String(one.round)}`, one]),
  )
  const all = [...judged.values()]
  const said = [...new Set(all.map(({ agent }) => agent))].map(async (agent) => {
    const own = all.filter((one) => one.agent === agent).sort((one, other) => other.round - one.round)
    // The newest first.
    const rounds = own.flatMap(({ round, verdict }, index) =>
      verdict === 'accepted' ? Array.from({ length: round - (own[index + 1]?.round ?? 0) }, (_, back) => round - back) : [],
    )
    const read = await Promise.all(rounds.map((round) => readJson($, reportFile(folder, agent, round), asReport)))
    const found = untriedIn(read.flatMap((one) => (one.kind === 'found' ? [one.value] : [])))
    const pageOf = (round = 0): string => reportPage(folder, agent, round)
    const last = found.find(({ round }) => round === rounds[0])
    const before = found.filter((one) => one !== last)
    const count = before.reduce((sum, one) => sum + one.count, 0)
    const pages = [...before.map(({ round }) => round).reverse(), rounds[0]].map(pageOf)
    return {
      shut: read.flatMap((one) => (one.kind === 'unreadable' ? [nameFile(one.file)] : [])),
      pages: count === 0 ? [pageOf(last?.round)] : pages,
      lines: [
        ...(last === undefined ? [] : [handbackTexts.untried(agent, last.count, pageOf(last.round))]),
        ...(count === 0 ? [] : [handbackTexts.untriedBefore(agent, count, pages)]),
      ],
    }
  })
  return Promise.all(said)
}

/** What the session changed in the plan. */
async function findAmended($: EngineInterface, { folder, work, session }: EndFacts) {
  const { items, unreadable } = await readLines($, amendmentsFile(folder), asAmendment)
  // Those of a session that only plans repaired drafts, before the person approved the plan as it stands.
  return { own: isPlanning(work, session.name) ? [] : items.filter(isWithin(session)), unreadable }
}

async function describeAmended($: EngineInterface, facts: EndFacts): Promise<string | null> {
  const { own, unreadable } = await findAmended($, facts)
  const lines = [...unreadable.map(nameFile), ...own.map(handbackTexts.amended)]
  return lines.length === 0 ? null : part(headings.amended, lines)
}

const isWithin =
  ({ start, end }: Session) =>
  ({ at }: { readonly at: string }): boolean =>
    Date.parse(at) >= Date.parse(start) && (end === null || Date.parse(at) <= Date.parse(end))

/**
 * What was noted as done without being asked, and behind it each saving that Claude applied by itself, whose place is the
 * ledger alone. A ledger that cannot be read is named with what is left.
 */
async function findUnasked($: EngineInterface, facts: EndFacts): Promise<readonly string[]> {
  const { items } = await readLines($, ledgerFolder(facts.folder), asLedgerLine)
  const proposed = items.flatMap((one) => (one.event === 'open' && isSavingsProposal(one) ? [one.id] : []))
  const applied = items.filter(isWithin(facts.session)).flatMap((one) =>
    one.event === 'close' && one.how === 'not a defect' && proposed.includes(one.id) ? (/^applied: *(\S.*)$/is.exec(one.evidence)?.[1] ?? []) : [],
  )
  return [...notesOf(facts, 'unasked'), ...applied]
}

async function describeUnasked($: EngineInterface, facts: EndFacts): Promise<string | null> {
  return listOf(headings.unasked, await findUnasked($, facts))
}

/** The session's entries of one kind that nothing replaced. */
const notesOf = ({ lines, session }: EndFacts, kind: 'unasked' | 'by-hand'): readonly string[] =>
  standingNotes(lines, session.name)
    .filter(({ note }) => note === kind)
    .map(({ text }) => text)

const listOf = (heading: string, texts: readonly string[]): string | null => (texts.length === 0 ? null : part(heading, texts.map(line)))

/**
 * The heading under which Claude writes the playback, where the person had read no reply before the work was opened, or where
 * nothing says whether they had. A playback belongs to the first conversation of the work's first session, so none of a later
 * one has it. Whoever typed `end` reads this answer as it stands.
 */
async function askPlayback($: EngineInterface, { call, work }: EndFacts): Promise<string | null> {
  if (call.caller !== 'coordinator' || work.sessions.flatMap(({ conversations }) => conversations).length > 1) return null
  const { value: hadReplied = false } = await $.state.get({ plugin: 'orchestra', key: 'hadReplied' })
  return hadReplied ? null : `${short.playback}\n${handbackTexts.playback(await isByScript($))}`
}

function nextOf({ call, next }: EndFacts): string | null {
  if (next === null) return null
  return part(headings.next, [handbackTexts.next(next.name, next.builds ?? null), '', handbackTexts.fromPhone(folderOf(call))])
}

const folderOf = ({ place }: EndFacts['call']): string => place.workspace.split('/').at(-1) ?? ''
