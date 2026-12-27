// The plan as one call of `plan` leaves it, or why the call is refused.
//
// The call is judged as a whole, by the plan it leaves, so that one call can move the requirements of an item or a session
// and give it up. It is pure: `mod/ops/plan.ts` reads what it needs and writes what it gives.
import { planTexts } from '../text/plan.ts'
import { findOpenSession } from './holder.ts'
import { isPlanning, isSessionName } from './names.ts'
import { isOneOfOnePart } from './readers.ts'
import { isElsewhere } from './ready.ts'
import type {
  Plan,
  PlannedItem,
  PlannedRequirement,
  PlannedSession,
  Precondition,
  ProofKind,
  Work,
} from './records.ts'
import type { RequirementLine } from './requirement-lines.ts'
import { readSource } from './sources.ts'

/** A requirement as `items` gives it: whole, or by its id alone. */
interface GivenRequirement {
  readonly id: string
  readonly statement?: string
  readonly source?: string
  readonly proof?: string
  readonly kind?: ProofKind
}

/** A new requirement, or by its id a standing one with what it needs. */
interface AddedRequirement extends Partial<GivenRequirement> {
  readonly needs?: readonly string[]
  /** The session to come that a new one belongs to, in place of the open one. */
  readonly session?: string
}

/** A new item, whole, or by its id a standing one with what changes. */
interface GivenItem extends Partial<Omit<PlannedItem, 'requirements' | 'landed'>> {
  readonly requirements?: readonly GivenRequirement[]
}

/** The same as the call has it, where a new requirement may stand without an id. */
interface CalledItem extends Omit<GivenItem, 'requirements'> {
  readonly requirements?: readonly Partial<GivenRequirement>[]
}

/** A new session, or by its name a standing one with what changes. */
interface GivenSession extends Partial<Omit<PlannedSession, 'number' | 'state'>> {
  readonly state?: 'dropped'
  /** The ids of requirements that are its own from now on. */
  readonly requirements?: readonly string[]
}

/** The fields of a call, each text without its secrets. */
export interface PlanCall {
  readonly requirements?: readonly AddedRequirement[]
  readonly items?: readonly CalledItem[]
  readonly context?: readonly (number | string)[]
  readonly sessions?: readonly GivenSession[]
}

/** A line of the file `from` that has no id yet. */
export interface NewLine extends RequirementLine {
  /** Its place in the file, counted from 1. */
  readonly number: number
}

/** The numbers a file gives its sentences or its rulings. */
export interface Numbers {
  readonly known: readonly number[]
  /** The sentence on why the file may hold others too, or `null`. */
  readonly shut: string | null
}

/** An id that a line of the file `from` bears already. */
export interface MetId {
  readonly id: string
  /** The line's place in the file, counted from 1. */
  readonly line: number
}

export interface PlanFacts {
  readonly work: Work
  readonly lines: readonly NewLine[]
  readonly met: readonly MetId[]
  readonly sentences: Numbers
  readonly rulings: Numbers
}

export interface PlanChange {
  readonly fields: Plan
  /** What the call did, a sentence each. */
  readonly said: readonly string[]
  /** The id of each of `facts.lines`, in their order. */
  readonly lineIds: readonly string[]
  /** Each requirement the call gives in words, new or found standing by them. */
  readonly given: readonly PlannedRequirement[]
  /** The standing items the call changed, and the requirements each held, by which the orders that are old are found. */
  readonly outdated: { readonly requirements: readonly string[]; readonly items: readonly string[] }
}

/** The plan while the call is taken, with everything found wrong. */
interface Draft {
  sessions: readonly PlannedSession[]
  requirements: readonly PlannedRequirement[]
  items: readonly PlannedItem[]
  /** The ids of those the call gives in words. */
  readonly given: string[]
  readonly faults: string[]
  readonly said: string[]
}

/** The words of a requirement beside its id, which `items` gives all or none of. */
export const words = ['statement', 'source', 'proof', 'kind'] as const

/** `old` is `null` where the work has no plan yet. */
export function changePlan(
  old: Plan | null,
  call: PlanCall,
  facts: PlanFacts,
): PlanChange | { readonly refusal: string } {
  const draft: Draft = {
    sessions: old?.sessions ?? [],
    requirements: old?.requirements ?? [],
    items: old?.items ?? [],
    given: [],
    faults: [],
    said: [],
  }
  const lineIds = addRequirements(draft, call.requirements ?? [], facts)
  changeItems(draft, addWhole(draft, call.items ?? [], facts), facts.work)
  changeSessions(draft, call.sessions ?? [], facts.work)
  tellLosses(draft, old, facts)

  const wasLater = new Set(laterNeeds(old?.requirements ?? [], facts.work).map(String))
  for (const [id, needed] of laterNeeds(draft.requirements, facts.work)) {
    if (!wasLater.has(String([id, needed]))) draft.faults.push(planTexts.needsLater(id, needed))
  }
  const marks = call.context ?? []
  for (const [index, mark] of marks.entries()) {
    const cited = typeof mark === 'number' ? { sentences: [mark] } : { rulings: [numberIn(mark)] }
    draft.faults.push(...unknownNumbers(cited, `"context[${String(index)}]"`, facts))
  }
  if (draft.faults.length > 0) return { refusal: planTexts.refused(draft.faults) }

  const context = [...new Set([...(old?.context ?? []), ...marks])]
  const { sessions, requirements, items } = draft
  const changed = (old?.items ?? []).filter(
    (item) => ordered(item) !== ordered(items.find(({ id }) => id === item.id)),
  )
  return {
    fields: { format: 1, sessions, requirements, items, ...(context.length === 0 ? {} : { context }) },
    said: marks.length === 0 ? draft.said : [...draft.said, planTexts.marked(marks)],
    lineIds,
    given: requirements.filter(({ id }) => draft.given.includes(id)),
    outdated: { requirements: changed.flatMap((item) => item.requirements), items: changed.map(({ id }) => id) },
  }
}

/**
 * Says what the call leaves that nobody asked for by name: a line with an id nobody knows, a requirement on no item any
 * more, and one that left its session or is built in a later one from the start. While a session builds, all that the person
 * asked for is due in it, what an earlier one left open too, since `end` holds it up for that. So none of it goes to a
 * later one without their word: for one that stands `settle` asks for it, and a new one names it in its source.
 */
function tellLosses(draft: Draft, old: Plan | null, { work, met }: PlanFacts): void {
  const unheld = met.filter(({ id }) => !draft.requirements.some((one) => one.id === id))
  if (unheld.length > 0) draft.said.push(planTexts.notHeld(unheld))

  const placed = new Set(draft.items.flatMap((item) => item.requirements))
  const loose = (old?.items ?? []).flatMap((item) => item.requirements).filter((id) => !placed.has(id))
  const elsewhere = elsewhereIn(draft, work)
  const left = loose.filter((id) => !elsewhere.has(id))
  // Off a landed item it could not come back, since `lateOn` takes what sits on none for something nobody has built.
  const wasBuilt = (old?.items ?? []).filter(({ landed }) => landed !== undefined)
  const offLanded = wasBuilt.map(({ id, requirements }) => ({ id, lost: requirements.filter((one) => left.includes(one)) }))
  draft.faults.push(...offLanded.filter(({ lost }) => lost.length > 0).map(({ id, lost }) => planTexts.offLanded(id, lost)))
  if (left.length > 0) draft.said.push(planTexts.onNoItem(left))

  const open = findOpenSession(work)
  const building = open === null || isPlanning(work, open.name) ? undefined : open.name
  const standing = new Map((old?.requirements ?? []).map((one) => [one.id, one]))
  const moved: { id: string; from: string; to: string }[] = []
  const later: { id: string; session: string }[] = []
  for (const { id, statement, source, session: to } of draft.requirements) {
    const before = standing.get(id)
    // One that names no session is the open one's.
    const from = before?.session ?? building
    if (to === undefined || to === from) continue
    const { sentences, rulings } = readSource(source) ?? { sentences: [], rulings: [] }
    const isPutOff = building !== undefined && to !== building
    if (before === undefined) {
      later.push({ id, session: to })
      if (isPutOff && sentences.length > 0 && rulings.length === 0) {
        draft.faults.push(planTexts.laterNeedsRuling(statement, source))
      }
    } else if (from !== undefined) {
      moved.push({ id, from, to })
      const isAsked = sentences.length > 0 || rulings.length > 0
      if (isPutOff && isAsked && hasBegun(work, from)) draft.faults.push(planTexts.carriedBySettle(id, from))
    }
  }
  if (later.length > 0) draft.said.push(planTexts.addedLater(later, building !== undefined))
  if (moved.length > 0) draft.said.push(planTexts.sessionLeft(moved))
}

/** What a writer's order holds of an item, to compare. The marks the review is divided by stand in none. */
const ordered = (item: PlannedItem | undefined): string =>
  JSON.stringify({ ...item, ...{ after: undefined, tier: undefined, face: undefined, flows: undefined } })

/** The number at the end of an id or a name, as 7 in `REQ-7`, `S7`, `shop-7` and `ruling 7`, and 0 where it ends in none. */
const numberIn = (name: string): number => Number(/\d+$/.exec(name)?.[0] ?? 0)
const highest = (names: readonly { readonly id: string }[]): number =>
  Math.max(0, ...names.map(({ id }) => numberIn(id)))

// The requirements

/** Adds those of the field `requirements` and those of the file, and gives the ids of the latter. */
function addRequirements(draft: Draft, given: readonly AddedRequirement[], facts: PlanFacts): readonly string[] {
  // What the call itself adds has no id its caller could know.
  const standing = new Set(draft.requirements.map(({ id }) => id))
  const added: string[] = []
  const matched: { id: string; place: string }[] = []
  const take = (one: AddedRequirement | NewLine, place: string, nameOf: (part: string) => string): string => {
    const { id, isNew } = addOne(draft, one, nameOf, facts)
    draft.faults.push(...unknownIn(one.needs ?? [], nameOf('needs'), standing))
    if (isNew) added.push(id)
    else matched.push({ id, place })
    return id
  }
  const changed: string[] = []
  for (const [index, one] of given.entries()) {
    const place = `requirements[${String(index)}]`
    const nameOf = (part: string): string => `"${place}.${part}"`
    const { id, needs = [] } = one
    if (id === undefined) {
      take(one, `"${place}"`, nameOf)
      continue
    }
    draft.faults.push(...unknownIn([id], nameOf('id'), standing), ...unknownIn(needs, nameOf('needs'), standing))
    draft.requirements = draft.requirements.map((each) => (each.id === id ? { ...each, needs } : each))
    changed.push(id)
  }
  const lineIds = facts.lines.map((line) =>
    take(line, planTexts.line(line.number), (part) => planTexts.inLine(part, line.number)),
  )
  tellAdded(draft, added, matched)
  if (changed.length > 0) draft.said.push(planTexts.needsSet(changed))
  return lineIds
}

type Matched = Parameters<typeof planTexts.matched>[0][number]

function tellAdded(draft: Draft, added: readonly string[], matched: readonly Matched[]): void {
  if (added.length > 0) draft.said.push(planTexts.requirementsAdded(added))
  if (matched.length > 0) draft.said.push(planTexts.matched(matched))
}

/** Adds a requirement without an id under the next one, or finds it by its words, and gives the id. */
function addOne(
  draft: Draft,
  one: AddedRequirement | NewLine,
  nameOf: (part: string) => string,
  facts: PlanFacts,
): { readonly id: string; readonly isNew: boolean } {
  draft.faults.push(...faultsIn(one, nameOf, facts))
  // A call that was cut short behind the plan left its requirements here, and the same call finds them by their words.
  // One that was given up stays so, and the same wish given again is a new one.
  const same = draft.requirements.find(
    (each) => each.dropped === undefined && words.every((word) => each[word] === one[word]),
  )
  const session = 'session' in one ? one.session : undefined
  if (session !== undefined) {
    const ahead = draft.sessions.filter(({ name, state }) => state === 'planned' && !hasBegun(facts.work, name))
    const names = ahead.map(({ name }) => name)
    if (!names.includes(session)) draft.faults.push(planTexts.notAhead(nameOf('session'), session, names))
    else if (same !== undefined && same.session !== session) {
      draft.faults.push(planTexts.standsElsewhere(nameOf('session'), session, same.id, same.session ?? null))
    }
  }
  // An id that stands in the file alone is taken too.
  const id = same?.id ?? `REQ-${String(highest([...draft.requirements, ...facts.met]) + 1)}`
  draft.given.push(id)
  if (same !== undefined) return { id, isNew: false }
  const { statement = '', source, proof, kind, needs = [] } = one
  // A requirement with a fault is never written, so anything may stand for what it lacks.
  const whole = { id, statement, source: source ?? '', proof: proof ?? '', kind: kind ?? 'test' }
  const own = owned(whole, facts.work, needs)
  draft.requirements = [...draft.requirements, session === undefined ? own : { ...own, session }]
  return { id, isNew: true }
}

/**
 * Adds those that `items` gives whole, each once, so that an item may name by its id one that a later item gives. Those
 * without an id come behind all that have one, whose ids are taken. It gives the items with each requirement's id.
 */
function addWhole(draft: Draft, items: readonly CalledItem[], facts: PlanFacts): readonly GivenItem[] {
  /** The field of the call that gave a requirement first. One that is missing here stands in the plan. */
  const givenIn = new Map<string, string>()
  const given = items.flatMap(({ requirements = [] }, index) =>
    requirements.map((one, place) => ({ one, field: `items[${String(index)}].requirements[${String(place)}]` })),
  )
  for (const { one, field } of given) {
    const { id, statement, source, proof, kind } = one
    if (id === undefined || statement === undefined || source === undefined || proof === undefined || kind === undefined) continue
    draft.given.push(id)
    const before = draft.requirements.find((each) => each.id === id)
    if (before === undefined) {
      draft.faults.push(...faultsIn(one, (part) => `"${field}.${part}"`, facts))
      draft.requirements = [...draft.requirements, owned({ id, statement, source, proof, kind }, facts.work)]
      givenIn.set(id, field)
      continue
    }
    for (const word of words) {
      const [was, is = ''] = [before[word], one[word]]
      if (was === is) continue
      draft.faults.push(planTexts.otherwiseGiven(`${field}.${word}`, id, word, givenIn.get(id) ?? null, was, is))
    }
  }
  for (const { one, field } of given) {
    if (one.id !== undefined && !draft.requirements.some(({ id }) => id === one.id)) {
      draft.faults.push(planTexts.unknownRequirement(`${field}.id`, one.id))
    }
  }
  const added: string[] = []
  const matched: Matched[] = []
  const ids = new Map<Partial<GivenRequirement>, string>()
  for (const { one, field } of given.filter(({ one: { id } }) => id === undefined)) {
    const { id, isNew } = addOne(draft, one, (part) => `"${field}.${part}"`, facts)
    ids.set(one, id)
    if (isNew) added.push(id)
    else matched.push({ id, place: `"${field}"` })
  }
  tellAdded(draft, added, matched)
  return items.map(({ requirements, ...item }) => ({
    ...item,
    ...(requirements && { requirements: requirements.map((one) => ({ ...one, id: one.id ?? ids.get(one) ?? '' })) }),
  }))
}

/** The requirement as the open session's own, or in a session that plans as nobody's until a cut gives it one. */
function owned(one: PlannedRequirement, work: Work, needs: readonly string[] = []): PlannedRequirement {
  const open = findOpenSession(work)
  const session = open === null || isPlanning(work, open.name) ? {} : { session: open.name }
  return { ...one, ...(needs.length === 0 ? {} : { needs }), ...session }
}

const hasBegun = (work: Work, session: string): boolean => work.sessions.some(({ name }) => name === session)

/** What is wrong with a new requirement. `nameOf` names a part of it as the caller finds it. */
function faultsIn(
  one: Partial<Pick<RequirementLine, (typeof words)[number]>>,
  nameOf: (part: string) => string,
  facts: PlanFacts,
): readonly string[] {
  const { statement = '', source, proof, kind } = one
  const faults = statement === '' ? [planTexts.lacks(nameOf('statement'))] : []
  if (!source) faults.push(planTexts.lacksSource(nameOf('source')))
  else {
    const read = readSource(source)
    if (read === null) faults.push(planTexts.sourceForm(nameOf('source'), source))
    else faults.push(...unknownNumbers(read, nameOf('source'), facts))
  }
  if (!proof) faults.push(planTexts.lacks(nameOf('proof')))
  else if (!kind) faults.push(planTexts.lacksKind(nameOf('kind')))
  else if (lacksReason(kind, proof)) {
    faults.push(planTexts.noReason(nameOf('proof'), kind))
  }
  return faults
}

/** Whether a proof that no command gives leaves out why none can. */
export const lacksReason = (kind: ProofKind, proof: string): boolean =>
  (kind === 'reading' || kind === 'look') && !/\bno command\b/iu.test(proof)

/** A sentence on each of these numbers that its file does not hold. */
const unknownNumbers = (
  cited: { readonly sentences?: readonly number[]; readonly rulings?: readonly number[] },
  field: string,
  facts: PlanFacts,
): readonly string[] =>
  (['sentences', 'rulings'] as const).flatMap((kind) => {
    const { known, shut } = facts[kind]
    const unknown = (cited[kind] ?? []).filter((number) => !known.includes(number))
    return unknown.map((number) =>
      shut === null ? planTexts.noNumber(field, kind, number) : planTexts.notChecked(field, shut),
    )
  })

const unknownIn = (ids: readonly string[], field: string, standing: ReadonlySet<string>): readonly string[] =>
  ids.filter((id) => !standing.has(id)).map((id) => planTexts.notInPlan(field, id))

/**
 * Each requirement with one it needs that belongs to a later session. One whose session has ended needs nothing any more,
 * and neither one that was given up nor one that is not built does.
 */
export function laterNeeds(requirements: readonly PlannedRequirement[], work: Work): readonly (readonly [string, string])[] {
  const ended = new Set(work.sessions.filter(({ end }) => end !== null).map(({ name }) => name))
  const live = requirements.filter(({ dropped, notBuilt }) => dropped === undefined && notBuilt === undefined)
  const placeOf = new Map(live.map(({ id, session }) => [id, session === undefined ? 0 : numberIn(session)]))
  return live.flatMap(({ id, session, needs = [] }) =>
    session === undefined || ended.has(session)
      ? []
      : needs.filter((needed) => (placeOf.get(needed) ?? 0) > numberIn(session)).map((needed) => [id, needed] as const),
  )
}

// The items

function changeItems(draft: Draft, items: readonly GivenItem[], work: Work): void {
  const added: { id: string; title: string }[] = []
  const changed: string[] = []
  const struck: string[] = []
  const moved: { id: string; from: string; to: string }[] = []
  const taken: { id: string; nameOf: (part: string) => string; after: readonly string[] }[] = []
  const old = draft.items
  for (const [index, { id: named, requirements, ...fields }] of items.entries()) {
    const nameOf = (part: string): string => `"items[${String(index)}].${part}"`
    const before = draft.items.find((one) => one.id === named)
    if (named !== undefined && before === undefined) {
      draft.faults.push(planTexts.unknownItem(nameOf('id'), named))
      continue
    }
    const id = named ?? `S${String(highest(draft.items) + 1)}`
    taken.push({ id, nameOf, after: fields.after ?? [] })
    // A requirement sits on one item, so it leaves the one it sat on.
    const placed = new Set(requirements?.map((one) => one.id))
    draft.items = draft.items.map((one) => {
      if (one.id === id) return one
      for (const each of one.requirements) if (placed.has(each)) moved.push({ id: each, from: one.id, to: id })
      return { ...one, requirements: one.requirements.filter((each) => !placed.has(each)) }
    })
    const given = { ...fields, ...(requirements === undefined ? {} : { requirements: [...placed] }) }
    // The schema has held a new one to all of its fields.
    const item = { ...before, id, ...given } as PlannedItem
    draft.items =
      before === undefined ? [...draft.items, item] : draft.items.map((one) => (one.id === id ? item : one))
    if (before === undefined) added.push({ id, title: item.title })
    else (fields.dropped === undefined ? changed : struck).push(id)
    if (fields.dropped !== undefined && item.landed !== undefined) {
      draft.faults.push(planTexts.landedAlready(nameOf('dropped'), id))
    }
  }
  // Behind all of them, since a later item of the call may take what an earlier one leaves.
  const elsewhere = elsewhereIn(draft, work)
  for (const { id, nameOf, after } of taken) {
    const field = nameOf('after')
    const unknown = after.filter((one) => !draft.items.some((item) => item.id === one))
    draft.faults.push(...unknown.map((one) => planTexts.unknownItem(field, one)))
    // Only an item whose edges the call gives can have closed one.
    const edges = after.length === 0 ? [] : draft.items.map((one) => [one.id, one.after ?? []] as const)
    const circle = findCircle(new Map(edges), id)
    if (circle !== null) draft.faults.push(planTexts.circle(field, circle))
    const item = draft.items.find((one) => one.id === id)
    const open = item?.dropped === undefined ? [] : item.requirements.filter((one) => !elsewhere.has(one))
    if (open.length > 0) draft.faults.push(planTexts.itemHolds(id, open))
    const late = item === undefined ? [] : lateOn(item, old, draft, work).filter((one) => !elsewhere.has(one))
    const statements = draft.requirements.filter((one) => late.includes(one.id)).map(({ statement }) => statement)
    if (late.length > 0) draft.faults.push(planTexts.landedBefore(nameOf('requirements'), id, statements))
  }
  if (added.length > 0) draft.said.push(planTexts.added(added))
  if (changed.length > 0) draft.said.push(planTexts.changed(changed))
  if (struck.length > 0) draft.said.push(planTexts.struck(struck))
  if (moved.length > 0) draft.said.push(planTexts.moved(moved))
}

/**
 * The requirements that sat on none of the `old` items and that the call puts on one that has landed, where they would count
 * as built though nobody was sent to build them. None on the only part of a work, whose later wishes are built as part of it,
 * and none on an item that held nothing, which gets with them what shows that it is done. One that is moved there from another
 * item is taken as built with it.
 */
function lateOn(item: PlannedItem, old: readonly PlannedItem[], { sessions, requirements, items }: Draft, work: Work): readonly string[] {
  const heldNothing = old.find(({ id }) => id === item.id)?.requirements.length === 0
  if (item.landed === undefined || heldNothing || isOneOfOnePart({ format: 1, sessions, requirements, items }, item, work.kind)) return []
  return item.requirements.filter((id) => !old.some((one) => one.requirements.includes(id)))
}

/** The ids of the requirements nobody has to build here any more. */
function elsewhereIn({ requirements }: Draft, { sessions }: Work): ReadonlySet<string> {
  const begun = sessions.map(({ name }) => name)
  return new Set(requirements.filter((one) => isElsewhere(one, begun)).map(({ id }) => id))
}

/** The way from an entry over what each waits for back to itself, or `null` where none leads there. */
function findCircle(edges: ReadonlyMap<string, readonly string[]>, start: string): readonly string[] | null {
  const seen = new Set<string>()
  const walk = (way: readonly string[]): readonly string[] | null => {
    for (const next of edges.get(way.at(-1) ?? '') ?? []) {
      if (next === start) return [...way, start]
      if (seen.has(next)) continue
      seen.add(next)
      const circle = walk([...way, next])
      if (circle !== null) return circle
    }
    return null
  }
  return walk([start])
}

// The sessions

function changeSessions(draft: Draft, sessions: readonly GivenSession[], work: Work): void {
  const open = findOpenSession(work)
  const added: string[] = []
  const changed: string[] = []
  const struck: string[] = []
  /** Each new session, with how a field of it is named. */
  const cuts: { name: string; given: GivenSession; nameOf: (part: string) => string }[] = []
  for (const [index, given] of sessions.entries()) {
    const nameOf = (part: string): string => `"sessions[${String(index)}].${part}"`
    const { name: named, requirements = [], state, ...fields } = given
    const isTheOpen = named !== undefined && named === open?.name
    const standing = draft.sessions.find(({ name }) => name === named)
    if (named !== undefined && !isTheOpen) {
      if (hasBegun(work, named) || (standing !== undefined && standing.state !== 'planned')) {
        draft.faults.push(planTexts.sessionOver(nameOf('name'), named))
        continue
      }
      if (standing === undefined) {
        const planned = draft.sessions.filter((one) => one.state === 'planned').map(({ name }) => name)
        draft.faults.push(planTexts.unknownSession(nameOf('name'), named, planned))
        continue
      }
    }
    if (isTheOpen && (state !== undefined || Object.keys(fields).length > 0)) {
      draft.faults.push(planTexts.hasBegun(nameOf('name'), named))
    }
    draft.faults.push(...faultsInPreconditions(fields.preconditions ?? [], nameOf, draft))

    const name = named ?? addSession(draft, work, { ...fields, state: state ?? 'planned' }, nameOf)
    if (standing !== undefined && !isTheOpen) {
      const now = { ...standing, ...fields, ...(state === undefined ? {} : { state }) }
      draft.sessions = draft.sessions.map((one) => (one === standing ? now : one))
    }
    const known = new Set(draft.requirements.map(({ id }) => id))
    draft.faults.push(...unknownIn(requirements, nameOf('requirements'), known))
    draft.requirements = draft.requirements.map((one) =>
      requirements.includes(one.id)
        ? { ...one, session: name, ...(one.carried === undefined ? {} : { carried: { ...one.carried, holder: name } }) }
        : one,
    )
    if (named === undefined) {
      added.push(name)
      cuts.push({ name, given, nameOf })
    } else if (state !== undefined) struck.push(name)
    else if (!isTheOpen || requirements.length > 0) changed.push(name)
  }
  // Behind all of them, since the call may give up what stood before a new one. One session that builds is no cut.
  const building = [...work.sessions, ...draft.sessions.filter(({ state }) => state !== 'dropped')]
  const first = Math.min(...building.filter(({ name }) => !isPlanning(work, name)).map(({ name }) => numberIn(name)))
  for (const { name, given, nameOf } of cuts) {
    const lacking = (['buys', 'costs'] as const).filter((part) => given[part] === undefined)
    if (numberIn(name) > first) draft.faults.push(...lacking.map((part) => planTexts.lacksGain(nameOf(part))))
  }
  for (const name of struck) {
    // One that was carried here is this session's own. One the person or a report outside holds is no session's work.
    const left = draft.requirements.filter(
      ({ session, dropped, notBuilt, carried }) =>
        session === name &&
        dropped === undefined &&
        notBuilt === undefined &&
        (carried === undefined || isSessionName(work.name, carried.holder)),
    )
    if (left.length > 0) draft.faults.push(planTexts.sessionOwns(name, left.map(({ id }) => id)))
  }
  if (added.length > 0) draft.said.push(planTexts.sessionsAdded(added))
  if (changed.length > 0) draft.said.push(planTexts.changed(changed))
  if (struck.length > 0) draft.said.push(planTexts.struck(struck))
}

/** Adds a session behind the open one, which is entered with it where the plan lacks it, and gives its name. */
function addSession(
  draft: Draft,
  work: Work,
  fields: Partial<PlannedSession>,
  nameOf: (part: string) => string,
): string {
  const open = findOpenSession(work)
  const bare = { specification: null, preconditions: [] }
  if (open !== null && !isPlanning(work, open.name) && !draft.sessions.some(({ name }) => name === open.name)) {
    // A plan session that builds by now has no number in its name.
    const number = numberIn(open.name) || open.number
    draft.sessions = [...draft.sessions, { number, name: open.name, state: 'running', ...bare }]
  }
  const number = Math.max(0, ...[...work.sessions, ...draft.sessions].map(({ name }) => numberIn(name))) + 1
  if (fields.builds === undefined) draft.faults.push(planTexts.lacksBuilds(nameOf('builds')))
  const name = `${work.name}-${String(number)}`
  draft.sessions = [...draft.sessions, { number, name, state: 'planned', ...bare, ...fields }]
  return name
}

function faultsInPreconditions(
  preconditions: readonly Precondition[],
  nameOf: (part: string) => string,
  { requirements }: Draft,
): readonly string[] {
  const known = new Set(requirements.map(({ id }) => id))
  return preconditions.flatMap(({ command, requirement }, index) => {
    const at = `preconditions[${String(index)}]`
    if (requirement !== undefined) return unknownIn([requirement], nameOf(`${at}.requirement`), known)
    return command === undefined ? [planTexts.bare(nameOf(at))] : []
  })
}
