// Sets the evidence for requirements of the plan.
//
// A call is taken whole or not at all. Evidence is added and never taken off: each entry is kept with the landing its item
// had and counts for that landing alone, so that an undo or a repair needs no step of its own here.
import type { EngineInterface } from 'claude-code'
import { goesIntoGit } from '../core/declared.ts'
import { findOpenSession } from '../core/holder.ts'
import { ledgerFolder, logFolder, planFile, reportFile, reportsFolder, rulingsFile, workFile, workFolder } from '../core/paths.ts'
import {
  asLedgerLine,
  asLogLine,
  asPlan,
  asReport,
  asRuling,
  asWork,
  isOfKind,
  openEntries,
  type Plan,
  type PlannedRequirement,
  proofKinds,
  type Session,
  type Work,
} from '../core/records.ts'
import { hasToLand, isBuilt, type RequirementState, stepOfPerson } from '../core/requirement-table.ts'
import { standingRulings } from '../core/sources.ts'
import { timeAt } from '../core/time.ts'
import type { Call, JsonObject, Operation, Outcome, Schema } from '../core/types.ts'
import { commitAt, isIn } from '../io/git.ts'
import { look } from '../io/holder.ts'
import { asWritten, enter, readOpen } from '../io/ledger.ts'
import { changeJson, reach, readJson, readLines } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { maskValue } from '../io/words.ts'
import { proveByHand, proveFields, proveSteps, proveTexts } from '../text/prove.ts'
import { secretStrings } from '../text/secrets.ts'
import { awaitedBy, closeUnmet } from './judge.ts'
import { readTable } from './plan-show.ts'
import { line } from './plan.ts'

type Evidence = NonNullable<PlannedRequirement['evidence']>[number]

/** One entry of a call, which the dispatch has held to the schema. */
interface Given {
  readonly requirements: readonly string[]
  readonly kind: Evidence['kind']
  readonly what: string
  readonly exitCode?: number
  readonly result?: string
  readonly commit?: string | undefined
  readonly left?: { readonly step: string; readonly ruling: number }
}

/** The kinds whose proof is something that ran, so that it matters on which commit. */
const isRun = (kind: Evidence['kind']): boolean => kind !== 'reading' && kind !== 'look'

export function prove($: EngineInterface): Operation {
  const id: Schema = { type: 'string', pattern: '^REQ-[1-9]\\d*$', description: proveFields.requirement }
  return {
    name: 'prove',
    summary: 'Sets the evidence for one requirement or for several',
    input: {
      type: 'object',
      properties: {
        entries: {
          type: 'array',
          minItems: 1,
          description: proveFields.entries,
          items: {
            type: 'object',
            properties: {
              requirements: { type: 'array', minItems: 1, items: id, description: proveFields.requirements },
              kind: { enum: proofKinds, description: proveFields.kind },
              what: { ...line, description: proveFields.what },
              exitCode: { type: 'integer', description: proveFields.exitCode },
              result: { ...line, description: proveFields.result },
              commit: {
                type: 'string',
                pattern: '^[0-9a-f]{4,64}$',
                description: proveFields.commit,
              },
              left: {
                type: 'object',
                description: proveFields.left,
                properties: {
                  step: { ...line, description: proveFields.leftStep },
                  ruling: { type: 'integer', minimum: 1, description: proveFields.leftRuling },
                },
                required: ['step', 'ruling'],
                additionalProperties: false,
              },
            },
            required: ['requirements', 'kind', 'what'],
            additionalProperties: false,
          },
        },
      },
      required: ['entries'],
      additionalProperties: false,
    },
    findMisfit: (input) => findMisfit(entriesIn(input)),
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runProve($, call),
    byHand: proveByHand,
  }
}

const entriesIn = ({ entries }: JsonObject): readonly Given[] => (entries ?? []) as unknown as readonly Given[]

function findMisfit(entries: readonly Given[]): string | null {
  for (const [index, { requirements, kind, exitCode, result, left }] of entries.entries()) {
    const field = isRun(kind) ? 'exitCode' : 'result'
    const isGiven = field === 'result' ? result !== undefined : exitCode !== undefined
    // A driven run may have been a wrong use, which answers in words.
    if (!isGiven && !(kind === 'driven' && result !== undefined)) {
      return proveTexts.lacks(`entries[${String(index)}].${field}`, kind)
    }
    if (left !== undefined && requirements.length > 1) return proveTexts.leftOfOne(`entries[${String(index)}].left`)
  }
  return null
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

async function runProve($: EngineInterface, call: Call): Promise<Outcome> {
  const standing = await look($, call)
  if (standing.kind !== 'holds') return failed(proveTexts.noSession)
  const folder = workFolder(call.place.roots, standing.held.work)
  const [work, plan] = await Promise.all([
    readJson($, workFile(folder), asWork),
    readJson($, planFile(folder), asPlan),
  ])
  if (work.kind === 'unreadable') return endUnreadable(work.file)
  if (plan.kind === 'unreadable') return endUnreadable(plan.file)
  const session = work.kind === 'found' ? findOpenSession(work.value) : null
  if (work.kind === 'missing' || session === null) return failed(proveTexts.noSession)
  if (plan.kind === 'missing') return refuse(proveTexts.noPlan)

  const given = entriesIn(call.input)
  // A commit has its form by the schema and is no secret.
  const texts = { entries: given.map((entry) => ({ ...entry, commit: null })) } as unknown as JsonObject
  const masked = await step(proveSteps.maskTexts, () => maskValue($, call, texts, ''))
  const entries = entriesIn(masked.value as JsonObject).map((entry, index) => ({
    ...entry,
    commit: given[index]?.commit,
  }))
  const states = await readStates($, folder, work.value, plan.value)
  const facts: Facts = { folder, session, work: work.value, plan: plan.value, states }
  const at = timeAt(await $.clock.now())
  const faults: string[] = []
  const taken: { readonly id: string; readonly evidence: Evidence }[] = []
  for (const [index, entry] of entries.entries()) {
    const judged = await step(proveSteps.judge, () => judge($, call, entry, facts))
    faults.push(...judged.faults.map((fault) => proveTexts.inEntry(index, fault)))
    const { kind, what, exitCode, result } = entry
    const shown = [...(exitCode === undefined ? [] : [String(exitCode)]), ...(result === undefined ? [] : [result])]
    for (const { id, landing, commit } of judged.taken) {
      taken.push({ id, evidence: { at, kind, what, result: shown.join(': '), commit, landing } })
    }
  }
  if (faults.length > 0) return refuse(proveTexts.refused(faults))

  let after: Plan = plan.value
  const written = await step(proveSteps.writePlan, () =>
    changeJson($, call, planFile(folder), asPlan, (old) => {
      if (old === null) return null
      const requirements = (old.requirements ?? []).map((one) => addTo(one, taken))
      after = { ...old, requirements }
      return { requirements }
    }),
  )
  const unwritten = endUnwritten(written)
  if (unwritten !== null) return unwritten
  const now = await readStates($, folder, work.value, after)
  const proven = [...new Set(taken.map(({ id }) => id))].filter((id) => now.get(id) === 'proven')
  // Behind the plan, so that a call that is cut off between them is made good by the same call.
  const shown = proven.flatMap((id) => {
    const evidence = taken.findLast((one) => one.id === id)?.evidence
    return evidence === undefined ? [] : [{ requirement: id, how: 'fixed' as const, evidence: `${evidence.what}: ${evidence.result}` }]
  })
  // What was found behind this very proof is not refuted by it. In no commit a repair leaves the same proof as before it.
  const { items: open } = await readOpen($, call)
  const newer = open.filter((entry) => {
    if (awaitedBy(entry) !== 'finding') return false
    const held = plan.value.requirements?.find(({ id }) => id === entry.requirement)?.evidence ?? []
    const again = taken.filter(({ id, evidence }) => id === entry.requirement && evidence.landing !== null).map(({ evidence }) => keyOf(evidence))
    return held.some((one) => again.includes(keyOf(one)) && Date.parse(entry.at) > Date.parse(one.at))
  })
  const isHeld = (id: string): boolean => newer.some(({ requirement }) => requirement === id)
  const closed = await closeUnmet($, call, shown.map((one) => (isHeld(one.requirement) ? { ...one, ends: ['carried'] } : one)))
  const steps = closed.unwritten === null ? await leaveSteps($, call, entries, proven) : { said: [], unwritten: null }
  const left = closed.unwritten ?? steps.unwritten
  const { text } = ran([
    proven.length === 0 ? null : proveTexts.proven(proven),
    closed.said,
    newer.length === 0 ? null : proveTexts.sameProof(newer.map(({ id }) => id)),
    ...steps.said,
    ...taken.flatMap(({ id, evidence }) => {
      const asked = after.requirements?.find((one) => one.id === id)?.kind
      return proven.includes(id) || asked === undefined ? [] : [proveTexts.beside(id, evidence.kind, asked)]
    }),
    masked.fields.length === 0 ? null : `${secretStrings.notKept} ${proveTexts.maskedIn(masked.fields)}`,
    masked.fault,
    left?.text ?? null,
  ])
  return { ...(left ?? { kind: 'ran' }), text }
}

/**
 * Gives the person each step that a ruling left with them, so that the closing message counts its requirement apart. One
 * that stands already is only named.
 */
async function leaveSteps(
  $: EngineInterface,
  call: Call,
  entries: readonly Given[],
  proven: readonly string[],
): Promise<{ readonly said: readonly string[]; readonly unwritten: ReturnType<typeof endUnwritten> }> {
  const given = new Map(entries.flatMap(({ requirements: [id = ''], left }) => (left === undefined ? [] : [[id, left] as const])))
  if (given.size === 0) return { said: [], unwritten: null }
  return step(proveSteps.leaveSteps, async () => {
    const { items } = await readOpen($, call)
    const wanted = [...given].map(([id, left]) => ({ id, left, stands: stepOfPerson(id, items) }))
    const toOpen = wanted.filter(({ id, stands }) => stands === undefined && proven.includes(id))
    const open = toOpen.map(({ id, left }) => ({ kind: 'step', holder: 'person', text: left.step, requirement: id, note: proveTexts.leftBy(left.ruling) }))
    const entered = open.length === 0 ? null : await enter($, call, { open })
    const written = asWritten(entered)
    const unwritten = written === null ? null : endUnwritten(written)
    const ids = entered?.kind === 'entered' ? entered.ids : []
    return {
      said: wanted.flatMap(({ id, stands }) => {
        if (stands === undefined && !proven.includes(id)) return [proveTexts.notLeft(id)]
        const entry = stands?.id ?? ids[toOpen.findIndex((one) => one.id === id)]
        return entry === undefined ? [] : [proveTexts.leftWith(id, entry)]
      }),
      unwritten,
    }
  })
}

const keyOf = ({ kind, what, result, commit, landing }: Evidence): string => JSON.stringify([kind, what, result, commit, landing])

/** The requirement with what this call showed of it. The same evidence stands once, whenever it was given. */
function addTo(
  one: PlannedRequirement,
  taken: readonly { readonly id: string; readonly evidence: Evidence }[],
): PlannedRequirement {
  const evidence = [...(one.evidence ?? [])]
  for (const { id, evidence: shown } of taken) {
    if (id === one.id && !evidence.some((each) => keyOf(each) === keyOf(shown))) evidence.push(shown)
  }
  return evidence.length === (one.evidence ?? []).length ? one : { ...one, evidence }
}

/** What an entry is judged by. */
interface Facts {
  readonly folder: string
  readonly session: Session
  readonly work: Work
  readonly plan: Plan
  /** The state of each requirement before the call. */
  readonly states: ReadonlyMap<string, RequirementState>
}

async function readStates(
  $: EngineInterface,
  folder: string,
  work: Work,
  plan: Plan,
): Promise<Facts['states']> {
  return new Map((await readTable($, folder, work, plan)).map(({ requirement, state }) => [requirement.id, state]))
}

interface Judged {
  readonly faults: readonly string[]
  /** Each requirement of the entry, with its item's landing and the full name of the commit, where one was asked for. */
  readonly taken: readonly { readonly id: string; readonly landing: string | null; readonly commit: string | null }[]
}

async function judge($: EngineInterface, call: Call, entry: Given, facts: Facts): Promise<Judged> {
  const { kind, what, exitCode = 0 } = entry
  const faults: string[] = []
  const taken: { id: string; landing: string | null; commit: string | null }[] = []
  if (exitCode !== 0) faults.push(proveTexts.failedRun(kind, exitCode))
  const place = isRun(kind) ? null : await findPlaceFault($, facts.folder, { kind, what, requirements: entry.requirements })
  if (place !== null) faults.push(place)
  if (entry.left !== undefined) {
    const by = await findPlaceFault($, facts.folder, { kind: 'look', what: `ruling ${String(entry.left.ruling)}`, requirements: [] })
    if (by !== null) faults.push(by)
  }
  const { requirements = [], items = [] } = facts.plan
  for (const id of new Set(entry.requirements)) {
    const requirement = requirements.find((one) => one.id === id)
    const item = items.find((one) => one.dropped === undefined && one.requirements.includes(id))
    const state = facts.states.get(id)
    if (requirement === undefined || state === undefined) faults.push(proveTexts.noRequirement(id))
    else if (state === 'dropped' || state === 'amended' || state === 'carried') faults.push(proveTexts.isOver(id, state))
    else if (item === undefined) faults.push(proveTexts.onNoItem(id))
    else {
      const landing = item.landed ?? null
      const { branch } = facts.session
      const isToLand = (branch !== null && isBuilt(item, facts)) || hasToLand(requirement, item, facts)
      if (landing === null && isToLand) faults.push(proveTexts.notLanded(id, item.id))
      // Without a branch, and for an item of which nothing goes into Git, it does not matter on which commit it ran.
      else if (branch === null || !goesIntoGit(item) || !isRun(kind)) taken.push({ id, landing, commit: null })
      else {
        const found = await judgeCommit($, call, entry.commit, branch, { id: item.id, landed: landing }, facts)
        if ('fault' in found) faults.push(found.fault)
        else taken.push({ id, landing, commit: found.commit })
      }
    }
  }
  return { faults: [...new Set(faults)], taken }
}

/** Why the report or the ruling that an entry rests on does not count, or `null`. */
async function findPlaceFault(
  $: EngineInterface,
  folder: string,
  { kind, what, requirements }: { readonly kind: Evidence['kind']; readonly what: string; readonly requirements: readonly string[] },
): Promise<string | null> {
  if (kind === 'reading') {
    const reports = reportsFolder(folder)
    const listed = await reach($, reports, $.fs.list(reports))
    if (listed.kind === 'unreadable') return nameFile(listed.file)
    const names = listed.kind === 'found' ? listed.value.map(({ name }) => name) : []
    // An agent's name holds no dot, and its report bears the round behind it.
    const rounds = names.filter((name) => name.endsWith('.json') && name.split('.')[0] === what).map((name) => Number(name.split('.')[1]))
    if (rounds.length === 0) return proveTexts.noReport(what)
    return findReadingFault($, folder, { what, requirements, rounds })
  }
  const [, number] = /^ruling ([1-9]\d*)$/.exec(what) ?? []
  const { items, unreadable } = await readLines($, rulingsFile(folder), asRuling)
  // The line that takes it back may be the one that cannot be read.
  if (unreadable[0] !== undefined) return nameFile(unreadable[0])
  const stands = standingRulings(items).some(({ numbers }) => numbers.includes(Number(number)))
  return stands ? null : proveTexts.noRuling(what)
}

/** Why these rounds of an agent's reports do not show the requirements, or `null`. */
async function findReadingFault(
  $: EngineInterface,
  folder: string,
  { what, requirements, rounds }: { readonly what: string; readonly requirements: readonly string[]; readonly rounds: readonly number[] },
): Promise<string | null> {
  const { items } = await readLines($, ledgerFolder(folder), asLedgerLine)
  const entries = openEntries(items)
  const answered = new Set<string>()
  /** What the rounds behind the one that is read say of each entry they read again, the newest first. */
  const reread = new Map<string, { readonly state: 'closed' | 'open'; readonly round: number }>()
  let counted = 0
  for (const round of rounds.toSorted((one, other) => other - one)) {
    const report = await readJson($, reportFile(folder, what, round), asReport)
    if (report.kind === 'unreadable') return nameFile(report.file)
    // The last text of an agent that filed none says nothing the program can read, nor does one that waits on a question.
    if (report.kind === 'missing' || 'unstructured' in report.value) continue
    const { status, requirements: verdicts } = report.value
    if (status === 'needs-answer' && verdicts.length === 0) continue
    for (const { id, verdict } of verdicts.filter((one) => requirements.includes(one.id) && !answered.has(one.id))) {
      answered.add(id)
      // The reading of a fix names no requirement, so one behind it is mended, but what nobody could see stays unseen. One
      // that no round answers counts, as of a reader who held it as text.
      if (verdict === 'not-seen' || (verdict !== 'met' && counted === 0)) return proveTexts.notShown(what, id, verdict)
      const left = verdict === 'met' ? undefined : entries.find((one) => one.requirement === id && reread.get(one.id)?.state === 'open')
      if (left !== undefined) return proveTexts.notMended(what, reread.get(left.id)?.round ?? round, id, left.id)
    }
    counted += 1
    for (const { entry, state } of report.value.reread ?? []) if (!reread.has(entry)) reread.set(entry, { state, round })
    if (requirements.every((id) => answered.has(id))) return null
  }
  return counted === 0 ? proveTexts.saysNothing(what) : null
}

/**
 * The commit by its full name, or why nothing that ran on it counts. It has to lie on the session's branch and to hold the
 * item's landing. The branch alone is asked of what a review read, which never lands, and of an item that landed in an
 * earlier session, since a squashed merge leaves that landing on no branch.
 */
async function judgeCommit(
  $: EngineInterface,
  { place: { workspace } }: Call,
  named: string | undefined,
  branch: string,
  { id, landed }: { readonly id: string; readonly landed: string | null },
  { folder, session }: Facts,
): Promise<{ readonly commit: string } | { readonly fault: string }> {
  if (named === undefined) return { fault: proveTexts.noCommit(branch) }
  const commit = await commitAt($, workspace, `${named}^{commit}`)
  if (commit === null) return { fault: proveTexts.unknownCommit(named) }
  const { items: lines } = await readLines($, logFolder(folder), asLogLine)
  const landing = lines.findLast((one) => isOfKind(one, 'landed') && one.commit === landed)
  const isEarlier = landing !== undefined && landing.session !== session.name
  const asked = isEarlier ? null : landed
  if (!(await isIn($, workspace, commit, branch))) {
    return { fault: proveTexts.notOnBranch(commit, branch, asked === null ? null : { item: id, as: asked }) }
  }
  if (asked === null || (await isIn($, workspace, asked, commit))) return { commit }
  return { fault: proveTexts.beforeLanding(commit, id, asked) }
}
