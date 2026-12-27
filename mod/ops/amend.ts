// Records one deviation from the plan, for every requirement the same reason changes, and changes the plan and the
// specification by it.
//
// The entry is written first, then `plan.json`, then the specifications. A call that is cut off between them is made good
// by the same call: it finds its entry, which is the last one of its requirements, and does what is left. So the entry
// holds all that the later writes need, each old line of a specification among it.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { amendmentsFile, planFile, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import { lacksReason } from '../core/plan-change.ts'
import {
  type Amendment,
  asAmendment,
  asPlan,
  asRuling,
  asWork,
  type Plan,
  type PlannedRequirement,
  type ProofKind,
  proofKinds,
  type Ruling,
} from '../core/records.ts'
import { readRequirementLine } from '../core/requirement-lines.ts'
import { judgeRuling, standingRulings } from '../core/sources.ts'
import {
  amendLine,
  amendRequirement,
  changesWords,
  type GivenChange,
  holdsWords,
  writeLine,
} from '../core/specification-line.ts'
import { timeAt } from '../core/time.ts'
import type { Call, Operation, Outcome, Schema, Unreadable } from '../core/types.ts'
import { findOrdered } from '../io/agents.ts'
import { look } from '../io/holder.ts'
import { appendLine, changeJson, changeText, reach, readJson, readLines, readText } from '../io/store.ts'
import { endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { type MaskedValue, maskValue } from '../io/words.ts'
import { amendSteps, amendTexts } from '../text/amend.ts'
import { planTexts } from '../text/plan.ts'
import { secretStrings } from '../text/secrets.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, workTexts } from '../text/work.ts'
import { closeUnmet } from './judge.ts'
import { line } from './plan.ts'

/** The fields of a call, which the dispatch has held to the schema. */
interface Given {
  readonly changes: readonly GivenChange[]
  readonly reason?: string
  readonly evidence?: string
  readonly costOfReversal?: string
  readonly ruling?: number
}

const lineOf = (description: string): Schema => ({ ...line, description })
const flagOf = (description: string): Schema => ({ type: 'boolean', description })

export function amend($: EngineInterface): Operation {
  return {
    name: 'amend',
    summary: 'Records where what is built differs from what was planned',
    input: {
      type: 'object',
      properties: {
        changes: {
          type: 'array',
          minItems: 1,
          description: 'Each requirement that the same reason changes, with what changes of it.',
          items: {
            type: 'object',
            properties: {
              requirement: { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: 'an id such as REQ-7' },
              statement: lineOf('What has to hold from now on, on one line.'),
              proof: lineOf(
                'What shows that it holds, on one line. For the kinds reading and look it says why no command can decide, in the words "no command".',
              ),
              kind: { enum: proofKinds, description: 'What sort of proof the new one is.' },
              added: flagOf('True for a requirement that `plan` added on this decision.'),
              notBuilt: flagOf('True where it is not built.'),
              dropped: flagOf('True where the person left it out. It needs "ruling".'),
            },
            required: ['requirement'],
            additionalProperties: false,
          },
        },
        reason: lineOf('Why. That it is cheaper or easier is no reason.'),
        evidence: lineOf('What shows that the reason is right: a command with its result, or a place.'),
        costOfReversal: lineOf('What going back would cost.'),
        ruling: {
          type: 'integer',
          minimum: 1,
          description:
            "The number of the ruling by which the person allowed it. It is needed where a requirement comes from their request or a ruling, but for a new proof alone whose kind is the same or stands further to the front in this order: test or command, driven or evaluation, reading or look. An old proof of the kind look is the person's own look, and any other kind in its place needs the ruling.",
        },
      },
      required: ['changes'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runAmend($, call),
    byHand: [
      'Ask the person first where the requirement comes from their request or an answer of theirs, or is to be given up. A new proof alone needs no answer where its kind is the same or a stronger one, in the order test or command, driven or evaluation, reading or look, but one that takes the place of their own look does.',
      `Write no key, password or other secret into a file, and put "${secretStrings.removed}" in its place.`,
      "Write one line for the change into byhand.md: the id of each requirement, its old words word for word, its new words or that it is not built or given up, the reason with what shows it, who decided with the ruling's number, and what going back would cost.",
      "Put the new words into the requirement's line wherever it stands below design/ and specs/ of the work's folder.",
      'The plan still holds the old words, so give the new ones in the notes of each order that holds the requirement, and by SendMessage to each agent that has such an order.',
      noteByHand,
    ],
  }
}

async function runAmend($: EngineInterface, call: Call): Promise<Outcome> {
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return { kind: 'failed', text: statusTexts.noWork }
  const name = standing.held.work
  const folder = workFolder(call.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (work.kind === 'missing') return refuse(workTexts.noWork(name))
  if (work.value.end !== null) return refuse(workTexts.workEnded(name))
  // An amendment belongs to the session it was made in, whose handback tells the person of it.
  if (findOpenSession(work.value) === null) return refuse(amendTexts.noSession(name))
  const masked = await step(amendSteps.maskTexts, () => maskValue($, call, call.input, ''))
  return record($, call, folder, masked)
}

async function record($: EngineInterface, call: Call, folder: string, masked: MaskedValue): Promise<Outcome> {
  const given = masked.value as unknown as Given
  const { changes, reason = '', evidence = '', costOfReversal = '', ruling = null } = given
  const [read, amendments, rulings] = await step(amendSteps.readFiles, () =>
    Promise.all([
      readJson($, planFile(folder), asPlan),
      readLines($, amendmentsFile(folder), asAmendment),
      readLines($, rulingsFile(folder), asRuling),
    ]),
  )
  if (read.kind === 'unreadable') return endUnreadable(read.file)
  // A line nobody can read may hold the highest number, or take the ruling back.
  const [shut] = [...amendments.unreadable, ...(ruling === null ? [] : rulings.unreadable)]
  if (shut !== undefined) return endUnreadable(shut)
  const plan: Plan = read.kind === 'found' ? read.value : { format: 1, sessions: [] }
  const requirements = new Map((plan.requirements ?? []).map((one) => [one.id, one]))

  const before = findEntry(amendments.items, given, requirements)
  const faults = before === null ? faultsIn(given, requirements, rulings.items) : []
  if (faults.length > 0) return refuse(planTexts.refused(faults))
  const files = await step(amendSteps.readSpecifications, () => readSpecifications($, folder, plan))
  if ('cause' in files) return endUnreadable(files)

  const highest = Math.max(0, ...amendments.items.map(({ id }) => Number(id.slice('AM-'.length))))
  const id = before?.id ?? `AM-${String(highest + 1)}`
  const ids = changes.map(({ requirement }) => requirement)
  const amendOne = (one: PlannedRequirement): PlannedRequirement => {
    const change = changes.find(({ requirement }) => requirement === one.id)
    return change === undefined ? one : amendRequirement(one, change, id, ruling)
  }
  const amended = new Map(
    [...requirements].filter(([each]) => ids.includes(each)).map(([each, one]) => [each, amendOne(one)]),
  )
  /** A line of a specification as the plan has it from now on. */
  const nowOf = (line: string): string => {
    const one = amended.get(readRequirementLine(line)?.id ?? '')
    return one === undefined ? line : amendLine(line, one, ruling)
  }
  const isPlanned = (line: string): boolean => {
    const held = readRequirementLine(line)
    const one = requirements.get(held?.id ?? '')
    return held !== null && one !== undefined && holdsWords(held, one)
  }
  const entry: Amendment = before ?? {
    id,
    at: timeAt(await $.clock.now()),
    changes: changes.map((change) => entryOf(change, requirements)),
    ...{ reason, evidence, decidedBy: ruling === null ? 'coordinator' : 'person', ruling },
    specificationLines: [
      ...new Set(files.flatMap(({ lines }) => lines.filter((line) => isPlanned(line) && nowOf(line) !== line))),
    ],
    costOfReversal,
  }

  const told = [
    masked.fields.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(masked.fields)}`,
    masked.fault,
  ]
  if (before === null) {
    const unwritten = endUnwritten(
      await step(amendSteps.writeEntry, () => appendLine($, call, amendmentsFile(folder), entry)),
    )
    if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, ...told]).text }
  }

  const isOld = [...amended].some(([each, one]) => JSON.stringify(one) !== JSON.stringify(requirements.get(each)))
  const old = new Set(entry.specificationLines)
  const outdated = files.filter(({ lines }) => lines.some((line) => old.has(line)))
  const writePlan = () =>
    changeJson($, call, planFile(folder), asPlan, (now) => ({ requirements: now?.requirements?.map(amendOne) }))
  // The line ends stand between the lines, so that each stays as it is.
  const writeLines = (path: string) =>
    changeText($, call, path, (now) =>
      now === null
        ? null
        : now
            .split(/(\r?\n)/)
            .map((line) => (old.has(line) ? nowOf(line) : line))
            .join(''),
    )
  const writes = [
    ...(isOld ? [() => step(amendSteps.writePlan, writePlan)] : []),
    ...outdated.map(({ path }) => () => step(amendSteps.writeSpecifications, () => writeLines(path))),
  ]
  for (const write of writes) {
    const unwritten = endUnwritten(await write())
    if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, amendTexts.cutShort(id), ...told]).text }
  }

  // In a session with a branch new words can be proven only once their item has landed, so the finding that the old ones
  // are not met ends here: it would hold that landing back. Nobody has to do or look at what is not built.
  const over = changes
    .map(({ requirement, statement, notBuilt, dropped }) => ({ requirement, hasWords: statement !== undefined, isOut: notBuilt === true || dropped === true }))
    .filter(({ hasWords, isOut }) => hasWords || isOut)
    .map(({ requirement, isOut }) => ({
      ...{ requirement, how: 'moot' as const, evidence: id },
      ends: isOut ? (['finding', 'carried', 'look'] as const) : (['finding'] as const),
    }))
  const unmet = await closeUnmet($, call, over)
  if (unmet.unwritten !== null) {
    const { unwritten } = unmet
    return { ...unwritten, text: ran([unwritten.text, amendTexts.cutShort(id), ...told]).text }
  }

  // What was added has no old words that anything could rest on.
  const changed = changes.filter(({ added }) => added !== true).map(({ requirement }) => requirement)
  const agents = await step(amendSteps.findOrders, () => findOrdered($, folder, changed))
  const isNew = before === null || writes.length > 0 || unmet.said !== null
  const ruled = rulings.items.find(({ number }) => number === ruling)
  const { text } = ran([
    isNew ? amendTexts.recorded(id, ids) : amendTexts.already(id, ids),
    ruled === undefined ? null : amendTexts.ruled(ruled.number, ruled.question, ruled.answer),
    ...changes
      .filter(({ statement, proof }) => statement !== undefined && proof === undefined)
      .map(({ requirement }) => amendTexts.proofStays(requirement, amended.get(requirement)?.proof ?? '')),
    outdated.length === 0 ? null : amendTexts.lines(outdated.map(({ path }) => path)),
    unmet.said,
    ...[...amended.values()].flatMap((one) => findStale(one, files, old, plan, folder)),
    ...describeResting(changed, plan, files),
    agents.length === 0 ? null : amendTexts.ordered(agents),
    ...told,
  ])
  return isNew ? { kind: 'ran', text } : refuse(text)
}

// The entry

/** What the entry says of one requirement. Its proof bears its kind before it, as in a line of a specification. */
function entryOf(
  { requirement, statement, proof, kind, added, notBuilt, dropped }: GivenChange,
  requirements: ReadonlyMap<string, PlannedRequirement>,
): Amendment['changes'][number] {
  const one = requirements.get(requirement)
  const proofOf = (words = '', sort?: string): string => (sort === undefined ? words : `${sort}: ${words}`)
  const planned = { statement: one?.statement ?? '', proof: proofOf(one?.proof, one?.kind) }
  const built = {
    statement: statement ?? planned.statement,
    proof: proof === undefined ? planned.proof : proofOf(proof, kind),
  }
  if (added === true) return { requirement, planned: null, built, added }
  if (notBuilt === true) return { requirement, planned, built: null, notBuilt }
  return dropped === true ? { requirement, planned, built: null, dropped } : { requirement, planned, built }
}

/** The entry this very call wrote before, or `null`: the last one of its requirements, and to the same end. */
function findEntry(
  entries: readonly Amendment[],
  given: Given,
  requirements: ReadonlyMap<string, PlannedRequirement>,
): Amendment | null {
  const { changes, ruling = null } = given
  const ids = new Set(changes.map(({ requirement }) => requirement))
  const last = entries.findLast((entry) => entry.changes.some(({ requirement }) => ids.has(requirement)))
  // Not what was planned: the plan may hold the new words by now.
  const endOf = (list: Amendment['changes']): string =>
    JSON.stringify(
      list.map(({ requirement, built, added, notBuilt, dropped }) => [
        ...[requirement, built?.statement, built?.proof],
        ...[added === true, notBuilt === true, dropped === true],
      ]),
    )
  if (last === undefined || last.ruling !== ruling) return null
  return endOf(last.changes) === endOf(changes.map((change) => entryOf(change, requirements))) ? last : null
}

// What is refused

/** How much each kind of proof shows: what a program decides, what somebody tried out, and what somebody judged. */
const strengths: Readonly<Record<ProofKind, number>> = { test: 3, command: 3, driven: 2, evaluation: 2, reading: 1, look: 1 }

/**
 * Whether the new proof shows less than the old one by its kind. A look is the person's own, for which nothing else stands.
 */
const isWeaker = (now: ProofKind | undefined, before: ProofKind): boolean =>
  now !== undefined && (before === 'look' ? now !== 'look' : strengths[now] < strengths[before])

function faultsIn(
  given: Given,
  requirements: ReadonlyMap<string, PlannedRequirement>,
  rulings: readonly Ruling[],
): readonly string[] {
  const { changes, ruling } = given
  const faults = (['reason', 'evidence', 'costOfReversal'] as const)
    .filter((field) => given[field] === undefined)
    .map(amendTexts.missing)
  const standing = standingRulings(rulings)
  for (const [index, change] of changes.entries()) {
    const field = `changes[${String(index)}]`
    const { requirement: id, statement, proof, kind, added, notBuilt, dropped } = change
    const one = requirements.get(id)
    if (one === undefined) {
      faults.push(amendTexts.notInPlan(field, id))
      continue
    }
    if (changes.findIndex(({ requirement }) => requirement === id) < index) faults.push(amendTexts.twice(field, id))
    if (one.dropped !== undefined) {
      faults.push(amendTexts.droppedAlready(id, one.dropped.ruling))
      continue
    }
    const hasWords = [statement, proof, kind].some((word) => word !== undefined)
    if ([hasWords, added, notBuilt, dropped].filter((each) => each === true).length !== 1) {
      faults.push(amendTexts.oneAlone(field))
    } else if ((proof === undefined) !== (kind === undefined)) faults.push(amendTexts.proofAndKind(field))
    else if (hasWords ? !changesWords(one, change) : notBuilt === true && one.notBuilt !== undefined) {
      faults.push(amendTexts.same(field, id))
    }
    if (proof !== undefined && kind !== undefined && lacksReason(kind, proof)) {
      faults.push(planTexts.noReason(`"${field}.proof"`, kind))
    }

    const bar = judgeRuling(one.source, ruling, standing)
    const changesStatement = statement !== undefined && statement !== one.statement
    if (ruling === undefined) {
      if (dropped === true) faults.push(amendTexts.dropNeedsRuling(id))
      // How it is shown is no word of theirs, but giving a proof takes back that it is not built, and a weaker one shows less.
      else if (bar === 'needed' && (!hasWords || changesStatement || one.notBuilt !== undefined || isWeaker(kind, one.kind))) {
        faults.push(amendTexts.needsRuling(id, one.source))
      } else if (one.kind === 'look' && kind !== undefined && kind !== 'look') faults.push(amendTexts.ownLook(id))
    } else if (bar === 'notStanding') faults.push(amendTexts.notStanding(id, ruling))
    // One that was added departs from nothing, and may come from the very ruling that asked for it.
    else if (bar === 'notLater' && added !== true) faults.push(amendTexts.notLater(id, one.source, ruling))
  }
  return faults
}

// The specifications

/** A file that holds requirements, with each of its lines without its end. */
interface Specification {
  readonly path: string
  readonly lines: readonly string[]
  /** Whether a session that has not begun builds by it. */
  readonly isLater: boolean
}

/**
 * Those the plan names and all in design/ and specs/: before the cut a requirement's line stands in the design alone, and
 * `plan` can have given it to another session than its line's.
 */
async function readSpecifications(
  $: EngineInterface,
  folder: string,
  { sessions }: Plan,
): Promise<readonly Specification[] | Unreadable> {
  const paths: string[] = []
  for (const inside of ['design', 'specs']) {
    const listed = await reach($, `${folder}/${inside}`, $.fs.list(`${folder}/${inside}`))
    if (listed.kind === 'unreadable') return listed.file
    const names = (listed.kind === 'found' ? listed.value : []).map(({ name }) => name)
    paths.push(...names.filter((name) => name.endsWith('.md')).map((name) => `${inside}/${name}`))
  }
  const pathOf = (session: Plan['sessions'][number]): string => session.specification ?? `specs/${session.name}.md`
  const later = new Set(sessions.filter(({ state }) => state === 'planned').map(pathOf))
  const files: Specification[] = []
  for (const path of new Set([...paths, ...sessions.map(pathOf)])) {
    const found = await readText($, `${folder}/${path}`)
    if (found.kind === 'unreadable') return found.file
    if (found.kind === 'missing') continue
    files.push({ path: `${folder}/${path}`, lines: found.value.split(/\r?\n/), isLater: later.has(path) })
  }
  return files
}

/** A sentence on each specification that should say what the plan says of this requirement now and does not. */
function findStale(
  one: PlannedRequirement,
  files: readonly Specification[],
  changed: ReadonlySet<string>,
  { sessions }: Plan,
  folder: string,
): readonly string[] {
  const holding = files.flatMap(({ path, lines }) =>
    lines.flatMap((line) => {
      const read = readRequirementLine(line)
      return read?.id === one.id ? [{ path, isRight: changed.has(line) || holdsWords(read, one) }] : []
    }),
  )
  const named = sessions.find(({ name }) => name === one.session)?.specification ?? null
  const own = `${folder}/${named ?? ''}`
  const isMissing = named !== null && !holding.some(({ path }) => path === own)
  const stale = [...holding.filter(({ isRight }) => !isRight).map(({ path }) => path), ...(isMissing ? [own] : [])]
  return stale.map((path) => amendTexts.notFound(path, one.id, writeLine(one)))
}

/** What rests on the changed requirements: the ones that need them, and the later specifications that cite them. */
function describeResting(
  changed: readonly string[],
  { requirements = [] }: Plan,
  files: readonly Specification[],
): readonly string[] {
  const needing = requirements
    .filter(({ dropped, notBuilt }) => dropped === undefined && notBuilt === undefined)
    .map(({ id, needs = [] }) => ({ id, needs: needs.filter((needed) => changed.includes(needed)) }))
    .filter(({ needs }) => needs.length > 0)
  const cites = (line: string, id: string): boolean =>
    new RegExp(`\\b${id}\\b`).test(line) && readRequirementLine(line)?.id !== id
  const citing = files
    .filter(({ isLater }) => isLater)
    .map(({ path, lines }) => ({ path, ids: changed.filter((id) => lines.some((line) => cites(line, id))) }))
    .filter(({ ids }) => ids.length > 0)
  return [
    ...(needing.length === 0 ? [] : [amendTexts.needed(needing)]),
    ...(citing.length === 0 ? [] : [amendTexts.cited(citing)]),
  ]
}
