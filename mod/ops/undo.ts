// Takes a landing back by one commit, whichever folder it is.
import type { EngineInterface } from 'claude-code'
import { StepFailed } from '../core/fault.ts'
import { findOpenSession } from '../core/holder.ts'
import { agentsFolder, logFolder, planFile, workFile, workFolder } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, asWork, type Helper, type PlannedItem } from '../core/records.ts'
import type { Call, Operation, Outcome, Phase, UndoPart } from '../core/types.ts'
import { readSettings } from '../io/config.ts'
import { commitAt, git, whatHolds } from '../io/git.ts'
import { look } from '../io/holder.ts'
import { barOf, branchAt } from '../io/landing-bars.ts'
import { pathsWith, statusOf } from '../io/merge.ts'
import { runBetweenLooks } from '../io/outside-changes.ts'
import { revert, standingUndo, undosBehind } from '../io/revert.ts'
import { readEntries, readJson, readLines } from '../io/store.ts'
import { nameFile, ran, step } from '../io/work.ts'
import { findAllWorks } from '../io/works.ts'
import { mergeTexts } from '../text/merge.ts'
import { type Named, undoByHand, undoSteps, undoTexts } from '../text/undo.ts'
import { noteByHand } from '../text/work.ts'
import { type Made, readMade } from './land-direct.ts'
import { tellFault } from './sections.ts'
import { type Landed, landingsIn, leadOf, newestFirst, ownOf, type TakenBack, undosIn } from './undo-parts.ts'

export function undo($: EngineInterface, parts: readonly UndoPart[]): Operation {
  return {
    name: 'undo',
    summary: 'Takes back the last landing, or the one named',
    input: {
      type: 'object',
      properties: { landing: { type: 'string', minLength: 1, description: undoTexts.landing } },
      additionalProperties: false,
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => runUndo($, call, parts),
    byHand: [...undoByHand, noteByHand],
  }
}

const failed = (texts: readonly string[]): Outcome => ({ kind: 'failed', text: texts.join('\n\n') })
const stops = (text: string): Phase<never> => ({ kind: 'stops', text })

async function runUndo($: EngineInterface, call: Call, parts: readonly UndoPart[]): Promise<Outcome> {
  let found = await step(undoSteps.find, () => prepare($, call))
  if (found.kind === 'stops') return failed([found.text])
  if (found.isOver && found.undo === null) {
    const no = await askFirst($, found)
    if (no !== null) return failed([no])
    // The dialog may have stood open for long.
    const { commit, branch } = found
    found = await step(undoSteps.find, () => prepare($, call))
    if (found.kind === 'stops') return failed([found.text])
    if (!found.isOver || found.commit !== commit || found.branch !== branch) return failed([undoTexts.changedMeanwhile])
  }

  const said: string[] = []
  for (const one of found.missing) {
    said.push(undoTexts.caughtUp(nameOf(found, [one.landing]), one.revert, isBack(found, one.landing)))
    if (!(await note($, call, parts, found, [one.landing], one.revert, said))) return failed(said)
  }
  const { commit: landing, undo: earlier, taken } = found
  const named = nameOf(found, [landing])
  const back = isBack(found, landing)
  if (earlier !== null) {
    const isLast = call.input.landing === undefined
    const already = back ? undoTexts.backAlready(named, earlier) : undoTexts.already(named, earlier, isLast)
    return ran([...said, already, isLast ? undoTexts.unrecorded(found.unrecorded) : null])
  }
  // Behind an undo stand the landings themselves, also where this takes back what had brought them back.
  const isLanding = found.landings.some(({ commit }) => commit === landing)
  const lead = leadOf(found.landings, found.undos, landing)?.all.map(({ commit }) => commit) ?? [landing]
  const first = { agent: named.agent, commits: isLanding ? taken : await newestFirst($, call.place.workspace, lead) }
  const not = back ? undoTexts.notBroughtBack(named) : undoTexts.notTakenBack(first)

  const { inForce, unsure } = await step(undoSteps.find, () => readSettings($, call))
  const reverted = await step(undoSteps.revert, () => runBetweenLooks($, call, () => revert($, call, found, taken)))
  if (reverted.kind === 'conflict') {
    const later = laterLandings(found, landing, reverted.paths)
    return failed([
      ...said,
      not,
      undoTexts.conflict(reverted.paths),
      ...(later.length === 0
        ? []
        : [undoTexts.later(later.map(({ agent, commit }) => ({ agent, commits: [commit] })))]),
      call.caller === 'person' ? undoTexts.tellClaude : undoTexts.askPerson,
    ])
  }
  if (reverted.kind === 'stops') {
    if (call.caller !== 'person') return failed([...said, not, reverted.text])
    // Its words are for Claude, and no Claude stands between where the person typed the command.
    const own = reverted.text.includes(mergeTexts.ofPerson) ? await findOwn($, call.place.workspace, found) : []
    const first = own.length === 0 ? [] : [undoTexts.ownChange(own)]
    return failed([...said, not, ...first, reverted.text, undoTexts.claudeCan(back)])
  }
  said.push((back ? undoTexts.back : undoTexts.undone)(first, reverted.commit), ...reverted.said)
  const hasCheck = inForce.gate.value !== null || unsure.includes('gate')
  said.push(undoTexts.untried({ isBack: back, isPerson: call.caller === 'person', hasCheck }))
  const isWhole = await note($, call, parts, found, taken, reverted.commit, said)
  const left = back ? null : undoTexts.unrecorded(found.unrecorded)
  if (left !== null) said.push(left)
  return isWhole ? ran(said) : failed(said)
}

/** The files of what is taken back in which the person has a change that is in no commit. One Git does not know is none. */
async function findOwn($: EngineInterface, folder: string, { landings, undos, commit, taken }: Found) {
  const lead = leadOf(landings, undos, commit)?.all ?? []
  const paths = landings.filter((one) => taken.includes(one.commit) || lead.includes(one)).flatMap((one) => one.paths)
  return pathsWith(/[^?]/, await statusOf($, folder)).filter((path) => paths.includes(path))
}

/** The work whose landing is taken back. */
interface Ground {
  readonly work: string
  readonly folder: string
  /** The open session, or the one that ended last. */
  readonly session: string
  /** The branch checked out. */
  readonly branch: string
  /** Whether no session is open, so that the person is asked first. */
  readonly isOver: boolean
}

interface Found extends Ground {
  readonly landings: readonly Landed[]
  /** Each undo of the log, and behind them those of `missing`. */
  readonly undos: readonly TakenBack[]
  /** Each undo that git holds and the log does not, as after a kill or where the person made it, the oldest first. */
  readonly missing: readonly TakenBack[]
  /** The commits that a standing undo has taken back, each with that undo. */
  readonly undone: ReadonlyMap<string, string>
  readonly items: readonly PlannedItem[]
  /** The commit to take back, and the undo that has done so already, or `null`. */
  readonly commit: string
  readonly undo: string | null
  /** What goes with it, the newest first: of a change the coordinator made itself every commit that stands. */
  readonly taken: readonly [string, ...string[]]
  /** The commits made on the session's branch that no line of the log holds, which nobody can tell from the person's. */
  readonly unrecorded: readonly Made[]
}

/** Reads all there is to know, and changes nothing. */
async function prepare($: EngineInterface, call: Call): Promise<Phase<Found>> {
  const ground = await findGround($, call)
  if (ground.kind === 'stops') return ground
  const { work, folder } = ground
  const { workspace } = call.place
  const [log, agents, plan] = await Promise.all([
    readLines($, logFolder(folder), asLogLine),
    readEntries($, agentsFolder(folder), asHelper),
    readJson($, planFile(folder), asPlan),
  ])
  // A damaged line passes: where it was the last landing's, that landing counts as cut off below.
  const shut = plan.kind === 'unreadable' ? plan.file : log.unreadable.find(({ cause }) => cause !== 'broken')
  if (shut !== undefined) return stops(undoTexts.unread(nameFile(shut)))
  const helpers = agents.items.map(({ value }) => value)
  const landings = landingsIn(log.items)

  const named = call.input.landing as string | undefined
  const meant = helpers.filter(({ name }) => named === undefined || name === named)
  const cutOff = await findCutOff($, workspace, meant, landings)
  if (cutOff !== null) return stops(undoTexts.unfinished(cutOff))
  const unrecorded = await findUnrecorded($, call, ground, landings, undosIn(log.items))
  if (landings.length === 0) {
    const why = plan.kind === 'missing' ? undoTexts.noPlan(work) : undoTexts.nothingLanded(work)
    return stops([why, undoTexts.unrecorded(unrecorded)].filter(Boolean).join('\n\n'))
  }
  const { undone, missing } = await askGit($, workspace, landings, undosIn(log.items))
  const undos = [...undosIn(log.items), ...missing]
  const commit = named === undefined ? landings.at(-1)?.commit : findNamed(landings, undos, named)
  if (commit === undefined) return stops(undoTexts.unknown(work))
  const landed = landings.find((one) => one.commit === commit)
  const own = landed?.agent === null ? ownOf(landings, landed.item, landed.session).map((one) => one.commit) : []
  // One that another commit of the same change took back goes with that one, which would bring it back otherwise.
  const standing = own.filter((one) => !undone.has(one) || own.includes(undone.get(one) ?? ''))
  const [newest = commit, ...others] = await newestFirst($, workspace, standing)
  return {
    ...ground,
    landings,
    undos,
    missing,
    undone,
    items: plan.kind === 'found' ? (plan.value.items ?? []) : [],
    commit,
    // Of a change whose last commit alone was taken back the others go.
    undo: named === undefined && standing.length > 0 ? null : (undone.get(commit) ?? null),
    taken: [newest, ...others],
    unrecorded,
  }
}

/** What was committed on the session's branch and is in no line of the log, and nothing where git cannot say it. */
async function findUnrecorded(
  $: EngineInterface,
  call: Call,
  { folder, session: name }: Ground,
  landings: readonly Landed[],
  undos: readonly TakenBack[],
): Promise<readonly Made[]> {
  const { workspace } = call.place
  const work = await readJson($, workFile(folder), asWork)
  const session = work.kind === 'found' ? work.value.sessions.find((one) => one.name === name) : undefined
  const { beganAt, branch = null } = session ?? {}
  if (beganAt === undefined || branch === null) return []
  // A branch goes once its session is merged and swept, and a commit with it.
  for (const one of [`${beganAt}^{commit}`, `refs/heads/${branch}`]) {
    if ((await commitAt($, workspace, one)) === null) return []
  }
  return (await readMade($, call, { beganAt, branch, landings, undos })).unrecorded
}

/** The work of the open session, on its branch, or the one whose session ended last, on whatever branch is checked out. */
async function findGround($: EngineInterface, call: Call): Promise<Phase<Ground>> {
  const { roots, workspace } = call.place
  const all = await findAllWorks($, roots)
  const here = all.items.filter((work) => work.workspace === workspace)
  const standing = await look($, call)
  const isUnread = standing.kind === 'holds' && !here.some(({ name }) => name === standing.held.work)
  const isOpen = here.some((work) => work.end === null && findOpenSession(work) !== null)
  if (isOpen || isUnread || standing.kind === 'unknown') {
    const bar = await barOf($, call)
    return bar.kind === 'stops' ? bar : { ...bar, isOver: false }
  }

  const [last] = here
    .flatMap(({ name, sessions }) =>
      sessions.flatMap(({ name: session, end }) => (end === null ? [] : [{ name, session, end }])),
    )
    .sort((one, other) => Date.parse(other.end) - Date.parse(one.end))
  if (last === undefined) {
    const [shut] = all.unreadable
    return stops(shut === undefined ? undoTexts.noWork : undoTexts.unread(nameFile(shut)))
  }
  const holds = await whatHolds($, workspace, 'person')
  if (holds !== null) return stops(holds)
  const at = await branchAt($, workspace)
  if (at.kind === 'stops') return at
  // The commit would come to lie in the middle of a rebase, or on no branch at all.
  if (at.branch === null) return stops(undoTexts.noBranch)
  return {
    kind: 'goes',
    said: [],
    work: last.name,
    folder: workFolder(roots, last.name),
    session: last.session,
    branch: at.branch,
    isOver: true,
  }
}

/**
 * The newest merge of an agent's branch, where the log holds no line of it, as where `land` was killed behind the merge.
 * The merge is known by the message git gives it, "Merge branch '<branch>'", since the agent may have gone on since.
 */
async function findCutOff(
  $: EngineInterface,
  folder: string,
  agents: readonly Helper[],
  landings: readonly Landed[],
): Promise<{ readonly agent: string; readonly commit: string } | null> {
  const answer = await git($, folder, ['log', '-z', '--first-parent', '--merges', '--format=%H %s', 'HEAD'])
  // It fails where there is no commit yet.
  const merges = answer === 'missing' || answer.exitCode !== 0 ? [] : answer.stdout.split('\0')
  for (const merge of merges) {
    const agent = agents.find(({ branch = null }) => branch !== null && merge.includes(`'${branch}'`))
    if (agent === undefined) continue
    const commit = merge.slice(0, merge.indexOf(' '))
    return landings.some((one) => one.commit === commit) ? null : { agent: agent.name, commit }
  }
  return null
}

/** Asks git which commits of the log are taken back, and names each undo the log lacks. */
async function askGit($: EngineInterface, folder: string, landings: readonly Landed[], logged: readonly TakenBack[]) {
  const undone = new Map<string, string>()
  const missing: TakenBack[] = []
  let commits = [...landings.map(({ commit }) => commit), ...logged.map(({ revert: undo }) => undo)]
  const undos = await undosSince($, folder, commits)
  while (commits.length > 0) {
    const fresh: TakenBack[] = []
    // The undo of a change in several commits has a line for each of them.
    for (const landing of new Set(commits)) {
      const undo = standingUndo(undos, landing)
      if (undo === null) continue
      undone.set(landing, undo)
      if (!logged.some((one) => one.revert === undo && one.landing === landing)) fresh.push({ landing, revert: undo })
    }
    missing.push(...fresh)
    // An undo that the log lacks can have been undone too.
    commits = fresh.map(({ revert: undo }) => undo)
  }
  return { undone, missing }
}

/**
 * Each undo of these commits, which stand in their order with the oldest first: every undo lies behind that one. Where git
 * has cleared it away since, the next counts.
 */
async function undosSince($: EngineInterface, folder: string, commits: readonly string[]) {
  for (const commit of commits) {
    try {
      return await undosBehind($, folder, commit)
    } catch (error) {
      const known = await git($, folder, ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`])
      if (known === 'missing' || known.exitCode === 0) throw error
    }
  }
  return []
}

/** The commit a word names: an agent's last landing, or the one landing or undo whose commit begins so. */
function findNamed(landings: readonly Landed[], undos: readonly TakenBack[], word: string): string | undefined {
  const ofAgent = landings.findLast(({ agent }) => agent === word)
  if (ofAgent !== undefined) return ofAgent.commit
  // Git takes no fewer digits either.
  if (!/^[0-9a-f]{4,64}$/.test(word)) return undefined
  const known = [...landings.map(({ commit }) => commit), ...undos.map(({ revert: undo }) => undo)]
  const [commit, ...others] = new Set(known.filter((one) => one.startsWith(word)))
  return others.length === 0 ? commit : undefined
}

/** Whose work these commits are of, which go together. */
function nameOf({ landings, undos }: Found, commits: readonly [string, ...string[]]): Named {
  const lead = leadOf(landings, undos, commits[0])
  return { agent: lead === null ? undoTexts.someAgent : lead.landed.agent, commits }
}

/** Whether the work stands again once this commit is taken back, since it is an undo itself. */
const isBack = ({ landings, undos }: Found, commit: string): boolean =>
  (leadOf(landings, undos, commit)?.undos ?? 0) % 2 === 1

/**
 * The landings behind the first of what is taken back that changed one of these files and still stand, the newest first,
 * and of a change the coordinator made itself one commit, since either takes all of it back.
 */
function laterLandings(
  { landings, undos, undone, taken }: Found,
  commit: string,
  paths: readonly string[],
): readonly Landed[] {
  const lead = leadOf(landings, undos, commit)?.landed.commit
  const first = landings.findIndex((one) => taken.includes(one.commit) || one.commit === lead)
  const later = landings
    .slice(first + 1)
    .filter((one) => !undone.has(one.commit) && !taken.includes(one.commit) && one.paths.some((path) => paths.includes(path)))
    .reverse()
  return later.filter(
    ({ commit: one, agent, item, session }) => agent !== null || ownOf(later, item, session)[0]?.commit === one,
  )
}

/** Asks the person first, and gives what the call ends with where they did not say yes. */
async function askFirst($: EngineInterface, found: Found): Promise<string | null> {
  const { commit, taken, landings, undos, undone, items, work, branch, unrecorded } = found
  const back = isBack(found, commit)
  const lead = leadOf(landings, undos, commit)
  const landed = lead?.landed
  // Those behind the commit that brought a change back go with it.
  const going = [...taken, ...(lead?.all ?? []).map((one) => one.commit)]
  const title = items.find(({ id }) => id === landed?.item)?.title ?? null
  const hasRest = landings.some(
    (one) => one.item === landed?.item && !undone.has(one.commit) && !going.includes(one.commit),
  )
  const isSeveral = landings.filter((one) => going.includes(one.commit) && !undone.has(one.commit)).length > 1
  const named = { ...nameOf(found, taken), title, work, branch }
  const asked = { ...named, hasRest, isSeveral, unrecorded: back ? [] : unrecorded }
  const question = undoTexts.question(asked, back)
  // Every way of getting no answer arrives as a rejection: Esc, nobody to ask, and don't-ask mode.
  const yes = undoTexts.yes(back, isSeveral)
  const words = await $.ui.ask(question, [yes, undoTexts.no]).catch(() => null)
  if (words === null) return undoTexts.unanswered(question)
  return words === yes ? null : undoTexts.saidNo
}

/**
 * Has each part write down an undo that stands in git, for each commit it took back, and adds what the part says last to
 * `said`. It answers whether nothing is left to do. A part that breaks is a fault and the last one: the log's line, by
 * which a later call takes the undo for noted, comes behind all of them.
 */
async function note(
  $: EngineInterface,
  call: Call,
  parts: readonly UndoPart[],
  found: Found,
  taken: readonly [string, ...string[]],
  undo: string,
  said: string[],
): Promise<boolean> {
  const { work, folder, landings, undos, items } = found
  const landed = leadOf(landings, undos, taken[0])?.landed
  const undone = {
    // With no session open the person was asked, and a work this conversation held before bars no write.
    scope: found.isOver ? { ...call, whatBars: () => Promise.resolve(null) } : call,
    work,
    folder,
    session: found.session,
    revert: undo,
    item: items.find(({ id }) => id === landed?.item) ?? null,
    isUndoOfUndo: isBack(found, taken[0]),
  }
  let isWhole = true
  for (const { name, run } of parts) {
    try {
      let sentence: string | null = null
      for (const landing of taken) {
        sentence = await run({ ...undone, landing })
      }
      if (sentence !== null) said.push(sentence)
    } catch (error) {
      if (call.signal.aborted) throw error
      isWhole = false
      said.push(undoTexts.partBroke(name, await tellFault($, call, new StepFailed(name, error), call, 'undo')))
      break
    }
  }
  const { items: lines } = await step(undoSteps.note, () => readLines($, logFolder(folder), asLogLine))
  const isLogged = (landing: string): boolean =>
    undosIn(lines).some((one) => one.revert === undo && one.landing === landing)
  if (taken.every(isLogged)) return isWhole
  said.push(undoTexts.notNoted(undo))
  return false
}
