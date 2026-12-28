// Renders one agent's order from an item of the plan and a job, files it in the work's `briefs/`, and gives back the
// `Agent` call that starts the agent, for the coordinator to make as it stands.
//
// The coordinator types none of the order but the notes, and the notes grant nothing (`mod/core/order.ts`). The name is
// the next free one of the item and the job; it is taken by the file, which is made only where none stands, so two calls
// at once each get a name of their own. `after` names an agent of the work that does not run, whose work this one takes
// up: it is judged as the call is read, so that nothing passes its refusal, and the order then says where that agent's
// order, reports, messages, questions, tree and branch stand, and the branches of the agents whose work came to it. That
// an order takes the same agent's work up already is one of the reasons. Once the order is written, the agent's open
// questions and the messages held back for it close in the ledger. Behind the first order of a session stands when it will
// probably be done.
import type { EngineInterface } from 'claude-code'
import { findOpenSession } from '../core/holder.ts'
import { findJob, getsTree, jobs, typeOf, type Job } from '../core/jobs.ts'
import { agentCallOf, type Ordered } from '../core/model.ts'
import { isPlanning } from '../core/names.ts'
import {
  askParts,
  earlierProofs,
  lineOf,
  readFacts,
  renderOrder,
  type Earlier,
  type Order,
  type OrderFacts,
} from '../core/order.ts'
import {
  briefFile,
  messagesFile,
  planFile,
  reportFile,
  scratchFolder,
  sessionCacheFolder,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { admittedPlaces } from '../core/places.ts'
import { promptFiles } from '../core/prompt.ts'
import { hasNothingLeft, isElsewhere } from '../core/ready.ts'
import {
  asHelper,
  asPlan,
  asReport,
  asWork,
  type Helper,
  type Plan,
  type PlannedItem,
  type Work,
} from '../core/records.ts'
import type {
  BriefPart,
  BriefRefusal,
  Call,
  ChecklistRule,
  Found,
  JsonObject,
  Operation,
  Outcome,
  Passable,
  Refusal,
  RefusalFacts,
  Schema,
  Unreadable,
} from '../core/types.ts'
import { type Filed, isName, nextName, readOrders, recordFile, runs } from '../io/agents.ts'
import { checklistsOf, namesOfChecklists } from '../io/checklists.ts'
import { readSettings, type Settings } from '../io/config.ts'
import { commitAt } from '../io/git.ts'
import { historyOf } from '../io/history.ts'
import { look } from '../io/holder.ts'
import { closeEntry, readOpen } from '../io/ledger.ts'
import { createText, reach, readJson } from '../io/store.ts'
import { endUnreadable, endUnwritten, ran, refuse, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { spellPath } from '../io/workspace.ts'
import { briefCallTexts, briefSteps, briefTexts } from '../text/brief.ts'
import { estimateSteps } from '../text/estimate.ts'
import { planTexts } from '../text/plan.ts'
import { readerTexts } from '../text/review-orders.ts'
import { secretStrings } from '../text/secrets.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, workTexts } from '../text/work.ts'
import { findDue } from './brief-findings.ts'
import { estimateAtOrder } from './estimate.ts'
import { findMisplaced, line } from './plan.ts'
import { isAbsolute } from './render.ts'
import { tellFault } from './sections.ts'

const text: Schema = { type: 'string', minLength: 1 }

export function brief(
  $: EngineInterface,
  parts: readonly BriefPart[],
  refusals: readonly BriefRefusal[],
  rules: readonly ChecklistRule[],
): Operation {
  return {
    name: 'brief',
    summary: "Renders an agent's order from an item of the plan and a job, and gives the call that starts the agent",
    input: {
      type: 'object',
      properties: {
        item: { type: 'string', pattern: '^S[1-9]\\d*$', description: "The id of the plan's item, such as S7." },
        job: { enum: jobs.filter((one) => one !== 'check'), description: 'What the agent does.' },
        notes: {
          ...text,
          description: 'A few sentences for this agent alone.',
        },
        paths: {
          type: 'array',
          items: line,
          description:
            "Files the agent is to change beyond those its item names, each relative to the project's folder, or absolute inside the work's own design/ or specs/ folder.",
        },
        after: {
          type: 'string',
          pattern: '^[\\w-]+$',
          description: 'The name of an agent of this work that does not run, whose work this one takes up.',
        },
        findings: {
          type: 'array',
          items: { type: 'string', pattern: '^L-[1-9]\\d*$', description: 'an id such as L-7' },
          minItems: 1,
          description:
            'For the job fix alone: the ids of the open findings this agent mends, such as L-7, where the item was given those of more than one cause. Left out, it is all of them.',
        },
        checklists: {
          type: 'array',
          items: line,
          minItems: 1,
          description:
            'For the job read-plan alone: the names of the checklists the agent reads by, such as essential. Left out, it is words.',
        },
      },
      required: ['item', 'job'],
      additionalProperties: false,
    },
    findMisfit: ({ job, checklists, findings }) => {
      if (findings !== undefined && job !== 'fix') return briefCallTexts.findingsElsewhere(job as string)
      return checklists === undefined || job === 'read-plan' ? null : briefCallTexts.checklistsElsewhere(job as string)
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runBrief($, call, { parts, refusals, rules }),
    byHand: [
      "Write the order yourself as the prompt of the Agent call: the paths of the guide files in the plugin's guide/ folder, each requirement line of the item from plan.json with its source and proof, and the path of the job's page in the plugin's jobs/ folder.",
      'Pass isolation "worktree" on the call for a writer, and for a runner on any job but research, where the project\'s folder has git.',
      `Write no key, password or other secret into byhand.md, and put "${secretStrings.removed}" in its place.`,
      noteByHand,
    ],
  }
}

/**
 * Asks the reasons for which an order is refused, each once, of the read `goOn` writes the order from. Those nothing
 * passes come first, and one of them that refuses ends the call. One that may be passed and breaks refuses as it would,
 * naming itself, since its question went unanswered; one nothing passes that breaks ends the call.
 */
async function judge(
  $: EngineInterface,
  call: Call,
  { facts, held }: Pick<Extract<Read, { kind: 'read' }>, 'facts' | 'held'>,
  refusals: readonly BriefRefusal[],
  goOn: () => Promise<Outcome>,
): Promise<Outcome | Passable> {
  for (const { ask } of refusals.filter(({ isPassable }) => !isPassable)) {
    const sentence = await step(briefSteps.askRefusals, () => ask(facts))
    if (sentence !== null) return refuse(sentence)
  }
  const found: (Refusal & { readonly isPassable: true })[] = []
  for (const { name, ask } of refusals.filter(({ isPassable }) => isPassable)) {
    try {
      const sentence = await ask(facts)
      if (sentence !== null) found.push({ reason: sentence, instead: null, isPassable: true })
    } catch (error) {
      if (call.signal.aborted) throw error
      const told = await tellFault($, call, error, call, 'brief')
      found.push({ reason: briefCallTexts.unjudged(name, told), instead: null, isPassable: true })
    }
  }
  const [refusal, ...others] = found
  return refusal === undefined ? goOn() : { kind: 'refused', refusal, others, work: held, goOn }
}

/**
 * The one reason for which an order is refused on account of a path: one of the item's or of `paths` that the agent's type
 * may not write. A reviewer and a `research` runner change no file, so a path in `paths` is refused there, and any other
 * agent changes only files of the project and of the work's own design/ and specs/. No sentence of the notes is judged.
 * `override` passes it.
 */
export function pathRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'paths',
    isPassable: true,
    ask: async ({ item, job, input, folder }) => {
      const own = pathsOf(input)
      const found = findJob(job)
      if (found.kind !== 'job' || !getsTree(found.job)) {
        const [first] = own
        return first === undefined ? null : briefCallTexts.noPaths('paths[0]', first, job)
      }
      const given = [
        ...item.paths.map((path, index) => [`${item.id}.paths[${String(index)}]`, path] as const),
        ...own.map((path, index) => [`paths[${String(index)}]`, path] as const),
      ]
      return findMisplaced($, folder, given)
    },
  }
}

/**
 * Whether the agent of an order gets a tree of its own where the folder has git. A writer of the work's own documents alone
 * gets none, since its drafts go into its scratch folder and nothing of the project changes. `folder` is the work's.
 */
export async function getsOwnTree(
  $: EngineInterface,
  folder: string,
  { job, paths }: { readonly job: Job; readonly paths: readonly string[] },
): Promise<boolean> {
  if (!getsTree(job)) return false
  return typeOf(job) !== 'writer' || paths.length === 0 || !(await areDocuments($, folder, paths))
}

/** Whether every path lies in the design/ or specs/ of the work, whose folder is given. A plan needs no git. */
export async function areDocuments($: EngineInterface, folder: string, paths: readonly string[]): Promise<boolean> {
  if (!paths.every(isAbsolute)) return false
  const given = paths.map((path) => ['paths', path] as const)
  return (await findMisplaced($, folder, given)) === null
}

/**
 * A path as the order names it: an absolute one spelled, so that a drive's case, a separator or a link does not decide
 * where it lies, and a relative one, or one that cannot be spelled, as given.
 */
export function spelled($: EngineInterface, path: string): Promise<string> {
  return isAbsolute(path) ? spellPath($, path).catch(() => path) : Promise.resolve(path)
}

/**
 * The reason for which a successor's order is refused: an order in the work's `briefs/` takes up the work of the agent
 * `after` names already, by its line `Succeeds:`, so that one agent's work is not taken up twice. Nothing passes it. It judges
 * the orders as the call read them, where an order or the folder
 * of them that could not be read has ended the call already, naming the file, since it may be such an order.
 */
export const successorRefusal: BriefRefusal = {
  name: 'after',
  isPassable: false,
  ask: async ({ input, orders }) => {
    // As `readCall` judged it: the name the earlier agent's record gives.
    const { after } = givenOf(input)
    if (after === undefined) return null
    // The newest, since two calls at once may each have written one.
    const newest = (await orders()).items.findLast(({ succeeds }) => succeeds === after)
    return newest === undefined ? null : briefCallTexts.succeeded(after, newest.path, newest.name)
  },
}

/** Asks at the first need, and gives that answer to everyone who asks later. */
export function once<T>(ask: () => Promise<T>): () => Promise<T> {
  let asked: Promise<T> | null = null
  return () => (asked ??= ask())
}

/** The fields of a call. */
interface Given {
  readonly item: string
  readonly job: Job
  readonly notes?: string
  readonly paths?: readonly string[]
  readonly after?: string
  readonly checklists?: readonly string[]
}

/** The dispatch has held the fields to the schema, so each has its type here. */
const givenOf = (input: JsonObject): Given => input as unknown as Given
export const pathsOf = (input: JsonObject): readonly string[] => givenOf(input).paths ?? []

/** The `Agent` call for an order that stands, as the coordinator reads it. */
export const giveCall = (ordered: Ordered): string =>
  `${briefCallTexts.briefed(ordered.path)}\n${JSON.stringify(agentCallOf(ordered), null, 2)}`

/** What a call names, as the order is rendered from it, or the outcome that ends the call before. */
type Read =
  | { readonly kind: 'end'; readonly outcome: Outcome }
  | {
      readonly kind: 'read'
      readonly facts: RefusalFacts
      /** The sentences on secrets taken out of the notes and the paths, for the answer. */
      readonly told: readonly (string | null)[]
      /** The name of the work this conversation held when it was read, whose folder `facts` names. */
      readonly held: string
      readonly job: Job
      readonly work: Work
      readonly requirements: NonNullable<Plan['requirements']>
      /** The agent `after` names, or `null` where the call names none. */
      readonly earlier: Earlier | null
      /** The ids of its questions and of the messages held back for it open in the ledger, which its successor's order carries. */
      readonly handedOn: readonly string[]
    }

async function readCall($: EngineInterface, call: Call): Promise<Read> {
  const end = (outcome: Outcome): Read => ({ kind: 'end', outcome })
  // The dispatch has taken the folder, unless no work stands there.
  const standing = await look($, call)
  if (standing.kind !== 'holds') return end({ kind: 'failed', text: statusTexts.noWork })
  const name = standing.held.work
  const folder = workFolder(call.place.roots, name)
  const work = await readJson($, workFile(folder), asWork)
  if (work.kind === 'unreadable') return end(endUnreadable(work.file))
  if (work.kind === 'missing') return end(refuse(workTexts.noWork(name)))
  if (work.value.end !== null) return end(refuse(workTexts.workEnded(name)))
  const session = findOpenSession(work.value)
  if (session === null) return end(refuse(briefCallTexts.noSession(name)))

  const { input } = call
  const fields = givenOf(input)
  const plan = await step(briefSteps.readPlan, () => readJson($, planFile(folder), asPlan))
  if (plan.kind === 'unreadable') return end(endUnreadable(plan.file))
  const id = fields.item
  const item = plan.kind === 'found' ? plan.value.items?.find((one) => one.id === id) : undefined
  if (item === undefined) return end(refuse(briefCallTexts.unknownItem(id)))
  if (item.dropped !== undefined) return end(refuse(briefCallTexts.itemDropped(id, item.dropped)))
  const begun = work.value.sessions.map(({ name: one }) => one)
  if (plan.kind === 'found' && hasNothingLeft(item, plan.value, begun)) return end(refuse(briefCallTexts.nothingLeft(id)))
  // Judged here and not among the reasons, so that override does not pass it.
  const { after: named } = fields
  const orders = once(() => readOrders($, folder))
  const after =
    named === undefined ? null : await step(briefSteps.readEarlier, () => readEarlier($, call, name, named, orders))
  if (after?.kind === 'end') return after

  // The order is a file every agent of it reads, so a secret in the notes or a path is not kept there. The reasons judge
  // what the order holds: each text with its secrets taken out once, then each path spelled once.
  const typed = [
    ...(fields.notes === undefined ? [] : [['notes', fields.notes] as const]),
    ...pathsOf(input).map((path, index) => [`paths[${String(index)}]`, path] as const),
  ]
  const masked = await step(briefSteps.maskTexts, async () => {
    const all = []
    for (const [field, words] of typed) all.push({ field, ...(await maskWords($, call, words)) })
    return all
  })
  const maskedIn = masked.filter(({ isMasked }) => isMasked).map(({ field }) => field)
  const told = [
    maskedIn.length === 0 ? null : `${secretStrings.notKept} ${planTexts.maskedIn(maskedIn)}`,
    masked.find(({ fault }) => fault !== null)?.fault ?? null,
  ]
  const notes = masked.find(({ field }) => field === 'notes')?.text
  const given = masked.filter(({ field }) => field !== 'notes').map(({ text }) => text)
  const paths = await Promise.all(given.map((path) => spelled($, path)))
  const judged: JsonObject = {
    ...input,
    ...(notes === undefined ? {} : { notes }),
    ...(fields.paths === undefined ? {} : { paths }),
    // The name the earlier agent's record gives, which the reasons judge.
    ...(after === null ? {} : { after: after.value.name }),
  }
  return {
    kind: 'read',
    facts: {
      item,
      job: fields.job,
      session,
      input: judged,
      folder,
      scope: call,
      isPlanSession: isPlanning(work.value, session.name),
      history: once(() => historyOf($, call.place.workspace)),
      orders,
    },
    told,
    held: name,
    job: fields.job,
    work: work.value,
    requirements: plan.kind === 'found' ? (plan.value.requirements ?? []) : [],
    earlier: after?.value ?? null,
    handedOn: after?.open ?? [],
  }
}

/**
 * The agent `after` names in the work `work`, as its record and the files it left give it, with the ids of its open
 * questions in the ledger and of the messages that wait there to start it, which now never will, or the outcome that refuses the call: no record of that name stands, or the agent runs by
 * `runs`. From the record on, the agent bears the name its record gives, which a name typed in another case finds where
 * the disk does not tell case apart.
 */
async function readEarlier(
  $: EngineInterface,
  scope: Call,
  work: string,
  typed: string,
  readAll: RefusalFacts['orders'],
): Promise<
  | { readonly kind: 'end'; readonly outcome: Outcome }
  | {
      readonly kind: 'found'
      readonly value: Earlier
      readonly open: readonly string[]
    }
> {
  const end = (outcome: Outcome) => ({ kind: 'end', outcome }) as const
  const folder = workFolder(scope.place.roots, work)
  const record = await readJson($, recordFile(folder, typed), asHelper)
  if (record.kind === 'unreadable') return end(endUnreadable(record.file))
  if (record.kind === 'missing') return end(refuse(briefCallTexts.unknownAfter(typed, work)))
  const { name, rounds = 1 } = record.value
  if (await runs($, record.value)) return end(refuse(briefCallTexts.afterRuns(name)))
  const reports: { round: number; path: string }[] = []
  let reported: Earlier['reported'] = null
  for (let round = 1; round <= rounds; round += 1) {
    const path = reportFile(folder, name, round)
    const report = await readJson($, path, asReport)
    if (report.kind === 'unreadable') return end(endUnreadable(report.file))
    if (report.kind === 'missing') continue
    reports.push({ round, path })
    reported = 'questions' in report.value ? { round, questions: report.value.questions } : null
  }
  const ledger = await readOpen($, scope, work)
  const [shut] = ledger.unreadable
  if (shut !== undefined) return end(endUnreadable(shut))
  const open = ledger.items.filter(({ kind, agent }) => kind === 'question' && agent === name)
  const waiting = ledger.items.filter(({ kind, agent }) => kind === 'message' && agent === name)
  const messages = messagesFile(folder, name)
  const [orders, hasMessages, tree] = await Promise.all([
    readAll(),
    reach($, messages, $.fs.exists(messages)),
    treeOf($, record.value),
  ])
  // An order that cannot be read may be one that takes up this agent's work.
  const [unread] = orders.unreadable
  if (unread !== undefined) return end(endUnreadable(unread))
  for (const found of [hasMessages, tree]) if (found.kind === 'unreadable') return end(endUnreadable(found.file))
  const forerunners = await findForerunners($, folder, name, orders.items)
  if (forerunners.kind === 'unreadable') return end(endUnreadable(forerunners.file))
  return {
    kind: 'found',
    value: {
      name,
      order: orders.items.find((one) => one.name === name)?.path ?? null,
      reports,
      messages: hasMessages.kind === 'found' && hasMessages.value ? messages : null,
      reported,
      open: open.map(({ text }) => text),
      tree: tree.kind === 'found' ? tree.value : null,
      forerunners: forerunners.value,
    },
    open: [...open, ...waiting].map(({ id }) => id),
  }
}

/**
 * The agent's tree and its branch, where its record names both and the tree stands, and else `missing`. A tree stands
 * where its `.git` does, since a tree git removed can leave its folder behind, empty or with ignored files.
 */
async function treeOf($: EngineInterface, record: Helper): Promise<Found<NonNullable<Earlier['tree']>>> {
  const { tree = null, branch = null } = record
  if (tree === null || branch === null) return { kind: 'missing' }
  const stands = await reach($, `${tree}/.git`, $.fs.exists(`${tree}/.git`))
  if (stands.kind !== 'found') return stands
  return stands.value ? { kind: 'found', value: { path: tree, branch } } : { kind: 'missing' }
}

/**
 * The agents whose work came to the agent `name` in turn, followed back by the line `Succeeds:` of each order from its
 * own among `orders`, each whose tree stands with its branch, the oldest first; or the first file that cannot be read. It
 * stops at a name met before, at one that is no agent's name, and at an order that does not stand.
 */
async function findForerunners(
  $: EngineInterface,
  folder: string,
  name: string,
  orders: readonly Filed[],
): Promise<
  | { readonly kind: 'found'; readonly value: Earlier['forerunners'] }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }
> {
  const found: { name: string; path: string; branch: string; successor: string }[] = []
  let successor = name
  for (const before of lineOf(orders, name).slice(1)) {
    if (!isName(before)) break
    const record = await readJson($, recordFile(folder, before), asHelper)
    if (record.kind === 'unreadable') return record
    const tree = record.kind === 'found' ? await treeOf($, record.value) : null
    if (tree?.kind === 'unreadable') return tree
    if (tree?.kind === 'found') found.push({ name: before, ...tree.value, successor })
    successor = before
  }
  return { kind: 'found', value: found.reverse() }
}

/** The registry's lists that `brief` reads. */
interface Lists {
  readonly parts: readonly BriefPart[]
  readonly refusals: readonly BriefRefusal[]
  readonly rules: readonly ChecklistRule[]
}

/**
 * Reads the call once and judges it, so that the order the dispatch lets it write is the one its reasons were asked of,
 * also where a plan, a session or the held work changes beside it.
 */
async function runBrief($: EngineInterface, call: Call, lists: Lists): Promise<Outcome | Passable> {
  const read = await readCall($, call)
  if (read.kind === 'end') return read.outcome
  return judge($, call, read, lists.refusals, async () => {
    const outcome = await writeBrief($, call, read, lists)
    return outcome.kind === 'ran' ? ran([outcome.text, await nameEnd($, call)]) : outcome
  })
}

/**
 * The end of the session where nobody has been told one, since the first agent goes out next. The order stands by now, and the
 * same call made again would write another, so a fault gives its sentence in place of a throw.
 */
export async function nameEnd($: EngineInterface, call: Call): Promise<string | null> {
  try {
    return await step(estimateSteps.nameEnd, () => estimateAtOrder($, call))
  } catch (error) {
    if (call.signal.aborted) throw error
    return tellFault($, call, error, call, 'brief')
  }
}

/** What an order is written from: a call as it was read, or what another operation gives in its place. */
type ToWrite = Extract<Read, { kind: 'read' }> & {
  /** The agent's name, where the caller has given it out already. Left out, it is the next free one. */
  readonly name?: string
  /** Whether a person sees what is read. Left out, the item says it. */
  readonly isFace?: boolean
  /** The commit at which the change a stage reads begins. Left out or `null`, the order names where the branch stands. */
  readonly begins?: string | null
  /** What has to stand before the agent of this name goes out, or why it could not be written. */
  readonly beforeCall?: (name: string) => Promise<Outcome | null>
}

/**
 * Writes one order and gives the `Agent` call for it: for `brief`, and for each operation that orders an agent itself.
 * With `facts.reading`, the order is a reader's, by what its plan gives it.
 */
export async function writeBrief(
  $: EngineInterface,
  call: Call,
  { facts, told, held, job, work, requirements, earlier, handedOn, name: given, isFace, begins, beforeCall }: ToWrite,
  { parts, rules }: Lists,
): Promise<Outcome> {
  const { item, session, input, folder, isPlanSession, history, reading } = facts
  // The notes and the paths as they were judged, which the order holds.
  const fields = givenOf(input)
  const notes = fields.notes ?? null
  const paths = pathsOf(input)
  const { name } = work

  const type = typeOf(job)
  const root = $.plugin.root
  const gathered = await step(briefSteps.gather, () => gather($, call, { item, job, session, history, isPlanSession }, paths, folder))
  const before = earlier === null ? null : await readBefore(facts, earlier.name)
  // For another item it is an order of its own.
  const isSame = before?.job === job && before.item === item.id
  const taken = reading === undefined && isSame ? readingOf(before) : undefined
  if (earlier !== null && taken !== undefined && (await step(briefSteps.readEarlier, () => isOver($, facts, earlier.name, taken))))
    return refuse(briefCallTexts.readingOver(earlier.name, taken.stage, item.id))
  // The stage would count what another job or another item brings as its own reading.
  const isOpen = session.stages?.some((one) => one.stage === before?.stage?.stage && one.number === before.stage.number && one.endedAt === undefined)
  if (earlier !== null && reading === undefined && !isSame && before?.stage != null && isOpen === true)
    return refuse(briefCallTexts.readsAnother(earlier.name, before.stage, { job: before.job, item: before.item ?? '' }))
  // The record of a stage stands only once its orders do.
  const start = begins ?? session.stages?.find(({ stage, number }) => stage === taken?.stage && number === taken.number)?.base
  const { perspectives, checklists: planned = fields.checklists } = reading?.reader ?? {}
  // Whoever takes up a reading holds what the agent before had to hold.
  const found: Awaited<ReturnType<typeof checklistsOf>> =
    before !== null && taken !== undefined
      ? { items: before.checklists, unreadable: [] }
      : await step(briefSteps.findChecklists, () =>
          checklistsOf(rules, {
            ...{ item: gathered.item, job, work, paths: reading?.paths, perspectives, isFace },
            checklists: planned ?? undefined,
          }),
        )
  // A checklist that cannot be read would be left out of the order without a word.
  const [unreadable] = found.unreadable
  if (unreadable !== undefined) return endUnreadable(unreadable)
  const checklists = found.items
  // A reader's plan names what may hold, and a call what has to.
  const absent = (fields.checklists ?? []).filter((one) => !checklists.some((path) => path.endsWith(`/${one}.md`)))
  if (absent.length > 0)
    return refuse(briefCallTexts.noChecklist(absent, await namesOfChecklists($, work.workspace)))
  const due = await step(briefSteps.findFindings, () => findDue($, facts, before))
  if (due.kind === 'unreadable') return endUnreadable(due.file)
  if (due.kind === 'notGiven') return refuse(briefCallTexts.notGiven(due.ids, item.id))
  if (due.kind === 'unplaced') return refuse(briefCallTexts.unplaced(due.ids, item.id))
  const isEmpty = job === 'fix' && due.findings.length === 0
  // Once an order takes up the agent's work, no second one can, so an empty one would keep the findings from it.
  if (isEmpty && earlier !== null && item.requirements.length === 0) return refuse(briefCallTexts.nothingToMend(item.id))
  const begun = work.sessions.map((one) => one.name)
  // The item for the last run of the earlier proofs has no requirement of its own, and a note could leave one out.
  const isLastRun = job === 'proof' && item.stage === 'final'
  const asked = isLastRun ? { requirements: earlierProofs(requirements, begun, session.name).map(({ id }) => id) } : {}
  const hasTree = gathered.hasGit && (await getsOwnTree($, folder, { job, paths: gathered.item.paths }))
  const order = (agent: string): Order => ({
    name: agent,
    job,
    item: { ...gathered.item, ...asked },
    base: gathered.base === null ? null : { ...gathered.base, commit: start ?? gathered.base.commit },
    root,
    isPlanSession,
    goalAdditions: gathered.goalAdditions,
    places: admittedPlaces({
      type,
      tree: hasTree ? { path: null } : null,
      scratch: scratchFolder(sessionCacheFolder(call.place.roots, name, session.name), agent),
      session: gathered.info,
    }),
    requirements: requirements.filter((one) => !isElsewhere(one, begun)),
    workFolder: gathered.workFolder,
    treeSetup: gathered.treeSetup,
    earlier,
    checklists,
    notes,
    findings: type === 'writer' ? due.findings.map(({ id }) => id) : [],
    reading: reading ?? taken,
  })

  const added = await askParts(parts, { ...facts, item: gathered.item, findings: due.findings })
  const orders = earlier === null ? [] : (await facts.orders()).items
  const holdsNotes = (one: string): boolean =>
    orders.some((order) => order.name === one && order.text.includes(`\n## ${briefTexts.notes}\n`))
  // Whoever reads a fix in place of another has all that is asked in its own order.
  const noted = earlier === null || earlier.isOfFix === true ? [] : lineOf(orders, earlier.name).filter(holdsNotes)
  const untold = [
    noted.length === 0 ? null : briefCallTexts.notesHold(noted),
    isEmpty ? briefCallTexts.noFinding(item.id, earlier !== null) : null,
    due.leftOut.length === 0 ? null : briefCallTexts.leftOut(due.leftOut, item.id),
    // Only the order of a new fix can be written once more with fewer of them.
    ...due.shared.map(({ id, agent }) => briefCallTexts.sharedFinding(id, agent, job !== 'fix' || earlier !== null)),
  ]

  for (;;) {
    const found =
      given === undefined
        ? await step(briefSteps.findName, () => nextName($, folder, item.id, job))
        : ({ kind: 'name', name: given } as const)
    if (found.kind === 'unreadable') return endUnreadable(found.file)
    const path = briefFile(folder, found.name)
    const text = await renderOrder(order(found.name), added)
    const made = await step(briefSteps.writeOrder, () => createText($, call, path, text))
    if (made.kind === 'taken') {
      if (given === undefined) continue
      return { kind: 'failed', text: briefCallTexts.nameTaken(given) }
    }
    const unwritten = endUnwritten(made)
    if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, ...told]).text }
    const missing = (await beforeCall?.(found.name)) ?? null
    if (missing !== null) return missing
    // Only once the order that carries them stands.
    const unclosed = await closeHandedOn($, call, held, handedOn, path)
    // The title of a stage or of a session's reading is orchestra's own, and a later answer gives that call again by the order.
    const title = input.item === undefined ? {} : { title: item.title }
    const ordered = { name: found.name, job, item: item.id, ...title, path, hasTree, layers: gathered.layers }
    return ran([giveCall(ordered), ...untold, ...told, unclosed])
  }
}

/** What the order of the agent `name` says, or `null` where it does not stand. */
async function readBefore({ orders }: RefusalFacts, name: string): Promise<OrderFacts | null> {
  const text = (await orders()).items.find((one) => one.name === name)?.text
  return text === undefined ? null : readFacts(text, name)
}

/**
 * Whether nobody can take the reading of the agent `name` up any more: its stage was closed, or the tree its order names is
 * gone or stands at another commit by now. The order of a runner names none, since it reads in a tree of its own.
 */
async function isOver(
  $: EngineInterface,
  { session, orders }: RefusalFacts,
  name: string,
  { stage, number, commit }: NonNullable<Order['reading']>,
): Promise<boolean> {
  const own = session.stages?.find((one) => one.stage === stage && one.number === number)
  if (own === undefined || own.endedAt !== undefined) return true
  const { items } = await orders()
  // Whoever took it up before was sent to the first order for the tree.
  const lines = lineOf(items, name).flatMap((each) => items.find((one) => one.name === each)?.text.split('\n') ?? [])
  const [opening = '', closing = ''] = `- ${readerTexts.tree('\0')}`.split('\0')
  const tree = lines.find((line) => line.startsWith(opening))?.slice(opening.length, -closing.length)
  if (tree === undefined) return false
  return !(await $.fs.exists(`${tree}/.git`)) || (await commitAt($, tree, 'HEAD')) !== commit
}

/** The reading an order was for, so that the report of whoever takes it up counts for the same one. */
function readingOf({ stage, commit, reads, requirements, holds, isOfLarge }: OrderFacts): Order['reading'] {
  const reader = { asks: requirements, holds, ...(isOfLarge ? { reads } : {}) }
  return stage === null ? undefined : { ...stage, commit, paths: reads, reader, isTakenUp: true }
}

/**
 * Closes the entries `ids` in the ledger of the work `work`, the earlier agent's open questions and held messages, with the path of the order
 * that now carries them as the evidence. Where one cannot be closed, it and those behind it stay open, and the sentence on
 * that fault is given back in place of a throw, since the order stands by now.
 */
async function closeHandedOn(
  $: EngineInterface,
  call: Call,
  work: string,
  ids: readonly string[],
  order: string,
): Promise<string | null> {
  try {
    for (const id of ids) {
      const unwritten = endUnwritten(await closeEntry($, call, id, briefCallTexts.handedOn, order, work))
      if (unwritten !== null) throw new Error(unwritten.text)
    }
    return null
  } catch (error) {
    if (call.signal.aborted) throw error
    return tellFault($, call, error, call, 'brief')
  }
}

/** What the order is rendered from beside the plan and the session. */
interface Gathered {
  /** The item with the call's own paths after its own, an absolute one of its own spelled as the work's folder is. */
  readonly item: PlannedItem
  readonly workFolder: string
  readonly hasGit: boolean
  readonly base: Order['base']
  readonly goalAdditions: Order['goalAdditions']
  readonly treeSetup: Order['treeSetup']
  readonly layers: Settings['layers']
  readonly info: Awaited<ReturnType<EngineInterface['session']['info']>>
}

/** `more` are the call's own paths, spelled already, and `folder` the work's. */
async function gather(
  $: EngineInterface,
  call: Call,
  {
    item,
    job,
    session,
    history: askHistory,
    isPlanSession,
  }: Pick<RefusalFacts, 'item' | 'session' | 'history' | 'isPlanSession'> & { readonly job: Job },
  more: readonly string[],
  folder: string,
): Promise<Gathered> {
  const pagesFor = { job, paths: item.paths, isPlanSession }
  const { goalAdditions: goals } = promptFiles($.plugin.root, call.place.workspace, pagesFor)
  const [history, settings, info, hasGoals] = await Promise.all([
    askHistory(),
    readSettings($, call),
    $.session.info(),
    reach($, goals, $.fs.exists(goals)),
  ])
  const copy = history.git === 'yes' ? history : null
  // The session's branch as its record names it, and else the one that is checked out; the tree starts at the commit.
  const named = session.branch ?? copy?.branch ?? null
  const commit = copy?.commit ?? null
  const own = await Promise.all(item.paths.map((path) => spelled($, path)))
  return {
    item: { ...item, paths: [...new Set([...own, ...more])] },
    workFolder: await spelled($, folder),
    hasGit: copy !== null,
    base: copy !== null && named !== null && commit !== null ? { branch: named, commit } : null,
    goalAdditions: hasGoals.kind === 'found' && hasGoals.value ? goals : null,
    treeSetup: settings.inForce['tree.setup'],
    layers: settings.layers,
    info,
  }
}
