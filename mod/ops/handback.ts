// The parts of the handback, the reply that closes a session: five that always stand, three that stand where they have
// something to name, and last how the next session begins.
import type { EngineInterface } from 'claude-code'
import { minutesBetween } from '../core/holder.ts'
import { standingNotes } from '../core/noted.ts'
import { agentsFolder, amendmentsFile } from '../core/paths.ts'
import { asAmendment, asHelper, isOfKind, type Plan } from '../core/records.ts'
import type { RequirementState } from '../core/requirement-table.ts'
import type { EndFacts, EndPart } from '../core/types.ts'
import { readOpen } from '../io/ledger.ts'
import { readEntries, readLines } from '../io/store.ts'
import { unlandedWork } from '../io/unlanded.ts'
import { nameFile } from '../io/work.ts'
import { findAllWorks } from '../io/works.ts'
import { listBranches } from '../io/workspace.ts'
import { handbackSteps, handbackTexts } from '../text/handback.ts'
import { unlandedTexts } from '../text/unlanded-section.ts'
import { agentKinds } from './agents-section.ts'
import { readTable } from './plan-show.ts'
import { type Landed, landingsIn, leadOf, undosIn } from './undo-parts.ts'

const { headings, line, part } = handbackTexts

export function handbackParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => outcomeOf($, facts) },
    { kind: 'section', name: handbackSteps.done, text: (facts) => describeDone($, facts) },
    { kind: 'section', name: handbackSteps.checked, text: (facts) => checksOf($, facts) },
    { kind: 'section', name: handbackSteps.yours, text: (facts) => describeYours($, facts) },
    { kind: 'section', name: handbackSteps.left, text: (facts) => describeLeft($, facts) },
    { kind: 'section', name: handbackSteps.amended, text: (facts) => describeAmended($, facts) },
    {
      kind: 'section',
      name: handbackSteps.unasked,
      text: (facts) => Promise.resolve(notesOf(facts, 'unasked', headings.unasked)),
    },
    {
      kind: 'section',
      name: handbackSteps.byHand,
      text: (facts) => Promise.resolve(notesOf(facts, 'by-hand', headings.byHand)),
    },
    { kind: 'section', name: handbackSteps.next, text: (facts) => Promise.resolve(nextOf(facts)) },
  ]
}

type Requirement = NonNullable<Plan['requirements']>[number]
interface Judged {
  readonly requirement: Requirement
  readonly state: RequirementState
}

/** The person ended the work here, in this call or in the one whose handback is given again. */
const isStopped = ({ endsWork, work }: EndFacts): boolean => endsWork !== null || work.end?.how === 'stopped'

/** The person ended the work between two sessions, when the last one was handed back long ago. */
const isBetween = ({ endsWork, session }: EndFacts): boolean => endsWork !== null && session.end !== null

/**
 * Each requirement with its state. What was passed on to a session of the plan is open again where the person ended the
 * work, since that session never comes.
 */
async function judge($: EngineInterface, facts: EndFacts): Promise<readonly Judged[]> {
  const { folder, plan, work } = facts
  if (plan === null) return []
  const isLost = ({ carried }: Requirement): boolean =>
    isStopped(facts) && plan.sessions.some(({ name }) => name === carried?.holder)
  return (await readTable($, folder, work, plan)).map(({ requirement, state }) => ({
    requirement,
    state: state === 'carried' && isLost(requirement) ? 'open' : state,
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
    if (own.length > 0) lines.push(handbackTexts.states(count(own.map(({ state }) => state))))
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
  // An undo of a change in several commits has a line for each of them. Two lines edited by hand may lead to one another.
  const stands = (commit: string, passed: readonly string[] = []): boolean =>
    passed.includes(commit) ||
    !undos.some(({ landing, revert }) => landing === commit && stands(revert, [...passed, commit]))
  const landings = landingsIn(lines)
  const mine = lines.filter((one) => one.session === session.name)
  const landed = landingsIn(mine)
  const undone = undosIn(mine).map(({ landing }) => leadOf(landings, undos, landing)?.landed)
  return {
    own: landed.filter(({ commit }) => stands(commit)),
    takenBack: landings.filter((one) => undone.includes(one) && !landed.includes(one) && !stands(one.commit)),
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

/** Whether the session's own branch stands, or `null` where it has none and where Git gave no list. The sweep has run by now. */
async function hasBranch($: EngineInterface, { call, session }: EndFacts): Promise<boolean | null> {
  if (session.branch === null) return null
  const listed = await askOrNull(call, listBranches($, call.place.workspace))
  // A repository with a session's work has a branch, so an empty list is none that Git gave.
  if (listed === null || listed.branches.length === 0) return null
  return listed.branches.includes(session.branch)
}

const plannedIn = ({ plan }: EndFacts): Plan['sessions'] => (plan?.sessions ?? []).filter(({ state }) => state === 'planned')

async function describeDone($: EngineInterface, facts: EndFacts): Promise<string> {
  const { folder, work, session, plan } = facts
  const { own, takenBack } = changesOf(facts)
  const items = plan?.items ?? []
  const byItem = (landings: readonly Landed[], say: typeof handbackTexts.change): readonly string[] =>
    [...new Set(landings.map(({ item }) => item))].map((id) =>
      say(items.find((item) => item.id === id)?.title ?? null, [
        ...new Set(landings.filter(({ item }) => item === id).flatMap(({ paths }) => paths)),
      ]),
    )
  const isPlanSession = session.name === `${work.name}-plan`
  const changes = [...byItem(own, handbackTexts.change), ...byItem(takenBack, handbackTexts.takenBack)]
  if (isPlanSession) {
    for (const { name, builds, specification } of plannedIn(facts)) {
      changes.push(handbackTexts.session(name, builds, specification === null ? null : `${folder}/${specification}`))
    }
  } else if (session.branch === null && changes.length === 0) {
    // Nothing lands where the session has no branch, so what was planned and proven says what was made.
    const proven = ofSession(await judge($, facts), session.name).flatMap(({ requirement: { id }, state }) =>
      state === 'proven' ? [id] : [],
    )
    const made = items.filter(({ requirements }) => requirements.some((id) => proven.includes(id)))
    changes.push(...made.map(({ title, paths }) => handbackTexts.change(title, paths)))
  }
  const where: string[] = []
  if (changes.length === 0) where.push(handbackTexts.nothingDone)
  else if (session.branch !== null) {
    const stands = await hasBranch($, facts)
    if (stands !== null) where.push('', (stands ? handbackTexts.onBranch : handbackTexts.gone)(session.branch))
  }
  return part(headings.done, [...changes, ...where, '', handbackTexts.files(folder, isPlanSession)])
}

async function checksOf($: EngineInterface, facts: EndFacts): Promise<string> {
  const { session, lines } = facts
  const all = await judge($, facts)
  const kinds = ofSession(all, session.name).flatMap(({ requirement: { kind, evidence = [] }, state }) => {
    const shown = kind ?? evidence.at(-1)?.kind
    return state === 'proven' && shown !== undefined ? [shown] : []
  })
  const said = [kinds.length === 0 ? handbackTexts.noneShown : handbackTexts.shown(count(kinds))]
  const unshown = all.filter(({ state }) => state === 'built')
  if (unshown.length > 0) {
    said.push('', handbackTexts.unshown, ...unshown.map(({ requirement }) => line(requirement.statement)))
  }
  const gate = lines.filter((one) => isOfKind(one, 'gateRan')).findLast((one) => one.session === session.name)
  if (gate !== undefined) {
    const later = lines.slice(lines.indexOf(gate) + 1)
    // One undo has a line for each commit it took back.
    const count = landingsIn(later).length + new Set(undosIn(later).map(({ revert }) => revert)).size
    said.push('', handbackTexts.gate(gate) + (count === 0 ? '' : ` ${handbackTexts.sinceGate(count)}`))
  }
  // A session without a branch builds nothing that the project's checks could look at.
  else if (session.branch !== null) said.push('', handbackTexts.noGate)
  if (session.way === 'quick') said.push('', handbackTexts.noReader)
  return part(headings.checked, said)
}

async function describeYours($: EngineInterface, facts: EndFacts): Promise<string> {
  const { call, work, session, next } = facts
  const { items, unreadable } = await readOpen($, call, work.name)
  const theirs = items.filter(({ holder }) => holder === 'person').map(({ text }) => line(text))
  const lines = [...unreadable.map(nameFile), ...theirs]
  const { own, takenBack } = changesOf(facts)
  const { branch, base } = session
  if (branch !== null && base !== null && own.length + takenBack.length > 0 && (await hasBranch($, facts)) === true) {
    lines.push(handbackTexts.toMerge(branch, base, next?.name ?? null))
  }
  const { items: works } = await findAllWorks($, call.place.roots)
  const isFirst =
    !isBetween(facts) &&
    works.every((one) =>
      one.sessions.every(({ name, end }) => end === null || (one.name === work.name && name === session.name)),
    )
  if (isFirst) lines.push(await updatesWay($))
  return part(headings.yours, lines.length === 0 ? [handbackTexts.nothingYours] : lines)
}

/** How automatic updates are turned on, by what this session is drawn on. */
async function updatesWay($: EngineInterface): Promise<string> {
  const surfaces = await $.session.surfaces()
  const { app, terminal, either } = handbackTexts.updates
  if (surfaces.includes('desktop')) return app
  return surfaces.includes('terminal') ? terminal : either
}

async function describeLeft($: EngineInterface, facts: EndFacts): Promise<string> {
  const { call, folder, work, plan, next } = facts
  const [ledger, unlanded, agents, now] = await Promise.all([
    readOpen($, call, work.name),
    askOrNull(call, unlandedWork($, call, work.name)),
    readEntries($, agentsFolder(folder), asHelper),
    $.clock.now(),
  ])
  const isSession = (holder: string | undefined): boolean => plan?.sessions.some(({ name }) => name === holder) === true
  const entries = ledger.items
    // An agent that waits to start, and a path an agent held, end with the session.
    .filter(({ kind, holder }) => holder !== 'person' && kind !== 'claim' && !agentKinds.includes(kind))
    .map(({ text, holder }) => handbackTexts.held(text, holder, isSession(holder)))
  // What the person or somebody outside took over is left for as long as its step in the ledger is open.
  const carried = (await judge($, facts))
    .filter(({ requirement, state }) => state === 'carried' && isSession(requirement.carried?.holder))
    .map(({ requirement: { statement, carried: to } }) => handbackTexts.held(statement, to?.holder ?? '', true))
  const trees = unlanded?.map(({ at, ...one }) => {
    const isKept = agents.items.some(({ value }) => value.name === one.agent && value.keptAt !== undefined)
    return [
      handbackTexts.agent(unlandedTexts.line({ ...one, age: at === null ? null : minutesBetween(Date.parse(at), now) })),
      handbackTexts.stays(isKept),
      ...(next === null && one.branch !== null ? [handbackTexts.branch(one.branch, one.commit !== null)] : []),
    ].join(' ')
  })
  // None of them comes where the person ended the work.
  const planned = next === null ? [] : plannedIn(facts).map(({ name, builds }) => handbackTexts.session(name, builds, null))
  const stays = (facts.stays ?? [])
    .filter(({ agent }) => unlanded?.some((one) => one.agent === agent) !== true)
    .map(({ text }) => line(text))
  const left = [...entries, ...carried, ...(trees ?? [handbackTexts.unknownWork]), ...stays, ...planned]
  const lines = [...ledger.unreadable.map(nameFile), ...left]
  return part(headings.left, lines.length === 0 ? [handbackTexts.nothingLeft] : lines)
}

async function describeAmended($: EngineInterface, { folder, session }: EndFacts): Promise<string | null> {
  const { items, unreadable } = await readLines($, amendmentsFile(folder), asAmendment)
  const from = Date.parse(session.start)
  const to = session.end === null ? Infinity : Date.parse(session.end)
  const own = items.filter(({ at }) => Date.parse(at) >= from && Date.parse(at) <= to)
  const lines = [...unreadable.map(nameFile), ...own.map(handbackTexts.amended)]
  return lines.length === 0 ? null : part(headings.amended, lines)
}

/** The session's entries of one kind that nothing replaced, or `null` where it has none. */
function notesOf({ lines, session }: EndFacts, kind: 'unasked' | 'by-hand', heading: string): string | null {
  const noted = standingNotes(lines, session.name).filter(({ note }) => note === kind)
  return noted.length === 0 ? null : part(heading, noted.map(({ text }) => line(text)))
}

function nextOf({ next }: EndFacts): string | null {
  return next === null
    ? null
    : part(headings.next, [handbackTexts.next(next.name, next.builds ?? null), '', handbackTexts.fromPhone])
}
