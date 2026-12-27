// Writes the work's plan: its requirements, its items with their edges, its sessions, and what is marked as context.
// `brief` renders an order from an item.
//
// A call is taken whole or not at all: where any part of it is refused, nothing is written. `mod/core/plan-change.ts` judges
// it. The plan is read and written in one change of the file, so what stands there is judged as it is written, and the
// fields the program does not know stay. A secret in any text the call stores is taken out before anything is compared or
// written, since every order rendered from the plan would carry it.
//
// `plan.json` is written first, and behind it the amendments, the file `from` and the level in `work.json`. A call that is
// cut off between them is made good by the same call as far as its requirements go: one whose words stand in the plan keeps
// the id it has there, in the call and in the file, and is recorded as added where no amendment names it. A line of the
// file that bears its id is matched no more, so the amendments come before the file.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { lineBreaks } from '../core/order.ts'
import { isPlanning, isPrepared } from '../core/names.ts'
import { agentsFolder, amendmentsFile, planFile, requestFile, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { changePlan, type MetId, type NewLine, type Numbers, type PlanCall, type PlanChange, words } from '../core/plan-change.ts'
import { type Amendment, asAmendment, asHelper, asPlan, asRuling, asWork, proofKinds, stages, type Work } from '../core/records.ts'
import { giveId, readRequirementLine } from '../core/requirement-lines.ts'
import { readSource, standingRulings } from '../core/sources.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Operation, Outcome, Schema, Scope, Written } from '../core/types.ts'
import { findOrdered } from '../io/agents.ts'
import { look } from '../io/holder.ts'
import { readOwn } from '../io/likely.ts'
import { asWritten, enter, readOpen } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { FileShut, givenSince, readStand, type Stand } from '../io/readings.ts'
import { appendLines, changeJson, changeText, readEntries, readJson, readLines, readText } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { spellPath } from '../io/workspace.ts'
import { planFields, planSteps, planTexts } from '../text/plan.ts'
import { secretStrings } from '../text/secrets.ts'
import { settleTexts } from '../text/settle.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, workTexts } from '../text/work.ts'
import { awaitedBy } from './judge.ts'
import { owedOf } from './landing-reading.ts'
import { tellFault } from './sections.ts'

/** The fields of a call, which the dispatch has held to the schema. */
interface Given extends PlanCall {
  readonly from?: string
}

const text: Schema = { type: 'string', minLength: 1 }

/**
 * A text the order renders as one line of its own, so that a line break in it cannot open a section of the order. A
 * description given beside it says what the text is and that it stands on one line, as a misfit names it.
 */
export const line: Schema = {
  ...text,
  pattern: `^[^${lineBreaks}]+$`,
  description: 'A text on one line.',
}

const requirementId: Schema = { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: 'an id such as REQ-7' }
const itemId: Schema = { type: 'string', pattern: '^S[1-9]\\d*$', description: 'an id such as S7' }
const listOf = (items: Schema, description: string): Schema => ({ type: 'array', items, description })
const objectOf = (properties: Readonly<Record<string, Schema>>, required: readonly string[] = []): Schema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})

const parts = {
  statement: { ...line, description: 'What has to hold, on one line.' },
  source: {
    ...line,
    description:
      'Where it comes from, on one line: "sentence 3" of the request, "ruling 2", or "derived: <what it follows from>", several set apart by commas, with "derived:" last.',
  },
  proof: {
    ...line,
    description:
      'What shows that it holds, on one line. For the kinds reading and look it says why no command can decide, in the words "no command".',
  },
  kind: { enum: proofKinds, description: 'What sort of proof that is.' },
}

export function plan($: EngineInterface): Operation {
  const requirement = objectOf({
    id: requirementId,
    ...parts,
    needs: listOf(requirementId, 'The ids of the requirements of the plan it needs.'),
    session: {
      ...line,
      description:
        'For a new one that the person wants in a later session: the name of that session, planned and not begun. One from a sentence of the request then names their ruling on that in its source too. Without it a new one belongs to the open session.',
    },
  })
  const item = objectOf({
    id: { ...itemId, description: 'An item of the plan, of which the fields given here change. A new one has none.' },
    title: { ...text, description: 'What the item is, in a few words.' },
    paths: listOf(
      line,
      "The files it changes, each relative to the project's folder, or absolute inside the work's own design/ or specs/ folder. Where the project has no Git, or Git ignores the file, name each file by itself that keeps an older date than the session, such as a picture that was copied in: a folder stands for the others alone.",
    ),
    requirements: listOf(
      objectOf({ id: requirementId, ...parts }),
      'All its requirements, each by its id alone where the plan holds it already, or whole, with statement, source, proof and kind, and then it gets its id. One that sits on another item is moved.',
    ),
    premises: listOf(
      objectOf({ claim: line, source: line }, ['claim', 'source']),
      'A new item needs it. What it takes as given, each claim with the place where it can be checked.',
    ),
    after: listOf(itemId, 'The ids of all items that have to land before it begins, or whose study has to be done.'),
    dropped: { ...line, description: 'Why the item is given up. One that has landed is not.' },
    tier: { enum: ['high', false], description: planFields.tier },
    face: { type: 'boolean', description: planFields.face },
    flows: listOf({ ...line, pattern: `^\\S[^${lineBreaks}]*$` }, planFields.flows),
    stage: { enum: stages, description: planFields.stage },
  })
  const session = objectOf({
    name: { ...line, description: 'A session of the plan, of which the fields given here change. A new one has none.' },
    builds: { ...line, description: 'One sentence on what it builds. A new session needs it.' },
    buys: { ...line, description: 'One sentence on what its boundary buys. Every new session but the first needs it.' },
    costs: { ...line, description: 'One sentence on what its boundary costs. Every new session but the first needs it.' },
    requirements: listOf(requirementId, 'Requirements it owns from now on. Those it owns already stay.'),
    specification: { ...line, description: "The path of its specification, below specs/ or design/ of the work's folder." },
    preconditions: listOf(
      objectOf(
        {
          text: line,
          command: { ...listOf(text, 'The program and its arguments.'), minItems: 1 },
          requirement: requirementId,
        },
        ['text'],
      ),
      'What has to hold before it begins, each with a command that ends with 0 where it holds, or with a requirement.',
    ),
    state: { enum: ['dropped'], description: 'Gives up a session that has not begun.' },
  })
  return {
    name: 'plan',
    summary: "Writes the work's plan: its requirements, items and sessions, and what is only context",
    input: {
      type: 'object',
      properties: {
        requirements: listOf(
          requirement,
          'The requirements to add, each with statement, source, proof and kind. Each gets its id, REQ-1, REQ-2 and so on. An entry of "id" and "needs" alone sets what a requirement of the plan needs.',
        ),
        from: {
          ...line,
          description:
            "The path of a file below design/ or specs/ of the work's folder. Each line there of the form \"- <statement> · source: sentence 3 · proof: test: <what shows it> · needs: REQ-4\" that has no id is added, and its id is written into it.",
        },
        items: listOf(item, 'The items to add or to change. A new one gets its id, S1, S2 and so on, by one counter for the work.'),
        context: listOf(
          {
            anyOf: [
              { type: 'integer', minimum: 1 },
              { type: 'string', pattern: '^ruling [1-9]\\d*$', description: 'a ruling such as "ruling 2"' },
            ],
          },
          'Each sentence of the request, by its number, and each ruling, as "ruling 2", that asks for nothing.',
        ),
        sessions: listOf(session, 'The sessions to add or to change. A new one gets its name from the program.'),
      },
      additionalProperties: false,
    },
    findMisfit: (input) => findPartial(input),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runPlan($, call),
    byHand: [
      `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
      'Keep the plan in your reply: the requirements with statement, source, proof and what each needs, the items with their requirements, paths, premises and edges, the sessions with what each builds, buys and costs and, for the open one, its level with the reason, and the sentences and rulings that are only context. Write each as one line into byhand.md.',
      'Give a new requirement the id behind the highest one. Compare the ids by a search for REQ-[0-9]+ over plan.json, the specification and the briefs.',
      noteByHand,
    ],
  }
}

/** The first field that is missing where others are given, or that may not stand beside them, as a misfit, or `null`. */
function findPartial({ requirements = [], items = [] }: Given): string | null {
  for (const [index, one] of requirements.entries()) {
    const isNeedsAlone = one.needs !== undefined && [...words, 'session' as const].every((word) => one[word] === undefined)
    if (one.id !== undefined && !isNeedsAlone) return planTexts.needsAlone(`requirements[${String(index)}].id`)
  }
  for (const [index, one] of items.entries()) {
    const field = `items[${String(index)}]`
    const missing = (['title', 'paths', 'requirements', 'premises'] as const).find((name) => one[name] === undefined)
    if (one.id === undefined && missing !== undefined) return planTexts.partOfItem(`${field}.${missing}`)
    if (one.stage !== undefined && one.stage !== 'final') return planTexts.stageOfReview(`${field}.stage`, one.stage)
    const isWork = one.id !== undefined || (one.paths ?? []).length + (one.requirements ?? []).length > 0
    if (one.stage !== undefined && isWork) return planTexts.stageAlone(`${field}.stage`)
    const { flows = [] } = one
    const again = flows.findIndex((flow, place) => flows.indexOf(flow) !== place)
    if (again !== -1) return planTexts.flowTwice(`${field}.flows[${String(again)}]`)
    for (const [place, requirement] of (one.requirements ?? []).entries()) {
      const lacking = words.find((word) => requirement[word] === undefined)
      const isNew = requirement.id === undefined || words.some((word) => requirement[word] !== undefined)
      if (lacking !== undefined && isNew) {
        return planTexts.partOfRequirement(`${field}.requirements[${String(place)}].${lacking}`)
      }
    }
  }
  return null
}

async function runPlan($: EngineInterface, call: Call): Promise<Outcome> {
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return { kind: 'failed', text: statusTexts.noWork }
  const name = standing.held.work
  const folder = workFolder(call.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))

  // Before anything is compared, so that a requirement given again with the same secret is the one that stands.
  const masked = await step(planSteps.maskTexts, () => maskValue($, call, call.input, ''))
  const placed = await placeOwn($, folder, masked.value as unknown as Given)
  if ('refusal' in placed) return refuse(placed.refusal)
  const { from, ...given } = placed.given
  const file = from === undefined ? null : await step(planSteps.readFile, () => readNewLines($, call, from))
  if (file !== null && 'kind' in file) return file
  const { lines = [], met = [], others = [] } = file ?? {}
  const fields = [...masked.fields, ...(file?.fields ?? [])]
  const told = [
    fields.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(fields)}`,
    from === undefined || file === null || file.fields.length === 0 ? null : planTexts.stillIn(from),
    masked.fault ?? file?.fault ?? null,
  ]
  const [sentences, rulings] = await step(planSteps.readNumbers, () =>
    Promise.all([readSentences($, folder), readRulings($, folder)]),
  )

  // Asked anew at each try of the write, from the plan as it stands then.
  let made = { refusal: '' } as ReturnType<typeof changePlan>
  let isFirst = false as boolean
  const written = await step(planSteps.writePlan, () =>
    changeJson($, call, planFile(folder), asPlan, (old) => {
      isFirst = old === null
      made = changePlan(old, given, { work: work.value, lines, met, sentences, rulings })
      return 'refusal' in made ? null : made.fields
    }),
  )
  // The coordinator may write the plan down by hand now, so it hears of the secret all the same.
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, ...told]).text }
  if ('refusal' in made) return refuse(made.refusal)
  const change: PlanChange = made

  const unsaved: string[] = []
  const said = [...change.said]
  const unrecorded = await findFault($, call, () =>
    step(planSteps.writeAdded, () => recordAdded($, call, folder, work.value, change, said)),
  )
  if (unrecorded !== null) unsaved.push(unrecorded, planTexts.addedNotRecorded)
  if (from !== undefined && file !== null) {
    if (lines.length === 0) said.push(planTexts.noNewLine(from))
    else {
      const ids = new Map(lines.map(({ raw }, index) => [raw, change.lineIds[index] ?? '']))
      const fault = await findFault($, call, () => step(planSteps.writeIds, () => writeIds($, call, from, ids)))
      if (fault !== null) unsaved.push(fault, planTexts.idsNotWritten(from))
      else if (others.length === 0) said.push(planTexts.idsWritten(from))
    }
    if (others.length > 0) said.push(planTexts.otherForm(from, others))
  }
  const unfollowed = await findFault($, call, () => step(planSteps.writeLedger, () => followInLedger($, call, given, change, said)))
  if (unfollowed !== null) unsaved.push(unfollowed, planTexts.ledgerBehind)
  // From here on each part is read by itself, and a work that goes by a plan has one level.
  const open = findOpenSession(work.value)
  if (isFirst && open !== null && open.way !== 'thorough') {
    const way = { way: 'thorough', wayReason: planTexts.byPlan } as const
    const fault = await findFault($, call, () =>
      step(planSteps.writeWay, () =>
        changeJson($, call, workFile(folder), asWork, (old) => {
          const open = old === null ? null : findOpenSession(old)
          return old === null ? null : { sessions: old.sessions.map((one) => (one === open ? { ...one, ...way } : one)) }
        }),
      ),
    )
    if (fault === null) {
      said.push(planTexts.waySet)
      // A damaged record is written anew from the log.
      const unlogged = await findFault($, call, () =>
        step(planSteps.writeWay, () => logLine($, call, 'configured', { ...way })),
      )
      if (unlogged !== null) unsaved.push(unlogged)
    } else unsaved.push(fault, planTexts.wayNotWritten)
  }
  const { outdated } = change
  let agents: readonly string[] = []
  const unread = await findFault($, call, async () => {
    if (outdated.items.length === 0) return null
    const { requirements, items } = outdated
    agents = await step(planSteps.findOrders, () => findOrdered($, folder, requirements, items))
    said.push(...(await step(planSteps.findOrders, () => sayUnread($, call, folder, items))))
    return null
  })
  if (unread !== null) unsaved.push(unread, planTexts.ordersNotRead)
  // Counted by hand, twice as many were once told to a person. This is the number that `estimate` gives.
  const uncounted = await findFault($, call, async () => {
    if (given.items === undefined || said.length === 0 || call.caller !== 'coordinator') return null
    const own = await step(planSteps.countAgents, () => readOwn($, call))
    const count = own?.outlook.forecast.toCome.length ?? 0
    if (count > 0) said.push(planTexts.callsFor(count))
    return null
  })
  if (uncounted !== null) unsaved.push(uncounted)
  const { text } = ran([
    ...(said.length === 0 ? [planTexts.nothing] : said),
    agents.length === 0 ? null : planTexts.oldOrders(agents),
    ...unsaved,
    ...told,
  ])
  return { kind: unsaved.length === 0 ? 'ran' : 'failed', text }
}

/**
 * A sentence on each of these items that was read before it was given a requirement, as its landing or the end will ask for
 * that. One of several parts that has landed is none for as long as somebody is still to read the whole, who has all
 * requirements before them.
 */
async function sayUnread($: EngineInterface, scope: Scope, folder: string, items: readonly string[]): Promise<readonly string[]> {
  const stand = await readStand($, folder).catch((error: unknown) => {
    // The plan stands by now, and the landing or the end names the file.
    if (error instanceof FileShut) return null
    throw error
  })
  if (stand === null || stand.session.way === 'quick' || stand.work.kind === 'review') return []
  const said: string[] = []
  for (const item of stand.plan.items ?? []) {
    if (!items.includes(item.id)) continue
    const isRead = stand.readings.some(({ stage, isReread }) => !isReread && stage.stage === 'slice' && stage.item === item.id)
    const ids = item.landed !== undefined ? await owedOf($, scope, stand, item) : isRead ? givenSince(stand, item) : []
    if (ids.length > 0) said.push(planTexts.toBeRead(item.id, ids, item.landed ?? builderOf(stand, item.id)))
  }
  return said
}

const builderOf = ({ helpers }: Stand, id: string): string =>
  helpers.findLast(({ item, type }) => item === id && type === 'orchestra:writer')?.name ?? ''

/**
 * Records each requirement of the call that rests on a ruling given after the first writer went out and that no amendment
 * names, in one amendment for each ruling, as `amend` does with "added": the plan the person knew then lacked it. What was
 * recorded goes into `said`.
 */
async function recordAdded(
  $: EngineInterface,
  call: Call,
  folder: string,
  work: Work,
  change: PlanChange,
  said: string[],
): Promise<Written | null> {
  const open = findOpenSession(work)
  const cites = change.given.map((one) => ({ one, cited: readSource(one.source)?.rulings ?? [] }))
  if (open === null || isPlanning(work, open.name) || cites.every(({ cited }) => cited.length === 0)) return null
  const [agents, rulings, amendments] = await Promise.all([
    readEntries($, agentsFolder(folder), asHelper),
    readLines($, rulingsFile(folder), asRuling),
    readLines($, amendmentsFile(folder), asAmendment),
  ])
  // A writer of the plan's own documents builds nothing. Their paths alone are absolute.
  const isAhead = isPrepared(work, change.fields, open.name)
  const documents = (change.fields.items ?? []).filter(({ paths }) => paths.length > 0 && paths.every(isAbsolute))
  const sent = agents.items
    .filter(({ value: { type, session } }) => type === 'orchestra:writer' && !isPlanning(work, session))
    // A plan session's plan holds for every session it prepared. Any other has one of its own, which its own writers follow.
    .filter(({ value: { session } }) => isAhead || session === open.name)
    .filter(({ value: { item } }) => !documents.some(({ id }) => id === item))
    .map(({ value }) => Date.parse(value.dispatchedAt ?? ''))
  const first = Math.min(...sent.filter((time) => !Number.isNaN(time)))
  if (first === Infinity && agents.unreadable.length === 0) return null
  // The record of an agent nobody can read may be the first writer's.
  const [shut] = [...agents.unreadable, ...rulings.unreadable, ...amendments.unreadable]
  if (shut !== undefined) return { kind: 'unreadable', file: shut }
  const named = new Set(amendments.items.flatMap(({ changes }) => changes.map(({ requirement }) => requirement)))
  const given = cites.filter(({ one }) => !named.has(one.id))
  // One that was widened is as old as its first number.
  const late = standingRulings(rulings.items).filter(({ numbers: [oldest] }) =>
    rulings.items.some(({ number, at }) => number === oldest && Date.parse(at) > first),
  )
  const highest = Math.max(0, ...amendments.items.map(({ id }) => Number(id.slice('AM-'.length))))
  const at = timeAt(await $.clock.now())
  const lateOf = (cited: readonly number[]) => late.find(({ numbers }) => numbers.some((number) => cited.includes(number)))
  const entries = late
    .map((ruled) => ({ ...ruled, own: given.filter(({ cited }) => lateOf(cited) === ruled).map(({ one }) => one) }))
    .filter(({ own }) => own.length > 0)
    .map(({ ruling: { number, question, answer }, own }, index): Amendment => ({
      ...{ id: `AM-${String(highest + index + 1)}`, at, ruling: number, decidedBy: 'person', specificationLines: [] },
      changes: own.map(({ id, statement, proof, kind }) => ({
        ...{ requirement: id, planned: null, added: true },
        built: { statement, proof: `${kind}: ${proof}` },
      })),
      ...{ reason: planTexts.addedOn(question, answer), evidence: `ruling ${String(number)}` },
      costOfReversal: planTexts.nothingBuilt,
    }))
  const written = await appendLines($, call, amendmentsFile(folder), entries)
  if (written.kind === 'written') said.push(...entries.map(planTexts.addedRecorded))
  return written
}

/**
 * Has the ledger follow the call: a finding loses the item that was to mend it and is given up, so that it counts again on the
 * one it was found in, and the steps of whoever had a requirement in hand that the call gives to a session are closed, as
 * `settle` does where it carries one to a session. What was done goes into `said`.
 */
async function followInLedger($: EngineInterface, call: Call, { items = [], sessions = [] }: Given, { fields }: PlanChange, said: string[]): Promise<Written | null> {
  const givenUp = items.flatMap(({ id, dropped }) => (id === undefined || dropped === undefined ? [] : [id]))
  const moved = sessions.flatMap(({ requirements = [] }) => requirements)
  if (givenUp.length + moved.length === 0) return null
  const ownerOf = (id: string): string => fields.requirements?.find((one) => one.id === id)?.session ?? ''
  const { items: open } = await readOpen($, call)
  const freed = open.filter(({ kind, item = '' }) => kind === 'finding' && givenUp.includes(item)).map(({ id }) => id)
  const close = open.flatMap((entry) => {
    const { id, requirement = '' } = entry
    return awaitedBy(entry) === 'carried' && moved.includes(requirement) ? [{ id, how: 'moot', evidence: ownerOf(requirement) }] : []
  })
  if (freed.length + close.length === 0) return null
  const change = freed.map((id) => ({ id, fields: { item: null } }))
  const written = asWritten(await enter($, call, { change, close })) ?? { kind: 'stopped' }
  if (written.kind !== 'written') return written
  if (freed.length > 0) said.push(planTexts.freed(freed))
  if (close.length > 0) said.push(settleTexts.closed(close))
  return written
}

/**
 * Why a step behind the write of the plan did not go through, or `null` where it did. A fault is told and not thrown: the
 * general answer to one says to make the same call again, which would add each item and session once more.
 */
async function findFault($: EngineInterface, call: Call, run: () => Promise<Written | null>): Promise<string | null> {
  try {
    return endUnwritten(await run())?.text ?? null
  } catch (error) {
    if (call.signal.aborted) throw error
    return tellFault($, call, error, call, 'plan')
  }
}

// What the call is judged by

/** The call with each path into the work's folder as it is stored and opened, or why one of them is refused. */
async function placeOwn(
  $: EngineInterface,
  folder: string,
  given: Given,
): Promise<{ readonly given: Given } | { readonly refusal: string }> {
  const { from, sessions } = given
  const file = from === undefined ? undefined : await findOwn($, folder, from)
  if (from !== undefined && file === null) return { refusal: planTexts.notOwn('from', from, folder) }
  const placed = []
  for (const [index, session] of (sessions ?? []).entries()) {
    const { specification } = session
    if (specification === undefined || specification === null) placed.push(session)
    else {
      const path = await findOwn($, folder, specification)
      const field = `sessions[${String(index)}].specification`
      if (path === null) return { refusal: planTexts.notOwn(field, specification, folder) }
      placed.push({ ...session, specification: path.slice(folder.length + 1) })
    }
  }
  return { given: { ...given, ...(file ? { from: file } : {}), ...(sessions === undefined ? {} : { sessions: placed }) } }
}

/** A line of the file `from` as it is judged, and as it stands there. */
interface ReadLine extends NewLine {
  readonly raw: string
}

/** What a file of requirements holds. */
interface ReadFile {
  /** The lines that have no id yet, their secrets taken out. */
  readonly lines: readonly ReadLine[]
  /** The ids of the others. */
  readonly met: readonly MetId[]
  /** The numbers of the lines that name a source or a proof and are read as no requirement. */
  readonly others: readonly number[]
  /** The places a secret was taken out of. */
  readonly fields: readonly string[]
  readonly fault: string | null
}

/** Whether a line that is read as no requirement names a source or a proof all the same, such as behind a comma or on a line of its own. */
const isInOtherForm = (line: string): boolean =>
  /\bsource:\W*(?:sentence|ruling|derived)\b/i.test(line) || new RegExp(`\\bproof:\\W*(?:${proofKinds.join('|')})\\b`, 'i').test(line)

/** Reads the file `from`, or gives how the call ends without it. */
async function readNewLines($: EngineInterface, call: Call, path: string): Promise<ReadFile | Outcome> {
  const found = await readText($, path)
  if (found.kind === 'unreadable') return endUnreadable(found.file)
  if (found.kind === 'missing') return refuse(planTexts.noFile(path))
  const lines: ReadLine[] = []
  const met: MetId[] = []
  const others: number[] = []
  const fields: string[] = []
  let fault: string | null = null
  for (const [index, raw] of found.value.split(lineEnd).entries()) {
    const read = readRequirementLine(raw)
    const number = index + 1
    if (read === null) {
      if (isInOtherForm(raw)) others.push(number)
      continue
    }
    if (read.id !== null) {
      met.push({ id: read.id, line: number })
      continue
    }
    const { statement, source, proof } = read
    const masked = await maskValue($, call, { statement, source, proof }, `line ${String(number)}`)
    fields.push(...masked.fields)
    fault ??= masked.fault
    lines.push({ ...read, ...(masked.value as unknown as Pick<ReadLine, 'statement' | 'source' | 'proof'>), number, raw })
  }
  return { lines, met, others, fields, fault }
}

const lineEnd = /\r?\n/

/** Writes the ids into the lines, found by their whole text, since the file may have changed since it was read. */
function writeIds(
  $: EngineInterface,
  scope: Scope,
  path: string,
  ids: ReadonlyMap<string, string>,
): ReturnType<typeof changeText> {
  return changeText($, scope, path, (old) => {
    if (old === null) return null
    // The line ends stand between the lines, so that each stays as it is.
    return old
      .split(/(\r?\n)/)
      .map((one) => {
        const id = ids.get(one)
        return id === undefined ? one : giveId(one, id)
      })
      .join('')
  })
}

/** The numbers of the sentences of the request. */
export async function readSentences(
  $: EngineInterface,
  folder: string,
): Promise<Numbers & { readonly isMissing: boolean }> {
  const path = requestFile(folder)
  const request = await readText($, path)
  const words = request.kind === 'found' ? request.value : ''
  return {
    known: [...words.matchAll(/^(\d+)\. /gm)].map(([, number]) => Number(number)),
    shut:
      request.kind === 'found' ? null : request.kind === 'missing' ? planTexts.noRequest(path) : nameFile(request.file),
    isMissing: request.kind === 'missing',
  }
}

async function readRulings($: EngineInterface, folder: string): Promise<Numbers> {
  const { items, unreadable } = await readLines($, rulingsFile(folder), asRuling)
  const [shut] = unreadable
  return { known: items.map(({ number }) => number), shut: shut === undefined ? null : nameFile(shut) }
}

// The paths of an item, which `brief` judges as it writes the order

/** A path that opens with a drive and a separator, or with a separator, as Git Bash's `/c/...` does. */
export const isAbsolute = (path: string): boolean => /^(?:[A-Za-z]:)?[\\/]/.test(path)

/**
 * Whether a path is one relative to the project's folder, by what it is: its first segment a plain name, of letters,
 * marks, digits, spaces and `. _ - + @ ( ) [ ]`, and no segment climbing out. Every other start, such as `~`, `$HOME`,
 * `%USERPROFILE%` or `D:` with no separator, a shell or Windows reads outside the folder. A later segment may hold any
 * character, as file names of Remix (`$city`) and Next.js (`[slug]`) do: it stays under the plain name before it. A
 * segment of dots and spaces alone but `.` and `..` names no file, and Windows trims a last one such as `.. ` to `..`.
 */
function isInProject(path: string): boolean {
  const segments = path.split(/[\\/]/)
  const [first = ''] = segments
  const isTrimmed = segments.some((name) => /^[. ]+$/.test(name) && name !== '.' && name !== '..')
  return /^[\p{L}\p{M}\p{N} ._+@()[\]-]+$/u.test(first) && !isTrimmed && !leavesFolder(path)
}

/** Whether a relative path climbs above the folder it starts in, at any point. */
function leavesFolder(path: string): boolean {
  let depth = 0
  for (const name of path.split(/[\\/]/)) {
    if (name === '..') depth -= 1
    else if (name !== '' && name !== '.') depth += 1
    if (depth < 0) return true
  }
  return false
}

/**
 * The sentence on the first path that lies where no path an agent is to change may: outside the project's folder, or,
 * given absolute, outside the work's own design/ and specs/. Each path comes with its field, as the sentence names it.
 * `folder` is the work's.
 */
export async function findMisplaced(
  $: EngineInterface,
  folder: string,
  given: readonly (readonly [field: string, path: string])[],
): Promise<string | null> {
  // Spelled as the given paths are, so that a drive's case, a separator or a link does not decide. Only once an absolute
  // path asks for them, so that an order of relative paths alone does not hang on either folder.
  let folders = null as Promise<readonly [string, string]> | null
  for (const [field, path] of given) {
    if (!isAbsolute(path)) {
      if (!isInProject(path)) return planTexts.outsideProject(field, path)
      continue
    }
    folders ??= Promise.all([spellPath($, `${folder}/design`), spellPath($, `${folder}/specs`)])
    const [design, specs] = await folders
    // Both folders were spelled, so a path that cannot be, as on a drive that is missing, lies in neither.
    const spelled = await spellPath($, path).catch(() => null)
    if (spelled === null || ![design, specs].some((inside) => spelled.startsWith(`${inside}/`))) {
      return planTexts.elsewhere(field, path, design, specs)
    }
  }
  return null
}

/**
 * The path below the work's folder, in that folder's own spelling, that a path names which is absolute or relative to that
 * folder, or `null` where it lies in neither its design/ nor its specs/.
 */
async function findOwn($: EngineInterface, folder: string, path: string): Promise<string | null> {
  const spelled = await spellPath($, isAbsolute(path) ? path : `${folder}/${path}`).catch(() => null)
  for (const inside of [`${folder}/design`, `${folder}/specs`]) {
    const start = `${await spellPath($, inside)}/`
    if (spelled?.startsWith(start) === true) return `${inside}/${spelled.slice(start.length)}`
  }
  return null
}
