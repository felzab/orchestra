// Brings an agent's work from its tree onto the session's branch, as one commit that `undo` takes back.
import type { EngineInterface } from 'claude-code'
import { begunAt } from '../core/covered.ts'
import { goesIntoGit, isDeclared } from '../core/declared.ts'
import type { Landing } from '../core/landing.ts'
import { isUnwanted } from '../core/ready.ts'
import { logFolder, planFile } from '../core/paths.ts'
import { asHelper, asLogLine, asPlan, isOfKind, type Helper, type PlannedItem } from '../core/records.ts'
import type {
  AgentTree,
  Call,
  DispatchHold,
  LandingCheck,
  LandingFacts,
  Operation,
  Outcome,
  Passable,
  Phase,
  Refusal,
  Scope,
  Written,
} from '../core/types.ts'
import { timeAt } from '../core/time.ts'
import { clearLanded } from '../io/after-landing.ts'
import { isName, ownTypeOf, recordFile, runs } from '../io/agents.ts'
import { changedPaths } from '../io/changed-count.ts'
import { endClaims } from '../io/claims.ts'
import { beganAt, findEarlierWork } from '../io/earlier-work.ts'
import { ask, commitAt } from '../io/git.ts'
import { type BranchTip, findOpenLanding } from '../io/land-again.ts'
import { runSteps } from '../io/land-steps.ts'
import { barOf, branchAt, type Unbarred } from '../io/landing-bars.ts'
import { closeFixed } from '../io/ledger.ts'
import { logLine } from '../io/log.ts'
import { mergeInTree, mergeLast } from '../io/merge.ts'
import { runBetweenLooks } from '../io/outside-changes.ts'
import { FileShut, readStand } from '../io/readings.ts'
import { reach, readJson, readLines } from '../io/store.ts'
import { changedBeyondSetUp, leftBySetUp } from '../io/tree-setup.ts'
import { endUnwritten, nameFile, ran, refuse, step } from '../io/work.ts'
import { coveredTexts } from '../text/covered.ts'
import { landAgainTexts } from '../text/land-again.ts'
import { landDirectByHand, landDirectTexts } from '../text/land-direct.ts'
import { landSteps, landTexts } from '../text/land.ts'
import { noteByHand } from '../text/work.ts'
import { askToProveAgain, landDirect } from './land-direct.ts'
import { carriedCheck } from './landing-carried.ts'
import { askChecks } from './landing-checks.ts'
import { askToTryAgain, mendedBy } from './landing-reading.ts'
import { tellFault } from './sections.ts'
import { noteLanded } from './undo-parts.ts'

/** What `land` asks of the modules around it, in the order in which it asks. */
function landingSteps($: EngineInterface) {
  return {
    findOpenLanding: (landing: Landing, stand: BranchTip) => findOpenLanding($, landing, stand),
    changedBeyondSetUp: (scope: Scope, tree: AgentTree) => changedBeyondSetUp($, scope, tree),
    askChecks: (checks: readonly LandingCheck[], facts: LandingFacts, notes: string[]) =>
      askChecks($, checks, facts, notes),
    mergeInTree: (landing: Landing, shared: string | null) => mergeInTree($, landing, shared),
    runSteps: (landing: Landing) => runSteps($, landing),
    mergeLast: (landing: Landing) => runBetweenLooks($, landing.scope, () => mergeLast($, landing)),
    endClaims: (scope: Scope, agent: Parameters<typeof endClaims>[2]) => endClaims($, scope, agent),
    clearLanded: (landing: Landing) => clearLanded($, landing),
  }
}
export type LandingSteps = ReturnType<typeof landingSteps>

export function land(
  $: EngineInterface,
  checks: readonly LandingCheck[],
  steps: LandingSteps = landingSteps($),
): Operation {
  return {
    name: 'land',
    summary: "Lands a writer's work on the session's branch, or records a change you committed yourself",
    input: {
      type: 'object',
      properties: {
        agent: { type: 'string', minLength: 1, description: 'The writer whose work lands, by its name.' },
        item: { type: 'string', minLength: 1, description: landDirectTexts.item },
        commit: { type: 'string', pattern: '^[0-9a-f]{4,64}$', description: landDirectTexts.commit },
      },
      additionalProperties: false,
    },
    findMisfit: ({ agent, item, commit }) => {
      const isDirect = item !== undefined && commit !== undefined
      const isWriters = item === undefined && commit === undefined
      return (agent === undefined ? isDirect : isWriters) ? null : landDirectTexts.oneForm
    },
    callers: ['coordinator'],
    changes: 'the work',
    handler: (call) => (call.input.agent === undefined ? landDirect($, call) : runLand($, call, checks, steps)),
    byHand: [
      "Read the writer's tree and branch in its file in agents/, and the session's branch in work.json. Land only where the writer has ended, its tree holds no change of its own that is not committed, and the session's checkout stands on the session's branch. Where git log --oneline <the session's branch>..<the writer's branch> names commits of another session, land nothing and ask the person whether that session's work belongs in here. If it does, go on. If it does not, have a new writer take over this writer's own commits alone, by git cherry-pick.",
      "Run git merge-base --is-ancestor <the writer's branch> <the session's branch>. Where it ends with 0, merge nothing. Run git log --merges --first-parent --format='%H %P' <the session's branch> then, and look for the line that ends with the commit git rev-parse <the writer's branch> prints. The first commit of that line is the landing, which stands already: go on with the step that writes it into plan.json. Where no line ends so, the writer has committed nothing, or its work came in with another landing, and there is nothing to write down.",
      "In the writer's tree run git merge --no-ff --no-edit <the session's branch>. At a conflict run git merge --abort, land nothing and have the writer settle it.",
      "Of land.steps in .claude/orchestra/config.json, run there each command one of whose patterns matches a path that git -c core.quotePath=false diff --name-only <the session's branch>...HEAD prints, and commit there what it changed. A command needs the person's yes, which policies/ holds where they gave it for this folder. Where Git prints no path, or a command ends with another exit code than 0, land nothing.",
      "Look through the changed paths. Where the person's rules deny one of them to Edit, land nothing and name the path.",
      "In the writer's tree run git switch --detach <the session's branch>, then git merge --no-ff --no-edit <the writer's branch>, note the commit git rev-parse HEAD names, and run git switch <the writer's branch>.",
      "In the session's checkout run git merge --ff-only --no-overwrite-ignore <that commit>, and no other merge: one that fails there can throw away the person's changes. Where it ends with another exit code than 0, nothing has landed: tell the person what Git said, and where the branch has moved on, begin again at the second step.",
      'Write that commit into landed of the item in plan.json, and name it in the line below.',
      landDirectByHand,
      noteByHand,
    ],
  }
}

const failed = (text: string): Outcome => ({ kind: 'failed', text })

/** The end of a landing that stopped at the agent's work. The log keeps that, so that a message about it goes to the agent. */
async function stopAt($: EngineInterface, call: Call, { agent: { name }, work }: Landing, text: string): Promise<Outcome> {
  const unwritten = endUnwritten(await logLine($, call, 'notLanded', { agent: name }, work))
  if (unwritten !== null) call.notes.push(unwritten.text)
  return failed(text)
}
const stops = (text: string): Phase<never> => ({ kind: 'stops', text })

// Keeping the agent from starting while its work lands

/** The landings under way in this process, each with its agent's name, so that none outlasts the process. */
const underWay = new Set<{ readonly agent: string }>()

/**
 * The landing of an agent's work, as an entry of the list the dispatch asks. An agent at work would write into the tree
 * whose changes the landing commits. The person is told of each message held: Claude Code shows one they typed to the
 * agent as sent, and the sentence of the refusal nowhere, and nothing here tells whose message it is.
 */
export function landHold($: EngineInterface): DispatchHold {
  return {
    name: "a landing of the agent's work",
    ask: (_scope, agent) => {
      if (![...underWay].some((landing) => landing.agent === agent)) return Promise.resolve(null)
      $.ui.log(landTexts.heldForPerson(agent))
      return Promise.resolve({ trigger: `landed:${agent}`, sentence: landTexts.held(agent) })
    },
  }
}

/**
 * Runs a part of a landing with its agent held back, or gives why it does not run, where the agent runs already. The hold
 * stands before Claude Code answers whether it runs, so that no start falls between the two. It ends with the part,
 * whatever way that ends.
 */
async function whileHeld<T>($: EngineInterface, agent: Helper, part: () => Promise<T>): Promise<T | Outcome> {
  const landing = { agent: agent.name }
  underWay.add(landing)
  try {
    if (await step(landSteps.readWork, () => runs($, agent))) return failed(landTexts.runs(agent.name))
    return await part()
  } finally {
    underWay.delete(landing)
  }
}

/** The first refusal that nothing passes, or `null`. */
function findFirm(refusals: readonly Refusal[]): Outcome | null {
  const firm = refusals.find(({ isPassable }) => !isPassable)
  return firm === undefined ? null : refuse(firm.reason)
}

async function runLand(
  $: EngineInterface,
  call: Call,
  checks: readonly LandingCheck[],
  steps: LandingSteps,
): Promise<Outcome | Passable> {
  const bar = await step(landSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed(bar.text)
  const found = await step(landSteps.readWork, () => findAgent($, bar.folder, call.input.agent as string))
  if (found.kind === 'stops') return failed(found.text)
  return whileHeld($, found.agent, () => judge($, call, bar, found, checks, steps))
}

/** Looks at the work, asks the checks and lands it. */
async function judge(
  $: EngineInterface,
  call: Call,
  bar: Unbarred,
  found: Writer,
  checks: readonly LandingCheck[],
  steps: LandingSteps,
): Promise<Outcome | Passable> {
  const prepared = await step(landSteps.readWork, () => prepare($, call, bar, found))
  if (prepared.kind === 'stops') return failed(prepared.text)
  const { landing } = prepared
  const open = await step(landSteps.findOpen, () => steps.findOpenLanding(landing, prepared))
  if (open.kind === 'stops') return failed(open.text)
  // It can name a copy of the person's own edit, so it stands in front of the answer however the call ends.
  call.notes.push(...open.said)
  if (open.commit !== null)
    return finish($, call, prepared, steps, { commit: open.commit, ran: null, stepPaths: [], said: [] })

  const why = await step(landSteps.lookAtTree, () => findUnready($, prepared, steps))
  if (why !== null) return stopAt($, call, landing, why)

  const facts: LandingFacts = {
    scope: call,
    agent: landing.agent,
    item: landing.item,
    branch: landing.tree.branch,
    commits: landing.ownCommits,
    paths: landing.paths,
    stepPaths: prepared.stepPaths,
  }
  const asked = await step(landSteps.askChecks, () => steps.askChecks(checks, facts, call.notes))
  const firm = findFirm(asked)
  if (firm !== null) return firm
  const refusals = [...prepared.doubts.map((reason) => ({ reason, instead: null, isPassable: true })), ...asked]
  const [refusal, ...others] = refusals
  if (refusal === undefined) return bring($, call, prepared, steps, facts)
  // The hold ends with this answer, since the refusal may stand.
  const goOn = (): Promise<Outcome> => whileHeld($, landing.agent, () => bring($, call, prepared, steps, facts))
  return { kind: 'refused', refusal: { ...refusal, isPassable: true }, others, work: landing.work, goOn }
}

/** What is known of the work before anything is changed. */
interface Prepared extends BranchTip {
  readonly landing: Landing
  /** What the steps of an earlier call changed on the branch. */
  readonly stepPaths: readonly string[]
  /** That nothing the item was to meet is wanted any more, and that the newest report was sent back. */
  readonly doubts: readonly string[]
}

/** The agent whose work is to land, and where that work stands. */
interface Writer {
  readonly agent: Helper
  readonly agentId: string
  readonly path: string
  readonly branch: string
}

/** Reads the agent's record. */
async function findAgent($: EngineInterface, folder: string, name: string): Promise<Phase<Writer>> {
  if (!isName(name)) return stops(landTexts.noAgent)
  const record = await readJson($, recordFile(folder, name), asHelper)
  if (record.kind === 'missing') return stops(landTexts.noAgent)
  if (record.kind === 'unreadable') return stops(landTexts.recordUnread(nameFile(record.file)))
  // On Windows the file opens under the name in other letters too, so the record's own name counts from here on.
  const agent = record.value
  const { agentId = null, tree: path = null, branch = null } = agent
  if (agentId === null || path === null || branch === null) {
    const plan = await readJson($, planFile(folder), asPlan)
    const item = plan.kind === 'found' ? plan.value.items?.find(({ id }) => id === agent.item) : undefined
    const isInGit = item === undefined || goesIntoGit(item)
    return stops(isInGit ? landTexts.noTree(agent.name) : landTexts.onlyDrafts(agent.name, item.id))
  }
  if (agent.type !== undefined && ownTypeOf(agent.type) !== 'writer') return stops(landTexts.noWriter(agent.name))
  return { kind: 'goes', said: [], agent, agentId, path, branch }
}

/** Reads what the agent's branch would bring. The tree may be gone, and so may the branch. */
async function prepare(
  $: EngineInterface,
  scope: Scope,
  bar: Unbarred,
  { agent, agentId, path, branch }: Writer,
): Promise<Phase<Prepared>> {
  const { work, folder, branch: sessionBranch } = bar
  const plan = await readJson($, planFile(folder), asPlan)
  // Nothing lands whose item could not be told of it afterwards.
  if (plan.kind === 'unreadable') return stops(landTexts.unread(nameFile(plan.file)))
  const items = plan.kind === 'found' ? (plan.value.items ?? []) : []

  const { workspace } = scope.place
  const sessionTip = await commitAt($, workspace, `refs/heads/${sessionBranch}`)
  if (sessionTip === null) throw new Error('no session branch')
  const tip = await commitAt($, workspace, `refs/heads/${branch}`)
  const { ownCommits, hasMerged, merges, paths, stepPaths, shared } =
    tip === null ? nothing : await readBranch($, workspace, { sessionTip, tip, landCommits: agent.landCommits ?? [] })
  // Any other branch holds nothing but the open session's commits and the agent's. A successor's merge can leave no commit.
  if (tip !== null && (agent.session !== bar.session || hasMerged || (agent.succeeds ?? null) !== null)) {
    const earlier = await findEarlierWork($, scope, bar, { agent, sessionTip, tip, ownCommits, merges })
    if (earlier !== null) {
      const { name, isHeld } = earlier
      return stops(
        isHeld
          ? landTexts.onSquashed(agent.name, name, sessionBranch)
          : landTexts.onEarlier(agent.name, branch, name, sessionBranch),
      )
    }
  }
  const landing: Landing = {
    scope,
    work,
    folder,
    agent,
    item: items.find(({ id }) => id === agent.item) ?? null,
    tree: { agentId, path, branch, commit: beganAt(agent) },
    sessionBranch,
    sessionTip,
    paths,
    ownCommits,
    leftBySetUp: await leftBySetUp($, scope, agentId),
  }
  const { item } = landing
  const isLeftOut = item !== null && plan.kind === 'found' && isUnwanted(item, plan.value)
  const log = await readLines($, logFolder(folder), asLogLine)
  const judged = log.items.filter((line) => isOfKind(line, 'judged')).findLast((line) => line.agent === agent.name)
  // A message woke it since where its round is a later one.
  const isSentBack = judged?.verdict === 'sent-back' && judged.round >= (agent.rounds ?? 1)
  const doubts = [
    ...(isLeftOut ? [coveredTexts.unwanted(item.id, agent.name)] : []),
    ...(isSentBack ? [landTexts.sentBack(agent.name, judged.reason)] : []),
  ]
  return { kind: 'goes', said: [], landing, tip, shared, stepPaths, doubts }
}

const nothing = { ownCommits: [], hasMerged: false, merges: [], paths: [], stepPaths: [], shared: null }

/**
 * The agent's own commits, whether one of them is a merge, all merges with theirs, the newest first, and each path its branch would bring, by what differs in the
 * end: a change that was taken back is none, and neither is a file that both branches hold alike, as behind a squashed
 * merge. A path that the steps of an earlier call changed alone stands in `stepPaths` and not in `paths`.
 */
async function readBranch(
  $: EngineInterface,
  folder: string,
  { sessionTip, tip, landCommits }: { sessionTip: string; tip: string; landCommits: readonly string[] },
) {
  const listed = await ask($, folder, ['log', '--format=%H %P', `${sessionTip}..${tip}`], 'throws')
  const commits = listed
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => line.split(' '))
  const isOwn = ([id = '']: readonly string[]): boolean => !landCommits.includes(id)
  const changedIn = async (some: readonly (readonly string[])[]): Promise<readonly string[]> => {
    const each = await Promise.all(some.map(([id = '', parent = '']) => changedPaths($, folder, parent, id)))
    return [...new Set(each.flat())]
  }
  const own = commits.filter(isOwn)
  const shared = (await ask($, folder, ['merge-base', sessionTip, tip])).trim()
  const all = await changedPaths($, folder, shared, tip)
  const unlike = new Set(shared === sessionTip ? all : await changedPaths($, folder, sessionTip, tip))
  // A merge of `land`'s has two parents, and a commit of the steps has one.
  const stepPaths = await changedIn(commits.filter((commit) => !isOwn(commit) && commit.length === 2))
  const ownPaths = stepPaths.length === 0 ? all : await changedIn(own)
  return {
    ownCommits: own.map(([id = '']) => id),
    hasMerged: own.some(({ length }) => length > 2),
    merges: commits.flatMap(([commit = '', , brought]) => (brought === undefined ? [] : [{ commit, brought }])),
    paths: all.filter((path) => unlike.has(path) && (!stepPaths.includes(path) || ownPaths.includes(path))),
    stepPaths,
    shared,
  }
}

/** The files this agent's branch would bring that the plan does not name for its item, as `judge` tells them before a merge. */
export async function findUndeclared(
  $: EngineInterface,
  workspace: string,
  sessionBranch: string,
  { branch = null, landCommits = [] }: Helper,
  item: PlannedItem,
): Promise<readonly string[]> {
  const [sessionTip, tip] = await Promise.all([sessionBranch, branch ?? ''].map((name) => commitAt($, workspace, `refs/heads/${name}`)))
  if (sessionTip == null || tip == null) return []
  const { paths } = await readBranch($, workspace, { sessionTip, tip, landCommits })
  return paths.filter((path) => !isDeclared(item, path))
}

/** The files that the agent's own commits have changed since this time, or `null` where there is none. */
async function changedSince(
  $: EngineInterface,
  { ownCommits, scope }: Pick<Landing, 'ownCommits' | 'scope'>,
  since: string | undefined,
): Promise<readonly string[] | null> {
  if (since === undefined) return null
  const { workspace } = scope.place
  const paths: string[] = []
  for (const commit of ownCommits) {
    const made = (await ask($, workspace, ['log', '-1', '--format=%cI', commit])).trim()
    if (Date.parse(made) > Date.parse(since)) paths.push(...(await changedPaths($, workspace, `${commit}^`, commit)))
  }
  return paths
}

/** Why the agent's tree cannot be landed as it stands, or `null`. */
async function findUnready(
  $: EngineInterface,
  { landing, tip }: Prepared,
  steps: LandingSteps,
): Promise<string | null> {
  const { agent, tree, scope, ownCommits, sessionBranch } = landing
  if (tip === null) return landTexts.branchGone(agent.name, tree.branch)
  // Without a `.git` of its own git would answer there for the checkout around it.
  const stands = await reach($, `${tree.path}/.git`, $.fs.exists(`${tree.path}/.git`))
  if (stands.kind === 'unreadable') return landTexts.unread(nameFile(stands.file))
  if (stands.kind === 'missing' || !stands.value) return landTexts.treeGone(agent.name, tree.path, tree.branch)
  const at = await branchAt($, tree.path)
  if (at.kind === 'stops') return at.text
  if (at.branch !== tree.branch) return landTexts.otherBranch(agent.name, tree.path, at.branch, tree.branch)

  const uncommitted = await steps.changedBeyondSetUp(scope, tree)
  if (uncommitted.length > 0) return landTexts.uncommitted(agent.name, tree.path, uncommitted)
  if (tip === tree.commit) return landTexts.nothingToLand(agent.name)
  // As where somebody merged the branch by hand and git made no commit for it.
  return ownCommits.length === 0 ? landTexts.isInAlready(agent.name, sessionBranch) : null
}

/** Merges in the tree, runs the steps there and merges into the session's branch. */
async function bring(
  $: EngineInterface,
  call: Call,
  prepared: Prepared,
  steps: LandingSteps,
  facts: LandingFacts,
): Promise<Outcome> {
  const { landing, shared } = prepared
  const { sessionBranch, sessionTip } = landing
  const merged = await step(landSteps.mergeInTree, () => steps.mergeInTree(landing, shared))
  if (merged.kind === 'stops') return stopAt($, call, landing, merged.text)
  const stepped = await step(landSteps.runSteps, () => steps.runSteps(landing))
  if (stepped.kind === 'stops') return stopAt($, call, landing, stepped.text)
  // A step can have changed a file in which the person has a change of their own, and beside a hook of the merge or a step
  // the person can have changed one. The other checks have their answer.
  if (shared !== sessionTip || stepped.steps.length > 0 || stepped.paths.length > 0) {
    const refusals = await step(landSteps.askChecks, () =>
      steps.askChecks([carriedCheck($)], { ...facts, stepPaths: stepped.paths }, call.notes),
    )
    const firm = findFirm(refusals)
    if (firm !== null) return firm
  }

  // Directly before the merge, since the steps can take minutes.
  const bar = await step(landSteps.askBars, () => barOf($, call))
  if (bar.kind === 'stops') return failed(bar.text)
  const tip = await step(landSteps.askBars, () => commitAt($, call.place.workspace, `refs/heads/${sessionBranch}`))
  if (tip !== sessionTip) return failed(landTexts.moved(sessionBranch))
  // A start that was on its way as the hold began, or whose handler broke, was not held.
  if (await step(landSteps.askBars, () => runs($, landing.agent))) return failed(landTexts.runs(landing.agent.name))
  const last = await step(landSteps.mergeLast, () => steps.mergeLast(landing))
  if (last.kind === 'stops') return stopAt($, call, landing, last.text)
  return finish($, call, prepared, steps, {
    commit: last.commit,
    ran: stepped.steps,
    stepPaths: stepped.paths,
    said: [...merged.said, ...stepped.said, ...last.said],
  })
}

interface Merged {
  readonly commit: string
  /** The project's steps that ran, or `null` where an earlier call merged, since nothing kept them. */
  readonly ran: readonly { readonly command: string; readonly exitCode: number }[] | null
  /** Each path that the steps changed, which `said` names. */
  readonly stepPaths: readonly string[]
  readonly said: readonly string[]
}

/**
 * Records a landing that stands and clears up behind it. A fault there leaves the merge as it is, so the answer names it
 * and the way on, where the steps by hand would merge the work a second time.
 */
async function finish(
  $: EngineInterface,
  call: Call,
  prepared: Prepared,
  steps: LandingSteps,
  merged: Merged,
): Promise<Outcome> {
  try {
    return await settle($, prepared, steps, merged)
  } catch (error) {
    if (call.signal.aborted) throw error
    const { agent, sessionBranch } = prepared.landing
    const told = await tellFault($, call, error, call, 'land')
    return failed(landAgainTexts.cutOff(agent.name, merged.commit, sessionBranch, told))
  }
}

/**
 * Makes each thing that follows a landing and is not there yet, so that a call after a crash makes the rest alone. The
 * landing stands by now, so what cannot be written is named beside it.
 */
async function settle(
  $: EngineInterface,
  { landing, tip }: Prepared,
  steps: LandingSteps,
  { commit, ran: stepsRan, stepPaths, said }: Merged,
): Promise<Outcome> {
  const { scope, work, folder, agent, item, sessionBranch } = landing
  const { name } = agent
  const paths = await step(landSteps.record, () => changedPaths($, scope.place.workspace, `${commit}^`, commit))
  // What the steps alone changed is named as theirs already.
  const isOfSteps = (path: string): boolean => stepPaths.includes(path) && !landing.paths.includes(path)
  const { items: lines } = await step(landSteps.record, () => readLines($, logFolder(folder), asLogLine))
  // `judge` named the others as it took the report.
  const accepted = lines.filter((line) => isOfKind(line, 'judged')).findLast((line) => line.agent === name && line.verdict === 'accepted')
  const later = await step(landSteps.record, () => changedSince($, landing, accepted?.at))
  const isNew = (path: string): boolean => later === null || later.includes(path)
  const undeclared = item === null ? [] : paths.filter((path) => !isDeclared(item, path) && !isOfSteps(path) && isNew(path))
  const landings = lines.filter((line) => isOfKind(line, 'landed'))
  const known = landings.findIndex((line) => line.commit === commit)
  // The branch came in with the landing of another agent, whose own call writes the line under that agent's name.
  const isOfOther =
    stepsRan === null &&
    known === -1 &&
    (await step(landSteps.record, () => ask($, scope.place.workspace, ['rev-parse', `${commit}^2`]))).trim() !== tip
  const fields = { agent: name, commit, item: item?.id ?? null, paths, steps: stepsRan ?? [] }
  const logged =
    known === -1 && !isOfOther
      ? // It answers `null` where this conversation holds no work any more.
        ((await step(landSteps.record, () => logLine($, scope, 'landed', fields, work))) ?? {
          kind: 'stopped' as const,
        })
      : null
  const unlogged = endUnwritten(logged)
  // Another agent's landing of the same item that came later is the one the item names.
  const isOver = known !== -1 && landings.slice(known + 1).some((line) => line.item === item?.id)
  // A message behind the landing's own line began a round that this landing holds nothing of.
  const at = lines.findIndex((line) => isOfKind(line, 'landed') && line.commit === commit)
  // Where the line of a message is missing the earlier time counts, by which a finding stays open rather than closes unmended.
  const begun = begunAt(at === -1 ? lines : lines.slice(0, at), agent, agent.rounds ?? 1)
  const unwritten =
    item === null || isOver
      ? []
      : await step(landSteps.record, async () => [
          await noteLanded($, scope, planFile(folder), item.id, () => commit),
          Number.isNaN(begun) ? null : await closeMended($, scope, folder, { agent, item: item.id, commit, begun }),
        ])
  const unplanned = unwritten.flatMap((written) => endUnwritten(written)?.text ?? [])
  await step(landSteps.record, () => steps.endClaims(scope, { work, name, why: 'landed' }))
  // Without its line the landing is found by the branch alone, so the branch stands until a later call has written it.
  const cleared = unlogged === null ? await step(landSteps.clear, () => steps.clearLanded(landing)) : []

  const [change] = landing.ownCommits
  const again =
    item === null || change === undefined ? null : await step(landSteps.record, () => askToTryAgain($, scope, folder, item.id, change))
  const unproven = item === null ? null : await step(landSteps.record, () => askToProveAgain($, folder, item.id))
  const told = ran([
    (stepsRan === null ? landTexts.landedBefore : landTexts.landed)(name, sessionBranch, commit),
    isOfOther
      ? landTexts.ofOther
      : stepsRan === null && known === -1 && unlogged === null
        ? landTexts.stepsUnknown
        : null,
    item === null || undeclared.length === 0 ? null : landTexts.undeclared(item.id, undeclared),
    stepsRan === null || stepsRan.length === 0 ? null : landTexts.steps(stepsRan),
    again,
    unproven,
    ...said,
    ...cleared,
    ...new Set([unlogged?.text ?? null, ...unplanned]),
  ])
  return unlogged === null && unplanned.length === 0 ? told : failed(told.text)
}

/** Closes what the landing mends, by the same answer that its checks went by before the merge. */
async function closeMended(
  $: EngineInterface,
  scope: Scope,
  folder: string,
  { agent, item, commit, begun }: { readonly agent: Helper; readonly item: string; readonly commit: string; readonly begun: number },
): Promise<Written | null> {
  try {
    const named = await mendedBy($, scope, await readStand($, folder), agent, `${commit}^1..${commit}^2`)
    return await closeFixed($, scope, item, commit, timeAt(begun), named ?? [])
  } catch (error) {
    // Else findings of another cause would close with this one.
    if (error instanceof FileShut) return { kind: 'unreadable', file: error.file }
    throw error
  }
}
