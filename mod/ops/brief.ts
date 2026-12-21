// Renders one agent's order from an item of the plan and a job, files it in the work's `briefs/`, and gives back the
// `Agent` call that starts the agent, for the coordinator to make as it stands.
//
// The coordinator types none of the order but the notes, and the notes grant nothing (`mod/core/order.ts`). The name is
// the next free one of the item and the job; it is taken by the file, which is made only where none stands, so two calls
// at once each get a name of their own. `strongest` is passed on to the reasons for which an order is refused, which
// judge it, and `strongest` that stands is carried to the dispatch on the returned call. `after` names an agent of the
// work that does not run, whose work this one takes up: it is judged as the call is read, so that nothing passes its
// refusal, and the order then says where that agent's order, reports, messages, questions, tree and branch stand, and
// the branches of the agents whose work came to it. That an order takes the same agent's work up already is one of the
// reasons, which `override` passes. Once the order is written, the agent's open questions close in the ledger.
import type { EngineInterface } from 'claude-code'
import { settingOf } from '../core/config.ts'
import { findOpenSession } from '../core/holder.ts'
import { findJob, jobs, typeOf, type Job } from '../core/jobs.ts'
import { strongestAllows } from '../core/model.ts'
import { renderOrder, succeedsIn, type Earlier, type Order } from '../core/order.ts'
import {
  briefFile,
  briefsFolder,
  messagesFile,
  planFile,
  reportFile,
  scratchFolder,
  sessionCacheFolder,
  workFile,
  workFolder,
} from '../core/paths.ts'
import { admittedPlaces } from '../core/places.ts'
import {
  asHelper,
  asPlan,
  asReport,
  asWork,
  type Helper,
  type Plan,
  type PlannedItem,
  type Session,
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
import { isName, nextName, recordFile, runs } from '../io/agents.ts'
import { checklistsOf } from '../io/checklists.ts'
import { readSettings } from '../io/config.ts'
import { look } from '../io/holder.ts'
import { closeEntry, readOpen } from '../io/ledger.ts'
import { createText, reach, readJson, readText } from '../io/store.ts'
import { endUnreadable, endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { maskWords } from '../io/words.ts'
import { spellPath } from '../io/workspace.ts'
import { briefCallTexts, briefSteps } from '../text/brief.ts'
import { dispatchTexts } from '../text/dispatch.ts'
import { planTexts } from '../text/plan.ts'
import { secretStrings } from '../text/secrets.ts'
import { statusTexts } from '../text/status.ts'
import { noteByHand, workTexts } from '../text/work.ts'
import { findMisplaced, isAbsolute, line } from './plan.ts'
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
        job: { ...text, description: `What the agent does, one of: ${jobs.join(', ')}.` },
        notes: {
          ...text,
          description:
            "A few sentences for this agent alone; for a fix, each finding by its report's absolute path and its number there.",
        },
        paths: {
          type: 'array',
          items: line,
          description:
            "Files the agent is to change beyond those its item names, each relative to the project's folder, or absolute inside it or inside the work's own design/ or specs/ folder.",
        },
        strongest: {
          type: 'boolean',
          description: 'Asks for the strongest model, where the setting strongestModelFor allows it for the job.',
        },
        after: {
          type: 'string',
          pattern: '^[\\w-]+$',
          description: 'The name of an agent of this work that does not run, whose work this one takes up.',
        },
      },
      required: ['item', 'job'],
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runBrief($, call, { parts, refusals, rules }),
    byHand: [
      "Write the order yourself as the prompt of the Agent call: the paths of the guide files in the plugin's guide/ folder, each requirement line of the item from plan.json with its source and proof, and the path of the job's page in the plugin's jobs/ folder.",
      'Pass isolation "worktree" on the call for a writer, where the project\'s folder has git.',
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
 * The one reason for which an order is refused on account of a path: a path in `paths` that the agent's type may not
 * write. A reviewer and a `research` runner change no file, and any other agent changes only what an item's path may
 * name. No sentence of the notes is judged. `override` passes it.
 */
export function pathRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'paths',
    isPassable: true,
    ask: async ({ job, input, folder }) => {
      const given = pathsOf(input).map((path, index) => [`paths[${String(index)}]`, path] as const)
      const [first] = given
      if (first === undefined) return null
      const found = findJob(job)
      const writes = found.kind === 'job' && found.type !== 'reviewer' && job !== 'research'
      if (!writes) return briefCallTexts.noPaths(first[0], first[1], job)
      for (const [field, path] of given) {
        const isMisplaced = (await findMisplaced($, folder, [[field, path]])) !== null
        if (isMisplaced) return briefCallTexts.misplaced(field, path, folder)
      }
      return null
    },
  }
}

/**
 * A path as the order names it: one given absolute inside the project's folder relative to that folder, as the plan
 * holds every other, any other absolute one spelled, so that a drive's case, a separator or a link does not decide where
 * it lies, and a relative one as given. `workspace` is the project's folder and `folder` the work's, whose own paths stay
 * absolute, also where the work's folder lies inside the project's. One that cannot be spelled stays as given.
 */
async function placeOf($: EngineInterface, workspace: string, folder: string, path: string): Promise<string> {
  if (!isAbsolute(path)) return path
  const spell = (one: string): Promise<string | null> => spellPath($, one).catch(() => null)
  const [project, work, spelled] = await Promise.all([spell(workspace), spell(folder), spell(path)])
  if (spelled === null || (work !== null && spelled.startsWith(`${work}/`))) return spelled ?? path
  return project !== null && spelled.startsWith(`${project}/`) ? spelled.slice(project.length + 1) : spelled
}

/**
 * The reason for which an order that asks for the strongest model is refused: the person's `strongestModelFor` does not
 * allow it for the job in this session. Nothing passes it.
 */
export function strongestRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'strongest',
    isPassable: false,
    ask: async ({ job, input, scope, isPlanSession }) => {
      const found = findJob(job)
      if (givenOf(input).strongest !== true || found.kind !== 'job') return null
      const { layers } = await readSettings($, scope)
      if (strongestAllows(layers, found.job, isPlanSession)) return null
      const { value } = settingOf('strongestModelFor', layers)
      return briefCallTexts.notStrongest(job, typeof value === 'string' ? value : JSON.stringify(value))
    },
  }
}

/**
 * The reason for which a successor's order is refused: an order in the work's `briefs/` takes up the work of the agent
 * `after` names already, by its line `Succeeds:`, so that one agent's work is not taken up twice. The first order may
 * have been a mistake, so `override` passes it. An order or a folder of them that cannot be read refuses as well, naming
 * the file, since it may be that order.
 */
export function successorRefusal($: EngineInterface): BriefRefusal {
  return {
    name: 'after',
    isPassable: true,
    ask: async ({ input, folder }) => {
      // As `readCall` judged it: the name the earlier agent's record gives.
      const { after } = givenOf(input)
      if (after === undefined) return null
      const orders = await findSuccessors($, folder, after)
      if (orders.kind === 'unreadable') return nameFile(orders.file)
      // The newest, which a call after a pass made last.
      const newest = orders.kind === 'found' ? orders.value.at(-1) : undefined
      return newest === undefined ? null : briefCallTexts.succeeded(after, newest.path, newest.name)
    },
  }
}

/**
 * Each order in the work's folder `folder` that takes up the work of the agent `after` by its line `Succeeds:`, by its
 * agent's name and its path, the oldest first, as the numbers of the names count (`S1-BUILD-10` after `S1-BUILD-2`); or
 * the first file that cannot be read, which may be such an order.
 */
async function findSuccessors(
  $: EngineInterface,
  folder: string,
  after: string,
): Promise<Found<readonly { readonly name: string; readonly path: string }[]>> {
  const listed = await reach($, briefsFolder(folder), $.fs.list(briefsFolder(folder)))
  if (listed.kind === 'unreadable') return listed
  const names = (listed.kind === 'found' ? listed.value : [])
    .map(({ name }) => name)
    .filter((name) => name.endsWith('.md'))
    .map((file) => file.slice(0, -'.md'.length))
    .sort((one, other) => one.localeCompare(other, 'en', { numeric: true }))
  const found: { name: string; path: string }[] = []
  for (const name of names) {
    const path = briefFile(folder, name)
    const text = await readText($, path)
    if (text.kind === 'unreadable') return text
    if (text.kind === 'found' && succeedsIn(text.value) === after) found.push({ name, path })
  }
  return { kind: 'found', value: found }
}

/** The fields of a call. `strongest` is read by the reasons for which an order is refused, `after` as the call is read. */
interface Given {
  readonly item: string
  readonly job: string
  readonly notes?: string
  readonly paths?: readonly string[]
  readonly strongest?: boolean
  readonly after?: string
}

/** The dispatch has held the fields to the schema, so each has its type here. */
const givenOf = (input: JsonObject): Given => input as unknown as Given
const pathsOf = (input: JsonObject): readonly string[] => givenOf(input).paths ?? []

/**
 * The `Agent` call that starts the agent. `isolation` stands only where the agent gets a tree of its own, and `model` only
 * where the coordinator asked for the strongest model and no reason refused it: the dispatch takes it as that ask, and
 * weighs the person's entry again when it starts the agent.
 */
interface AgentCall {
  readonly subagent_type: string
  readonly name: string
  readonly description: string
  readonly prompt: string
  readonly isolation?: 'worktree'
  readonly model?: 'fable'
}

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
      /** The ids of its questions open in the ledger, which its successor's order carries. */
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
  const job = findJob(fields.job)
  if (job.kind === 'unknown') return end(refuse(briefCallTexts.unknownJob(fields.job, job.jobs)))
  const plan = await step(briefSteps.readPlan, () => readJson($, planFile(folder), asPlan))
  if (plan.kind === 'unreadable') return end(endUnreadable(plan.file))
  const id = fields.item
  const item = plan.kind === 'found' ? plan.value.items?.find((one) => one.id === id) : undefined
  if (item === undefined) return end(refuse(briefCallTexts.unknownItem(id)))
  // Judged here and not among the reasons, so that neither override nor an unchecked session passes it.
  const { after: named } = fields
  const after = named === undefined ? null : await step(briefSteps.readEarlier, () => readEarlier($, call, name, named))
  if (after?.kind === 'end') return after

  // The order is a file every agent of it reads, so a secret in the notes or a path is not kept there. The reasons judge
  // what the order holds: each text with its secrets taken out once, then each path placed once.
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
  const paths = await step(briefSteps.placePaths, () =>
    Promise.all(given.map((path) => placeOf($, call.place.workspace, folder, path))),
  )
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
      job: job.job,
      session,
      input: judged,
      folder,
      scope: call,
      isPlanSession: session.name === `${name}-plan`,
    },
    told,
    held: name,
    job: job.job,
    work: work.value,
    requirements: plan.kind === 'found' ? (plan.value.requirements ?? []) : [],
    earlier: after?.value ?? null,
    handedOn: after?.open ?? [],
  }
}

/**
 * The agent `after` names in the work `work`, as its record and the files it left give it, with the ids of its open
 * questions in the ledger, or the outcome that refuses the call: no record of that name stands, or the agent runs by
 * `runs`. From the record on, the agent bears the name its record gives, which a name typed in another case finds where
 * the disk does not tell case apart.
 */
async function readEarlier(
  $: EngineInterface,
  scope: Call,
  work: string,
  typed: string,
): Promise<
  | { readonly kind: 'end'; readonly outcome: Outcome }
  | { readonly kind: 'found'; readonly value: Earlier; readonly open: readonly string[] }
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
  const order = briefFile(folder, name)
  const messages = messagesFile(folder, name)
  const [orderText, hasMessages, tree] = await Promise.all([
    readText($, order),
    reach($, messages, $.fs.exists(messages)),
    treeOf($, record.value),
  ])
  for (const found of [orderText, hasMessages, tree])
    if (found.kind === 'unreadable') return end(endUnreadable(found.file))
  const forerunners = await findForerunners($, folder, name, orderText.kind === 'found' ? orderText.value : '')
  if (forerunners.kind === 'unreadable') return end(endUnreadable(forerunners.file))
  // Where the refusal of a second successor was passed, the questions the first order closed stand in that order.
  const takenUp = await findSuccessors($, folder, name)
  if (takenUp.kind === 'unreadable') return end(endUnreadable(takenUp.file))
  return {
    kind: 'found',
    value: {
      name,
      order: orderText.kind === 'found' ? order : null,
      reports,
      messages: hasMessages.kind === 'found' && hasMessages.value ? messages : null,
      reported,
      open: open.map(({ text }) => text),
      takenUp: takenUp.kind === 'found' ? takenUp.value.map(({ path }) => path) : [],
      tree: tree.kind === 'found' ? tree.value : null,
      forerunners: forerunners.value,
    },
    open: open.map(({ id }) => id),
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
 * own, `order`, each whose tree stands with its branch, the oldest first; or the first file that cannot be read. It stops
 * at a name met before, at one that is no agent's name, and at an order that does not stand.
 */
async function findForerunners(
  $: EngineInterface,
  folder: string,
  name: string,
  order: string,
): Promise<
  | { readonly kind: 'found'; readonly value: Earlier['forerunners'] }
  | { readonly kind: 'unreadable'; readonly file: Unreadable }
> {
  const found: { name: string; path: string; branch: string; successor: string }[] = []
  const met = new Set([name])
  let successor = name
  let before = succeedsIn(order)
  while (before !== null && !met.has(before) && isName(before)) {
    met.add(before)
    const record = await readJson($, recordFile(folder, before), asHelper)
    if (record.kind === 'unreadable') return record
    const tree = record.kind === 'found' ? await treeOf($, record.value) : null
    if (tree?.kind === 'unreadable') return tree
    if (tree?.kind === 'found') found.push({ name: before, ...tree.value, successor })
    const text = await readText($, briefFile(folder, before))
    if (text.kind === 'unreadable') return text
    successor = before
    before = text.kind === 'found' ? succeedsIn(text.value) : null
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
  return judge($, call, read, lists.refusals, () => writeBrief($, call, read, lists))
}

async function writeBrief(
  $: EngineInterface,
  call: Call,
  { facts, told, held, job, work, requirements, earlier, handedOn }: Extract<Read, { kind: 'read' }>,
  { parts, rules }: Lists,
): Promise<Outcome> {
  const { item, session, input, folder, isPlanSession } = facts
  // The notes and the paths as they were judged, which the order holds.
  const fields = givenOf(input)
  const notes = fields.notes ?? null
  const paths = pathsOf(input)
  const { name } = work

  const type = typeOf(job)
  const root = $.plugin.root
  const gathered = await step(briefSteps.gather, () => gather($, call, { item, job, session }, paths, folder))
  const found = await step(briefSteps.findChecklists, () => checklistsOf(rules, { item: gathered.item, job, work }))
  // A checklist that cannot be read would be left out of the order without a word.
  const [unreadable] = found.unreadable
  if (unreadable !== undefined) return endUnreadable(unreadable)
  const checklists = found.items
  // A writer and every runner but one on `research` work in a tree of their own, where the folder has git.
  const hasTree = gathered.hasGit && (type === 'writer' || (type === 'runner' && job !== 'research'))
  const order = (agent: string): Order => ({
    name: agent,
    job,
    round: 1,
    item: gathered.item,
    session,
    base: gathered.base,
    root,
    isPlanSession,
    hasJobPage: gathered.hasJobPage,
    places: admittedPlaces({
      type,
      tree: hasTree ? { path: null } : null,
      scratch: scratchFolder(sessionCacheFolder(call.place.roots, name, session.name), agent),
      session: gathered.info,
    }),
    requirements,
    workFolder: gathered.workFolder,
    treeSetup: gathered.treeSetup,
    earlier,
    checklists,
    notes,
  })

  // A name is free when it is read. Where another order took it before this one was written, the next is asked for.
  for (;;) {
    const found = await step(briefSteps.findName, () => nextName($, folder, item.id, job))
    if (found.kind === 'unreadable') return endUnreadable(found.file)
    const path = briefFile(folder, found.name)
    const text = await renderOrder(order(found.name), parts)
    const made = await step(briefSteps.writeOrder, () => createText($, call, path, text))
    if (made.kind === 'taken') continue
    const unwritten = endUnwritten(made)
    if (unwritten !== null) return { ...unwritten, text: ran([unwritten.text, ...told]).text }
    const agent: AgentCall = {
      subagent_type: `orchestra:${type}`,
      name: found.name,
      description: briefCallTexts.description(job, item.id),
      prompt: dispatchTexts.orderLine(path),
      ...(hasTree ? { isolation: 'worktree' } : {}),
      ...(fields.strongest === true ? { model: 'fable' } : {}),
    }
    // Only once the order that carries them stands; one that stays open is named, and the order stands all the same.
    const unclosed = earlier === null ? [] : await closeHandedOn($, call, held, earlier.name, handedOn, path)
    return ran([`${briefCallTexts.briefed(path)}\n${JSON.stringify(agent, null, 2)}`, ...told, ...unclosed])
  }
}

/**
 * Closes each open question of the earlier agent `name` in the ledger of the work `work`, with the path of the order that
 * now carries them as the evidence, and gives a sentence for each that stays open.
 */
async function closeHandedOn(
  $: EngineInterface,
  call: Call,
  work: string,
  name: string,
  ids: readonly string[],
  order: string,
): Promise<string[]> {
  const unclosed: string[] = []
  for (const id of ids) {
    try {
      const closed = await closeEntry($, call, id, briefCallTexts.handedOn, order, work)
      if (closed?.kind === 'written') continue
      unclosed.push(briefCallTexts.unclosed(id, name, endUnwritten(closed)?.text ?? briefCallTexts.ledgerLeft))
    } catch (error) {
      if (call.signal.aborted) throw error
      unclosed.push(briefCallTexts.unclosed(id, name, await tellFault($, call, error, call, 'brief')))
    }
  }
  return unclosed
}

/** What the order is rendered from beside the plan and the session. */
interface Gathered {
  /** The item with the call's own paths after its own, an absolute one of its own spelled as the work's folder is. */
  readonly item: PlannedItem
  readonly workFolder: string
  readonly hasGit: boolean
  readonly base: Order['base']
  readonly hasJobPage: boolean
  readonly treeSetup: Order['treeSetup']
  readonly info: Awaited<ReturnType<EngineInterface['session']['info']>>
}

/** `more` are the call's own paths, placed as `placeOf` says, and `folder` the work's. */
async function gather(
  $: EngineInterface,
  call: Call,
  { item, job, session }: { readonly item: PlannedItem; readonly job: Job; readonly session: Session },
  more: readonly string[],
  folder: string,
): Promise<Gathered> {
  const page = `${$.plugin.root}/jobs/${job}.md`
  // Claude Code's own look at the folder, the one by which it makes an agent's tree.
  const [copy, settings, info, hasPage] = await Promise.all([
    $.vcs.detect({ path: call.place.workspace }),
    readSettings($, call),
    $.session.info(),
    reach($, page, $.fs.exists(page)),
  ])
  const hasGit = copy?.vcs === 'git'
  // The session's branch as its record names it, and else the one that is checked out; the tree starts at the commit.
  const named = session.branch ?? copy?.branch ?? null
  const commit = copy?.revision ?? null
  // So that a drive's case, a separator or a link does not decide whether a path lies in the work's design/ or specs/.
  const spell = (path: string): Promise<string> => spellPath($, path).catch(() => path)
  const own = await Promise.all(item.paths.map((path) => (isAbsolute(path) ? spell(path) : Promise.resolve(path))))
  return {
    item: { ...item, paths: [...new Set([...own, ...more])] },
    workFolder: await spell(folder),
    hasGit,
    base: hasGit && named !== null && commit !== null ? { branch: named, commit } : null,
    hasJobPage: hasPage.kind === 'found' && hasPage.value,
    treeSetup: settings.inForce['tree.setup'],
    info,
  }
}
