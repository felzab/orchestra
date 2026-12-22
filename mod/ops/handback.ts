// The parts of the handback, the reply that closes a session: five that always stand, three that stand where they have
// something to name, and last how the next session begins.
import type { EngineInterface } from 'claude-code'
import { minutesBetween } from '../core/holder.ts'
import { standingNotes } from '../core/noted.ts'
import { agentsFolder, amendmentsFile } from '../core/paths.ts'
import { asAmendment, asHelper, isOfKind, type Plan } from '../core/records.ts'
import { type RequirementState, stateOf } from '../core/requirement-table.ts'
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
import { landingsIn, leadOf, undosIn } from './undo-parts.ts'

const { headings, line, part } = handbackTexts

export function handbackParts($: EngineInterface): readonly EndPart[] {
  return [
    { kind: 'section', name: handbackSteps.outcome, text: (facts) => Promise.resolve(outcomeOf(facts)) },
    { kind: 'section', name: handbackSteps.done, text: (facts) => describeDone($, facts) },
    { kind: 'section', name: handbackSteps.checked, text: (facts) => Promise.resolve(checksOf(facts)) },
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

/**
 * Each requirement with its state. What was passed on to a session of the plan is open again where the person ended the
 * work, since that session never comes.
 */
function judge(facts: EndFacts): readonly Judged[] {
  const { plan, work } = facts
  const isLost = ({ carried }: Requirement): boolean =>
    isStopped(facts) && plan?.sessions.some(({ name }) => name === carried?.holder) === true
  return (plan?.requirements ?? []).map((requirement) => {
    const state = stateOf(requirement, plan?.items ?? [], work.sessions)
    return { requirement, state: state === 'carried' && isLost(requirement) ? 'open' : state }
  })
}

/** Those of one session. A requirement that names none is from a plan that has no sessions, so it is this one's. */
const ofSession = (all: readonly Judged[], session: string): readonly Judged[] =>
  all.filter(({ requirement }) => (requirement.session ?? session) === session)

/** How often each value stands in the list, in the order they first come. */
function count<T>(values: readonly T[]): readonly (readonly [T, number])[] {
  return [...new Set(values)].map((one) => [one, values.filter((value) => value === one).length] as const)
}

function outcomeOf(facts: EndFacts): string {
  const { work, session, plan, next } = facts
  const all = judge(facts)
  const own = ofSession(all, session.name)
  const lines: string[] = []
  // The work can also be ended between two sessions, when the last one was handed back long ago.
  if (facts.endsWork === null || session.end === null) {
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

async function describeDone($: EngineInterface, facts: EndFacts): Promise<string> {
  const { call, folder, session, plan, lines } = facts
  const landings = landingsIn(lines)
  const undos = undosIn(lines)
  // A landing stands where none or an even number of undos lead back to it.
  const stands = (commit: string): boolean =>
    undos.filter(({ revert }) => leadOf(landings, undos, revert)?.landed.commit === commit).length % 2 === 0
  const own = landingsIn(lines.filter((one) => one.session === session.name)).filter(({ commit }) => stands(commit))
  const items = plan?.items ?? []
  const titleOf = (id: string | null): string | null => items.find((item) => item.id === id)?.title ?? null
  const changes =
    own.length > 0
      ? [...new Set(own.map(({ item }) => item))].map((id) =>
          handbackTexts.change(titleOf(id), [
            ...new Set(own.filter(({ item }) => item === id).flatMap(({ paths }) => paths)),
          ]),
        )
      : session.branch === null
        ? // Nothing lands where the session has no branch, so what was planned and proven says what was made.
          items
            .filter(({ requirements }) =>
              ofSession(judge(facts), session.name).some(
                ({ requirement, state }) => state === 'proven' && requirements.includes(requirement.id),
              ),
            )
            .map(({ title, paths }) => handbackTexts.change(title, paths))
        : []
  const where: string[] = []
  if (changes.length === 0) where.push(handbackTexts.nothingDone)
  else if (session.branch !== null) {
    // The sweep has run by now, and it deletes the session's own branch only once all of it is merged.
    const { branches } = await listBranches($, call.place.workspace)
    const isMerged = session.base !== null && !branches.includes(session.branch)
    where.push('', isMerged ? handbackTexts.merged(session.base) : handbackTexts.onBranch(session.branch))
  }
  return part(headings.done, [...changes, ...where, '', handbackTexts.files(folder)])
}

function checksOf(facts: EndFacts): string {
  const { session, lines } = facts
  const all = judge(facts)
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
  if (gate !== undefined) said.push('', handbackTexts.gate(gate.commit, gate.commands))
  // A session without a branch builds nothing that the project's checks could look at.
  else if (session.branch !== null) said.push('', handbackTexts.noGate)
  return part(headings.checked, said)
}

async function describeYours($: EngineInterface, { call, work, session }: EndFacts): Promise<string> {
  const { items, unreadable } = await readOpen($, call, work.name)
  const theirs = items.filter(({ holder }) => holder === 'person').map(({ text }) => line(text))
  const lines = [...unreadable.map(nameFile), ...theirs]
  const { items: works } = await findAllWorks($, call.place.roots)
  const isFirst = works.every((one) =>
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
  const { call, folder, work, next } = facts
  const [ledger, unlanded, agents, now] = await Promise.all([
    readOpen($, call, work.name),
    unlandedWork($, call, work.name),
    readEntries($, agentsFolder(folder), asHelper),
    $.clock.now(),
  ])
  const entries = ledger.items
    // An agent that waits to start, and a path an agent held, end with the session.
    .filter(({ kind, holder }) => holder !== 'person' && kind !== 'claim' && !agentKinds.includes(kind))
    .map(({ text, holder }) => handbackTexts.held(text, holder))
  // What the person or somebody outside took over stands in the ledger besides, as a step of theirs.
  const carried = judge(facts)
    .filter(({ requirement: { id }, state }) => state === 'carried' && !ledger.items.some((one) => one.requirement === id))
    .map(({ requirement: { statement, carried: to } }) => handbackTexts.held(statement, to?.holder ?? ''))
  const trees = unlanded.map(({ at, ...one }) => {
    const isKept = agents.items.some(({ value }) => value.name === one.agent && value.keptAt !== undefined)
    return [
      unlandedTexts.line({ ...one, age: at === null ? null : minutesBetween(Date.parse(at), now) }) + '.',
      handbackTexts.stays(isKept),
      ...(next === null && one.branch !== null ? [handbackTexts.branch(one.branch, one.commit !== null)] : []),
    ].join(' ')
  })
  const lines = [...ledger.unreadable.map(nameFile), ...entries, ...carried, ...trees]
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
